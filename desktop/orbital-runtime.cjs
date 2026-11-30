'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { assert, plain, string } = require('./security.cjs');
const { configurationError, programPathError, writeConfiguration } = require('./backend-configuration.cjs');

function diagnostic(error, type, target) {
  return [`阶段：${type}`, target && `路径长度：${target.length}`, error.code && `系统码：${error.code}`, error.message].filter(Boolean).join('\n');
}

async function directoryIdentity(directory, io = fs) {
  assert(string(directory,4096) && path.isAbsolute(directory) && !/^[/\\]{2}/.test(directory), 'Select an absolute local directory');
  const stat = await io.lstat(directory, { bigint: true });
  const real = await io.realpath(directory);
  const normalize = value => process.platform === 'win32' ? path.resolve(value).toLowerCase() : path.resolve(value);
  assert(stat.isDirectory() && !stat.isSymbolicLink() && normalize(real) === normalize(directory), 'Select a regular directory without linked ancestors');
  return { path: real, device: String(stat.dev), file: String(stat.ino) };
}

function sameDirectory(a, b) {
  return a.path === b.path && a.device === b.device && a.file === b.file;
}

function requireBackend(info, domain) {
  if (info.configured && string(info.path,4096) && !info.workDirectoryError) return info;
  const suffix = info.workDirectoryError ? 'WORK_DIRECTORY_UNAVAILABLE' :
    info.status === 'configuration-invalid' ? 'BACKEND_CONFIGURATION_INVALID' :
    info.status === 'program-unavailable' ? 'BACKEND_PROGRAM_UNAVAILABLE' : 'BACKEND_MISSING';
  throw new Error(`${domain}_${suffix}: ${info.workDirectoryError ?? info.details ?? info.message ?? '请选择本机 Multiwfn'}`);
}

function backendKey(info) {
  return JSON.stringify([info.path, info.programIdentity, info.workDirectoryIdentity]);
}

function requireSameBackend(info, opened, domain) {
  requireBackend(info, domain);
  assert(backendKey(info) === backendKey(opened), `${domain}_BACKEND_CHANGED: Multiwfn 程序或临时目录已变化，请重新打开此分析来源；已有结果保留。`);
}

async function createRunDirectory(backend, jobRoot, prefix, io = fs) {
  const expected = backend?.workDirectoryIdentity;
  try {
    if (!expected) {
      await io.mkdir(jobRoot,{recursive:true});
      return { root:jobRoot, directory:await io.mkdtemp(path.join(jobRoot,prefix)) };
    }
    assert(sameDirectory(await directoryIdentity(expected.path,io),expected), 'Selected work directory identity changed');
    const space = await io.statfs(expected.path,{bigint:true});
    assert(space.bavail > 0n && space.bsize > 0n, 'The selected work directory has no available capacity');
    const directory = await io.mkdtemp(path.join(expected.path,backend.workPrefix + prefix));
    const identity=await directoryIdentity(directory,io);
    assert(sameDirectory(await directoryIdentity(expected.path,io),expected),'Selected work directory identity changed');
    return { root:expected.path, directory, identity };
  } catch(error) {
    const code=error.code==='ENAMETOOLONG'?'MULTIWFN_WORK_PATH_LONG':'MULTIWFN_WORK_DIRECTORY_UNAVAILABLE';
    throw new Error(code+': '+diagnostic(error,'临时运行目录',expected?.path??jobRoot),{cause:error});
  }
}

async function verifyRunDirectory(run, io=fs) {
  if(!run?.identity)return;
  try {
    assert(sameDirectory(await directoryIdentity(run.directory,io),run.identity),'Owned run directory identity changed');
  } catch(error) {
    throw new Error('MULTIWFN_WORK_DIRECTORY_UNAVAILABLE: '+diagnostic(error,'核对临时运行目录',run.directory),{cause:error});
  }
}

