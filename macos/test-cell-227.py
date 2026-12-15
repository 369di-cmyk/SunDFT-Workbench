"""Test the packaged macOS variable-cell solver on a cubic diamond-Si cell."""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

root = Path(sys.argv[1]).resolve() / 'Contents/Resources/app'
sys.path.insert(0, str(root / 'desktop/chemistry'))
from pes_core import make_context
from pes_cell_driver import run

edge = 5.55
lattice = np.eye(3) * edge
sites = np.array([[0, 0, 0], [0, .5, .5], [.5, 0, .5], [.5, .5, 0]])
xyz = np.vstack([sites, sites + .25]) * edge
atoms = [dict(id=f'si{i}', element='Si', x=x, y=y, z=z) for i, (x, y, z) in enumerate(xyz)]
cell = dict(vectors=lattice.tolist(), pbc=[True] * 3)
req = dict(method='gfn2', operation='opt', charge=0, uhf=0, threads=1,
           structure=dict(atoms=atoms, cell=cell, bonds=[]), constraints=dict(frozenAtomIds=[]),
           parameters=dict(maxSteps=50), runIdentity=dict(taskId='si', runId='cell'))
resolver = """const appPath=process.argv[1], request=JSON.parse(require('fs').readFileSync(0,'utf8'));
const r=require(appPath+'/desktop/pes-runtime.cjs').resolvePesRuntime({appPath,request});
process.stdout.write(JSON.stringify(r));"""
for mode in ['full', 'lengths_only', 'slab_inplane']:
    req['cellOpt'] = dict(enabled=True, preset=mode, targetPressureGpa=0, optimizer='relay',
                          vacuumAxis='c' if mode == 'slab_inplane' else 'auto')
    runtime = json.loads(subprocess.check_output(['node', '-e', resolver, str(root)], input=json.dumps(req).encode()))
    assert 'tblite' in runtime
    with tempfile.TemporaryDirectory() as tmp:
        ctx = make_context(req, runtime, Path(tmp).resolve())
        try:
            result = run(req, ctx)
        finally:
            ctx.close()
    frames = result['frames']
    last = frames[-1]
    print(mode, result['status'], len(frames), 'frames', last['latticeParams'], 'stress', last['smaxGpa'], flush=True)
    assert result['status'] == 'completed' and not result['provenance']['fixedCell']
    assert last['smaxGpa'] <= .05 and last['fmaxEvAng'] <= .02
    assert abs(last['latticeParams']['a'] - edge) > 1e-4
    for step in frames:
        assert np.isfinite([step['enthalpyEv'], step['smaxGpa'], step['volumeAng3']]).all()
        if mode == 'slab_inplane':
            np.testing.assert_allclose(step['cell']['vectors'][2], lattice[2], rtol=0, atol=1e-9)
        if mode == 'lengths_only':
            for angle in ['alpha', 'beta', 'gamma']:
                assert abs(step['latticeParams'][angle] - 90) < 1e-7
    print('PASS', mode)

