import {
  cartesianToFractional,
  fractionalToCartesian,
  cellInverse,
  dot3,
  cross3,
  norm3,
  minimumImage,
} from "./lattice.mjs";
export const numberPattern =
  "[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[EeDd][+-]?\\d+)?";
const numeric = new RegExp("^" + numberPattern + "$");
export function num(s) {
  if (!numeric.test(String(s).trim())) throw Error("无效数值 " + s);
  const v = Number(String(s).replace(/[dD]/, "e"));
  if (!Number.isFinite(v)) throw Error("数值超出范围");
  return v;
}
const symbols =
  "H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og".split(
    " ",
  );
export function element(s) {
  if (!symbols.includes(s)) throw Error("需要有效的化学元素符号，收到 " + s);
  return s;
}
const words = (s) => (s ?? "").trim().split(/\s+/).filter(Boolean);
const entries = (s) => words((s ?? "").split(/[!#]/)[0]);
function triple(a) {
  if (a.length < 3) throw Error("缺少三维坐标或晶格向量");
  return a.slice(0, 3).map(num);
}
export function parsePoscar(text, legacySymbols = []) {
  const lines = text.replace(/\r/g, "").split("\n");
  if (lines.length < 8) throw Error("POSCAR 文件不完整");
  const scales = entries(lines[1]).map(num);
  if (
    ![1, 3].includes(scales.length) ||
    scales.includes(0) ||
    (scales.length === 3 && scales.some((x) => x < 0))
  )
    throw Error("POSCAR 缩放行需要一个非零数，或三个正的分量");
  let vectors = lines.slice(2, 5).map((s) => triple(entries(s)));
  const rawVolume = Math.abs(dot3(vectors[0], cross3(vectors[1], vectors[2])));
  if (rawVolume < 1e-10) throw Error("晶胞体积为零");
  const scale =
    scales.length === 3
      ? scales
      : Array(3).fill(
          scales[0] > 0 ? scales[0] : Math.cbrt(-scales[0] / rawVolume),
        );
  vectors = vectors.map((row) => row.map((v, k) => v * scale[k]));
  const cell = { vectors, pbc: [true, true, true] };
  cellInverse(cell);
  let j = 5,
    species = entries(lines[j]);
  if (species.every((t) => /^\d+$/.test(t))) {
    species = legacySymbols;
    if (!species.length)
      throw Error("VASP 4 文件没有元素行，请先补全元素符号或提供势元数据");
  } else j++;
  species.forEach(element);
  const counts = entries(lines[j++]).map((s) => {
    if (!/^\d+$/.test(s) || !Number.isSafeInteger(Number(s)) || Number(s) < 1)
      throw Error("原子计数无效");
    return Number(s);
  });
  if (
    counts.length !== species.length ||
    new Set(species).size !== species.length
  )
    throw Error("元素与计数必须逐项对应，重复元素组需先核实势种类");
  const count = counts.reduce((a, b) => a + b, 0);
  if (count > 100000) throw Error("单结构上限为十万个原子");
  const selective = /^\s*s/i.test(lines[j] ?? "");
  if (selective) j++;
  const mode = (lines[j++] ?? "").trim();
  if (!/^[dDckCK]/.test(mode)) throw Error("缺少 Direct 或 Cartesian 坐标模式");
  const atoms = [];
  for (let g = 0; g < species.length; g++)
    for (let n = 0; n < counts[g]; n++) {
      const a = entries(lines[j++]);
      let f = triple(a);
      if (!/^d/i.test(mode))
        f = cartesianToFractional(
          cell,
          f.map((v, k) => v * scale[k]),
        );
      if (
        selective &&
        (a.length < 6 || !a.slice(3, 6).every((t) => /^[tf]$/i.test(t)))
      )
        throw Error("Selective dynamics 需要每个原子的三个 T/F 标记");
      atoms.push({
        id: atoms.length + 1,
        el: species[g],
        f,
        flags: selective
          ? a.slice(3, 6).map((t) => /^t$/i.test(t))
          : [true, true, true],
      });
    }
  const tail = lines.slice(j).join("\n").trim();
  if (
    tail &&
    lines[j]?.trim() &&
    entries(lines[j]).length >= 3 &&
    entries(lines[j])
      .slice(0, 3)
      .every((x) => numeric.test(x))
  )
    throw Error("坐标行多于声明计数；速度块需有明确分隔");
  return {
    title: lines[0],
    cell,
    atoms,
    species,
    hasTail: Boolean(tail),
    selective,
  };
}
export function writePoscar(s) {
  const order = [
    ...new Set([...s.species, ...s.atoms.map((a) => a.el)]),
  ].filter((el) => s.atoms.some((a) => a.el === el));
  const atoms = order.flatMap((el) => s.atoms.filter((a) => a.el === el));
  if (!atoms.length) throw Error("结构必须含有原子");
  const fmt = (row) => row.map((x) => num(x).toFixed(10)).join(" ");
  const flags = s.selective || atoms.some((a) => a.flags.some((x) => !x));
  return (
    [
      s.title,
      "1.0",
      ...s.cell.vectors.map(fmt),
      order.join(" "),
      order.map((el) => atoms.filter((a) => a.el === el).length).join(" "),
      ...(flags ? ["Selective dynamics"] : []),
      "Direct",
      ...atoms.map(
        (a) =>
          fmt(a.f) +
          (flags ? "  " + a.flags.map((x) => (x ? "T" : "F")).join(" ") : ""),
      ),
    ].join("\n") + "\n"
  );
}
export function cart(s, a) {
  return fractionalToCartesian(s.cell, a.f);
}
export function measure(s, i, j) {
  if (!s.atoms[i] || !s.atoms[j]) throw Error("请选择两个有效原子");
  return minimumImage(
    { cell: s.cell },
    cart(s, s.atoms[i]),
    cart(s, s.atoms[j]),
  );
}
export function supercell(s, reps) {
  if (
    reps.length !== 3 ||
    !reps.every((n) => Number.isInteger(n) && n >= 1 && n <= 12) ||
    s.atoms.length * reps.reduce((a, b) => a * b) > 10000
  )
    throw Error("超胞倍数须为 1–12 的整数且总数不超过 10000");
  const atoms = [];
  for (const a of s.atoms)
    for (let x = 0; x < reps[0]; x++)
      for (let y = 0; y < reps[1]; y++)
        for (let z = 0; z < reps[2]; z++)
          atoms.push({
            ...a,
            id: atoms.length + 1,
            sourceIndex: a.id,
            f: a.f.map((v, k) => (v + [x, y, z][k]) / reps[k]),
          });
  return {
    ...s,
    atoms,
    cell: {
      ...s.cell,
      vectors: s.cell.vectors.map((v, k) => v.map((x) => x * reps[k])),
    },
  };
}
export function slabInfo(s) {
  const [a, b, c] = s.cell.vectors;
  const normal = cross3(a, b),
    height = Math.abs(dot3(normal, c)) / norm3(normal);
  const zs = s.atoms.map((a) => ((a.f[2] % 1) + 1) % 1).sort((a, b) => a - b);
  let gap = -1,
    start = 0;
  for (let i = 0; i < zs.length; i++) {
    const next = i + 1 === zs.length ? zs[0] + 1 : zs[i + 1],
      delta = next - zs[i];
    if (delta > gap) {
      gap = delta;
      start = next % 1;
    }
  }
  return {
    height,
    gap: gap * height,
    start,
    depth: (a) => ((((a.f[2] - start) % 1) + 1) % 1) * height,
  };
}
export function parseIncar(raw) {
  const tags = Object.create(null),
    duplicates = [],
    unparsed = [];
  for (const line of raw.split(/\r?\n/)) {
    const before = line.split(/[!#]/)[0];
    for (const part of before.split(";")) {
      if (!part.trim()) continue;
      const match = part.match(/^\s*([A-Za-z][\w]*)\s*=\s*(.*?)\s*$/);
      if (!match || !match[2]) {
        unparsed.push(part.trim());
        continue;
      }
      const key = match[1].toUpperCase();
      if (key in tags) duplicates.push(key);
      tags[key] = match[2];
    }
  }
  return { tags, duplicates, unparsed };
}
export function setTag(raw, key, value) {
  key = key.toUpperCase();
  if (
    !/^[A-Z][A-Z0-9_]*$/.test(key) ||
    /[\r\n;!#]/.test(value) ||
    !value.trim()
  )
    throw Error("标签或参数值格式无效");
  let found = false;
  const out = raw
    .split(/(\r?\n)/)
    .map((line) => {
      const pos = line.search(/[!#]/),
        body = pos < 0 ? line : line.slice(0, pos),
        comment = pos < 0 ? "" : line.slice(pos);
      return (
        body
          .split(";")
          .map((p) => {
            const m = p.match(/^(\s*)([a-z]\w*)(\s*=\s*)(.*?)(\s*)$/i);
            if (!m || m[2].toUpperCase() !== key) return p;
            found = true;
            return m[1] + m[2] + m[3] + value.trim() + m[5];
          })
          .join(";") + comment
      );
    })
    .join("");
  return found
    ? out
    : out +
        (out && !out.endsWith("\n") ? "\n" : "") +
        key +
        " = " +
        value.trim() +
        "\n";
}
export function normalized(tag, value) {
  if (tag === "SYSTEM") return value.trim();
  const tokens = words(value),
    arr = [];
  for (const token of tokens) {
    const rep = token.match(/^(\d+)\*(.+)$/),
      n = rep ? Number(rep[1]) : 1,
      t = rep ? rep[2] : token;
    if (n > 100000 || arr.length + n > 100000) throw Error("参数数组过长");
    const val = numeric.test(t)
      ? num(t)
      : /^(?:\.?(?:true|false)\.?|t|f)$/i.test(t)
        ? /^\.?t/i.test(t)
        : t.toUpperCase();
    for (let i = 0; i < n; i++) arr.push(val);
  }
  return arr;
}
export function diffIncar(left, right) {
  const a = parseIncar(left).tags,
    b = parseIncar(right).tags;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .sort()
    .map((k) => ({
      key: k,
      left: a[k] ?? null,
      right: b[k] ?? null,
      status: !(k in a)
        ? "新增"
        : !(k in b)
          ? "移除"
          : JSON.stringify(normalized(k, a[k])) ===
              JSON.stringify(normalized(k, b[k]))
            ? "等价"
            : "更改",
    }));
}
export function parseKpoints(raw) {
  const l = raw.trim().split(/\r?\n/);
  if (l.length < 3) throw Error("KPOINTS 截断");
  const n = num(l[1].trim()),
    mode = l[2].trim();
  if (!Number.isInteger(n) || n < 0) throw Error("k 点数量无效");
  if (!n) {
    if (!/^[gm]/i.test(mode))
      throw Error("当前支持 Gamma 和 Monkhorst-Pack 三轴网格，请检查自动模式");
    const grid = triple(entries(l[3])),
      shift = l[4]?.trim() ? triple(entries(l[4])) : [0, 0, 0];
    if (!grid.every((v) => Number.isInteger(v) && v > 0))
      throw Error("网格必须为正整数");
    return {
      kind: "mesh",
      mode: /^g/i.test(mode) ? "Gamma" : "Monkhorst-Pack",
      grid,
      shift,
    };
  }
  const lm = /^l/i.test(mode),
    coordinate = lm ? l[3] : mode;
  if (!/^\s*[rck]/i.test(coordinate ?? "")) throw Error("k 点坐标模式无效");
  const rows = l.slice(lm ? 4 : 3).filter((t) => t.trim());
  if ((lm && (rows.length < 2 || rows.length % 2)) || (!lm && rows.length < n))
    throw Error("k 点行数不完整");
  const points = (lm ? rows : rows.slice(0, n)).map((row) => {
    const w = entries(row);
    const p = triple(w);
    if (!lm) p.push(num(w[3]));
    return p;
  });
  return {
    kind: lm ? "line" : "explicit",
    mode: coordinate.trim(),
    count: n,
    points,
  };
}
export function potMetadata(raw) {
  const rows = [];
  for (const l of raw.split(/\r?\n/)) {
    const title = l.match(/\bTITEL\s*=\s*(.+)/i);
    if (title) {
      const desc = title[1].trim(),
        m = desc.match(/\b([A-Z][a-z]?)(?:_[A-Za-z0-9]+)?(?=\s|$)/);
      if (!m) throw Error("不能识别 TITEL 元素");
      rows.push({
        element: element(m[1]),
        title: desc,
        enmax: null,
        zval: null,
      });
    }
    if (rows.length) {
      for (const [key, re] of [
        ["enmax", /\bENMAX\s*=\s*([^;\s]+)/],
        ["zval", /\bZVAL\s*=\s*([^;\s]+)/],
      ]) {
        const m = l.match(re);
        if (m) rows.at(-1)[key] = num(m[1]);
      }
    }
  }
  if (!rows.length) throw Error("未找到 TITEL 元数据");
  return rows;
}
