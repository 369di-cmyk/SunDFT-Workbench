import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {isAbsolute, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {inspectLauncherPE, inspectLauncherVersion, renderLauncherResource} from '../portable/launcher.mjs';
import {readFileChecked} from '../portable/io.mjs';
import {productVersionMetadata} from './contract.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

async function run(tool, argv, output) {
  await new Promise((done, fail) => {
    const child = spawn(tool, argv, {
      cwd: output, windowsHide: true, stdio: 'inherit',
      env: {...process.env, ZIG_GLOBAL_CACHE_DIR: join(output, 'zig-global'), ZIG_LOCAL_CACHE_DIR: join(output, 'zig-local')},
    });
    child.once('error', fail);
    child.once('close', code => code === 0 ? done() : fail(new Error(`Launcher compiler exit code ${code}`)));
  });
}

export async function buildInstalledLauncher({toolchain, output, version}) {
  assert(isAbsolute(toolchain ?? '') && isAbsolute(output ?? ''), 'Explicit absolute toolchain and fresh output directories required');
  const installedVersion = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(-dev[1-9]\d*)?$/.exec(version);
  assert(installedVersion, 'Three-part release or beta DevN version required');
  const metadata = productVersionMetadata({version, displayVersion:version, releaseChannel:installedVersion[1]?'beta':'release'});
  const lock = JSON.parse(await readFile(join(root, 'desktop/packaging/native-toolchain.lock.json'), 'utf8'));
  const inventory = JSON.parse((await readFileChecked(join(toolchain, 'inventory.json'), lock.inventory)).toString('utf8'));
  assert.equal(inventory.root, lock.root);
  const compiler = join(toolchain, lock.compiler);
  const identity = inventory.files.find(file => file.path === lock.compiler);
  assert(identity && /[\\/]zig\.exe$/i.test(compiler), 'Locked Zig compiler required');
  await readFileChecked(compiler, identity);
  await mkdir(output);
  const native = join(root, 'desktop/launcher');
  const icon = join(root, 'scripts/portable/assets/sciyue.ico');
  const template = (await readFile(join(native, 'version.rc'), 'utf8'))
    .replace('Ester Studio portable launcher', 'Ester Studio Launcher')
    .replace('Local OpenBLAS experimental package', 'Ester Studio installed launcher');
  const rc = join(output, 'installed-launcher.rc');
  const resource = join(output, 'installed-launcher.res');
  const binary = join(output, 'installed-launcher.exe');
  const source = join(native, 'installed-launcher.c');
  await writeFile(rc, renderLauncherResource(metadata, template, icon), {flag: 'wx'});
  await run(compiler, ['rc', '/nologo', '/fo', resource, rc], output);
  await run(compiler, ['cc', '-target', 'x86_64-windows-gnu', '-O2', '-Wall', '-Wextra', '-Werror', '-municode',
    '-Wl,--subsystem,windows', '-static', '-finput-charset=UTF-8', source, resource, '-o', binary, '-lshell32', '-luser32'], output);
  const bytes = await readFile(binary);
  const pe = inspectLauncherPE(bytes);
  assert.deepEqual(inspectLauncherVersion(bytes), {fileVersion:metadata.peVersion, productVersion:metadata.peVersion});
  assert(bytes.includes(Buffer.from(metadata.displayVersion+'\0','utf16le')), 'PE display version differs');
  const sources = await Promise.all([
    'desktop/launcher/installed-launcher.c', 'desktop/launcher/version.rc', 'scripts/portable/assets/sciyue.ico',
    'scripts/release/build-installed-launcher.mjs', 'scripts/release/contract.mjs',
    'scripts/portable/launcher.mjs', 'scripts/portable/io.mjs', 'scripts/portable/contract.mjs',
    'scripts/portable-artifact-identity.mjs', 'scripts/portable-package-layout.mjs', 'desktop/portable-layout.cjs',
    'desktop/packaging/native-toolchain.lock.json',
  ].map(async path => {
    const bytes = await readFileChecked(join(root, path));
    return {path, bytes: bytes.length, sha256: sha(bytes)};
  }));
  const receipt = {version, displayVersion:metadata.displayVersion, peVersion:metadata.peVersion, releaseChannel:metadata.releaseChannel,
    sourceSha256: sha(await readFile(source)), compilerSha256: identity.sha256, sources,
    executable: binary, bytes: bytes.length, sha256: sha(bytes), pe};
  await writeFile(join(output, 'installed-launcher.json'), JSON.stringify(receipt, null, 2) + '\n', {flag: 'wx'});
  return receipt;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const {values} = parseArgs({options: {toolchain: {type: 'string'}, output: {type: 'string'}, version: {type: 'string'}}});
  console.log(JSON.stringify(await buildInstalledLauncher(values), null, 2));
}
