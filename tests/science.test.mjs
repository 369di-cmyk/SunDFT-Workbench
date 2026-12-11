import test from "node:test";
import {
  hostModel,
  hostTransform,
  hostPoscar,
  lowerSurfaceAtoms,
  transformMovableAxes,
  linkedAtomOrder,
} from "./host-geometry.mjs";
import assert from "node:assert/strict";
import { initial, catalog } from "../app/core/catalog.mjs";
import {
  parseIncar,
  setTag,
  normalized,
  diffIncar,
  parsePoscar,
  writePoscar,
  parseKpoints,
  potMetadata,
  cart,
  slabInfo,
  measure,
  num,
} from "../app/core/inputs.mjs";
import {
  oszicar,
  outcar,
  doscar,
  eigenval,
  bader,
  grid,
  planar,
  difference,
  interpolate,
  nebProfile,
  adsorption,
} from "../app/core/results.mjs";
import {
  inspect,
  resources,
  defaults,
  exportWorkflow,
  script,
} from "../app/core/workflows.mjs";
import {
  zip,
  xlsx,
  delimited,
  readProject,
  projectJSON,
  newProject,
} from "../app/core/files.mjs";
import {
  batch,
  restartAdvice,
  fingerprint,
  compareProjects,
} from "../app/core/tools.mjs";
import { sampleLog } from "../app/analysis.mjs";
const near = (a, b, t = 1e-8) =>
  assert.ok(Math.abs(a - b) < t, `${a} differs from ${b}`);
const simple = "test\n1\n2 0 0\n0 2 0\n0 0 2\nH\n2\nDirect\n0 0 0\n0.9 0 0\n";
const s = () => parsePoscar(simple),
  project = () => newProject();
const kline = "path\n12\nLine-mode\nreciprocal\n0 0 0 ! G\n0.5 0 0 ! X\n";
const rule = (p, code, level) =>
  inspect(p).some((r) => r.code === code && r.level === level);
test("catalog cards all have local explanations and specific official links", () => {
  assert.ok(Object.keys(catalog).length >= 45);
  for (const t of Object.values(catalog)) {
    assert.ok(t.help.length > 8);
    assert.ok(t.url.endsWith("/" + t.key));
  }
});
test("Fortran notation and rejection of non-numeric values", () => {
  near(num("1D-4"), 0.0001);
  for (const x of [".", "1junk", "Infinity", ""]) assert.throws(() => num(x));
});
test("INCAR comments, semicolon groups, CRLF and case survive a targeted edit", () => {
  const t = " enCut = 400 ; NSW=0   # note\r\nFOO = abc\r\n";
  assert.equal(
    setTag(t, "NSW", "1"),
    " enCut = 400 ; NSW=1   # note\r\nFOO = abc\r\n",
  );
  assert.deepEqual(Object.keys(parseIncar(t).tags), ["ENCUT", "NSW", "FOO"]);
});
test("semantic diff equates multiplicity, scientific notation and booleans", () => {
  assert.ok(
    diffIncar(
      "MAGMOM=2*1 0; EDIFF=1D-5; LREAL=F",
      "MAGMOM=1 1 0; EDIFF=.00001; LREAL=.FALSE.",
    ).every((x) => x.status === "等价"),
  );
  assert.equal(diffIncar("SYSTEM=abc", "SYSTEM=ABC")[0].status, "更改");
});
test("invalid form edits and runaway multiplicities are rejected", () => {
  assert.throws(() => setTag("", "NSW", "2; INCAR=7"));
  assert.throws(() => normalized("MAGMOM", "999999999*1"));
});
test("POSCAR direct, Cartesian, negative volume, axis scales", () => {
  near(cart(s(), s().atoms[1])[0], 1.8);
  const r = parsePoscar(simple.replace("\n1\n", "\n-64\n"));
  near(r.cell.vectors[0][0], 4);
  const xyz = simple
    .replace("\n1\n", "\n2 3 4\n")
    .replace("Direct", "Cartesian");
  const q = parsePoscar(xyz);
  near(cart(q, q.atoms[1])[0], 1.8);
  assert.deepEqual(q.cell.vectors, [
    [4, 0, 0],
    [0, 6, 0],
    [0, 0, 8],
  ]);
});
test("VASP4 is accepted with explicit legacy species and rejected without it", () => {
  const text = simple.replace("\nH\n", "\n");
  assert.equal(parsePoscar(text, ["H"]).atoms.length, 2);
  assert.throws(() => parsePoscar(text));
});
test("selective dynamics round trip retains fractional-axis constraints", () => {
  const a = parsePoscar(initial.poscar),
    b = parsePoscar(writePoscar(a));
  assert.deepEqual(a.atoms, b.atoms);
  assert.equal(a.atoms.length, 6);
});
test("corrupt and truncated POSCAR cases reject", () => {
  for (const t of [
    simple.replace("H\n2", "H\n3"),
    simple.replace("2 0 0", "0 0 0"),
    simple.replace("0.9", "foo"),
    simple.replace("Direct", "Unknown"),
    simple.replace("Direct", "Selective dynamics\nDirect"),
    simple + "0 0 0\n",
  ])
    assert.throws(() => parsePoscar(t));
});
test("CONTCAR auxiliary block survives as attachment flag", () =>
  assert.equal(
    parsePoscar(simple + "\nCartesian\n0 0 0\n0 0 0\n").hasTail,
    true,
  ));
