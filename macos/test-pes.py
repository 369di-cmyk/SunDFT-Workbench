"""Compare the production PES energy and Cartesian gradient on fixed water."""
import json
import math
from pathlib import Path
import sys
import tempfile
import numpy as np
root = Path(sys.argv[1]).resolve()
runtime = json.load(sys.stdin)
sys.path.insert(0,str(root/'desktop/chemistry'))
from pes_core import make_context
shape = {'atoms':[{'id':'o','element':'O','x':0,'y':0,'z':0},{'id':'a','element':'H','x':.97,'y':0,'z':0},{'id':'b','element':'H','x':-.23,'y':.95,'z':0}]}
req={'method':'gfn2','operation':'opt','structure':shape,'charge':0,'uhf':0,'threads':1,'constraints':[],'parameters':{},'runIdentity':{'taskId':'water','runId':'energy'}}
with tempfile.TemporaryDirectory() as tmp:
    context = make_context(req, runtime, Path(tmp).resolve())
    try:
        value = context.evaluate(context.initial)
        energy = value['energyHartree']
        assert math.isclose(energy, -5.069977098212, abs_tol=2e-7, rel_tol=0), energy
        assert np.isfinite(value['gradientHartreePerBohr']).all()
        print('PES/libxtb energy and gradient', energy, 'Eh')
    finally: context.close()

from pes_opt import run as optimize
req['algorithm']='lbfgs'
with tempfile.TemporaryDirectory() as tmp:
    context = make_context(req,runtime,Path(tmp).resolve())
    try:
        result=optimize(req,context)
        assert result['status']=='completed',result['status']
        print('PES L-BFGS',result['status'],len(result['frames']),'frames')
        optimized=result['frames'][-1]['positions']
    finally: context.close()

from pes_scan_ts import run_hessian
for atom,coordinates in zip(shape['atoms'],optimized):
    atom.update(zip(('x','y','z'),coordinates))
req.update(operation='hessian',policyVersion='v212')
with tempfile.TemporaryDirectory() as tmp:
    context=make_context(req,runtime,Path(tmp).resolve())
    try:
        result=run_hessian(req,context)
        assert result['status']=='completed',result.get('error')
        modes=[mode['wavenumberCm1'] for mode in result['frequencies']]
        assert len(modes)==3 and all(np.isfinite(modes)) and min(modes)>0, modes
        assert result['hessian']['removedRigidModes']==6
        print('PES H2O vibrations (cm^-1)', [round(mode,2) for mode in modes])
    finally: context.close()
