import { createHash, createPrivateKey, randomUUID, sign } from 'node:crypto';
import disk, { lstat, link, open, unlink } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { crc32 } from 'node:zlib';
import storage from '../../desktop/portable-storage.cjs';
import layered from '../../desktop/update-layered-package.cjs';
import single from '../../desktop/update-single-package.cjs';

const { readChecked, directoryIdentity, checkDirectory, identity } = storage;
const { ENVELOPE_LIMIT, validateLayeredManifest, verifyLayeredManifest, compareLayeredVersions } = layered;
const { inspectSinglePackage, openLocalPackage, packageName, seedVersion } = single;
const repository = 'Ahey1/Ester-Studio';
const footerBytes = 22;
const oneMiB = 1024 * 1024;
const zip32Limit = 0xffffffff;
const utf8 = new TextDecoder('utf-8', { fatal: true });
const updateJson = 'update.json';
const schema = 'es-update-zip/v1';
const releaseTagPattern = /^v((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))$/;
export const STATIC_UPDATE_LAYERS = Object.freeze(['electron', 'pes', 'chemistry', 'xtb']);

function requireThat(condition, message) {
  if (!condition) throw new Error(message);
}

const layout = members => {
  let offset = 0, centralBytes = 0;
  const entries = members.map(member => {
    requireThat(/^[a-z0-9._-]{1,255}$/i.test(member.name), 'Invalid STORE member name.');
    const headerOffset = offset;
    const name = Buffer.from(member.name, 'ascii');
    const dataOffset = headerOffset + 30 + name.length;
    offset = dataOffset + member.bytes;
    centralBytes += 46 + name.length;
    requireThat(member.bytes < zip32Limit && offset < zip32Limit, 'Single update would require ZIP64.');
    return { ...member, name, headerOffset, dataOffset };
  });
  const totalBytes = offset + centralBytes + footerBytes;
  requireThat(entries.length < 0xffff && totalBytes < zip32Limit, 'Single update would require ZIP64.');
  return { entries, centralOffset: offset, centralBytes, totalBytes };
};

function headers(entry, central = false) {
  const bytes = Buffer.alloc((central ? 46 : 30) + entry.name.length);
  bytes.writeUInt32LE(central ? 0x02014b50 : 0x04034b50, 0);
  const start = central ? 6 : 4;
  if (central) bytes.writeUInt16LE(0x0314, 4);
  bytes.writeUInt16LE(20, start);
  bytes.writeUInt16LE(33, start + 8); // 1980-01-01, STORE, no extra or descriptor.
  bytes.writeUInt32LE(entry.crc, start + 10);
  bytes.writeUInt32LE(entry.bytes, start + 14);
  bytes.writeUInt32LE(entry.bytes, start + 18);
  bytes.writeUInt16LE(entry.name.length, start + 22);
  if (central) {
    bytes.writeUInt32LE(0x81a40000, 38); // Ordinary Unix file, 0644.
    bytes.writeUInt32LE(entry.headerOffset, 42);
  }
  entry.name.copy(bytes, central ? 46 : 30);
  return bytes;
}

function endRecord(zip) {
  const bytes = Buffer.alloc(footerBytes);
  bytes.writeUInt32LE(0x06054b50);
  bytes.writeUInt16LE(zip.entries.length, 8);
  bytes.writeUInt16LE(zip.entries.length, 10);
  bytes.writeUInt32LE(zip.centralBytes, 12);
  bytes.writeUInt32LE(zip.centralOffset, 16);
  return bytes;
}

