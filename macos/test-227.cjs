'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {build} = require('esbuild');
const {runOrca} = require('../desktop/macos-orca.cjs');

async function test() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ester-regression-227-'));
  try {
    const outfile = path.join(dir, 'test.cjs');
    const files = [
      'modeling/pes/cell-opt', 'modeling/pes/neb-result', 'modeling/pes/dispersion',
      'core/modeling/surface-cell', 'core/periodic-parsers', 'results/scientific-reader',
      'web/results/PostprocessPresentation'
    ];
    await build({stdin: {contents: files.map(f => "export * from './src/" + f + "';").join('\n'),
      resolveDir: path.join(__dirname, '..')}, bundle: true, platform: 'node', format: 'cjs', outfile});
    const v = require(outfile);
    const cif = `data_Si
_cell_length_a 5.55
_cell_length_b 5.55
_cell_length_c 5.55
_cell_angle_alpha 90
_cell_angle_beta 90
_cell_angle_gamma 90
_symmetry_space_group_name_H-M 'P 1'
loop_
_atom_site_label
_atom_site_type_symbol
_atom_site_fract_x
_atom_site_fract_y
_atom_site_fract_z
Si1 Si 0 0 0
Si2 Si .25 .25 .25
`;
    const parse = text => v.parsePeriodicStructures(text, 'silicon.cif')[0];
    assert.equal(parse(cif).cell.pbcProvenance.kind, 'format-defined');
    const slab = parse(cif.replace('length_c 5.55', 'length_c 23'));
    assert.equal(slab.cell.pbcProvenance.kind, 'unconfirmed');
    slab.cell.pbc = [true, true, false];
    slab.cell.pbcProvenance = {kind: 'user-confirmed', evidence: 'XY'};
    const opts = {enabled: true, preset: 'slab_inplane', vacuumAxis: 'c', targetPressureGpa: 0};
    const pet = 'pet-mad-1.6-s';
    assert.equal(v.surfaceCellOptError(slab, pet, opts), undefined);
    assert.ok(v.surfaceCellOptError(slab, pet, {...opts, targetPressureGpa: 1}));
    assert.ok(v.surfaceCellOptError(slab, 'gfn2', opts));
    const modified = structuredClone(slab.cell);
    modified.vectors[0][0] *= 1.01;
    v.assertSurfaceCellChange(slab, modified);
    modified.vectors[2][2] -= 1;
    assert.throws(() => v.assertSurfaceCellChange(slab, modified), /真空轴/);
    console.log('PASS bulk and vacuum CIF, allowed slab optimization and protected vacuum axis');
    for (const [method, expected] of [[pet, 'r²SCAN-D3(BJ)'], ['orb-v3-omat', 'PBE-D3(BJ)'], ['mace-mh1-oc20', 'RPBE-D3(0)']]) {
      assert.equal(v.netDispersionMethodLabel(method), expected);
      const defaults = v.dispersionForNewNetRun(method);
      assert.ok(defaults);
      assert.equal(v.dispersionForNewNetRun(method, {...defaults, enabled: false}), undefined);
    }
    assert.equal(v.dispersionForNewNetRun('pet-omol-s'), undefined);
    console.log('PASS model-specific dispersion labels, default enabled and explicit opt-out');
    const ts = {label: 'TS1', verificationMode: 'full-hessian', imaginaryCount: 1};
    assert.equal(v.nebStationaryLabel(ts, true), 'TS');
    for (const imaginaryCount of [0, 2, 3]) assert.match(v.nebStationaryLabel({...ts, imaginaryCount}), /候选/);
    assert.match(v.nebStationaryLabel({...ts, verificationMode: 'partial-hessian'}), /候选/);
    console.log('PASS NEB candidate vs full Hessian with one imaginary frequency');
    if (!process.argv[2]) return;
    const input = path.join(dir, 'water.inp');
    await fs.writeFile(input, '! B3LYP D3BJ def2-SVP TightSCF\n* xyz 0 1\nO 0 0 0\nH .97 0 0\nH -.23 .95 0\n*\n');
    const {output} = await runOrca(process.argv[2], input, dir);
    const bytes = await fs.readFile(output);
    const raw = Number(/Dispersion correction\s*(?:\.{2,}|:|=)?\s*(-[\d.]+)/i.exec(bytes.toString())?.[1]);
    assert.ok(raw < 0);
    const results = await v.readScientificResults({id: 'test', name: 'water.out', size: bytes.length,
      readRange: async (a, b) => bytes.subarray(a, b), stream: () => new Blob([bytes]).stream()});
    try {
      const rows = results.flatMap(r => v.postprocessEnergyFields(r, 0)).filter(f => f.key === 'orca-dispersion-correction');
      assert.equal(rows.length, 1);
      assert.equal(rows[0].value, raw);
      assert.match(v.postprocessFieldLabel(rows[0]), /色散修正/);
      console.log('PASS ORCA B3LYP D3BJ printed correction matches postprocessing', raw, 'Eh');
    } finally { await Promise.all(results.map(r => r.dispose())); }
  } finally { await fs.rm(dir, {recursive: true, force: true}); }
}
test().catch(error => { console.error(error); process.exitCode = 1; });

