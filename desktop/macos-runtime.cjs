'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const contract = require('./xtb-runtime-contract.cjs');

const toolsRoot = path.join(__dirname, '..', 'macos');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const lockDigest = hash(fs.readFileSync(path.join(toolsRoot, 'science-osx-arm64.lock')));
function supportDirectory() {
  const base = process.env.ESTER_MACOS_SUPPORT_DIR || path.join(os.homedir(), 'Library', 'Application Support', 'Ester Studio Design Preview');
  if (!path.isAbsolute(base)) throw new Error('Mac 应用数据目录需要绝对路径。');
  return path.normalize(base);
}
function scienceDirectory() {
  const folder = 'science-' + lockDigest.slice(0, 12);
  const privateRoot = path.join(supportDirectory(), folder);
  if (process.env.ESTER_MACOS_SUPPORT_DIR || fs.existsSync(privateRoot)) return privateRoot;
  return path.join(os.homedir(), 'Library', 'Application Support', 'Ester Studio macOS', folder);
}
function science() {
  const root = scienceDirectory();
  let manifest, receipt;
  try {
    receipt = JSON.parse(fs.readFileSync(path.join(root, '.ester-ready.json'), 'utf8'));
    const bytes = fs.readFileSync(path.join(root, 'runtime.json'));
    if (receipt.lock !== lockDigest || receipt.runtime !== hash(bytes)) throw Error('科学计算环境凭据不匹配');
    manifest = JSON.parse(bytes);
    if (manifest.platform !== 'darwin-arm64' || manifest.version !== '6.8.0') throw Error('科学计算环境版本不匹配');
  } catch (error) {
    throw new Error('请在应用菜单选择「安装或检查科学计算环境…」。' + error.message);
  }
  return { root, manifest, receipt };
}
function chemistry(appPath, workerName = 'engine.py') {
  const { root } = science();
  const cwd = path.join(appPath, 'desktop', 'chemistry');
  const executable = path.join(root, 'bin', 'python3.12');
  fs.accessSync(executable, fs.constants.X_OK);
  return { executable, args: ['-E', '-s', '-B', path.join(cwd, workerName)], cwd, bundled: false };
}
function resident() {
  const { root, receipt } = science();
  return { libxtbRoot: root, libxtbManifestSha256: receipt.runtime };
}
function tblite() {
  const { root, manifest } = science();
  const entry = manifest.files.find(row => row.path === 'lib/libtblite.0.dylib');
  return { library: contract.reference(root, entry), sha256: entry.sha256, version: manifest.tbliteVersion };
}
function xtb() {
  const { root, manifest, receipt } = science();
  for (const entry of manifest.files) contract.reference(root, entry);
  const parameters = manifest.files.filter(row => row.path.startsWith('share/xtb/'));
  const payload = { version: manifest.version, buildId: manifest.identity.buildId,
    runtimeMemberDigest: hash(contract.canonical(manifest.files)), parameterDigest: hash(contract.canonical(parameters)),
    packageLockSha256: lockDigest, runtimeManifestSha256: receipt.runtime };
  const engineIdentity = contract.assertEngineIdentity({ schema: 'sciyue-xtb-engine-identity/v1', engine: 'xtb',
    kind: 'macos-conda-forge', ...payload, sha256: hash(contract.canonical(payload)) });
  return { root, directory: path.join(root, 'bin'), executable: path.join(root, 'bin', 'xtb'),
    dataDirectory: path.join(root, 'share', 'xtb'), version: manifest.version, engineIdentity };
}
let installing = false;
async function install(dialog) {
  if (installing) {
    await dialog.showMessageBox({ message: '科学计算环境正在安装，完成后会显示结果。' });
    return;
  }
  installing = true;
  try {
    const answer = await dialog.showMessageBox({ message: '安装或检查科学计算环境？',
      detail: '首次安装会从 conda-forge 下载锁定的 Python、RDKit、ASE、xTB 等组件，保存到当前用户的应用支持目录。安装期间可继续使用建模界面。',
      buttons: ['继续', '取消'], cancelId: 1, defaultId: 0 });
    if (answer.response !== 0) return;
    await new Promise((resolve, reject) => {
      const child = spawn('/bin/bash', [path.join(toolsRoot, 'install-science.command')], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ESTER_MACOS_SUPPORT_DIR: path.dirname(scienceDirectory()) } });
      let tail = '';
      for (const stream of [child.stdout, child.stderr]) stream.on('data', b => { tail = (tail + b.toString()).slice(-2400); });
      child.once('error', reject);
      child.once('close', code => code === 0 ? resolve() : reject(new Error(tail)));
    });
    await dialog.showMessageBox({ message: '科学计算环境已就绪。', detail: '重新打开应用可刷新已打开窗口的计算能力。' });
  } catch (error) { dialog.showErrorBox('科学计算环境安装失败', error.message); }
  finally { installing = false; }
}
module.exports = { supportDirectory, scienceDirectory, chemistry, resident, tblite, xtb, install };
