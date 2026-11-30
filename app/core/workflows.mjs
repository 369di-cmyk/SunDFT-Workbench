import {
  parseIncar,
  parseKpoints,
  parsePoscar,
  setTag,
  normalized,
  num,
} from "./inputs.mjs";
import { catalog } from "./catalog.mjs";
export function inspect(p) {
  const issues = [],
    add = (level, code, message) => issues.push({ level, code, message });
  let s, k;
  try {
    s = parsePoscar(
      p.poscar,
      p.pot?.map((v) => v.element),
    );
  } catch (e) {
    add("错误", "POSCAR", e.message);
  }
  try {
    k = parseKpoints(p.kpoints);
  } catch (e) {
    add("错误", "KPOINTS", e.message);
  }
  const { tags: t, duplicates, unparsed } = parseIncar(p.incar);
  if (!Object.keys(t).length) add("错误", "INCAR", "没有可识别的参数");
  for (const key of new Set(duplicates))
    add("错误", key, "同一标签重复定义，请保留一个明确的值");
  for (const part of unparsed)
    add("错误", "INCAR", "无法解释的赋值行：" + part);
  for (const key of Object.keys(t))
    if (!catalog[key]) add("提示", key, "保留原文；此版本暂无本地参数卡");
  const numericKeys =
    "ENCUT EDIFF EDIFFG IBRION NSW ISIF ISMEAR SIGMA ISPIN NELM NEDOS LORBIT ICHARG ISTART KPAR NCORE IMAGES POTIM IDIPOL".split(
      " ",
    );
  for (const key of numericKeys) {
    if (!(key in t)) continue;
    try {
      const n = num(t[key]);
      if (
        ["ENCUT", "EDIFF", "KPAR", "NCORE", "NELM", "NEDOS"].includes(key) &&
        n <= 0
      )
        throw Error();
      if (["NSW", "SIGMA", "IMAGES"].includes(key) && n < 0) throw Error();
      if (
        [
          "IBRION",
          "NSW",
          "ISIF",
          "ISMEAR",
          "ISPIN",
          "KPAR",
          "NCORE",
          "IMAGES",
          "NELM",
          "NEDOS",
          "ICHARG",
          "ISTART",
          "IDIPOL",
          "LORBIT",
        ].includes(key) &&
        !Number.isInteger(n)
      )
        throw Error();
      if (key === "ISPIN" && ![1, 2].includes(n)) throw Error();
    } catch {
      add("错误", key, "该标签的数值格式或范围无效");
    }
  }
  if (!p.pot?.length)
    add(
      "待核实",
      "POTCAR",
      "尚未核对赝势。运行前需在有许可的环境组装并核对元素顺序。",
    );
  else if (s) {
    if (s.species.join(" ") !== p.pot.map((x) => x.element).join(" "))
      add("错误", "POTCAR", "势的元素顺序与 POSCAR 不一致");
    const max = Math.max(...p.pot.map((x) => x.enmax ?? 0));
    if (t.ENCUT && Number(t.ENCUT) < max)
      add("注意", "ENCUT", "截断能低于所选势的最大 ENMAX " + max + " eV");
  }
  if (k?.kind === "line" && Number(t.NSW) > 0)
    add("错误", "KPOINTS", "线模式能带路径不能代替弛豫所需的布里渊区采样");
  if (k?.kind === "line" && Number(t.ICHARG) !== 11)
    add("注意", "ICHARG", "线模式路径请核实是否读取了前一步收敛的电荷密度");
  if (t.KSPACING && k)
    add("提示", "KSPACING", "同时存在 KPOINTS，显式文件优先");
  if (t.ISIF && [3, 6, 7, 8].includes(Number(t.ISIF)) && p.context === "slab")
    add("注意", "ISIF", "晶胞自由度包含体积变化，可能改变 slab 的真空层");
  if (Number(t.NSW) > 0 && Number(t.IBRION) === -1)
    add("注意", "IBRION", "NSW 与固定离子算法组合，请确认任务类型");
  if (t.EDIFFG !== undefined && Number(t.EDIFFG) >= 0)
    add(
      "提示",
      "EDIFFG",
      Number(t.EDIFFG) === 0
        ? "零值运行到 NSW，不启用能量或力停止条件"
        : "正值检查离子步能量变化，单位 eV",
    );
  if (Number(t.ICHARG) === 11)
    add("待核实", "CHGCAR", "固定电荷计算需要前一步兼容的 CHGCAR");
  if (s && t.MAGMOM) {
    try {
      const vals = normalized("MAGMOM", t.MAGMOM),
        vector = [t.LNONCOLLINEAR, t.LSORBIT].some((x) =>
          /^\.?t/i.test(x ?? ""),
        );
      if (
        vals.length !== s.atoms.length * (vector ? 3 : 1) ||
        !vals.every((x) => typeof x === "number")
      )
        add("错误", "MAGMOM", "磁矩分量数与当前原子顺序或自旋模式不符");
    } catch (e) {
      add("错误", "MAGMOM", e.message);
    }
  }
  for (const key of ["LDAUL", "LDAUU", "LDAUJ"])
    if (s && t[key] && normalized(key, t[key]).length !== s.species.length)
      add("错误", key, "数组长度应与势种类数相同");
  if (
    k?.kind === "mesh" &&
    Number(t.ISMEAR) === -5 &&
    k.grid.reduce((a, b) => a * b) < 4
  )
    add("错误", "ISMEAR", "当前网格的 k 点数不足以构成四面体");
  if (s?.hasTail)
    add(
      "注意",
      "CONTCAR",
      "原始文本保留了坐标后的附加数据。结构编辑仅导出几何，需单独处理速度或预测器块。",
    );
  return issues;
}
const details = {
  relax: {
    dir: "01_relax",
    label: "几何弛豫",
    from: null,
    tags: { IBRION: "2", NSW: "80" },
    why: "在规则网格优化原子位置。核实电子、离子停止条件和残余力。",
  },
  static: {
    dir: "02_static",
    label: "静态自洽",
    from: "relax",
    tags: { IBRION: "-1", NSW: "0", LCHARG: ".TRUE." },
    why: "用已验收的弛豫几何，重新自洽并生成 CHGCAR。",
  },
  dos: {
    dir: "03_dos",
    label: "态密度",
    from: "static",
    tags: { IBRION: "-1", NSW: "0", LORBIT: "11", NEDOS: "2001", ICHARG: "11" },
    why: "读取静态几何与电荷，核实规则网格密度及投影设置。",
  },
  bands: {
    dir: "04_bands",
    label: "能带路径",
    from: "static",
    tags: { IBRION: "-1", NSW: "0", ICHARG: "11" },
    why: "读取静态几何与电荷，请按实际晶胞提供线模式路径。",
  },
};
export const workflowChoices = {
  electronic: ["relax", "static", "dos", "bands"],
  relax: ["relax"],
  dos: ["relax", "static", "dos"],
  bands: ["relax", "static", "bands"],
  single: ["static"],
};
export function resources(r, tags = {}) {
  const n = (k, min, max) => {
    const v = Number(r[k]);
    if (!Number.isSafeInteger(v) || v < min || v > max)
      throw Error(k + " 超出允许的整数范围");
    return v;
  };
  const nodes = n("nodes", 1, 65536),
    perNode = n("perNode", 1, 65536),
    total = n("total", 1, 10000000),
    threads = n("threads", 1, 1024);
  if (total !== nodes * perNode)
    throw Error("MPI 总进程数必须等于节点数 × 每节点进程数");
  if (
    !/^(?:\d{1,3}:)[0-5]\d:[0-5]\d$/.test(r.time) ||
    /^0+:00:00$/.test(r.time)
  )
    throw Error("时限请用非零 HH:MM:SS");
  if (r.partition && !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(r.partition))
    throw Error("分区名含无效字符");
  const kpar = Number(tags.KPAR ?? 1),
    ncore = Number(tags.NCORE ?? 1);
  if (
    !Number.isInteger(kpar) ||
    kpar < 1 ||
    !Number.isInteger(ncore) ||
    ncore < 1 ||
    total % kpar ||
    (total / kpar) % ncore
  )
    throw Error("KPAR 和 NCORE 必须整除可用的 MPI 分组");
  if (!["vasp_std", "vasp_gam", "vasp_ncl"].includes(r.engine))
    throw Error("请选择已支持的 VASP 可执行文件名");
  if (
    r.engine !== "vasp_ncl" &&
    [tags.LSORBIT, tags.LNONCOLLINEAR].some((x) => /^\.?t/i.test(x ?? ""))
  )
    throw Error("SOC 或非共线设置需要 vasp_ncl");
  return { nodes, perNode, total, threads };
}
export const defaults = {
  nodes: 1,
  perNode: 8,
  total: 8,
  threads: 1,
  time: "02:00:00",
  partition: "",
  engine: "vasp_std",
};
export function script(r, tags = {}, job = "electrochem") {
  if (!/^[a-zA-Z0-9_-]+$/.test(job)) throw Error("任务名无效");
  const { nodes, perNode, total, threads } = resources(r, tags);
  return [
    "#!/usr/bin/env bash",
    "#SBATCH --job-name=" + job,
    "#SBATCH --nodes=" + nodes,
    "#SBATCH --ntasks-per-node=" + perNode,
    "#SBATCH --ntasks=" + total,
    "#SBATCH --cpus-per-task=" + threads,
    "#SBATCH --time=" + r.time,
    ...(r.partition ? ["#SBATCH --partition=" + r.partition] : []),
    "#SBATCH --output=slurm-%j.out",
    "set -euo pipefail",
    'cd "\${SLURM_SUBMIT_DIR:?Please submit from the stage directory}"',
    'export OMP_NUM_THREADS="\${SLURM_CPUS_PER_TASK:-1}"',
    "for f in INCAR POSCAR KPOINTS POTCAR; do",
    '  [[ -s "$f" ]] || { echo "Missing $f" >&2; exit 2; }',
    "done",
    ...(+tags.ICHARG === 11
      ? ['[[ -s CHGCAR ]] || { echo "Missing upstream CHGCAR" >&2; exit 2; }']
      : []),
    "command -v " +
      r.engine +
      ' >/dev/null || { echo "Load the VASP module first" >&2; exit 3; }',
    "exec srun " + r.engine,
    "",
  ]
    .join("\n")
    .replaceAll("\\$", "$");
}
export function stages(kind) {
  const keys = workflowChoices[kind];
  if (!keys) throw Error("未知工作流");
  return keys.map((k) => ({
    ...details[k],
    key: k,
    from: keys.includes(details[k].from) ? details[k].from : null,
  }));
}
export function exportWorkflow(p, kind, r, bandPath = "") {
  const errors = inspect(p).filter((x) => x.level === "错误");
  if (errors.length)
    throw Error(errors.map((x) => x.code + " " + x.message).join("\n"));
  const sourceK = parseKpoints(p.kpoints);
  if (sourceK.kind !== "mesh")
    throw Error(
      "基础工作流须使用规则网格；请在能带路径栏另行提供线模式 KPOINTS",
    );
  if (
    r.engine === "vasp_gam" &&
    (sourceK.grid.some((x) => x !== 1) ||
      sourceK.shift.some(Boolean) ||
      stages(kind).some((s) => s.key === "bands"))
  )
    throw Error("vasp_gam 只支持单 Γ 点，请改用 vasp_std");
  if (bandPath.trim() && parseKpoints(bandPath).kind !== "line")
    throw Error("能带路径必须是 line-mode KPOINTS");
  const files = {},
    list = stages(kind);
  for (const st of list) {
    const path = st.dir + "/";
    let incar = p.incar;
    const original = parseIncar(incar).tags;
    for (const [k, v] of Object.entries(st.tags)) {
      if (
        st.key === "relax" &&
        ((k === "IBRION" && [1, 2, 3].includes(Number(original[k]))) ||
          (k === "NSW" && Number(original[k]) > 0))
      )
        continue;
      incar = setTag(incar, k, v);
    }
    if (st.key === "relax" || st.key === "static") {
      incar = setTag(setTag(incar, "ICHARG", "2"), "ISTART", "0");
    } else {
      incar = setTag(incar, "ISTART", "0");
    }
    const t = parseIncar(incar).tags;
    files[path + "INCAR"] = incar;
    if (!st.from) files[path + "POSCAR"] = p.poscar;
    if (st.key !== "bands") files[path + "KPOINTS"] = p.kpoints;
    else if (bandPath.trim()) files[path + "KPOINTS"] = bandPath;
    files[path + "submit.sh"] = script(r, t, st.dir);
    const parent = details[st.from]?.dir;
    const transfer =
      st.from === "relax"
        ? "确认上游离子收敛后，将 " + parent + "/CONTCAR 复制为本目录 POSCAR。"
        : st.from === "static"
          ? "确认上游静态电子收敛后，从 " + parent + " 复制 POSCAR 和 CHGCAR。"
          : "使用当前项目的 POSCAR。";
    files[path + "步骤说明.txt"] =
      [
        st.label,
        st.why,
        transfer,
        ...(st.key === "bands" && !bandPath.trim()
          ? ["必需：自行添加与你的结构相符的线模式 KPOINTS。"]
          : []),
        "在有授权的环境自行准备正确的 POTCAR，核实本目录全部输入。",
        "在集群加载 VASP 模块，进入本目录后运行 sbatch submit.sh。",
      ].join("\n") + "\n";
  }
  files["工作流.json"] = JSON.stringify(
    {
      schema: 1,
      name: p.name,
      stages: list.map((x) => ({
        stage: x.dir,
        needs: details[x.from]?.dir ?? null,
      })),
      potentials: p.pot ?? [],
      issues: inspect(p),
    },
    null,
    2,
  );
  return files;
}