async function inspectFile(file, expected, consume) {
  const parent = path.dirname(file);
  const token = await directoryIdentity(parent);
  const before = await lstat(file);
  requireThat(before.isFile() && !before.isSymbolicLink() && (!expected || before.size === expected.bytes),
    'Update asset has the wrong size or type: ' + path.basename(file));
  const input = await open(file, 'r');
  const sha = createHash('sha256');
  let crc = 0, bytes = 0;
  try {
    requireThat(identity(await input.stat()) === identity(before), 'Update asset changed before reading.');
    for await (const chunk of input.createReadStream({ autoClose: false, highWaterMark: oneMiB })) {
      bytes += chunk.length;
      requireThat(bytes <= before.size, 'Update asset grew while reading.');
      sha.update(chunk);
      crc = crc32(chunk, crc);
      if (consume) await consume(chunk);
    }
    await checkDirectory(parent, token);
    requireThat(bytes === before.size && identity(await input.stat()) === identity(before)
      && identity(await lstat(file)) === identity(before), 'Update asset changed during reading.');
    const sha256 = sha.digest('hex');
    requireThat(!expected || sha256 === expected.sha256, 'Update asset SHA-256 mismatch: ' + path.basename(file));
    return { bytes, sha256, crc };
  } finally { await input.close(); }
}

function signedDescriptor(manifest, privateKey, packageMembers, locators, trust, baseTag) {
  let envelopeBytes = 0;
  for (let iteration = 0; iteration < 20; iteration++) {
    const top = layout([{ name: updateJson, bytes: envelopeBytes }, ...packageMembers]);
    const ranges = new Map(top.entries.slice(1).map(entry => [entry.id, {
      kind: 'range', offset: entry.dataOffset, length: entry.bytes,
    }]));
    const layers = Object.fromEntries(manifest.layers.map(layer => [layer.id, ranges.get(layer.id) ?? locators.get(layer.id)]));
    const payload = { ...manifest, transport: { schema, totalBytes: top.totalBytes, layers, ...(baseTag && { baseTag }) } };
    const bytes = Buffer.from(JSON.stringify(payload) + '\n');
    const envelope = Buffer.from(JSON.stringify({
      manifest: bytes.toString('base64'), signature: sign(null, bytes, privateKey).toString('base64'),
    }) + '\n');
    requireThat(envelope.length <= ENVELOPE_LIMIT, 'Signed update.json exceeds the supported size.');
    if (envelope.length === envelopeBytes) {
      const verified = verifyLayeredManifest(envelope, trust, manifest.channel);
      top.entries[0].crc = crc32(envelope);
      return { verified, envelope, top };
    }
    envelopeBytes = envelope.length;
  }
  throw Error('Could not settle the signed STORE byte ranges.');
}

async function readExactly(handle, position, length) {
  const result = Buffer.alloc(length);
  let received = 0;
  while (received < length) {
    const { bytesRead } = await handle.read(result, received, length - received, position + received);
    requireThat(bytesRead > 0, 'Base update ended before its signed member.');
    received += bytesRead;
  }
  return result;
}

async function readBaseEnvelope(file, trust) {
  const handle = await open(file, 'r');
  try {
    const fixed = await readExactly(handle, 0, 30);
    requireThat(fixed.readUInt32LE(0) === 0x04034b50 && fixed.readUInt16LE(6) === 0
      && fixed.readUInt16LE(8) === 0 && fixed.readUInt16LE(28) === 0
      && fixed.readUInt16LE(26) === updateJson.length, 'Base archive must begin with its STORE update.json.');
    const bytes = fixed.readUInt32LE(22);
    requireThat(bytes <= ENVELOPE_LIMIT && bytes === fixed.readUInt32LE(18), 'Base envelope length is invalid.');
    const name = await readExactly(handle, 30, updateJson.length);
    requireThat(name.toString('ascii') === updateJson, 'Base archive must begin with update.json.');
    const envelope = await readExactly(handle, 30 + name.length, bytes);
    requireThat(crc32(envelope) === fixed.readUInt32LE(14), 'Base envelope CRC differs.');
    return verifyLayeredManifest(envelope, trust, 'stable');
  } finally { await handle.close(); }
}

