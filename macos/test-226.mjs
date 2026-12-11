import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { rolldown } from 'rolldown';
import { fileURLToPath } from 'node:url';

const api = {
  parsePeriodicStructures: 'core/periodic-parsers',
  exportStructure: 'core/structure-export',
  periodicBonds: 'core/periodic',
  wrapPeriodicStructure: 'core/modeling/periodic-wrap',
  displacedVibrationStructure: 'results/vibrations',
  requiresElectronicStateConfirmation: 'modeling/application/electronic-state-context',
  deepJsonEqual: 'core/deep-equal',
  prepareStructureTransform: 'core/modeling/structure-transform',
  createWorkspaceRegistry: 'modeling/workspace-registry',
};
const entry = 'test:ester-regression';
const code = Object.entries(api).map(([name, file]) => {
  const path = fileURLToPath(new URL('../src/' + file + '.ts', import.meta.url));
  return 'export { ' + name + ' } from ' + JSON.stringify(path) + ';';
}).join('\n');
const bundle = await rolldown({
  input: entry, platform: 'node',
  plugins: [{name: 'regression-entry', resolveId(id) { if (id === entry) return id; },
    load(id) { if (id === entry) return code; }}],
});
const { output } = await bundle.generate({ format: 'es', codeSplitting: false });
await bundle.close();
async function test() {
  const lib = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
  const parse = (raw, name = 'POSCAR') => lib.parsePeriodicStructures(raw, name)[0];
  const raw = 'H2\n1\n10 0 0\n0 10 0\n0 0 10\nH\n2\nSelective dynamics\nDirect\n0.01 0.25 0.25 T F T\n0.936 0.25 0.25 T T T\n';
  const s = parse(raw);
  s.cell.pbc = [true, true, false];
  const before = structuredClone(s);
  const bonds = lib.periodicBonds(s);
  assert.equal(bonds.length, 1);
  const wrapped = lib.wrapPeriodicStructure({...s, bonds}, 'molecule').structure;
  assert.ok(Math.abs(Math.abs(wrapped.atoms[0].x - wrapped.atoms[1].x) - 0.74) < 1e-8);
  const slab = structuredClone(s);
  for (const atom of slab.atoms) [atom.x, atom.z] = [atom.z, atom.x];
  assert.equal(lib.periodicBonds(slab).length, 0);
  assert.deepEqual(s, before);
  console.log('PASS cross-cell H2 bond, molecule wrapping and nonperiodic vacuum');
  for (const pbc of [[true, false, false], [true, true, false]]) {
    const sample = {...s, cell: {...s.cell, pbc}};
    for (const format of ['cif', 'poscar']) {
      const back = parse(lib.exportStructure(sample, format, true), format === 'cif' ? 'bulk.cif' : 'POSCAR');
      assert.deepEqual(back.cell.pbc, pbc);
      if (format === 'poscar') assert.deepEqual(back.atoms[0].selectiveDynamics, [true, false, true]);
    }
  }
  const fixed = parse(raw.replace('T T T', 'F F F'));
  assert.match(lib.exportStructure(fixed, 'poscar', true), /F\s+F\s+F/);
  assert.throws(() => parse(raw.replace('T F T', 'T ? T')));
  console.log('PASS 1D/2D CIF and POSCAR, mixed and full freezes, malformed flags');
  const context = {structure: s, charge: 0, multiplicity: 1, electronicStateConfirmed: true};
  assert.equal(lib.requiresElectronicStateConfirmation(wrapped, context), false);
  assert.equal(lib.requiresElectronicStateConfirmation({...s, atoms: s.atoms.slice(1)}, context), true);
  const mode = {index: 1, frequency: 1000, displacements: [[1,0,0], [-1,0,0]]};
  const move = phase => lib.displacedVibrationStructure(s, mode, 0.1, phase);
  assert.equal(move(1).atoms[0].x, s.atoms[0].x + 0.1);
  assert.deepEqual(move(0).atoms, s.atoms);
  assert.deepEqual(s, before);
  console.log('PASS electronic confirmation inheritance and invalidation, vibration offset and zero');
  const atoms = Array.from({length: 128}, (_, i) => ({id: i, values: [i, i + 1]}));
  const other = atoms.map(({id, values}) => ({values: [...values], id}));
  assert.ok(lib.deepJsonEqual(atoms, other));
  other[127].values[1]++;
  assert.ok(!lib.deepJsonEqual(atoms, other));
  const registry = lib.createWorkspaceRegistry();
  const parent = registry.addDocument(parse(raw.replace('T F T','T T T')), 'bulk');
  const model = parent.store.getSnapshot();
  const change = lib.prepareStructureTransform(model, {type: 'supercell', repeat: [2,1,1]});
  const child = registry.deriveDocument(registry.stamp(), change, '2x1x1');
  await registry.closeDocument(parent.id, true);
  assert.equal(registry.document(child.id).store.getSnapshot().draft.structure.atoms.length, 4);
  console.log('PASS deep comparison and derived document survival after closing parent');
  if (process.env.SCI_PY) {
    const bulk = registry.addDocument(parse('Si\n1\n5 0 0\n0 5 0\n0 0 5\nSi\n2\nDirect\n0 0 0\n.25 .25 .25\n'), 'silicon');
    const { id, revision, draft } = bulk.store.getSnapshot();
    const script = fileURLToPath(new URL('../desktop/chemistry/crystal_modeling.py', import.meta.url));
    const input = JSON.stringify({documentId: id, expectedRevision: revision, operation: 'slab',
      structure: draft.structure, parameters: {miller: [0,0,1], vacuum: 18, thickness: 8}});
    const run = spawnSync(process.env.SCI_PY, ['-B', script], {input, encoding: 'utf8', timeout: 30000});
    assert.equal(run.status, 0, run.stdout + run.stderr);
    const { candidate } = JSON.parse(run.stdout).result;
    const surface = registry.deriveDocument(registry.stamp(), candidate, '(001)');
    const geometry = () => registry.document(surface.id).store.getSnapshot().draft.structure;
    const snapshot = structuredClone(geometry());
    assert.ok(snapshot.atoms.length > 2);
    const z = snapshot.atoms.map(a => a.z);
    assert.ok(Math.abs(snapshot.cell.vectors[2][2] - Math.max(...z) + Math.min(...z) - 18) < 1e-6);
    await registry.closeDocument(bulk.id, true);
    assert.deepEqual(geometry(), snapshot);
    const exported = parse(lib.exportStructure(geometry(), 'poscar', true));
    assert.equal(exported.atoms.length, snapshot.atoms.length);
    console.log('PASS Si (001) with 18 Å vacuum survives parent close and POSCAR reimport');
  } else console.log('SKIP native slab test (set SCI_PY to the scientific Python executable)');
}
test().catch(e => {console.error(String(e.stack).replace(/data:[^\s)]+/g, '<bundle>')); process.exitCode = 1;});
