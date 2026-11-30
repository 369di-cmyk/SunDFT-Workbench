'use strict';
const { _electron: electron }=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const { promisify }=require('node:util');
const openFile=promisify(require('node:child_process').execFile);
const bundle=path.resolve(process.argv[2]);
(async()=>{
 const dir=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'ester-ui-')));
 const profile=path.join(dir,'Mac Support');
 const file=path.join(dir,'water sample.xyz'),saved=path.join(dir,'water','water.es');
 const water='3\nwater\nO 0 0 0\nH .97 0 0\nH -.23 .95 0\n';
 await fs.writeFile(file,water);
 const errors=[];
 const launch=()=>electron.launch({executablePath:path.join(bundle,'Contents/MacOS/Ester Studio'),args:[],env:{...process.env,ESTER_MACOS_SUPPORT_DIR:profile,ZDOTDIR:dir},timeout:35000});
 let app;
 try {
  app=await launch(); let page=await app.firstWindow();
  page.on('pageerror',e=>errors.push(String(e)));
  const ack=page.getByRole('button',{name:'已阅读，继续'});
  await ack.waitFor(); assert.match(await page.locator('.first-run-license').innerText(),/Zixuan Zhang[\s\S]*SUNDI/);
  await ack.click(); await ack.waitFor({state:'detached'});
  const settings=page.getByRole('dialog',{name:'全局设置'});
  await settings.waitFor({timeout:15000});
  await settings.getByRole('button',{name:'应用计算资源',exact:true}).click();
  const interfaceTab=settings.getByRole('button',{name:'界面',exact:true});await interfaceTab.click();
  const group=settings.getByRole('radiogroup',{name:'界面配色'});await group.waitFor(); assert.equal(await group.getByRole('radio').count(),9);
  const themeNames=[['鸢尾紫','iris'],['琥珀铜','amber'],['峡湾蓝','fjord']];
  for(const [label,key] of themeNames){
    const radio=group.getByRole('radio',{name:label});
    await radio.click();assert.equal(await radio.getAttribute('aria-checked'),'true');
    assert.equal(await page.locator('html').getAttribute('data-interface-theme'),key);
    console.log('theme',key,await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--port-accent').trim()));
  }
  const night=settings.getByRole('radio',{name:/夜间/});
  await night.click();assert.equal(await page.locator('html').getAttribute('data-interface-paradigm'),'dark-studio');
  await settings.getByRole('button',{name:'关闭',exact:true}).last().click();
  const shellOutput=await page.evaluate(async()=>{
    const bridge=window.sciyueDesktop.mcpAgent, id=crypto.randomUUID();
    let result='',timer;
    const exited=new Promise((resolve,reject)=>{
      timer=setTimeout(()=>reject(Error('zsh exit timeout')),12000);
      window.removeTerminalObserver=bridge.onTerminalEvent(event=>{
        if(event.id!==id)return;
        if(event.type==='data')result+=event.data;
        if(event.type==='exit')resolve(event.exitCode);
      });
    });
    try{
      await bridge.terminalStart({id,client:'powershell',cols:80,rows:24});
      await bridge.terminalWrite(id,"print $((31097 + 42017))-$ZSH_VERSION; exit\r");
      const code=await exited;
      return {result,code};
    } finally {clearTimeout(timer);window.removeTerminalObserver();await bridge.terminalStop(id);}
  });
  assert.equal(shellOutput.code,0); assert.match(shellOutput.result,/73114-\d+\.\d+/);
  console.log('zsh PTY returned computed output and exited normally.');
  await openFile('/usr/bin/open',['-a',bundle,'--env','ESTER_MACOS_SUPPORT_DIR='+profile,file]);
  await page.getByText('N=3',{exact:false}).first().waitFor({timeout:20000});
  console.log('XYZ imported',await page.locator('body').innerText().then(t=>t.match(/N=3.{0,30}/)?.[0]));
  const pngFile=path.join(dir,'water-viewport.png');
  await app.evaluate(({session},file)=>{session.defaultSession.on('will-download',(_event,item)=>item.setSavePath(file));},pngFile);
  await app.evaluate(({Menu,BrowserWindow})=>{
    const item=Menu.getApplicationMenu().getMenuItemById('sciyue.file.export-image');
    item.click(item,BrowserWindow.getAllWindows()[0]);
  });
  await page.getByRole('button',{name:'PNG 图片',exact:true}).click({timeout:12000});
  let png;
  for(let i=0;i<80;i++){
    png=await fs.readFile(pngFile).catch(()=>null);
    if(png?.subarray(-8,-4).toString()==='IEND')break;
    await new Promise(r=>setTimeout(r,150));
  }
  assert.ok(png && png.length>1200 && png.subarray(1,4).toString()==='PNG' && png.subarray(-8,-4).toString()==='IEND','Complete viewport PNG');
  console.log('3D water viewport PNG',png.readUInt32BE(16),'×',png.readUInt32BE(20),png.length,'bytes');
  await app.evaluate(({dialog},parent)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[parent]})},dir);
  await app.evaluate(({Menu,BrowserWindow})=>{const item=Menu.getApplicationMenu().getMenuItemById('sciyue.file.save-as');item.click(item,BrowserWindow.getAllWindows()[0]);});
  const save=page.getByRole('dialog',{name:'保存项目'});
  await save.getByRole('textbox').first().fill('water');
  await save.getByRole('button',{name:'选择…'}).click();
  await save.getByRole('button',{name:'保存项目',exact:true}).click();
  let good=false;
  for(let i=0;i<100;i++){ if((await fs.stat(saved).catch(()=>null))?.size>0){good=true;break;}await new Promise(r=>setTimeout(r,100)); }
  if(!good)console.log('save status', (await page.locator('body').innerText()).slice(-1700));
  assert.ok(good,'Project index written');
  try { await page.getByText('项目已保存',{exact:false}).first().waitFor({timeout:5000}); } catch {
    const manifest=JSON.parse(await fs.readFile(saved, 'utf8')); console.log('Saved manifest', manifest.formatVersion, manifest.kind, manifest.generation, Object.keys(manifest)); assert.ok(manifest.generation >= 1);
  }
  await app.close();
  app=await launch(); page=await app.firstWindow(); page.on('pageerror',e=>errors.push(String(e)));
  await page.getByText('高级建模',{exact:true}).first().waitFor();
  assert.equal(await page.locator('html').getAttribute('data-interface-theme'),'fjord');
  assert.equal(await page.getByRole('button',{name:'已阅读，继续'}).count(),0);
  await openFile('/usr/bin/open',['-a',bundle,'--env','ESTER_MACOS_SUPPORT_DIR='+profile,saved]);
  let restored=false;
  for(let i=0;i<80 && !restored;i++){
    for (const window of app.windows()) if(await window.getByText('N=3',{exact:false}).first().isVisible().catch(()=>false)) restored=true;
    if(!restored)await new Promise(r=>setTimeout(r,200));
  }
  if(!restored)for(const w of app.windows())console.log('Reopen state',(await w.locator('body').innerText()).split('\n').filter(t=>/项目|失败|错误|write|read|恢复|未知|锁定|N=/.test(t)).slice(-20));
  assert.ok(restored, 'Saved water restored');
  console.log('Saved project reopened, themes persisted.'); assert.deepEqual(errors,[]);
 } finally {
  if(app)await app.evaluate(({app})=>app.exit(0)).catch(()=>{});
  await fs.rm(dir,{recursive:true,force:true}).catch(()=>{});
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