test("exact minimum image agrees with brute force in a skewed cell", () => {
  const a = parsePoscar(
    simple.replace("0 2 0", "1.85 .4 0").replace(".9 0 0", ".51 .48 .22"),
  );
  const r = measure(a, 0, 1);
  let best = Infinity;
  for (let x = -3; x <= 3; x++)
    for (let y = -3; y <= 3; y++)
      for (let z = -3; z <= 3; z++) {
        const atom = a.atoms[1];
        const pos = cart(a, {
          ...atom,
          f: atom.f.map((v, i) => v + [x, y, z][i]),
        });
        best = Math.min(best, Math.hypot(...pos));
      }
  near(r.distance, best);
  near(measure(s(), 0, 1).distance, 0.2);
});
test("original Ester supercell carries species, atom identity and per-axis flags", () => {
  const model = hostModel(initial.poscar),
    result = hostTransform(model, { type: "supercell", repeat: [2, 3, 1] });
  const rows = parsePoscar(result.poscar).atoms;
  assert.equal(rows.length, 36);
  for (const atom of model.draft.structure.atoms) {
    assert.equal(
      result.mapping.filter((row) => row.sourceAtomId === atom.id).length,
      6,
    );
    for (const copy of result.mapping.filter(
      (row) => row.sourceAtomId === atom.id,
    )) {
      const out = rows[result.atomIds.indexOf(copy.atomId)];
      assert.equal(out.el, atom.element);
      assert.deepEqual(out.flags, atom.vaspSelectiveDynamics);
    }
  }
  assert.throws(() =>
    hostTransform(model, { type: "supercell", repeat: [2, 0, 1] }),
  );
});
test("native vacuum unwraps a crossed boundary and uses total perpendicular gap", () => {
  const text = "slab\n1\n2 0 0\n0 0 2\n0 -10 0\nH\n2\nDirect\n0 0 .95\n0 0 .05";
  const model = hostModel(text),
    a = parsePoscar(text);
  const b = parsePoscar(
    hostTransform(model, {
      type: "vacuum",
      axis: 2,
      vacuum: 14,
      center: true,
      unwrap: true,
    }).poscar,
  );
  near(slabInfo(a).height, 10);
  near(slabInfo(a).gap, 9);
  near(slabInfo(b).height, 15);
  near(slabInfo(b).gap, 14);
  near(measure(a, 0, 1).distance, measure(b, 0, 1).distance);
  near(
    (Math.min(...b.atoms.map((x) => x.f[2])) +
      Math.max(...b.atoms.map((x) => x.f[2]))) /
      2,
    0.5,
  );
  assert.deepEqual(lowerSurfaceAtoms(model.draft.structure, 0.3), [
    model.draft.structure.atoms[0].id,
  ]);
});
test("shared and layer freezes persist in POSCAR and reject conflicting partial release", () => {
  const m = hostModel(simple);
  const [first, second] = m.draft.structure.atoms.map((a) => a.id);
  m.draft.assignments.layers = [{ frozen: true, atomIds: [first] }];
  m.sharedConstraints.frozenAtomIds = [second];
  assert.ok(
    parsePoscar(hostPoscar(m)).atoms.every((a) => a.flags.every((v) => !v)),
  );
  assert.throws(
    () =>
      hostTransform(m, {
        type: "vasp-constraints",
        atomIds: [first],
        movable: [false, false, true],
      }),
    /解冻/,
  );
  m.sharedConstraints.enabled = false;
  assert.deepEqual(
    parsePoscar(hostPoscar(m)).atoms.map((a) => a.flags),
    [
      [false, false, false],
      [true, true, true],
    ],
  );
});
test("VASP directions follow exchanged axes and unrepresentable shear is rejected", () => {
  assert.deepEqual(
    transformMovableAxes(
      [true, false, false],
      [
        [0, 1, 0],
        [1, 0, 0],
        [0, 0, -1],
      ],
    ),
    [false, true, false],
  );
  assert.throws(
    () =>
      transformMovableAxes(
        [true, false, false],
        [
          [1, 1, 0],
          [0, 1, 0],
          [0, 0, 1],
        ],
      ),
    /无法/,
  );
});
test("DFT per-atom parameters follow native derived copies and detect unknown atom identities", () => {
  const source = { id: "source" },
    child = {
      id: "copy",
      derivation: {
        parentDocumentId: "source",
        atomMapping: [
          { atomId: "b", sourceAtomId: "old-b" },
          { atomId: "b2", sourceAtomId: "old-b" },
          { atomId: "a", sourceAtomId: "old-a" },
        ],
      },
    };
  assert.deepEqual(
    linkedAtomOrder(
      child,
      [source, child],
      { documentId: "source", atomIds: ["old-a", "old-b"] },
      ["b", "a", "b2", "new"],
    ),
    [1, 0, 1, -1],
  );
});
test("mesh, explicit and line-mode reciprocal kpoints", () => {
  assert.deepEqual(parseKpoints(initial.kpoints).grid, [4, 4, 6]);
  assert.equal(parseKpoints(kline).kind, "line");
  assert.equal(parseKpoints("points\n1\nReciprocal\n0 0 0 1").points[0][3], 1);
  assert.throws(() => parseKpoints(kline.replace("0.5 0 0 ! X", "")));
  assert.throws(() => parseKpoints(initial.kpoints.replace("4 4 6", "4 -4 6")));
});
test("POTCAR import extracts only whitelist metadata from fabricated headers", () => {
  const m = potMetadata(
    "TITEL = PAW_PBE Ru_pv EXAMPLE\n  ZVAL = 14; ENMAX = 410;\nunused body\nTITEL = PAW_PBE O EXAMPLE\nENMAX = 420;",
  );
  assert.deepEqual(
    m.map((x) => x.element),
    ["Ru", "O"],
  );
  assert.equal(m[0].zval, 14);
  assert.equal(m[0].enmax, 410);
  assert.ok(!JSON.stringify(m).includes("unused"));
});
test("missing and swapped potentials, ENCUT, surface freedom", () => {
  const p = project();
  assert.ok(rule(p, "POTCAR", "待核实"));
  p.pot = [
    { element: "O", enmax: 700 },
    { element: "Ru", enmax: 200 },
  ];
  p.context = "slab";
  p.incar = setTag(p.incar, "ISIF", "3");
  assert.ok(rule(p, "POTCAR", "错误"));
  assert.ok(rule(p, "ENCUT", "注意"));
  assert.ok(rule(p, "ISIF", "注意"));
});
test("noncollinear magnetic counts and +U species mapping", () => {
  const p = project();
  p.incar += "LSORBIT=T\nMAGMOM=6*1\nLDAUL=1\n";
  assert.ok(rule(p, "MAGMOM", "错误"));
  assert.ok(rule(p, "LDAUL", "错误"));
  p.incar = setTag(p.incar, "MAGMOM", "18*1");
  assert.ok(!rule(p, "MAGMOM", "错误"));
});
test("unknown, repeated and unparsed tags remain visible", () => {
  const p = project();
  p.incar += "UNKNOWN=4\nENCUT=500\ninvalid line\n";
  assert.ok(rule(p, "UNKNOWN", "提示"));
  assert.ok(rule(p, "ENCUT", "错误"));
  assert.ok(rule(p, "INCAR", "错误"));
});
test("EDIFFG zero and positive use different messages", () => {
  const p = project();
  for (const [v, txt] of [
    ["0", "NSW"],
    ["0.01", "正值"],
  ]) {
    p.incar = setTag(p.incar, "EDIFFG", v);
    assert.ok(
      inspect(p).some((i) => i.code === "EDIFFG" && i.message.includes(txt)),
    );
  }
});
test("line-mode relax and tetrahedron on a single point are caught", () => {
  const p = project();
  p.kpoints = kline;
  assert.ok(rule(p, "KPOINTS", "错误"));
  p.kpoints = initial.kpoints.replace("4 4 6", "1 1 1");
  p.incar = setTag(p.incar, "ISMEAR", "-5");
  assert.ok(rule(p, "ISMEAR", "错误"));
});
test("Slurm totals, time, names, KPAR/NCORE and SOC binary are validated", () => {
  assert.equal(resources(defaults).total, 8);
  for (const patch of [
    { perNode: 32, total: 64 },
    { time: "00:88:00" },
    { time: "00:00:00" },
    { partition: "a;b" },
    { threads: 0 },
    { engine: "nope" },
  ])
    assert.throws(() => resources({ ...defaults, ...patch }));
  assert.throws(() => resources(defaults, { KPAR: "3" }));
  assert.throws(() => resources(defaults, { LSORBIT: ".TRUE." }));
  assert.match(script(defaults), /exec srun vasp_std/);
});
test("workflow preserves stage dependencies and withholds unavailable files", () => {
  const p = project(),
    f = exportWorkflow(p, "electronic", defaults);
  assert.equal(f["01_relax/POSCAR"], p.poscar);
  assert.equal(f["02_static/POSCAR"], undefined);
  assert.equal(f["04_bands/KPOINTS"], undefined);
  assert.ok(f["03_dos/submit.sh"].includes("Missing upstream CHGCAR"));
  assert.ok(!Object.keys(f).some((k) => k.endsWith("POTCAR")));
  assert.equal(
    exportWorkflow(p, "bands", defaults, kline)["04_bands/KPOINTS"],
    kline,
  );
});
test("workflow stage invariant and independent static initialization", () => {
  const p = project();
  p.incar += "ICHARG=11\nISTART=1\n";
  const files = exportWorkflow(p, "single", defaults);
  const t = parseIncar(files["02_static/INCAR"]).tags;
  assert.equal(t.ICHARG, "2");
  assert.equal(t.ISTART, "0");
  assert.equal(t.NSW, "0");
  assert.throws(() =>
    exportWorkflow(p, "bands", { ...defaults, engine: "vasp_gam" }),
  );
});
test("OSZICAR separates E0, F and SCF count", () => {
  const r = oszicar(sampleLog);
  assert.equal(r.length, 5);
  assert.equal(r[0].scf, 4);
  near(r[0].free, -42.1);
  near(r[0].e0, -42.11);
  assert.throws(() => oszicar(" DAV: 9 "));
});
const force =
  "NIONS = 2\n TOTAL-FORCE (eV/Angst)\n ----------------\n 0 0 0 .3 .4 0\n 0 0 0 .1 0 0\n ---------------\n free  energy   TOTEN = -4.2 eV\n";