async function verifyBaseRange(file, range, layer) {
  const name = Buffer.from(layer.asset, 'ascii');
  const headerOffset = range.offset - 30 - name.length;
  requireThat(headerOffset >= 0, 'Signed base range has no STORE header.');
  const handle = await open(file, 'r');
  try {
    const fixed = await readExactly(handle, headerOffset, 30);
    requireThat(fixed.readUInt32LE(0) === 0x04034b50 && fixed.readUInt16LE(6) === 0
      && fixed.readUInt16LE(8) === 0 && fixed.readUInt16LE(28) === 0
      && fixed.readUInt16LE(26) === name.length && fixed.readUInt32LE(18) === layer.bytes
      && fixed.readUInt32LE(22) === layer.bytes && (await readExactly(handle, headerOffset + 30, name.length)).equals(name),
    'Signed base range does not address the expected STORE member.');
    const digest = createHash('sha256');
    let crc = 0, count = 0;
    for await (const bytes of handle.createReadStream({ start: range.offset,
      end: range.offset + range.length - 1, autoClose: false, highWaterMark: oneMiB })) {
      count += bytes.length;
      digest.update(bytes);
      crc = crc32(bytes, crc);
    }
    requireThat(count === layer.bytes && digest.digest('hex') === layer.sha256 && crc === fixed.readUInt32LE(14),
      'Signed base range bytes differ from the target layer.');
  } finally { await handle.close(); }
}

async function getImmutableRelease(tag) {
  const url = 'https://api.github.com/repos/' + repository + '/releases/tags/' + tag;
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Ester-Studio-Release-Builder' } });
  requireThat(response.ok, 'Unable to read the immutable release: ' + tag);
  return response.json();
}

async function verifyRemoteBase(ref, layer, target, trust, getRelease, verifiedBases) {
  const seed = seedVersion(ref?.tag);
  const olderRelease = typeof ref?.tag === 'string' && releaseTagPattern.exec(ref.tag);
  const version = seed || olderRelease?.[1];
  requireThat(version && typeof ref.archive === 'string' && path.isAbsolute(ref.archive)
    && compareLayeredVersions(version, target.version) <= (seed ? 0 : -1),
  'An immutable Stable release or same-generation archive tag and local archive are required for ' + layer.id);
  const asset = packageName(ref.tag);
  const key = ref.tag + '\0' + path.resolve(ref.archive);
  if (!verifiedBases.has(key)) verifiedBases.set(key, (async () => {
    const release = await getRelease(ref.tag);
    requireThat(release?.immutable === true && release.tag_name === ref.tag
      && release.draft === false && release.prerelease === Boolean(seed),
      'Archive tag is not an immutable same-repository Stable release: ' + ref.tag);
    const matching = release.assets?.filter(candidate => candidate.name === asset);
    const published = matching?.[0];
    requireThat(matching?.length === 1 && published.state === 'uploaded' && /^sha256:[a-f0-9]{64}$/.test(published.digest)
      && published.browser_download_url === 'https://github.com/' + repository + '/releases/download/' + ref.tag + '/' + asset,
    'The immutable release does not identify the canonical update asset.');
    const expected = { bytes: published.size, sha256: published.digest.slice(7) };
    await inspectFile(ref.archive, expected);
    const signed = await readBaseEnvelope(ref.archive, trust);
    requireThat(signed.version === version && !signed.revision && signed.transport?.schema === schema
      && signed.transport.baseTag === (seed ? ref.tag : undefined)
      && signed.transport.totalBytes === expected.bytes, 'The base archive differs from its signed Stable version.');
    return signed;
  })());
  const base = await verifiedBases.get(key);
  const sourceLayer = base.layers.find(row => row.id === layer.id);
  const location = base.transport.layers[layer.id];
  requireThat(location?.kind === 'range' && Number.isSafeInteger(location.offset) && location.offset >= 30
    && location.length === layer.bytes && location.offset + location.length <= base.transport.totalBytes
    && sourceLayer?.bytes === layer.bytes && sourceLayer.sha256 === layer.sha256
    && JSON.stringify(sourceLayer.files) === JSON.stringify(layer.files),
  'Missing matching signed base ZIP range for ' + layer.id);
  await verifyBaseRange(ref.archive, location, sourceLayer);
  return { kind: 'release', tag: ref.tag, asset, offset: location.offset, length: layer.bytes };
}

function outside(parent, file) {
  const relative = path.relative(parent, file);
  return path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep);
}

