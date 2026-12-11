import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { open, lstat } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import portableStorage from '../../desktop/portable-storage.cjs';
import layered from '../../desktop/update-layered-package.cjs';

const { readChecked, directoryIdentity, identity, atomicWrite } = portableStorage;
const { ENVELOPE_LIMIT, validateLayeredManifest, verifyLayeredManifest } = layered;

export async function signLayeredUpdate({ manifestPath, privateKeyPath, output, assetDirectory = path.dirname(manifestPath) }) {
  const manifestFile = path.resolve(manifestPath);
  const keyFile = path.resolve(privateKeyPath);
  const envelopeFile = path.resolve(output);
  const assetRoot = path.resolve(assetDirectory);
  // Keep signing keys outside the feed/output being assembled.
  for (const root of [assetRoot, path.dirname(envelopeFile)]) {
    const relative = path.relative(root, keyFile);
    if (!path.isAbsolute(relative) && relative.split(path.sep)[0] !== '..') {
      throw Error('The Ed25519 key must be outside the feed and output directories.');
    }
  }
  const manifestBytes = (await readChecked(manifestFile, ENVELOPE_LIMIT)).bytes;
  const manifest = validateLayeredManifest(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(manifestBytes)));
  await directoryIdentity(assetRoot);
  for (const layer of manifest.layers ?? []) {
    const archive = path.join(assetRoot, layer.asset);
    const selected = await lstat(archive);
    if (!selected.isFile() || selected.isSymbolicLink() || selected.size !== layer.bytes) {
      throw Error('Update asset has the wrong size or type: ' + layer.asset);
    }
    const handle = await open(archive, 'r');
    try {
      const hash = createHash('sha256');
      for await (const chunk of handle.createReadStream({ autoClose: false })) hash.update(chunk);
      if (hash.digest('hex') !== layer.sha256 || identity(await handle.stat()) !== identity(selected)
        || identity(await lstat(archive)) !== identity(selected)) throw Error('Update asset SHA-256 mismatch: ' + layer.asset);
    } finally { await handle.close(); }
  }
  const key = createPrivateKey((await readChecked(keyFile, 16384)).bytes);
  if (key.asymmetricKeyType !== 'ed25519') throw Error('Provide an Ed25519 private key.');
  const publicKeyPem = createPublicKey(key).export({ type: 'spki', format: 'pem' });
  const envelope = Buffer.from(JSON.stringify({
    manifest: manifestBytes.toString('base64'),
    signature: sign(null, manifestBytes, key).toString('base64'),
  }) + '\n');
  const verified = verifyLayeredManifest(envelope, { publicKeyPem }, manifest.channel);
  await atomicWrite(envelopeFile, envelope, null, await directoryIdentity(path.dirname(envelopeFile)), undefined, ENVELOPE_LIMIT);
  return { output: envelopeFile, channel: manifest.channel, version: manifest.version, revision: manifest.revision,
    manifestSha256: verified.manifestSha256, layers: (manifest.layers ?? []).map(({ id, asset, bytes, sha256 }) => ({ id, asset, bytes, sha256 })) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values } = parseArgs({ options: { manifest: { type: 'string' }, 'private-key': { type: 'string' },
      output: { type: 'string' }, assets: { type: 'string' } } });
    if (!values.manifest || !values['private-key'] || !values.output) {
      throw Error('Expected --manifest, --private-key and --output. Use --assets for a separate asset directory.');
    }
    console.log(JSON.stringify(await signLayeredUpdate({ manifestPath: values.manifest,
      privateKeyPath: values['private-key'], output: values.output, assetDirectory: values.assets })));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