test("OUTCAR raw force vector norms and footer are separate from convergence", () => {
  const q = outcar(force + "General timing and accounting information");
  near(q.forces[0].maxForce, 0.5);
  near(q.energies[0], -4.2);
  assert.equal(q.footer, true);
  assert.equal(q.ionic, false);
});
test("OUTCAR detects a truncated force block, OOM and separate ionic marker", () => {
  const r = outcar(
    force.replace("NIONS = 2", "NIONS = 3") +
      "oom-kill\nreached required accuracy - stopping structural energy minimisation",
  );
  assert.equal(r.forces.length, 0);
  assert.equal(r.ionic, true);
  assert.equal(r.diagnostics.length, 2);
  assert.throws(() => outcar("unrecognized"));
});
test("OUTCAR resets electronic convergence on a new SCF iteration", () => {
  const r = outcar(
    "Iteration 1( 2)\naborting loop because EDIFF is reached\nIteration 2( 1)\n",
  );
  assert.equal(r.electronic, false);
  assert.equal(r.lastScf, 1);
});
const dos =
  "1 0 0 0\nh\nh\nh\nh\n 1 -1 2 .25 1\n-1 2 3 0 0\n1 4 5 0 0\n1 -1 2 .25 1\n-1 9 8\n1 7 6\n";
