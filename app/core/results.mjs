import { num, numberPattern, parsePoscar, cart, measure } from "./inputs.mjs";
import { minimumImage, dot3, cross3, norm3 } from "./lattice.mjs";
const capt = "(" + numberPattern + ")",
  suffix = (s) => new RegExp(s + "\\s*=\\s*" + capt, "i");
const atomsForce = /^\s*[+-]?(?:\d|\.\d)/;
export function oszicarProgress(text) {
  const rows = [];
  let lastScf = 0,
    active = [],
    completed = [];
  for (const l of text.split(/\r?\n/)) {
    const scf = l.match(
      /^\s*(?:DAV|RMM(?:-DIIS)?|CG|DMP|SDA|EDDIAG|DIIS|CGA|DIA)\s*:\s*(\d+)\s*(.*)$/i,
    );
    if (scf) {
      const step = Number(scf[1]);
      if (active.length && step <= lastScf) active = [];
      lastScf = step;
      const fields = scf[2].trim().split(/\s+/);
      const value = (i) => {
        try {
          return num(fields[i]);
        } catch {
          return null;
        }
      };
      active.push({
        step,
        energy: value(0),
        delta: value(1),
        bandDelta: value(2),
        rms: value(4),
      });
    }
    const step = l.match(/^\s*(\d+)\s+/);
    if (!step) continue;
    const free = l.match(suffix("\\bF")),
      e0 = l.match(suffix("\\bE0")),
      temp = l.match(suffix("\\bT"));
    if (free || e0) {
      rows.push({
        step: Number(step[1]),
        free: free ? num(free[1]) : null,
        e0: e0 ? num(e0[1]) : null,
        scf: lastScf || null,
        temp: temp ? num(temp[1]) : null,
      });
      completed = active;
      active = [];
      lastScf = 0;
    }
  }
  return { rows, active, completed };
}
export function oszicar(text) {
  const { rows } = oszicarProgress(text);
  if (!rows.length) throw Error("未找到完整的 OSZICAR 离子步能量行");
  return rows;
}
export function outcar(raw) {
  const lines = raw.split(/\r?\n/),
    energies = [],
    forces = [];
  let natoms = 0,
    max = null,
    count = 0,
    ionic = false,
    electronic = false,
    footer = false;
  let lastScf = 0,
    lastIonic = null,
    unconverged = false,
    ionicEnergyBlock = false;
  const diagnostics = new Set();
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i],
      n = l.match(/\bNIONS\s*=\s*(\d+)/);
    if (n) natoms = +n[1];
    const iteration = l.match(/\bIteration\s+(\d+)\s*\(\s*(\d+)\s*\)/i);
    if (iteration) {
      lastIonic = Number(iteration[1]);
      unconverged = false;
      ionic = false;
      footer = false;
      electronic = false;
      ionicEnergyBlock = false;
      lastScf = Number(iteration[2]);
    }
    if (/aborting loop because EDIFF (?:is|was) reached/i.test(l)) {
      electronic = true;
      unconverged = false;
    }
    if (
      /EDIFF (?:is|was) not reached|electronic self.consistency was not achieved/i.test(
        l,
      )
    ) {
      unconverged = true;
      electronic = false;
    }
    if (
      /reached required accuracy\s*-\s*stopping structural energy minimi[sz]ation/i.test(
        l,
      )
    )
      ionic = true;
    if (/General timing and accounting information/i.test(l)) footer = true;
    if (/out.of.memory|oom.kill|killed process/i.test(l))
      diagnostics.add("内存不足");
    if (/time limit|walltime exceeded/i.test(l)) diagnostics.add("超过时限");
    if (
      /BRMIX: very serious problems|ZBRENT: fatal error|EDDDAV:|ZHEGV.*failed/i.test(
        l,
      )
    )
      diagnostics.add("数值求解异常");
    if (
      /^\s*FREE ENERG(?:IE|Y) OF THE ION-ELECTRON SYSTEM/.test(l) ||
      /TOTAL-FORCE\s*\(eV\/Angst/i.test(l)
    )
      ionicEnergyBlock = true;
    const e = l.match(/free\s+energy\s+TOTEN\s*=\s*([^\s]+)/i);
    if (e && ionicEnergyBlock) {
      ionicEnergyBlock = false;
      try {
        energies.push(num(e[1]));
      } catch {
        diagnostics.add("能量字段损坏");
      }
    }
    if (!/TOTAL-FORCE\s*\(eV\/Angst/i.test(l)) continue;
    let j = i + 1;
    while (j < lines.length && /^[\s-]*$/.test(lines[j])) j++;
    max = 0;
    count = 0;
    for (; j < lines.length && atomsForce.test(lines[j]); j++) {
      const cols = lines[j].trim().split(/\s+/);
      if (cols.length !== 6) break;
      let v;
      try {
        v = cols.map(num);
      } catch {
        break;
      }
      max = Math.max(max, Math.hypot(...v.slice(3)));
      count++;
    }
    const closed = /^\s*-{3,}\s*$/.test(lines[j] ?? "");
    if (count && closed && (!natoms || count === natoms))
      forces.push({
        step: lastIonic ?? forces.length + 1,
        maxForce: max,
        atoms: count,
        ionicStep: lastIonic,
      });
    else diagnostics.add("力块截断或原子计数不符");
    i = j - 1;
  }
  if (
    !energies.length &&
    !forces.length &&
    !ionic &&
    !electronic &&
    !unconverged &&
    !footer &&
    !diagnostics.size &&
    !lastScf
  )
    throw Error("未识别到受支持的 OUTCAR 记录");
  return {
    energies,
    forces,
    ionic,
    electronic,
    footer,
    lastScf,
    lastIonic,
    unconverged,
    diagnostics: [...diagnostics],
  };
}
export function doscar(raw) {
  const lines = raw.trim().split(/\r?\n/);
  const h = (lines[5] ?? "").trim().split(/\s+/);
  if (h.length < 4) throw Error("DOSCAR 表头缺失");
  const n = num(h[2]),
    fermi = num(h[3]);
  if (!Number.isInteger(n) || n < 2 || n > 1000000 || lines.length < 6 + n)
    throw Error("DOSCAR 能量点数不符");
  let width = 0;
  const rows = lines.slice(6, 6 + n).map((l, i) => {
    const a = l.trim().split(/\s+/).map(num);
    if (![3, 5].includes(a.length) || (i && a.length !== width))
      throw Error("仅支持非自旋或共线自旋总 DOS");
    width = a.length;
    return {
      energy: a[0],
      relative: a[0] - fermi,
      up: a[1],
      down: width === 5 ? a[2] : null,
    };
  });
  if (rows.some((r, i) => i && r.energy <= rows[i - 1].energy))
    throw Error("DOS 能量网格应递增");
  const projections = [];
  let j = 6 + n,
    cols = null;
  while (j < lines.length && lines[j].trim()) {
    const head = lines[j++].trim().split(/\s+/);
    if (head.length < 4 || num(head[2]) !== n || j + n > lines.length)
      throw Error("PDOS 块截断或能量点数不符");
    const block = [];
    for (let k = 0; k < n; k++) {
      const a = lines[j++].trim().split(/\s+/).map(num);
      if (
        a.length < 2 ||
        Math.abs(a[0] - rows[k].energy) > 1e-5 ||
        (cols !== null && a.length !== cols)
      )
        throw Error("PDOS 列或能量网格不一致");
      cols = a.length;
      block.push(a.slice(1));
    }
    projections.push(block);
  }
  if (
    projections.length &&
    projections.length !== Number(lines[0].trim().split(/\s+/)[0])
  )
    throw Error("PDOS 原子块数与表头不符");
  return { fermi, rows, projections };
}
export function eigenval(raw, fermi = 0) {
  fermi = num(fermi);
  const l = raw.trim().split(/\r?\n/);
  const h = (l[5] ?? "").trim().split(/\s+/).map(num),
    nk = h[1],
    nb = h[2];
  if (
    !Number.isSafeInteger(nk) ||
    !Number.isSafeInteger(nb) ||
    nk < 1 ||
    nb < 1 ||
    nk * nb > 5000000
  )
    throw Error("EIGENVAL 表头无效");
  const rows = [];
  let j = 6;
  for (let k = 1; k <= nk; k++) {
    while (j < l.length && !l[j].trim()) j++;
    const v = (l[j++] ?? "").trim().split(/\s+/).map(num);
    if (v.length !== 4) throw Error("EIGENVAL k 点截断");
    for (let band = 1; band <= nb; band++) {
      const b = (l[j++] ?? "").trim().split(/\s+/).map(num);
      if (![3, 5].includes(b.length) || b[0] !== band)
        throw Error("EIGENVAL 能带编号或列数无效");
      rows.push({
        k,
        band,
        up: b[1] - fermi,
        down: b.length === 5 ? b[2] - fermi : null,
        kx: v[0],
        ky: v[1],
        kz: v[2],
      });
    }
  }
  return rows;
}
export function bader(raw) {
  const rows = [];
  for (const l of raw.split(/\r?\n/)) {
    if (!/^\s*\d+\s/.test(l)) continue;
    const a = l.trim().split(/\s+/);
    if (a.length !== 7) throw Error("ACF.dat 行需要七列");
    const v = a.map(num);
    if (v[0] !== rows.length + 1 || v[6] < 0)
      throw Error("Bader 原子编号或分区体积无效");
    rows.push({
      atom: v[0],
      x: v[1],
      y: v[2],
      z: v[3],
      electrons: v[4],
      minDistance: v[5],
      volume: v[6],
    });
  }
  if (!rows.length) throw Error("没有 ACF.dat 原子记录");
  return rows;
}
export function nebProfile(raw) {
  const rows = raw
    .trim()
    .split(/\r?\n/)
    .filter((l) => l.trim() && !/^\s*#/.test(l))
    .map((l) => {
      const [idx, e, ...extra] = l.trim().split(/[\s,]+/);
      if (extra.length) throw Error("逐行输入像编号及同一定义的能量");
      return { image: num(idx), energy: num(e) };
    });
  if (
    rows.length < 3 ||
    rows.some((r, i) => !Number.isInteger(r.image) || r.image !== i)
  )
    throw Error("至少需要首末端和一个中间像，编号从 0 连续递增");
  const highest = Math.max(...rows.map((r) => r.energy));
  return {
    rows: rows.map((r) => ({ ...r, relative: r.energy - rows[0].energy })),
    forward: highest - rows[0].energy,
    reverse: highest - rows.at(-1).energy,
  };
}
export function interpolate(a, b, n) {
  if (
    !Number.isInteger(n) ||
    n < 1 ||
    n > 32 ||
    a.atoms.length !== b.atoms.length ||
    a.atoms.some(
      (x, i) =>
        x.el !== b.atoms[i].el ||
        x.flags.some((v, k) => v !== b.atoms[i].flags[k]),
    ) ||
    a.cell.vectors.some((v, i) =>
      v.some((x, j) => Math.abs(x - b.cell.vectors[i][j]) > 1e-6),
    )
  )
    throw Error("需要相同晶胞、相同有序元素与约束，且中间像数为 1–32");
  const steps = a.atoms.map((atom, i) => {
    const image = minimumImage(
      { cell: a.cell },
      cart(a, atom),
      cart(b, b.atoms[i]),
    ).image;
    return atom.f.map((x, k) => b.atoms[i].f[k] + image[k] - x);
  });
  return Array.from({ length: n + 2 }, (_, i) => ({
    ...a,
    title: "NEB image " + i,
    atoms: a.atoms.map((x, j) => ({
      ...x,
      f: x.f.map((v, k) => v + (steps[j][k] * i) / (n + 1)),
    })),
  }));
}
export function adsorption(complex, surface, reference, count) {
  [complex, surface, reference, count].forEach((x) => {
    if (x === null || x === undefined || String(x).trim() === "")
      throw Error("请填入三项同口径总能及参考物系数");
  });
  const n = num(count);
  if (n <= 0) throw Error("计量系数必须大于零");
  return num(complex) - num(surface) - n * num(reference);
}
export function grid(raw) {
  const l = raw.replace(/\r/g, "").split("\n");
  if (l.length < 10) throw Error("体数据不完整");
  const counts = l[6].trim().split(/\s+/).map(num);
  if (!counts.every((x) => Number.isInteger(x) && x > 0))
    throw Error("体数据要求带元素名的 VASP 5/6 头");
  let j =
    8 + (l[7].trim().match(/^s/i) ? 1 : 0) + counts.reduce((a, b) => a + b, 0);
  const s = parsePoscar(l.slice(0, j).join("\n"));
  while (j < l.length && !l[j].trim()) j++;
  const dims = (l[j++] ?? "").trim().split(/\s+/).map(num);
  if (dims.length !== 3 || dims.some((x) => !Number.isInteger(x) || x < 1))
    throw Error("体数据网格无效");
  const n = dims.reduce((a, b) => a * b);
  if (n > 4000000) throw Error("本地预览最多支持 400 万个网格点");
  const values = new Float64Array(n);
  let i = 0;
  while (j < l.length && i < n) {
    for (const w of l[j++].trim().split(/\s+/).filter(Boolean)) {
      if (i >= n) throw Error("首个网格数据块长度不符");
      values[i++] = num(w);
    }
  }
  if (i !== n) throw Error("体数据首块截断");
  return {
    s,
    dims,
    values,
    additional: l.slice(j).some((s) => s.trim()),
    volume: Math.abs(
      dot3(s.cell.vectors[0], cross3(...s.cell.vectors.slice(1))),
    ),
  };
}
export function planar(g, type = "CHGCAR") {
  const [nx, ny, nz] = g.dims,
    unit = type === "CHGCAR" ? g.volume : 1;
  const [a, b, c] = g.s.cell.vectors,
    h = Math.abs(dot3(c, cross3(a, b))) / norm3(cross3(a, b));
  return Array.from({ length: nz }, (_, k) => {
    let sum = 0;
    for (let i = k * nx * ny; i < (k + 1) * nx * ny; i++) sum += g.values[i];
    return { z: (k * h) / nz, value: sum / (nx * ny * unit) };
  });
}
export function difference(gs) {
  if (gs.length !== 3) throw Error("差分需要总体系、基底和片段三个 CHGCAR");
  const [full, a, b] = gs;
  for (const g of [a, b])
    if (
      g.dims.some((v, i) => v !== full.dims[i]) ||
      g.s.cell.vectors.some((v, i) =>
        v.some((x, j) => Math.abs(x - full.s.cell.vectors[i][j]) > 1e-6),
      )
    )
      throw Error("晶胞或 FFT 网格不一致，不能逐点相减");
  const values = full.values.map((v, i) => v - a.values[i] - b.values[i]);
  return {
    ...full,
    values,
    integral: values.reduce((x, y) => x + y, 0) / values.length,
  };
}
