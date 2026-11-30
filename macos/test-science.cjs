'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { createRequire } = require('node:module');
const os = require('node:os');
const root = path.resolve(process.argv[2] || path.join(__dirname,'..'));
const product = createRequire(path.join(root, 'package.json'));
const { chemistryRuntime } = product('./desktop/runtime.cjs');
const { xtbRuntime } = product('./desktop/xtb-runtime.cjs');
const { createXtbHost } = product('./desktop/xtb-host.cjs');
const { checkNativeRuntime } = product('./desktop/native-runtime-diagnostics.cjs');
const { createStorageOwnerIdentity, ownerState } = product('./desktop/storage-owner-identity.cjs');
const shape = { id:'water',name:'H2O',format:'xyz',dimension:3,charge:0,multiplicity:1,notes:[],
  atoms:[{id:'o',element:'O',x:0,y:0,z:0},{id:'ha',element:'H',x:.97,y:0,z:0},{id:'hb',element:'H',x:-.23,y:.95,z:0}],
  bonds:[{a:0,b:1,order:1},{a:0,b:2,order:1}] };
const stamp = {documentId:'water',revision:0,graphFingerprint:'water',coordinatesFingerprint:'water',constraintsFingerprint:'none'};
(async()=>{
 const tmp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'ester-mac-test-')));
 const location = {packaged:true,appPath:root,resourcesPath:path.dirname(root)};
 const backend = await checkNativeRuntime({runtime:chemistryRuntime(location),spawn});
 assert.equal(backend.passed,true,JSON.stringify(backend));
 console.log('RDKit conversion',backend.engineVersion);
 const identity = createStorageOwnerIdentity(), self = await identity.current();
 assert.ok(self?.creationFileTime);
 assert.equal(ownerState({pid:process.pid,ownerIdentity:self},await identity.snapshot([process.pid])),'alive');
 console.log('Darwin writer identity verified');
 try {
  for (const [method,calc] of [['gfn0','optimize'],['gfn1','optimize'],['gfn2','optimize'],['gfnff','optimize'],['gfn2','singlepoint']]) {
   let finish; const ended = new Promise(r=>{finish=r});
   const host = createXtbHost({spawn,jobRoot:tmp,resolveRuntime:opts=>xtbRuntime({...location,...opts}),sendToWindow(_owner,e){if(['completed','error','stopped'].includes(e.event))finish(e)}});
   try {
    await host.start(1,{stamp,structure:shape,method,calculation:calc,charge:0,...(method==='gfnff'?{}:{uhf:0}),threads:1,maxWallTimeSeconds:45},randomUUID());
    const event = await ended;
    assert.equal(event.event,'completed',JSON.stringify(event.error));
    assert.equal(event.metadata.converged,true);
    assert.equal(event.metadata.engineIdentity.kind,'macos-conda-forge');
    assert.ok(Number.isFinite(event.metadata.energyHartree));
    console.log(method,calc,event.metadata.energyHartree,'Eh',event.metadata.iterations ?? event.metadata.sccIterations);
   } finally { host.dispose(); await host.settle(); }
  }
 } finally { await fs.rm(tmp,{recursive:true,force:true}); }
})().catch(e=>{console.error(e);process.exitCode=1;});
