import {
  num,
  parseIncar,
  parseKpoints,
  parsePoscar,
  setTag,
  normalized,
  slabInfo,
  cart,
} from "./inputs.mjs";
import { dot3, cross3, norm3, cartesianToFractional } from "./lattice.mjs";
import { exportWorkflow, inspect } from "./workflows.mjs";
const methodTags =
  "ENCUT PREC GGA METAGGA LHFCALC AEXX HFSCREEN IVDW LDAU LDAUTYPE LDAUL LDAUU LDAUJ ISPIN LSORBIT LNONCOLLINEAR LASPH LREAL ISMEAR SIGMA NELECT EDIFF LDIPOL IDIPOL".split(
    " ",
  );
export function fingerprint(p) {
  const t = parseIncar(p.incar).tags,
    s = parsePoscar(
      p.poscar,
      p.pot.map((x) => x.element),
    ),
    k = parseKpoints(p.kpoints);
  return {
    tags: Object.fromEntries(
      methodTags.map((key) => [
        key,
        t[key] === undefined ? null : normalized(key, t[key]),
      ]),
    ),
    potentials: p.pot.map((v) => v.title),
    kpoints: k,
    cell: s.cell.vectors,
    species: s.species,
    composition: Object.fromEntries(
      s.species.map((el) => [el, s.atoms.filter((a) => a.el === el).length]),
    ),
  };
}
export function compareProjects(a, b) {
  const A = fingerprint(a),
    B = fingerprint(b);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const rows = methodTags.map((key) => ({
    field: key,
    a: A.tags[key],
    b: B.tags[key],
    status:
      A.tags[key] === null || B.tags[key] === null
        ? "有效默认值待核实"
        : same(A.tags[key], B.tags[key])
          ? "相同"
          : "有差异",
  }));
  for (const [key, label] of [
    ["potentials", "势 TITEL"],
    ["kpoints", "KPOINTS"],
    ["cell", "晶胞"],
    ["composition", "元素计量"],
  ])
    rows.push({
      field: label,
      a: A[key],
      b: B[key],
      status:
        key === "potentials" && (!A[key].length || !B[key].length)
          ? "缺势元数据"
          : same(A[key], B[key])
            ? "相同"
            : "有差异",
    });
  return rows;
}
export function batch(p, key, raw, budget, wallHours) {
  if (!["ENCUT", "SIGMA", "EDIFF", "KGRID"].includes(key))
    throw Error("不支持该扫描参数");
  const values = raw
    .trim()
    .split(/[\s,，]+/)
    .map(num);
  if (
    !values.length ||
    values.some((v) => v <= 0 || (key === "KGRID" && !Number.isInteger(v)))
  )
    throw Error("候选值应为正数，网格应为正整数");
  const uniq = [...new Set(values)];
  if (uniq.length > 32) throw Error("每组最多 32 个唯一候选");
  const hours = num(wallHours),
    limit = num(budget);
  if (hours <= 0 || limit <= 0) throw Error("预算和单任务时长须为正");
  const nodeHours = uniq.length * Number(p.resources.nodes) * hours;
  if (nodeHours > limit)
    throw Error("预计 " + nodeHours + " 节点小时，超过预算 " + limit);
  const files = {},
    jobs = [];
  for (const [i, v] of uniq.entries()) {
    const q = structuredClone(p);
    if (key === "KGRID") {
      const base = parseKpoints(q.kpoints);
      if (base.kind !== "mesh") throw Error("KGRID 扫描需要规则网格");
      q.kpoints = [
        "Isotropic convergence scan",
        "0",
        "Gamma",
        [v, v, v].join(" "),
        "0 0 0",
        "",
      ].join("\n");
    } else q.incar = setTag(q.incar, key, String(v));
    const errs = inspect(q).filter((i) => i.level === "错误");
    if (errs.length)
      throw Error(errs.map((e) => e.code + " " + e.message).join("；"));
    const dir = String(i + 1).padStart(2, "0") + "_" + key + "_" + v;
    for (const [path, contents] of Object.entries(
      exportWorkflow(q, "single", q.resources),
    ))
      files[dir + "/" + path] = contents;
    jobs.push({
      dir,
      parameter: key,
      value: v,
      nodes: Number(q.resources.nodes),
      hours,
      source: p.name,
    });
  }
  files["scan.json"] = JSON.stringify(
    {
      key,
      candidates: jobs,
      estimatedNodeHours: nodeHours,
      budget: limit,
      submission: "manual",
    },
    null,
    2,
  );
  return { files, jobs, nodeHours };
}
export function vacuum(s, extra) {
  extra = num(extra);
  if (extra <= 0 || extra > 200)
    throw Error("增加真空高度须为 0–200 Å 内的正值");
  const [a, b, c] = s.cell.vectors,
    normal = cross3(a, b),
    sign = Math.sign(dot3(c, normal)),
    u = normal.map((v) => (v * sign) / norm3(normal));
  const info = slabInfo(s),
    cell = { ...s.cell, vectors: [a, b, c.map((v, i) => v + u[i] * extra)] };
  const atoms = s.atoms.map((atom) => {
    const f = [...atom.f];
    f[2] = (((f[2] - info.start) % 1) + 1) % 1;
    const pos = cart(s, { ...atom, f });
    return {
      ...atom,
      f: cartesianToFractional(
        cell,
        pos.map((x, i) => x + (u[i] * extra) / 2),
      ),
    };
  });
  return { ...s, cell, atoms };
}
export function restartAdvice({ contcar, wave, charge, matched, mode }) {
  if (!["geometry", "wave", "density"].includes(mode))
    throw Error("未知续算模式");
  if (!contcar) throw Error("需先选择完整 CONTCAR");
  parsePoscar(contcar);
  const notes = ["将经核实的 CONTCAR 复制为新目录 POSCAR，保留旧目录。"];
  const tags = { ISTART: "0", ICHARG: "2" };
  if (mode === "wave") {
    if (!wave || !matched)
      throw Error(
        "读取 WAVECAR 需存在非空文件并人工核实自旋、基组、网格及 VASP 版本",
      );
    tags.ISTART = "1";
    tags.ICHARG = "0";
    notes.push("准备兼容 WAVECAR，检查输出中是否成功读取。");
  }
  if (mode === "density") {
    if (!charge || !matched)
      throw Error("读取 CHGCAR 需非空文件并核实晶胞、势、网格与版本");
    tags.ICHARG = "1";
    notes.push("准备兼容 CHGCAR，用其作为起点重新自洽。");
  }
  return { tags, notes };
}
