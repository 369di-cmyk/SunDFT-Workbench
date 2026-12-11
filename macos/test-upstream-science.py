"""Exercise the 2.2.6 fingertip worker and optional Multiwfn grid on real water coordinates."""
import argparse
import base64
import json
import math
from pathlib import Path
import struct
import subprocess
import sys
from tempfile import TemporaryDirectory
from threading import Timer

WATER = [('O', [0, 0, 0]), ('H', [.97, 0, 0]), ('H', [-.23, .95, 0])]


def fingertip(resources, chemistry, work):
    runtime = json.loads(subprocess.check_output([
        'node', '-e', 'const r=require("./desktop/macos-runtime.cjs");console.log(JSON.stringify({...r.xtb(),...r.resident()}));'
    ], cwd=resources))
    atoms = [dict(id=str(i), element=element, x=x, y=y, z=z) for i, (element, (x, y, z)) in enumerate(WATER)]
    calculation = dict(method='gfn2', operation='opt', structure=dict(atoms=atoms), charge=0, uhf=0,
                       threads=1, constraints={}, parameters={}, runIdentity=dict(taskId='water', runId='qa'))
    request = dict(schemaVersion=1, documentId='water', runId='qa', trajectoryId='opt',
                   charge=0, multiplicity=1, operation='optimize', card=dict(steps=2, groups=[], loads=[], walls=[]))
    init = dict(schema='es-fingertip/v1', command='init', request=request, calculation=calculation,
                workspace=str(work.resolve()), runtime=runtime)
    with subprocess.Popen([sys.executable, '-B', str(chemistry / 'fingertip_worker.py')],
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as worker:
        deadline = Timer(90, worker.kill)
        deadline.start()
        try:
            worker.stdin.write(json.dumps(init) + '\n')
            worker.stdin.flush()
            events = []
            for line in worker.stdout:
                event = json.loads(line)
                events.append(event['event'])
                if event['event'] == 'frame':
                    values = struct.unpack('<9d', base64.b64decode(event['frame']['coordinatesF64LE'], validate=True))
                    assert all(map(math.isfinite, values)), 'Non-finite water coordinates'
                if event['event'] == 'failed':
                    raise AssertionError(event.get('message'))
            assert worker.wait() == 0 and events[-1:] == ['completed'] and events.count('frame') >= 2, events
            print('GFN2 water optimization:', events.count('frame'), 'finite coordinate frames')
        finally:
            deadline.cancel()
            if worker.poll() is None:
                worker.kill()


def grid(executable, work):
    from grid_generation import GridGenerationSession
    context = dict(sourceId='water', revision='qa')
    source = dict(kind='grid-structure', context=context, atoms=[dict(element=e, position=p) for e, p in WATER])
    session = GridGenerationSession(dict(sessionId='water-grid', source=source, workspacePath=str(work),
                                         executable=str(executable), resources=dict(threads=1, memoryBudgetBytes=256 * 1024**2)))
    try:
        result = session.generate(dict(stamp=context, function=dict(route='main5', function=8),
                                       grid=dict(mode='dimensions', dimensions=[8, 8, 8])))
        assert result['nativeExitCode'] == 0 and not result['missingOutputs'], result['missingOutputs']
        cube = result['artifacts'][0]['file'].path
        rows = cube.read_text().splitlines()
        assert [abs(int(rows[i].split()[0])) for i in (2, 3, 4, 5)] == [3, 8, 8, 8]
        values = [float(x) for row in rows[9:] for x in row.split()]
        assert len(values) == 512 and all(map(math.isfinite, values)) and max(values) > 0
        print(cube.name, '512 finite samples, range', min(values), max(values))
    finally:
        session.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('resources', type=Path, help='Project root or Contents/Resources/app')
    parser.add_argument('--multiwfn', type=Path, help='Native Multiwfn executable for the grid test')
    args = parser.parse_args()
    root = args.resources.resolve()
    chemistry = root / 'desktop/chemistry'
    sys.path.insert(0, str(chemistry))
    with TemporaryDirectory() as directory:
        fingertip(root, chemistry, Path(directory))
    if args.multiwfn:
        with TemporaryDirectory() as directory:
            grid(args.multiwfn.resolve(), Path(directory).resolve())
