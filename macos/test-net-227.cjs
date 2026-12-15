'use strict';
// Requires the Apple Silicon science environment and the optional PET-MAD 1.6 S weights.
const path = require('node:path');
const cp = require('node:child_process');
const { once } = require('node:events');
const app = path.resolve(process.argv[2], 'Contents/Resources/app');
const managedRoot = path.resolve(process.argv[3]);
const cacheRoot = path.resolve(process.argv[4] || path.join(managedRoot, '..', 'net-models'));
const {createNetRuntime} = require(path.join(app, 'desktop/net-runtime.cjs'));
const mac = require(path.join(app, 'desktop/macos-runtime.cjs'));
const python = mac.chemistry(app).executable;
const verify = `
import json, sys, tempfile, pathlib
import numpy as np
sys.path.insert(0, sys.argv[1])
from pes_core import make_context
from pes_cell_driver import run
request, descriptor = json.load(sys.stdin)
with tempfile.TemporaryDirectory() as folder:
    ctx = make_context(request, dict(net=descriptor), pathlib.Path(folder).resolve())
    try:
        if 'cellOpt' in request:
            result = run(request, ctx)
            frames = result['frames']
            assert len(frames) > 1
            for frame in frames:
                np.testing.assert_allclose(frame['cell']['vectors'][2], [0, 0, 20], rtol=0, atol=1e-9)
                assert np.isfinite([frame['smaxGpa'], frame['fmaxEvAng'], frame['enthalpyEv']]).all()
            print('2D carbon', result['status'], len(frames), 'frames', frames[-1]['latticeParams'], frames[-1]['smaxGpa'], 'GPa')
            assert result['status'] == 'completed'
        else:
            result = ctx.evaluate(ctx.initial)
            correction = result['netDispersion']
            assert correction['device'] == 'cpu' and correction['library'] == 'simple-dftd3'
            assert correction['libraryVersion'] == '1.7.0'
            assert correction['method'] == request['dispersion'].get('method', 'pbe-d3-bj')
            assert np.isfinite(result['gradientHartreePerBohr']).all()
            assert abs(result['energyHartree'] - correction['modelEnergyHartree'] - correction['dispersionEnergyHartree']) < 1e-9
            assert correction['dispersionEnergyHartree'] < 0
            print(request['method'], correction['method'], result['energyHartree'], 'Eh, D3', correction['dispersionEnergyHartree'])
    finally:
        ctx.close()
`;
async function check(method) {
  const engine = createNetRuntime({root: path.resolve(app, '../net'), managedRoot, cacheRoot, python,
    chemistryRoot: mac.scienceDirectory(), spawn: cp.spawn, report: (key, msg) => console.error(key, String(msg).slice(-240))});
  const cell = {vectors: [[10,0,0],[0,10,0],[0,0,10]], pbc: [true,true,true]};
  const atoms = [['O',0,0,0], ['H',.97,0,0], ['H',-.23,.95,0]]
    .map(([element,x,y,z], i) => ({id:'atom'+i, element,x,y,z}));
  const req = {method, operation:'opt', structure:{atoms,cell,bonds:[]}, charge:0, uhf:0,
    multiplicity:1, threads:1, constraints:{frozenAtomIds:[]}, parameters:{device:'cpu',maxSteps:30},
    dispersion:{pairCutoffAngstrom:20, coordinationCutoffAngstrom:20},
    runIdentity:{taskId:'net-227',runId:'d3'}};
  if (method.startsWith('pet-')) req.dispersion.method = 'r2scan-d3-bj';
  async function evaluate() {
    const descriptor = await engine.resolve(req);
    const child = cp.spawn(python, ['-I', '-B', '-c', verify, path.join(app, 'desktop/chemistry')],
      {stdio:['pipe','inherit','inherit']});
    const done = once(child, 'close');
    child.stdin.end(JSON.stringify([req, descriptor]));
    const [code] = await done;
    if (code !== 0) throw Error(method + ' evaluator exited with ' + code);
  }
  try {
    await evaluate();
    if (method === 'pet-mad-1.6-s') {
      const a = 2.50;
      req.structure = {bonds:[], atoms:[
        {id:'C1',element:'C',x:0,y:0,z:10},
        {id:'C2',element:'C',x:a/2,y:a*Math.sqrt(3)/6,z:10}],
        cell:{vectors:[[a,0,0],[-a/2,a*Math.sqrt(3)/2,0],[0,0,20]],pbc:[true,true,false]}};
      req.cellOpt = {enabled:true, optimizer:'relay', preset:'slab_inplane', vacuumAxis:'c', targetPressureGpa:0};
      req.runIdentity.runId = 'stress';
      await evaluate();
    }
    console.log('PASS', method);
  } finally {await engine.close();}
}
(async () => {
  const methods = process.argv.slice(5);
  for (const method of methods.length ? methods : ['pet-mad-1.6-s']) await check(method);
})().catch(err => {console.error(err); process.exitCode = 1;});

