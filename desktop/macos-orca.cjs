'use strict';
const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { pipeline } = require('node:stream/promises');
const { Transform } = require('node:stream');

// This foreground runner uses a fresh directory so ORCA's GBW and auxiliary
// files cannot overwrite a previous job. The full output remains on disk.
async function runOrca(executable, input, parent) {
  if (![executable, input, parent].every(p => typeof p === 'string' && path.isAbsolute(p))) throw Error('需要绝对路径。');
  const program = await fs.realpath(executable);
  if (path.basename(program) !== 'orca' || !(await fs.stat(program)).isFile()) throw Error('请选择 ORCA 安装目录内名为 orca 的主程序。');
  await fs.access(program, constants.X_OK);
  if (path.extname(input).toLowerCase() !== '.inp' || !(await fs.stat(input)).isFile()) throw Error('请选择 .inp 输入文件。');
  const directory = await fs.mkdtemp(path.join(parent, 'Ester-ORCA-'));
  const inputName = path.basename(input);
  await fs.copyFile(input,path.join(directory,inputName),constants.COPYFILE_EXCL);
  const output = path.join(directory, path.parse(inputName).name + '.out');
  const out = await fs.open(output,'wx',0o600);
  let errors;
  try { errors = await fs.open(path.join(directory,'stderr.log'),'wx',0o600); }
  catch (e) { await out.close(); throw e; }
  let child;
  try {
    child=spawn(program,[inputName],{cwd:directory,shell:false,stdio:['ignore','pipe',errors.fd],
      env:{...process.env,PATH:[path.dirname(program),'/opt/homebrew/bin','/usr/local/bin',process.env.PATH||'/usr/bin:/bin'].join(':')}});
    const ended=new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',(code,signal)=>resolve({code,signal}));});
    let tail='';
    const observe=new Transform({transform(bytes,encoding,done){tail=(tail+bytes.toString('utf8')).slice(-32768);done(null,bytes);}});
    const [{code,signal}]=await Promise.all([ended,pipeline(child.stdout,observe,out.createWriteStream())]);
    if (code !== 0 || signal || !/ORCA TERMINATED NORMALLY/.test(tail)) throw Error('ORCA 未正常结束。输出保存在 ' + directory);
    return {directory,output};
  } catch (e) {child?.kill();throw e;}
  finally {await Promise.all([errors.close(),out.close()]);}
}
async function selectAndRun({dialog,shell,window,openResult}) {
  const choose=(options)=>dialog.showOpenDialog(window,options);
  try {
    const bin=await choose({title:'选择本机 ORCA 主程序 orca',properties:['openFile']});
    if(bin.canceled)return;
    const inp=await choose({title:'选择独立的 ORCA 输入文件',properties:['openFile'],filters:[{name:'ORCA input',extensions:['inp']}]});
    if(inp.canceled)return;
    const dest=await choose({title:'选择输出父目录，将创建独立计算目录',properties:['openDirectory','createDirectory']});
    if(dest.canceled)return;
    const result=await runOrca(bin.filePaths[0],inp.filePaths[0],dest.filePaths[0]);
    const action=await dialog.showMessageBox({message:'ORCA 已正常结束',detail:result.directory,buttons:['导入计算结果','在 Finder 中显示','关闭'],cancelId:2});
    if(action.response===0)openResult(result.output);
    if(action.response===1)shell.showItemInFolder(result.output);
  } catch(e){dialog.showErrorBox('本机 ORCA 计算',e.message);}
}
module.exports={runOrca,selectAndRun};