test("DOSCAR spin channels, PDOS and Fermi alignment", () => {
  const d = doscar(dos);
  assert.equal(d.rows[0].relative, -1.25);
  assert.equal(d.rows[1].down, 5);
  assert.deepEqual(d.projections[0][1], [7, 6]);
  assert.throws(() => doscar(dos.replace("1 7 6", "")));
});
test("EIGENVAL spin bands and k indexing", () => {
  const r = eigenval(
    "x\nx\nx\nx\nx\n2 1 2\n\n0 0 0 1\n1 -2 -1 1 1\n2 3 4 0 0",
    1,
  );
  assert.deepEqual([r[1].up, r[1].down, r[1].band], [2, 3, 2]);
  assert.throws(() => eigenval("x"));
});
test("Bader electrons, coordinates and volume are separate", () => {
  const r = bader(" # X Y Z CHARGE MIN DIST VOL\n1 0 0 0 6.5 0.7 8.2\n");
  near(r[0].electrons, 6.5);
  assert.throws(() => bader("2 0 0 0 6 .7 2"));
});
const vol = (v, tail = "") => simple + "\n2 1 2\n" + v.join(" ") + "\n" + tail;
test("charge grid normal average, total charge integration and extra spin blocks", () => {
  const g = grid(vol([8, 8, 16, 16], "augmentation occupancies"));
  assert.equal(g.additional, true);
  near(g.volume, 8);
  assert.deepEqual(
    planar(g).map((q) => q.value),
    [1, 2],
  );
  assert.deepEqual(
    planar(g, "LOCPOT").map((q) => q.value),
    [8, 16],
  );
  const d = difference([g, grid(vol([1, 1, 1, 1])), grid(vol([3, 3, 3, 3]))]);
  near(d.integral, 8);
});
test("charge subtraction rejects mismatched cells or grids and truncated data", () => {
  const g = grid(vol([8, 8, 8, 8]));
  assert.throws(() => difference([g, { ...g, dims: [1, 2, 2] }, g]));
  assert.throws(() => grid(vol([1, 2])));
});
test("NEB nearest image interpolation crosses periodic boundary continuously", () => {
  const a = s(),
    b = structuredClone(a);
  b.atoms[1].f[0] = 0.1;
  const v = interpolate(a, b, 1);
  near(v[1].atoms[1].f[0], 1);
  b.atoms.reverse();
  b.atoms[0].el = "C";
  assert.throws(() => interpolate(a, b, 2));
});
test("NEB energy profile and adsorption signs/stoichiometry", () => {
  const p = nebProfile("0 -3\n1 -1\n2 -2.5");
  near(p.forward, 2);
  near(p.reverse, 1.5);
  near(adsorption(-16, -10, -2, 2), -2);
  assert.throws(() => nebProfile("0 1\n2 2\n3 3"));
  assert.throws(() => adsorption("", -1, -1, 1));
});
test("portable project whitelist preserves originals; rejects raw licensed datasets and future schema", () => {
  const p = project();
  p.unknownToken = "secret";
  assert.ok(!projectJSON(p).includes("secret"));
  assert.equal(readProject(projectJSON(p)).original.incar, initial.incar);
  p.incar = "TITEL = PAW_PBE Ru";
  assert.throws(() => projectJSON(p));
  assert.throws(() => readProject({ schema: 2 }));
});
test("CSV escapes formulas and quotes, XLSX/ZIP use actual ZIP containers", () => {
  const text = delimited([{ name: "=sum(1)", x: -2, desc: 'a,"b' }]);
  assert.ok(text.includes("'=sum(1)"));
  assert.ok(text.includes("-2"));
  assert.equal(Buffer.from(xlsx([{ a: 1 }])).readUInt32LE(), 0x04034b50);
  assert.throws(() => zip({ "../bad": "x" }));
});
test("fingerprints preserve unknown defaults and flag geometry differences", () => {
  const a = project(),
    b = project();
  b.incar = setTag(b.incar, "ENCUT", "650");
  b.poscar = hostTransform(hostModel(b.poscar), {
    type: "supercell",
    repeat: [2, 1, 1],
  }).poscar;
  const d = compareProjects(a, b);
  for (const k of ["ENCUT", "晶胞", "元素计量"])
    assert.equal(d.find((r) => r.field === k).status, "有差异");
  assert.equal(fingerprint(a).tags.LDAU, null);
});
test("batch scans de-duplicate and enforce budgets and safe values", () => {
  const q = batch(project(), "ENCUT", "400, 500 500", 4, 2);
  assert.equal(q.jobs.length, 2);
  assert.equal(q.nodeHours, 4);
  assert.ok(Object.keys(q.files).some((s) => s.includes("02_ENCUT_500")));
  assert.throws(() => batch(project(), "ENCUT", "400 600", 2, 5));
  assert.throws(() => batch(project(), "KGRID", "1.5", 8, 1));
});
test("restart rules reject malformed geometry and incompatible checkpoints", () => {
  assert.equal(
    restartAdvice({ contcar: simple, mode: "geometry" }).tags.ISTART,
    "0",
  );
  assert.throws(() =>
    restartAdvice({
      contcar: "broken",
      mode: "wave",
      wave: true,
      matched: true,
    }),
  );
  assert.throws(() =>
    restartAdvice({
      contcar: simple,
      mode: "wave",
      wave: true,
      matched: false,
    }),
  );
  assert.equal(
    restartAdvice({
      contcar: simple,
      mode: "density",
      charge: true,
      matched: true,
    }).tags.ICHARG,
    "1",
  );
});

