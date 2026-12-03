import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open, readdir, realpath, lstat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import portableStorage from '../../desktop/portable-storage.cjs';
import updatePackage from '../../desktop/update-package.cjs';
import portableLayout from '../../desktop/portable-layout.cjs';

const { readChecked, identity, directoryIdentity, checkDirectory } = portableStorage;
const { validateManifest, readInstalledManifest, SCHEMA, MANIFEST, SIGNATURE } = updatePackage;
const { resolvePortableLayout } = portableLayout;
const TRUST = 'runtime/resources/app/desktop/update-package-trust.json';

async function inventory(root, directory, rows) {
  const token = await directoryIdentity(directory);
  for (const name of (await readdir(directory)).sort()) {
    const absolute = path.join(directory, name);
    const selected = await lstat(absolute);
    if (selected.isDirectory() && !selected.isSymbolicLink()) {
      await inventory(root, absolute, rows);
    } else {
      if (!selected.isFile() || selected.isSymbolicLink() || selected.nlink !== 1) {
        throw new Error('Only ordinary unlinked program files may be signed.');
      }
      const hash = createHash('sha256');
      const file = await open(absolute, 'r');
      try {
        if (identity(await file.stat()) !== identity(selected)) throw new Error('Program file changed before signing.');
        for await (const chunk of createReadStream(absolute, { fd: file.fd, autoClose: false })) hash.update(chunk);
        if (identity(await file.stat()) !== identity(selected) || identity(await lstat(absolute)) !== identity(selected)) {
          throw new Error('Program file changed during signing.');
        }
      } finally {
        await file.close();
      }
      rows.push({ path: path.relative(root, absolute).split(path.sep).join('/'), bytes: selected.size, sha256: hash.digest('hex') });
    }
  }
  await checkDirectory(directory, token);
}

async function writeExclusive(target, bytes, published) {
  const handle = await open(target, 'wx');
  try {
    const stat = await handle.stat();
    published.push({ target, fileId: [stat.dev, stat.ino].join(':') });
    await handle.writeFile(bytes);
    await handle.sync();
  } finally {
    await handle.close();
  }
}

export async function signUpdatePackage({ directory, version, revision = '', channel, privateKeyPath }) {
  if (!directory || !privateKeyPath) throw new Error('Provide the program directory and an external Ed25519 private key file.');
  const root = path.resolve(directory);
  const rootToken = await directoryIdentity(root);
  const keyPath = await realpath(privateKeyPath);
  const displacement = path.relative(root, keyPath);
  if (!path.isAbsolute(displacement) && !displacement.split(path.sep).includes('..')) {
    throw new Error('The signing key must be outside the program directory.');
  }
  const key = createPrivateKey((await readChecked(keyPath, 16384)).bytes);
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('Provide an Ed25519 private key.');
  const trust = JSON.parse((await readChecked(path.join(root, TRUST), 16384)).bytes.toString('utf8'));
  const candidatePublicKey = createPublicKey(key).export({ type: 'spki', format: 'der' });
  if (trust.channel !== channel
      || !candidatePublicKey.equals(createPublicKey(trust.publicKeyPem).export({ type: 'spki', format: 'der' }))) {
    throw new Error('The distributable trust configuration does not match this signer and channel.');
  }
  resolvePortableLayout({ executable: path.join(root, 'runtime', 'Ester-Studio-host.exe'), version });
  const files = [];
  await inventory(root, root, files);
  const manifest = validateManifest({ schema: SCHEMA, channel, platform: 'win32-x64', version, revision, files });
  const manifestBytes = Buffer.from(JSON.stringify(manifest) + '\n', 'utf8');
  const signature = sign(null, manifestBytes, key).toString('base64');
  const published = [];
  try {
    await checkDirectory(root, rootToken);
    await writeExclusive(path.join(root, MANIFEST), manifestBytes, published);
    await writeExclusive(path.join(root, SIGNATURE), signature, published);
    const checked = await readInstalledManifest({ installRoot: root, trust });
    return { version, revision, channel, files: checked.files.length, manifestSha256: checked.manifestSha256 };
  } catch (error) {
    for (const { target, fileId } of published) {
      const stat = await lstat(target);
      await checkDirectory(root, rootToken);
      if (stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1 && [stat.dev, stat.ino].join(':') === fileId) {
        await unlink(target);
      }
    }
    throw error;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: {
    directory: { type: 'string' }, version: { type: 'string' }, revision: { type: 'string' },
    channel: { type: 'string' }, 'private-key-path': { type: 'string' },
  } });
  const receipt = await signUpdatePackage({ directory: values.directory, version: values.version,
    revision: values.revision, channel: values.channel, privateKeyPath: values['private-key-path'] });
  console.log(JSON.stringify(receipt));
}
