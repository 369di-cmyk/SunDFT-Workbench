// Verify the normal desktop shortcut as well as the Playwright-driven host.
const {spawn, execFileSync}=require('node:child_process');
const path=require('node:path');
const assert=require('node:assert/strict');
const launcher=path.resolve(process.argv[2]), host=path.join(path.dirname(launcher),'runtime','Ester-Studio-host.exe');
const child=spawn(launcher,[],{cwd:path.dirname(launcher),stdio:'ignore'});
const query="$p=Get-Process 'Ester-Studio-host' -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $env:ESTER_TEST_HOST -and $_.MainWindowHandle -ne 0 }; if($p){ $p | ForEach-Object { $_.Id }; exit 0 }; exit 1";
(async()=>{
  try {
    for(let i=0;i<50;i++){
      try {
        const hwndPid=execFileSync('powershell.exe',['-NoProfile','-Command',query],{env:{...process.env,ESTER_TEST_HOST:host},stdio:['ignore','pipe','ignore']}).toString().trim();
        assert.match(hwndPid,/^\d+$/);console.log('Official desktop launcher opened the integrated Ester Studio window');return;
      } catch { await new Promise(r=>setTimeout(r,350)); }
    }
    throw Error('No visible Ester Studio window from portable launcher');
  } finally {
    if(child.pid)try{execFileSync('taskkill',['/PID',String(child.pid),'/T','/F'],{stdio:'ignore'});}catch{}
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
