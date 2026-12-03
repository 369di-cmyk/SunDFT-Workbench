'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { developmentNative } = require('./current-runtime.cjs');
const { pythonEnvironment, resolvePesRuntime } = require('./pes-runtime.cjs');
function chemistryRuntime({ packaged, resourcesPath, appPath, environment = process.env }) {
  if (process.platform === 'darwin') return require('./macos-runtime.cjs').chemistry(appPath);
  if (packaged) {
    const executable = path.join(resourcesPath, 'chemistry', process.platform === 'win32' ? 'engine.exe' : 'engine');
    if (!fs.existsSync(executable)) throw new Error('BUNDLED_RUNTIME_MISSING: 此安装包未包含原生化学引擎，不能运行。请使用完整 portable 包。');
    return { executable, args: [], cwd: path.dirname(executable), bundled: true };
  }
  const engine = path.join(appPath, 'desktop', 'chemistry', 'engine.py');
  if (!fs.existsSync(engine)) throw new Error('DEV_ENGINE_MISSING: desktop/chemistry/engine.py 不存在。');
  if (environment.SCIYUE_PYTHON) {
    const executable = environment.SCIYUE_PYTHON;
    if (!path.isAbsolute(executable) || !fs.existsSync(executable) || !fs.statSync(executable).isFile()) throw new Error('DEV_RUNTIME_MISSING: 显式选择的 SCIYUE_PYTHON 不存在。');
    return { executable, args: ['-B', engine], cwd: path.dirname(engine), bundled: false, provenance: { source: 'explicit-user-override', locked: false } };
  }
  try {
    const selected = developmentNative(appPath), bootstrap = path.join(appPath, 'scripts/native/dev-runtime.py');
    if (!fs.statSync(bootstrap).isFile()) throw new Error('Fixed development bootstrap missing');
    return { ...selected, args: ['-I', '-B', bootstrap], cwd: path.dirname(engine), bundled: false };
  } catch (error) { throw new Error('DEV_RUNTIME_MISSING: 当前项目锁定的 Python/科学依赖未准备或身份已变化；不回退系统环境。' + error.message); }
}
function surfaceRuntime(location, bundledSource) {
  if (process.platform === 'darwin') return require('./macos-runtime.cjs').chemistry(location.appPath, 'surface_worker.py');
  if (!location.packaged || !bundledSource) {
    const runtime = chemistryRuntime(location);
    return { ...runtime, args: [...runtime.args, '--surface'] };
  }
  const { executable, args, cwd } = resolvePesRuntime(location);
  const entry = path.join(location.appPath, 'desktop', 'chemistry', 'portable_surface.py');
  if (!fs.lstatSync(entry).isFile() || path.relative(entry, fs.realpathSync.native(entry)) !== '') {
    throw new Error('BUNDLED_RUNTIME_MISSING: 便携包的格点分析入口不可用。');
  }
  return { executable, args: ['-I', '-B', entry, args[2]], cwd, env: pythonEnvironment(executable) };
}
module.exports = { chemistryRuntime, surfaceRuntime };
