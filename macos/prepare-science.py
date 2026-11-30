"""Validate the locked local environment and record its relocated Mach-O files."""
import ctypes
import hashlib
import importlib.metadata
import json
import os
from pathlib import Path
import platform
import sys

root = Path(sys.prefix).resolve()
bundle = Path(__file__).resolve().parent
sys.path.insert(0, str(bundle.parent / 'desktop' / 'chemistry'))
from macos_dylibs import loaded_images
def sha(data):
    return hashlib.sha256(data).hexdigest()
def publish(name, data):
    candidate = root / (name + '.' + str(os.getpid()) + '.tmp')
    candidate.write_bytes(data)
    os.replace(candidate, root / name)

if platform.system() != 'Darwin' or platform.machine() != 'arm64':
    raise SystemExit('Apple Silicon macOS is required.')
lock = (bundle / 'science-osx-arm64.lock').read_bytes()
pins = {line for line in lock.decode().splitlines() if line.startswith('https://')}
installed = [json.loads(p.read_text()) for p in (root / 'conda-meta').glob('*.json')]
if not pins or {p['url'] + '#' + p['sha256'] for p in installed} != pins:
    raise SystemExit('Installed packages differ from the macOS lock.')
xtb = next(p for p in installed if p['name'] == 'xtb')
librel = 'lib/libxtb.6.dylib'
api = ctypes.CDLL(str(root / librel))
if xtb['version'] != '6.8.0' or api.xtb_getAPIVersion() != 20000:
    raise SystemExit('Unexpected xTB library or API.')
records = {p.relative_to(root).as_posix() for p in loaded_images() if p.is_relative_to(root) and p.suffix == '.dylib'}
files = records | {librel, 'bin/xtb', 'lib/libtblite.0.dylib'}
files.update('share/xtb/' + n for n in ['param_gfn0-xtb.txt','param_gfn1-xtb.txt','param_gfn2-xtb.txt','.param_gfnff.xtb','param_ipea-xtb.txt','param_gfn1-si-xtb.txt'])
def row(member):
    target = root / member
    data = target.read_bytes()
    return {'path': member, 'bytes': len(data), 'sha256': sha(data)}
# Import the Python workers' baseline dependencies before publishing readiness.
import ase, numpy, rdkit, scipy, spglib, tblite.interface
from rdkit.Chem import AllChem, rdDetermineBonds
manifest = {'schema':'ester-pes-libxtb-runtime/v1','platform':'darwin-arm64','version':xtb['version'],'apiVersion':20000,
            'identity':{'provider':'conda-forge','buildId': 'osx-arm64-' + xtb['build'], 'packageSha256':xtb['sha256']},
            'tbliteVersion':importlib.metadata.version('tblite'), 'libraryRelativePath':librel,'parameterDirectory':'share/xtb',
            'files':[row(f) for f in sorted(files)]}
data = (json.dumps(manifest, sort_keys=True, indent=2) + '\n').encode()
publish('runtime.json', data)
publish('.ester-ready.json', json.dumps({'lock':sha(lock),'runtime':sha(data)}).encode())
print('Ester Studio science runtime ready.')