async function writeZip(output, envelope, structure, verifyWritten) {
  const parent = path.dirname(output);
  const parentToken = await directoryIdentity(parent);
  const draft = path.join(parent, '.single-update-' + randomUUID() + '.tmp');
  const file = await open(draft, 'wx');
  const owner = await file.stat();
  const sha = createHash('sha256');
  let position = 0;
  const write = async bytes => {
    let consumed = 0;
    while (consumed < bytes.length) {
      const { bytesWritten } = await file.write(bytes, consumed, bytes.length - consumed);
      requireThat(bytesWritten > 0, 'Cannot write single update.');
      consumed += bytesWritten;
    }
    sha.update(bytes);
    position += bytes.length;
  };
  try {
    try {
      for (const entry of structure.entries) {
        requireThat(position === entry.headerOffset, 'STORE local header offset differs.');
        await write(headers(entry));
        if (entry.path) {
          const copied = await inspectFile(entry.path, entry, write);
          requireThat(copied.crc === entry.crc, 'STORE entry CRC differs after copying.');
        } else await write(envelope);
      }
      requireThat(position === structure.centralOffset, 'STORE central offset differs.');
      for (const entry of structure.entries) await write(headers(entry, true));
      await write(endRecord(structure));
      requireThat(position === structure.totalBytes, 'Signed single-package length differs.');
      await file.sync();
    } finally { await file.close(); }
    await checkDirectory(parent, parentToken);
    const selected = await lstat(draft);
    requireThat(selected.dev === owner.dev && selected.ino === owner.ino, 'The staged update changed identity.');
    await verifyWritten(draft);
    requireThat(identity(selected) === identity(await lstat(draft)), 'The verified update changed before publishing.');
    await link(draft, output); // Exclusive publication, leaving an existing output untouched.
    return { bytes: position, sha256: sha.digest('hex') };
  } finally {
    const selected = await lstat(draft).catch(error => { if (error.code === 'ENOENT') return undefined; throw error; });
    if (selected && selected.dev === owner.dev && selected.ino === owner.ino) {
      await checkDirectory(parent, parentToken);
      await unlink(draft);
    }
  }
}

