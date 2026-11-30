'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const assert=require('node:assert/strict');
const {runOrca}=require('../desktop/macos-orca.cjs');
(async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'ester-orca-'));
  try{
    const input=path.join(root,'water.inp');
    await fs.writeFile(input,'! HF STO-3G TightSCF\n* xyz 0 1\nO 0 0 0\nH .97 0 0\nH -.23 .95 0\n*\n');
    const {output}=await runOrca(process.argv[2],input,root);
    const text=await fs.readFile(output,'utf8');
    const value=Number(/FINAL SINGLE POINT ENERGY\s+(-[\d.]+)/.exec(text)?.[1]);
    assert.ok(value < -74 && value > -76);
    console.log('ORCA',/Program Version\s+(\S+)/.exec(text)?.[1],value,'Eh; normal termination.');
  } finally{await fs.rm(root,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