function createOrbitalBackendStore(root) {
  const location = path.join(root, 'orbital-backend.json');
  const workPrefix = 'es-' + createHash('sha256').update(path.resolve(root)).digest('hex').slice(0,8) + '-';
  async function checked(executable) {
    assert(string(executable,4096) && path.isAbsolute(executable) && !/^[/\\]{2}/.test(executable), 'Select a local Multiwfn executable');
    try {
      let stat = await fs.lstat(executable, { bigint: true });
      if (stat.isDirectory() && !stat.isSymbolicLink()) {
        executable = path.join(executable, process.platform === 'win32' ? 'Multiwfn.exe' : 'Multiwfn');
        stat = await fs.lstat(executable, { bigint: true });
      }
      assert(/^Multiwfn(?:\.exe)?$/i.test(path.basename(executable)), 'Select a local Multiwfn executable');
      assert(stat.isFile() && !stat.isSymbolicLink(), 'Multiwfn executable must be a regular file');
      return { path: await fs.realpath(executable), programIdentity: [stat.dev, stat.ino, stat.size, stat.mtimeNs].map(String) };
    } catch (error) { throw await programPathError('MULTIWFN', 'Multiwfn', executable, error); }
  }
  async function read() {
    let stat;
    try { stat = await fs.lstat(location); }
    catch(error) { if (error.code === 'ENOENT') return {schema:1}; throw error; }
    assert(stat.isFile() && !stat.isSymbolicLink() && stat.size <= 16384, 'Invalid orbital backend configuration');
    const value=JSON.parse(await fs.readFile(location,'utf8'));
    assert(plain(value) && value.schema===1 &&
      (value.path===undefined || string(value.path,4096)) &&
      (value.workDirectory===undefined || plain(value.workDirectory) && string(value.workDirectory.path,4096) &&
        typeof value.workDirectory.device==='string' && typeof value.workDirectory.file==='string'), 'Invalid orbital backend configuration');
    return value;
  }
  async function info() {
    let value;
    try { value = await read(); }
    catch(error) { return { configured:false, status:'configuration-invalid', details:diagnostic(error,'读取配置',location) }; }
    const result = { configured:false, status:'unconfigured', workPrefix };
    if (value.path) {
      try { Object.assign(result,await checked(value.path),{ configured:true, status:'ready' }); }
      catch(error) { Object.assign(result,{ path:value.path,status:'program-unavailable',details:diagnostic(error,'定位程序',value.path) }); }
    }
    if (value.workDirectory) {
      result.workDirectory = value.workDirectory.path;
      try {
        const identity=await directoryIdentity(result.workDirectory);
        assert(sameDirectory(identity,value.workDirectory),'Selected work directory identity changed');
        result.workDirectoryIdentity=identity;
      } catch(error) {
        result.workDirectoryError=diagnostic(error,'定位临时运行目录',result.workDirectory);
        if(result.configured){result.status='work-directory-unavailable';result.details=result.workDirectoryError;}
      }
    }
    if(!result.configured)result.message='请选择本机 Multiwfn 程序或所在文件夹，用于轨道与数值分析。';
    return result;
  }
  let writing = Promise.resolve();
  function update(fields) {
    const task = writing.then(async () => {
      const value = await read().catch(error => {
        throw configurationError('MULTIWFN_CONFIGURATION_READ_FAILED', '无法读取已有 Multiwfn 配置，已保留原文件。', location, error);
      });
      try { await writeConfiguration(location, { ...value, ...fields }); }
      catch (error) {
        throw configurationError('MULTIWFN_CONFIGURATION_WRITE_FAILED', '无法保存 Multiwfn 配置，已保留原文件。', location, error);
      }
      return info();
    });
    writing = task.catch(() => {});
    return task;
  }
  async function select(executable) {
    const selected=await checked(executable);
    return update({path:selected.path});
  }
  async function selectWorkDirectory(directory) {
    if (directory === null) return update({workDirectory:undefined});
    let identity;
    try {
      identity = await directoryIdentity(directory);
      const probe = await createRunDirectory({ workDirectoryIdentity: identity, workPrefix }, root, 'probe-');
      await verifyRunDirectory(probe);
      await fs.rmdir(probe.directory);
    } catch (error) {
      throw configurationError('MULTIWFN_WORK_DIRECTORY_UNAVAILABLE', '无法使用所选 Multiwfn 临时运行目录。', directory, error);
    }
    return update({workDirectory:identity});
  }
  return { info, select, selectWorkDirectory };
}
module.exports={createOrbitalBackendStore,requireBackend,backendKey,requireSameBackend,createRunDirectory,verifyRunDirectory};