test("OUTCAR excludes inner-SCF TOTEN from ionic energy series", () => {
  const x = outcar("Iteration 1( 1)\n free energy TOTEN = 500 eV\n" + force);
  assert.deepEqual(x.energies, [-4.2]);
});

test("workbench masks survive vacuum centering, duplication and legacy project reload", () => {
  const input = "mask\n1\n3 0 0\n0 3 0\n0 0 10\nSi\n2\nSelective dynamics\nDirect\n0 0 .15 F F F\n.5 .5 .35 T F T\n";
  const model = JSON.parse(JSON.stringify(hostModel(input)));
  const masks = [[false, false, false], [true, false, true]];
  const centered = hostTransform(model, {
    type: "vacuum", axis: 2, vacuum: 15, center: true, unwrap: true,
  });
  const slab = parsePoscar(centered.poscar);
  near(slabInfo(slab).gap, 15);
  near((slab.atoms[0].f[2] + slab.atoms[1].f[2]) / 2, 0.5);
  assert.deepEqual(slab.atoms.map(a => a.flags), masks);
  const expanded = hostTransform(centered.updated, { type: "supercell", repeat: [2, 1, 1] });
  const flags = parsePoscar(expanded.poscar).atoms.map(a => a.flags);
  assert.deepEqual(flags.sort(), [...masks, ...masks].sort());
  model.draft.assignments.frozenAtomIds = [model.draft.structure.atoms[1].id];
  assert.deepEqual(parsePoscar(hostPoscar(model)).atoms[1].flags, masks[0]);
});