async function assembleSingleUpdate({ manifestPath, assetDirectory = path.dirname(manifestPath), output,
  privateKeyPath, trust, bases = {}, getRelease = getImmutableRelease }, baseTag, installerNotice = false) {
  requireThat([manifestPath, assetDirectory, output, privateKeyPath].every(file => typeof file === 'string' && path.isAbsolute(file)),
    'Use explicit absolute paths for the manifest, layer directory, signing key, and single-package output.');
  const key = path.resolve(privateKeyPath);
  requireThat(outside(path.resolve(assetDirectory), key) && outside(path.dirname(path.resolve(output)), key),
    'The Ed25519 signing key must remain outside the layer and output directories.');
  const manifestBytes = (await readChecked(manifestPath, ENVELOPE_LIMIT)).bytes;
  const manifest = validateLayeredManifest(JSON.parse(utf8.decode(manifestBytes)));
  requireThat(!manifest.transport && !manifest.requiresInstaller && typeof manifest.bootstrapSha256 === 'string'
    && typeof manifest.bridgeSha256 === 'string', 'Choose a plain, complete target manifest with both root SHA-256 identities.');
  if (installerNotice) {
    requireThat(!baseTag && manifest.channel === 'beta' && !Object.keys(bases).length,
      'An installation-required notice uses only the reviewed local Beta target inventory.');
    manifest.requiresInstaller = true;
  }
  requireThat(trust?.channel === (manifest.channel === 'stable' ? 'official' : 'beta'), 'The signing ring must match the target channel.');
  const outputLeaf = path.basename(output);
  const expectedLeaf = packageName(baseTag || 'v' + manifest.version + (manifest.revision ? '-' + manifest.revision : ''));
  requireThat(outputLeaf === expectedLeaf,
    'Single update output must use the canonical release filename.');
  if (baseTag) {
    requireThat(seedVersion(baseTag) === manifest.version && manifest.channel === 'stable'
      && !manifest.revision && !Object.keys(bases).length,
    'The archive seed uses its own matching Stable tag, no revision, and embeds every layer.');
  }
  const privateKey = createPrivateKey((await readChecked(key, 16384)).bytes);
  requireThat(privateKey.asymmetricKeyType === 'ed25519', 'Provide an Ed25519 private key.');
  const baseIds = new Set(manifest.layers.filter(layer => STATIC_UPDATE_LAYERS.includes(layer.id)).map(layer => layer.id));
  requireThat(STATIC_UPDATE_LAYERS.every(id => baseIds.has(id)), 'Target manifest does not enumerate all four base layers.');
  requireThat(Object.keys(bases).every(id => baseIds.has(id)), 'Only supported base layers can use a release reference.');
  const members = [], locators = new Map(), verifiedBases = new Map();
  requireThat(baseTag || manifest.channel !== 'stable' || STATIC_UPDATE_LAYERS.every(id => Object.hasOwn(bases, id)),
    'A public single update requires every base layer and a verified immutable Stable release for each.');
  for (const layer of manifest.layers) {
    if (installerNotice) {
      locators.set(layer.id, { kind: 'installed' });
    } else if (!baseTag && baseIds.has(layer.id)) {
      if (Object.hasOwn(bases, layer.id)) locators.set(layer.id, await verifyRemoteBase(bases[layer.id], layer, manifest, trust, getRelease, verifiedBases));
      else locators.set(layer.id, { kind: 'installed' });
    } else {
      const file = path.join(assetDirectory, layer.asset);
      const checked = await inspectFile(file, layer);
      members.push({ name: layer.asset, id: layer.id, path: file, ...checked });
    }
  }
  const { verified, envelope, top } = signedDescriptor(manifest, privateKey, members, locators, trust, baseTag);
  const result = await writeZip(output, envelope, top, async file => {
    const reader = await openLocalPackage(file, disk);
    const reread = await inspectSinglePackage(reader, bytes => verifyLayeredManifest(bytes, trust, manifest.channel),
      ENVELOPE_LIMIT, undefined, true);
    requireThat(reread?.manifest.manifestSha256 === verified.manifestSha256 && reread.bytes.equals(envelope),
      'The product reader did not reproduce the signed update envelope.');
  });
  return { output, ...result, version: manifest.version, channel: manifest.channel, manifestSha256: verified.manifestSha256,
    ...(installerNotice ? { requiresInstaller: true } : {}),
    envelopeBytes: envelope.length, transport: verified.transport ?? JSON.parse(Buffer.from(JSON.parse(envelope).manifest, 'base64')).transport };
}

export const signSingleUpdate = options => assembleSingleUpdate(options);
export const signInstallerNotice = options => assembleSingleUpdate(options, undefined, true);

export function signBaseSeed(options, baseTag) {
  requireThat(seedVersion(baseTag), 'Choose a canonical update-base-vX.Y.Z tag.');
  return assembleSingleUpdate(options, baseTag);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values } = parseArgs({ options: { manifest: { type: 'string' }, assets: { type: 'string' },
      output: { type: 'string' }, 'private-key': { type: 'string' }, trust: { type: 'string' }, bases: { type: 'string' },
      'base-seed': { type: 'string' }, 'installer-notice': { type: 'boolean' } } });
    const json = async file => JSON.parse(utf8.decode((await readChecked(file, ENVELOPE_LIMIT)).bytes));
    requireThat(values.trust, 'Supply the trusted release public-key ring.');
    const options = { manifestPath: values.manifest, assetDirectory: values.assets, output: values.output,
      privateKeyPath: values['private-key'], trust: await json(values.trust), bases: values.bases ? await json(values.bases) : {} };
    requireThat(!values['base-seed'] || !values['installer-notice'], 'Choose a single signed package purpose.');
    const result = await (values['installer-notice'] ? signInstallerNotice(options)
      : values['base-seed'] ? signBaseSeed(options, values['base-seed']) : signSingleUpdate(options));
    console.log(JSON.stringify(result, null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
