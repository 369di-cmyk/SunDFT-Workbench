import { extraPanel } from "./extras.mjs";
import { vacuum } from "./core/tools.mjs";
import {
  parseIncar,
  parsePoscar,
  parseKpoints,
  potMetadata,
  setTag,
  diffIncar,
  normalized,
  writePoscar,
  supercell,
  slabInfo,
  measure,
  element,
  num,
} from "./core/inputs.mjs";
import { cellParameters } from "./core/lattice.mjs";
import { catalog, initial, templates } from "./core/catalog.mjs";
import {
  inspect,
  stages,
  script,
  resources,
  exportWorkflow,
} from "./core/workflows.mjs";
import { zip, newProject, projectJSON, readProject } from "./core/files.mjs";
import { interpolate } from "./core/results.mjs";
import { analysisPanel, dataType, decodeData } from "./analysis.mjs";
import { viewer, esc, colors } from "./view.mjs";
const $ = (sel) => document.querySelector(sel),
  all = (sel) => [...document.querySelectorAll(sel)];
const pages = [
  ["home", "⌂", "项目概览"],
  ["inputs", "≡", "输入与体检"],
  ["structure", "◇", "晶体结构"],
  ["flow", "⇢", "工作流与 Slurm"],
  ["results", "∿", "结果分析"],
  ["extras", "⊞", "扫描与续算"],
  ["library", "▤", "参数手册"],
];
const headers = {
  extras: ["扫描与续算", "规划参数收敛测试、比较计算方法、检查续算条件。"],
  home: ["项目概览", "当前项目的结构、输入文件和计算准备状态。"],
  inputs: ["输入与体检", "保留原文，逐项核对参数和模板差异。"],
  structure: ["晶体结构", "检查周期镜像、原子约束和表面几何。"],
  flow: ["工作流与 Slurm", "逐步准备计算目录，明确上游文件和运行资源。"],
  results: ["结果分析", "从已有输出读取数据、绘图和导出。"],
  library: ["参数手册", "查阅中文参数释义与 VASP 官方文档。"],
  about: ["关于和引用", "版本、原作者、修改者和反馈渠道。"],
};
const pkey = "sundft.project.v1";
let p = newProject(),
  recovery = "",
  storageError = "",
  page = "home",
  editor = "incar",
  compare = templates.bulk,
  compareName = "bulk",
  tagKey = "EDIFFG",
  mode = { col: 1 },
  data = {},
  tab = "semantic";
try {
  const saved = localStorage.getItem(pkey);
  if (saved) p = readProject(saved);
} catch (e) {
  recovery = "自动保存无法读取。可从备份或 .sundft.json 项目恢复。";
  try {
    const bak = localStorage.getItem(pkey + ".backup");
    if (bak) {
      p = readProject(bak);
      recovery = "已从上一次有效备份恢复。";
    }
  } catch {}
}
const undo = [],
  redo = [];
let mounted = null,
  timer;
const camera = {
  yaw: 0.61,
  pitch: 0.53,
  zoom: 1,
  images: true,
  links: true,
  cutoff: 2.35,
  selected: [],
};
const notify = (t) => {
  clearTimeout(timer);
  $("#toast").textContent = t;
  timer = setTimeout(() => ($("#toast").textContent = ""), 7000);
};
function persist() {
  try {
    const prev = localStorage.getItem(pkey);
    if (prev) {
      try {
        readProject(prev);
        localStorage.setItem(pkey + ".backup", prev);
      } catch {}
    }
    localStorage.setItem(pkey, projectJSON(p));
    storageError = "";
  } catch (e) {
    storageError = "本机自动保存失败，请导出项目备份。";
    notify(storageError);
  }
}
function checkpoint(q, why) {
  q = readProject(q);
  undo.push(projectJSON(p));
  if (undo.length > 30) undo.shift();
  redo.length = 0;
  q.history = [...q.history, why].slice(-100);
  p = q;
  persist();
  render();
}
function change(why, fn) {
  const q = readProject(p);
  fn(q);
  checkpoint(q, why);
}
function navigate(k) {
  page = k;
  render();
  window.scrollTo(0, 0);
}
const act = (id, fn) => {
  const e = $("#" + id);
  if (e)
    e.onclick = async () => {
      try {
        await fn();
      } catch (err) {
        notify(err.message);
      }
    };
};
async function save(name, data) {
  if (typeof data === "string") data = new TextEncoder().encode(data);
  if (window.sunDesktop) {
    if (await window.sunDesktop.save(name, data)) notify("已保存 " + name);
  } else {
    const u = URL.createObjectURL(new Blob([data]));
    const a = document.createElement("a");
    a.href = u;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 10000);
  }
}
function restoreStack(a, b) {
  if (!a.length) return;
  b.push(projectJSON(p));
  p = readProject(a.pop());
  camera.selected = [];
  data = {};
  persist();
  render();
}
$("#undo").onclick = () => restoreStack(undo, redo);
$("#redo").onclick = () => restoreStack(redo, undo);
$("#about").onclick = () => navigate("about");
$("#import").onclick = () => $("#files").click();
$("#theme").value = localStorage.getItem("sundft.theme") || "sage";
document.body.dataset.theme = $("#theme").value;
$("#theme").onchange = (e) => {
  document.body.dataset.theme = e.target.value;
  localStorage.setItem("sundft.theme", e.target.value);
  mounted?.draw();
};
function parseS() {
  return parsePoscar(
    p.poscar,
    p.pot.map((x) => x.element),
  );
}
function importedName(n) {
  const k = n.toUpperCase();
  if (k === "POTCAR" || k.startsWith("POTCAR.")) return "pot";
  if (
    k === "POSCAR" ||
    k === "CONTCAR" ||
    /^(POSCAR|CONTCAR)[._-]/.test(k) ||
    /\.(POSCAR|VASP)$/.test(k)
  )
    return "poscar";
  if (k === "INCAR" || k.startsWith("INCAR.")) return "incar";
  if (k === "KPOINTS" || k.startsWith("KPOINTS.")) return "kpoints";
  return null;
}
async function digest(buf) {
  const h = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(h)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
async function importFiles(files) {
  if (!files.length) return;
  const project = files.find((f) => /\.sundft\.json$/i.test(f.name));
  if (project) {
    if (files.length !== 1) throw Error("项目包请单独打开");
    if (project.size > 32 * 1024 * 1024) throw Error("项目包超出本地限额");
    const opened = readProject(await project.text());
    checkpoint(opened, "打开便携项目");
    camera.selected = [];
    data = {};
    navigate("home");
    notify("已打开 " + p.name);
    return;
  }
  let q = readProject(p);
  if (
    q.example &&
    files.some((f) =>
      ["incar", "poscar", "kpoints"].includes(importedName(f.name)),
    )
  ) {
    q.name = "导入的 VASP 项目";
    q.example = false;
    q.incar = "";
    q.poscar = "";
    q.kpoints = "";
    q.pot = [];
    q.original = { incar: "", poscar: "", kpoints: "" };
  }
  const found = new Set(),
    staged = {};
  let inputChanged = false;
  for (const file of files) {
    if (file.size > 48 * 1024 * 1024)
      throw Error(file.name + " 超过单文件 48 MiB 本地预览上限");
    const key = importedName(file.name) ?? dataType(file.name);
    if (!key)
      throw Error("无法识别文件 " + file.name + "，请保留 VASP 标准文件名");
    if (found.has(key)) throw Error("选中了同类文件，请逐个指定：" + key);
    found.add(key);
    const bytes = await file.arrayBuffer(),
      txt = new TextDecoder().decode(bytes);
    if (key === "pot") {
      q.pot = potMetadata(txt);
      inputChanged = true;
    } else if (["incar", "poscar", "kpoints"].includes(key)) {
      q[key] = txt;
      q.original[key] = txt;
      inputChanged = true;
    } else
      staged[key] = {
        data: decodeData(key, txt),
        source: file.name,
        sha256: await digest(bytes),
      };
  }
  if (inputChanged) {
    checkpoint(q, "导入 " + [...found].join("、"));
    camera.selected = [];
    data = {};
  }
  if (Object.keys(staged).length) {
    if (Object.values(data).some((x) => x.source.includes("合成教学")))
      data = {};
    Object.assign(data, staged);
    mode.type = Object.keys(staged)[0];
    navigate("results");
  } else navigate("inputs");
  notify("已导入 " + files.length + " 个文件");
}
$("#files").onchange = async (e) => {
  try {
    await importFiles([...e.target.files]);
  } catch (err) {
    notify(err.message);
  } finally {
    e.target.value = "";
  }
};
document.ondragover = (e) => e.preventDefault();
document.ondrop = async (e) => {
  e.preventDefault();
  try {
    await importFiles([...e.dataTransfer.files]);
  } catch (err) {
    notify(err.message);
  }
};
const panel = (title, content, sub = "") =>
  '<section class="panel"><div class="panelhead"><h2>' +
  esc(title) +
  "</h2><small>" +
  esc(sub) +
  "</small></div>" +
  content +
  "</section>";
const btn = (id, name, kind = "") =>
  '<button id="' + id + '" class="' + kind + '">' + name + "</button>";
const opt = (value, label, selected) =>
  '<option value="' +
  esc(value) +
  '"' +
  (value === selected ? " selected" : "") +
  ">" +
  esc(label) +
  "</option>";
const textArea = (id, val, rows = 11) =>
  '<textarea id="' +
  id +
  '" class="code" rows="' +
  rows +
  '" spellcheck="false">' +
  esc(val) +
  "</textarea>";
const kv = (k, v) =>
  '<div class="metric"><b>' + esc(v) + "</b><span>" + esc(k) + "</span></div>";
const issueList = (issues) =>
  issues.length
    ? issues
        .map(
          (i) =>
            '<div class="issue"><span class="pill ' +
            (i.level === "错误"
              ? "bad"
              : ["注意", "待核实"].includes(i.level)
                ? "warn"
                : "") +
            '">' +
            esc(i.level) +
            "</span><div><b>" +
            esc(i.code) +
            "</b><p>" +
            esc(i.message) +
            "</p></div></div>",
        )
        .join("")
    : '<p class="note">本版已实现的静态规则全部通过。</p>';
const stageList = () =>
  stages(p.workflow)
    .map(
      (s, i) =>
        '<div class="stage"><i>' +
        String(i + 1).padStart(2, "0") +
        "</i><div><strong>" +
        esc(s.label) +
        "</strong><p>" +
        esc(s.dir) +
        " · " +
        esc(s.from ? "依赖 " + s.from : "从当前结构开始") +
        "</p></div></div>",
    )
    .join("");
function scene(s) {
  if (!s)
    return '<p class="note alert">无法读取当前 POSCAR，请检查结构输入。</p>';
  return (
    '<div class="scene"><canvas id="crystal" aria-label="可旋转周期晶胞"></canvas><span class="overlay">DIRECT CELL · Å</span></div><div class="legend">' +
    s.species
      .map(
        (el) =>
          '<span><i style="background:' +
          (colors[el] ?? "#899fc7") +
          '"></i>' +
          esc(el) +
          "</span>",
      )
      .join("") +
    "<span>○ 约束原子</span><span>拖动旋转 · 滚轮缩放</span></div>"
  );
}
const head = (action = "") =>
  '<div class="pagehead"><div><h1>' +
  esc(headers[page][0]) +
  "</h1><p>" +
  esc(headers[page][1]) +
  "</p></div>" +
  action +
  "</div>";
function attachScene(s) {
  if (!s || !$("#crystal")) return;
  mounted = viewer($("#crystal"), s, camera, (index) => {
    pick(index);
  });
}
function pick(i) {
  camera.selected = camera.selected.includes(i)
    ? camera.selected.filter((x) => x !== i)
    : [...camera.selected, i].slice(-2);
  if (page === "home") navigate("structure");
  else render();
}
function home(s, issues) {
  let k;
  try {
    k = parseKpoints(p.kpoints);
  } catch {}
  const metrics =
    '<div class="metrics">' +
    kv("晶胞原子", s?.atoms.length ?? "—") +
    kv("k 点网格", k?.grid?.join(" × ") ?? k?.kind ?? "—") +
    kv("INCAR 参数", Object.keys(parseIncar(p.incar).tags).length) +
    kv(
      "待核实 / 错误",
      issues.filter((i) => ["待核实", "错误"].includes(i.level)).length,
    ) +
    "</div>";
  const summary =
    '<div class="grid two"><div>' +
    panel(p.name, scene(s), s?.species.join(" / ")) +
    panel(
      "项目文件",
      '<div class="actions">' +
        btn("rename", "修改项目名") +
        btn("save-project", "导出项目") +
        btn("originals", "导出导入原文") +
        btn("fresh", "新建教学项目") +
        '</div><div id="name-editor"></div><p class="muted">项目保存在本机。.sundft.json 可带到另一台电脑继续编辑。</p>',
    ) +
    "</div><div>" +
    panel(
      "输入体检",
      issueList(issues.slice(0, 3)) +
        '<button class="section-link" data-go="inputs">检查全部输入 <span>→</span></button>',
    ) +
    panel(
      "计算步骤",
      stageList() +
        '<button class="section-link" data-go="flow">配置工作流 <span>→</span></button>',
    ) +
    "</div></div>";
  return head() + metrics + summary;
}
function inputs(issues) {
  const tabs = ["incar", "poscar", "kpoints"]
    .map(
      (t) =>
        '<button data-editor="' +
        t +
        '" class="' +
        (t === editor ? "current" : "") +
        '">' +
        t.toUpperCase() +
        "</button>",
    )
    .join("");
  const t = catalog[tagKey] ?? catalog.EDIFFG,
    tags = parseIncar(p.incar).tags;
  let diff = "";
  try {
    const d = diffIncar(compare, p.incar);
    diff =
      tab === "semantic"
        ? '<div class="tablewrap"><table><tr><th>标签</th><th>参考值</th><th>当前值</th><th>语义</th></tr>' +
          d
            .map(
              (i) =>
                '<tr><td class="num">' +
                esc(i.key) +
                "</td><td>" +
                esc(i.left ?? "未指定") +
                "</td><td>" +
                esc(i.right ?? "未指定") +
                "</td><td>" +
                i.status +
                "</td></tr>",
            )
            .join("") +
          "</table></div>"
        : '<div class="grid halves"><div><label>参考原文</label><pre>' +
          esc(compare) +
          "</pre></div><div><label>当前原文</label><pre>" +
          esc(p.incar) +
          "</pre></div></div>";
  } catch (e) {
    diff = '<p class="note alert">' + esc(e.message) + "</p>";
  }
  return (
    head() +
    '<div class="grid two"><div>' +
    panel(
      "输入文件",
      '<div class="tabs">' +
        tabs +
        "</div>" +
        textArea("raw", p[editor], 13) +
        '<div class="actions">' +
        btn("apply-raw", "应用原文", "primary") +
        btn("download-input", "导出 " + editor.toUpperCase()) +
        "</div>",
    ) +
    panel(
      "模板对比",
      '<div class="actions"><select id="template">' +
        Object.entries({
          bulk: "体相弛豫模板",
          surface: "表面弛豫模板",
          static: "静态自洽模板",
          dos: "DOS 模板",
          original: "导入时 INCAR",
          custom: "自定义模板",
        })
          .map(([k, v]) => opt(k, v, compareName))
          .join("") +
        "</select>" +
        btn("diff-mode", tab === "semantic" ? "查看两份原文" : "查看语义差异") +
        "</div>" +
        (compareName === "custom"
          ? textArea("custom-ref", compare, 4) + btn("custom-apply", "更新参考")
          : "") +
        '<p class="muted">未指定值的有效默认值取决于 VASP 版本和其他设置。</p>' +
        diff,
    ) +
    "</div><div>" +
    panel(
      "参数卡片",
      '<select id="tag">' +
        Object.keys(catalog)
          .map((k) => opt(k, k + " · " + catalog[k].title, tagKey))
          .join("") +
        '</select><p class="space">' +
        esc(t.help) +
        '</p><a target="_blank" rel="noreferrer" href="' +
        t.url +
        '">VASP Wiki ↗</a><label>当前值<input id="tag-val" value="' +
        esc(tags[tagKey] ?? "") +
        '"></label>' +
        btn("tag-apply", "写入 INCAR"),
    ) +
    panel(
      "体检结果",
      '<label>模型用途<select id="context">' +
        opt("bulk", "体相 / 通用", p.context) +
        opt("slab", "表面 / 含真空", p.context) +
        "</select></label>" +
        issueList(issues),
    ) +
    panel(
      "本地势元数据",
      p.pot.length
        ? "<pre>" +
            esc(
              p.pot
                .map(
                  (v) =>
                    v.element +
                    " · " +
                    v.title +
                    " · ENMAX " +
                    (v.enmax ?? "—"),
                )
                .join("\n"),
            ) +
            "</pre>"
        : "<p>可导入本机已有许可的 POTCAR。项目只保存 TITEL、ENMAX、ZVAL 元数据。</p>",
    ) +
    "</div></div>"
  );
}
function atomRows(s) {
  return (
    '<div class="tablewrap"><table><tr><th>#</th><th>元素</th><th>分数坐标 a / b / c</th><th>约束</th></tr>' +
    s.atoms
      .slice(0, 500)
      .map(
        (a, i) =>
          '<tr data-pick="' +
          i +
          '" class="' +
          (camera.selected.includes(i) ? "selected" : "") +
          '"><td>' +
          a.id +
          "</td><td>" +
          esc(a.el) +
          '</td><td class="num">' +
          a.f.map((v) => v.toFixed(4)).join("　") +
          "</td><td>" +
          a.flags.map((v) => (v ? "T" : "F")).join(" ") +
          "</td></tr>",
      )
      .join("") +
    "</table></div>"
  );
}
function structure(s) {
  if (!s)
    return (
      head() +
      panel(
        "结构解析错误",
        issueList(inspect(p).filter((i) => i.code === "POSCAR")),
      )
    );
  const c = cellParameters(s.cell),
    slab = slabInfo(s);
  camera.selected = camera.selected.filter((i) => i < s.atoms.length);
  const sel = camera.selected;
  const d = sel.length === 2 ? measure(s, ...sel) : null,
    measureText = d
      ? "最近距离 " +
        d.distance.toFixed(5) +
        " Å，第二个原子镜像 [" +
        d.image.join(", ") +
        "]"
      : "点击两个原子，测量最近周期镜像距离。";
  return (
    head(btn("export-pos", "导出 POSCAR")) +
    '<div class="grid two"><div>' +
    panel(
      "周期晶胞",
      scene(s) +
        '<div class="actions space">' +
        btn("camera-reset", "复位视角") +
        btn("images", "周期边界像 " + (camera.images ? "✓" : "")) +
        btn("bonds", "近邻连线 " + (camera.links ? "✓" : "")) +
        btn("scene-png", "导出结构图") +
        '</div><p class="muted">连线显示 ' +
        camera.cutoff +
        " Å 内的几何邻居。晶格长度 " +
        c
          .slice(0, 3)
          .map((x) => x.toFixed(3))
          .join(" / ") +
        " Å。</p>",
    ) +
    panel(
      "原子表",
      atomRows(s),
      s.atoms.length > 500 ? "展示前 500 个原子" : "Direct",
    ) +
    "</div><div>" +
    panel(
      "选择与测量",
      "<p>当前选择 " +
        (sel.map((i) => s.atoms[i].el + (i + 1)).join("、") || "—") +
        '</p><p class="note">' +
        measureText +
        '</p><div class="actions">' +
        btn("fix", "固定所选") +
        btn("free", "释放所选") +
        '</div><div class="row"><label>替换元素<input id="sub-el" placeholder="如 Ti"></label>' +
        btn("sub", "替换末选原子") +
        btn("remove-atom", "删除末选原子") +
        '</div><div class="row"><label>元素<input id="new-el" placeholder="Li"></label><label>新原子分数坐标<input id="new-coord" placeholder="0.5 0.5 0.5"></label></div><label>新原子 MAGMOM（原 INCAR 含该标签时填写）<input id="new-mag" placeholder="共线一个值，非共线三个值"></label>' +
        btn("insert-atom", "添加原子"),
    ) +
    panel(
      "超胞与表面",
      '<div class="row">' +
        ["a", "b", "c"]
          .map(
            (k, i) =>
              "<label>沿 " +
              k +
              ' 倍数<input id="rep' +
              i +
              '" type="number" min="1" max="12" value="' +
              (i === 0 ? 2 : 1) +
              '"></label>',
          )
          .join("") +
        "</div>" +
        btn("rep", "生成超胞") +
        '<p class="muted">沿 a×b 法向的晶胞高度 ' +
        slab.height.toFixed(3) +
        " Å。相邻原子平面最大间距 " +
        slab.gap.toFixed(3) +
        ' Å，按原子中心计。</p><div class="row"><label>从最大间隙后的最低层起固定 / Å<input id="depth" type="number" value="0.5" min="0" step=".1"></label>' +
        btn("surface-fix", "固定底层") +
        '</div><div class="row"><label>沿法向增加真空 / Å<input id="vacuum-extra" value="5"></label>' +
        btn("add-vacuum", "增加真空") +
        "</div>",
    ) +
    panel(
      "NEB 初始图像",
      '<p class="muted">同一晶胞与原子顺序。按最近周期镜像线性插值，端点须另行弛豫并人工核对原子映射。</p><label>终态 POSCAR<input type="file" id="neb-final"></label><label>中间像数<input type="number" id="neb-n" value="5" min="1" max="32"></label>' +
        btn("neb-export", "导出图像目录"),
    ) +
    "</div></div>"
  );
}
function flow() {
  let preview = "",
    formIssue = "";
  try {
    preview = script(p.resources, parseIncar(p.incar).tags);
  } catch (e) {
    formIssue = e.message;
  }
  const r = p.resources,
    fields = [
      ["nodes", "节点数"],
      ["perNode", "MPI / 节点"],
      ["total", "MPI 总进程"],
      ["threads", "线程 / 进程"],
      ["time", "时限 HH:MM:SS"],
      ["partition", "分区（可选）"],
    ];
  return (
    head(
      '<div class="actions">' +
        btn("cluster-helper", "导出集群助手") +
        btn("export-flow", "导出计算目录 ZIP", "primary") +
        "</div>",
    ) +
    '<div class="grid two"><div>' +
    panel(
      "计算序列",
      '<select id="workflow">' +
        Object.entries({
          electronic: "弛豫 → 静态 → DOS 和能带",
          relax: "仅弛豫",
          dos: "弛豫 → 静态 → DOS",
          bands: "弛豫 → 静态 → 能带",
          single: "单次静态自洽",
        })
          .map(([k, t]) => opt(k, t, p.workflow))
          .join("") +
        "</select>" +
        stageList() +
        '<p class="note">每一级都附有输入交接说明。依赖上游的目录会等待已验收的结构或电荷文件。</p>',
    ) +
    panel(
      "Slurm 脚本预览",
      formIssue
        ? '<p class="note alert">' + esc(formIssue) + "</p>"
        : "<pre>" + esc(preview) + "</pre>",
    ) +
    "</div><div>" +
    panel(
      "集群资源",
      '<div class="row">' +
        fields
          .map(
            ([k, t]) =>
              "<label>" +
              t +
              '<input id="r-' +
              k +
              '" value="' +
              esc(r[k]) +
              '"></label>',
          )
          .join("") +
        '</div><label>执行程序<select id="r-engine">' +
        ["vasp_std", "vasp_gam", "vasp_ncl"]
          .map((k) => opt(k, k, r.engine))
          .join("") +
        "</select></label>" +
        btn("apply-res", "检查并应用", "primary") +
        '<p class="muted">脚本使用 srun。内存、模块、MPI 及硬件映射依本地集群设置。<br><a href="https://github.com/369di-cmyk/SunDFT-Workbench/blob/v0.1.0/CLUSTER.md" target="_blank">集群提交、状态和取回结果说明 ↗</a></p>',
    ) +
    panel(
      "能带 KPOINTS",
      '<p class="muted">可附上实际晶胞的线模式路径。留空时，能带目录会提示补充。</p>' +
        textArea("band-path", p.bandPath, 5) +
        btn("band-save", "保留路径"),
    ) +
    "</div></div>"
  );
}
function lib() {
  return (
    head() +
    '<div class="panel"><label>搜索标签、中文名称或说明<input id="search" placeholder="如 EDIFFG、磁矩、色散" autocomplete="off"></label></div><div class="cards" id="cards"></div>'
  );
}
function paintCards(term = "") {
  const cards = Object.values(catalog).filter((v) =>
    [v.key, v.title, v.help]
      .join(" ")
      .toLowerCase()
      .includes(term.trim().toLowerCase()),
  );
  $("#cards").innerHTML =
    cards
      .map(
        (v) =>
          '<article class="card"><span class="tag">' +
          v.key +
          "</span><h3>" +
          v.title +
          "</h3><p>" +
          v.help +
          '</p><a href="' +
          v.url +
          '" target="_blank" rel="noreferrer">VASP Wiki ↗</a></article>',
      )
      .join("") || "<p>没有匹配的参数。</p>";
}
const repo = "https://github.com/369di-cmyk/SunDFT-Workbench",
  upstream = "https://github.com/Ahey1/Ester-Studio/releases/tag/v2.1.4";
function about() {
  return (
    head() +
    panel(
      "SunDFT Workbench 0.1.0",
      '<p>非官方修改版。Ester Studio 原作者 Zixuan Zhang（Ahey1）。SUNDI（369di-cmyk）基于 Ester Studio for macOS 2.1.4-macos.1 的周期晶胞几何内核，开发了本 VASP 工作台。</p><p>沿用《Ester Studio 免费源码公开许可协议》2.1.4。非商业用途可依约使用、修改和分发；商业用途须事先取得原作者书面许可。公开科研成果请说明用途并同时引用原作与本版本。</p><div class="actions"><a href="' +
        upstream +
        '" target="_blank">原作版本</a><a href="' +
        repo +
        '/tree/v0.1.0" target="_blank">对应源码</a><a href="' +
        repo +
        '/issues" target="_blank">向维护者反馈</a></div>',
    ) +
    panel(
      "计算与样例",
      "<p>内置 RuO₂ 为原创理想几何，教学日志为合成数据。工作台可准备输入、脚本和解析已有结果。实际 VASP 计算需要用户许可、势文件和合适的运行环境。</p>",
    )
  );
}
function editGeometry(s, transform, note, mayReorder = false) {
  if (s.hasTail)
    throw Error(
      "结构含速度或附加块。请在副本中提取纯几何后再编辑，原文可随时导出。",
    );
  const t = parseIncar(p.incar).tags;
  const next = transform(structuredClone(s));
  const text = writePoscar(next),
    result = parsePoscar(text);
  if (mayReorder && t.M_CONSTR)
    throw Error(
      "当前结构有逐原子 M_CONSTR 约束，请先在副本中明确重新映射约束。",
    );
  const speciesTags = [
    "LANGEVIN_GAMMA",
    "LDAUL",
    "LDAUU",
    "LDAUJ",
    "RWIGS",
    "ROPT",
    "POMASS",
    "VCA",
  ];
  if (
    s.species.join(" ") !== result.species.join(" ") &&
    speciesTags.some((k) => k in t)
  )
    throw Error("元素组发生改变，请先明确逐种类的势或 +U 参数映射。");
  change(note, (q) => {
    q.poscar = text;
    if (mayReorder && t.MAGMOM) {
      const v = normalized("MAGMOM", t.MAGMOM),
        stride = [t.LSORBIT, t.LNONCOLLINEAR].some((v) =>
          /^\.?t/i.test(v ?? ""),
        )
          ? 3
          : 1;
      if (v.length !== s.atoms.length * stride)
        throw Error("原有 MAGMOM 长度无效");
      const order = [
        ...new Set([...next.species, ...next.atoms.map((a) => a.el)]),
      ];
      const arr = order
        .flatMap((el) => next.atoms.filter((a) => a.el === el))
        .flatMap(
          (a) =>
            a.newMoment ??
            v.slice(
              ((a.sourceIndex ?? a.id) - 1) * stride,
              (a.sourceIndex ?? a.id) * stride,
            ),
        );
      if (arr.length !== next.atoms.length * stride)
        throw Error("请按当前自旋模式明确新原子的一个或三个初始磁矩。");
      q.incar = setTag(q.incar, "MAGMOM", arr.join(" "));
    }
  });
  camera.selected = [];
  render();
}
function render() {
  mounted?.close();
  mounted = null;
  $("#nav").innerHTML = pages
    .map(
      ([id, ico, title]) =>
        '<button class="navitem ' +
        (page === id ? "active" : "") +
        '" data-go="' +
        id +
        '"><span class="ico">' +
        ico +
        "</span>" +
        title +
        "</button>",
    )
    .join("");
  $("#crumb").textContent = headers[page][0];
  $("#undo").disabled = !undo.length;
  $("#redo").disabled = !redo.length;
  let s = null;
  try {
    s = parseS();
  } catch {}
  let issues = [];
  try {
    issues = inspect(p);
  } catch (e) {
    issues = [{ level: "错误", code: "输入", message: e.message }];
  }
  let a;
  const body =
    page === "home"
      ? home(s, issues)
      : page === "inputs"
        ? inputs(issues)
        : page === "structure"
          ? structure(s)
          : page === "flow"
            ? flow()
            : page === "library"
              ? lib()
              : page === "extras"
                ? ((a = extraPanel(p, save)), head() + a.body)
                : page === "about"
                  ? about()
                  : ((a = analysisPanel({
                      store: data,
                      mode,
                      notify,
                      refresh: render,
                      save,
                    })),
                    head() + a.body);
  $("#content").innerHTML =
    [recovery, storageError]
      .filter(Boolean)
      .map((x) => '<p class="note alert">' + esc(x) + "</p>")
      .join("") + body;
  for (const el of all("[data-go]")) el.onclick = () => navigate(el.dataset.go);
  attachScene(s);
  act("rename", () => {
    $("#name-editor").innerHTML =
      '<label>项目名称<input id="new-name" maxlength="180" value="' +
      esc(p.name) +
      '"></label>' +
      btn("set-name", "保存名称");
    act("set-name", () => {
      const val = $("#new-name").value.trim();
      if (!val) throw Error("请输入名称");
      change("修改项目名", (q) => (q.name = val));
    });
  });
  act("save-project", () => save("SunDFT-project.sundft.json", projectJSON(p)));
  act("originals", () =>
    save(
      "SunDFT-originals.zip",
      zip(
        Object.fromEntries(
          Object.entries(p.original).map(([k, v]) => [k.toUpperCase(), v]),
        ),
      ),
    ),
  );
  act("fresh", () => {
    checkpoint(newProject(), "新建教学项目");
    data = {};
    camera.selected = [];
    render();
  });
  for (const e of all("[data-editor]"))
    e.onclick = () => {
      editor = e.dataset.editor;
      render();
    };
  act("apply-raw", () => {
    const v = $("#raw").value;
    change("编辑 " + editor.toUpperCase(), (q) => (q[editor] = v));
    notify("已应用，可在体检栏查看问题");
  });
  act("download-input", () => save(editor.toUpperCase(), $("#raw").value));
  if ($("#tag"))
    $("#tag").onchange = (e) => {
      tagKey = e.target.value;
      render();
    };
  act("tag-apply", () => {
    const v = $("#tag-val").value;
    change("修改 " + tagKey, (q) => (q.incar = setTag(q.incar, tagKey, v)));
  });
  if ($("#template"))
    $("#template").onchange = (e) => {
      compareName = e.target.value;
      compare =
        compareName === "original"
          ? p.original.incar
          : compareName === "custom"
            ? ""
            : templates[compareName];
      render();
    };
  act("custom-apply", () => {
    compare = $("#custom-ref").value;
    render();
  });
  act("diff-mode", () => {
    tab = tab === "semantic" ? "raw" : "semantic";
    render();
  });
  if ($("#context"))
    $("#context").onchange = (e) => {
      const v = e.target.value;
      change("更新模型用途", (q) => (q.context = v));
    };
  act("camera-reset", () => {
    Object.assign(camera, { yaw: 0.61, pitch: 0.53, zoom: 1 });
    mounted?.draw();
  });
  act("images", () => {
    camera.images = !camera.images;
    render();
  });
  act("bonds", () => {
    camera.links = !camera.links;
    render();
  });
  for (const tr of all("[data-pick]"))
    tr.onclick = () => pick(Number(tr.dataset.pick));
  act("export-pos", () => save("POSCAR", p.poscar));
  act("scene-png", async () => {
    const c = $("#crystal"),
      blob = await new Promise((r) => c.toBlob(r));
    await save(
      "SunDFT-structure.png",
      new Uint8Array(await blob.arrayBuffer()),
    );
  });
  for (const [id, flag] of [
    ["fix", false],
    ["free", true],
  ])
    act(id, () => {
      if (!camera.selected.length) throw Error("请先选择原子");
      editGeometry(
        s,
        (n) => {
          for (const i of camera.selected)
            n.atoms[i].flags = Array(3).fill(flag);
          n.selective = true;
          return n;
        },
        flag ? "释放约束" : "固定所选原子",
      );
    });
  act("sub", () => {
    const i = camera.selected.at(-1);
    if (i === undefined) throw Error("请先选择原子");
    const el = element($("#sub-el").value.trim());
    editGeometry(
      s,
      (n) => {
        n.atoms[i].el = el;
        return n;
      },
      "替换元素为 " + el,
      true,
    );
  });
  act("insert-atom", () => {
    const el = element($("#new-el").value.trim()),
      f = $("#new-coord").value.trim().split(/\s+/).map(num);
    if (f.length !== 3) throw Error("请提供三个分数坐标");
    const raw = $("#new-mag").value.trim(),
      mag = raw ? raw.split(/\s+/).map(num) : [];
    const tags = parseIncar(p.incar).tags;
    if (
      tags.MAGMOM &&
      mag.length !==
        ([tags.LSORBIT, tags.LNONCOLLINEAR].some((v) => /^\.?t/i.test(v ?? ""))
          ? 3
          : 1)
    )
      throw Error("请为新增原子指定正确数量的 MAGMOM 分量");
    editGeometry(
      s,
      (n) => {
        n.atoms.push({
          id: n.atoms.length + 1,
          el,
          f,
          flags: [true, true, true],
          newMoment: mag,
        });
        return n;
      },
      "添加 " + el + " @ " + f.join(" "),
      true,
    );
  });
  act("remove-atom", () => {
    const i = camera.selected.at(-1);
    if (i === undefined || s.atoms.length <= 1)
      throw Error("请选择一个原子，并至少保留一个原子");
    editGeometry(
      s,
      (n) => {
        n.atoms.splice(i, 1);
        return n;
      },
      "删除 " + s.atoms[i].el + (i + 1),
      true,
    );
  });
  act("rep", () => {
    const reps = [0, 1, 2].map((i) => Number($("#rep" + i).value));
    editGeometry(s, (n) => supercell(n, reps), "扩胞 " + reps.join("×"), true);
  });
  act("add-vacuum", () => {
    const v = num($("#vacuum-extra").value);
    editGeometry(s, (n) => vacuum(n, v), "增加法向真空 " + v + " Å");
  });
  act("surface-fix", () => {
    const depth = num($("#depth").value);
    if (depth < 0) throw Error("深度必须非负");
    const info = slabInfo(s);
    editGeometry(
      s,
      (n) => {
        for (const a of n.atoms)
          if (info.depth(a) <= depth + 1e-7) a.flags = [false, false, false];
        n.selective = true;
        return n;
      },
      "固定底层 " + depth + " Å",
    );
  });
  act("neb-export", async () => {
    const f = $("#neb-final").files[0];
    if (!f || f.size > 16 * 1024 * 1024) throw Error("请选择有效终态 POSCAR");
    const imgs = interpolate(
      s,
      parsePoscar(await f.text()),
      Number($("#neb-n").value),
    );
    await save(
      "SunDFT-NEB.zip",
      zip(
        Object.fromEntries(
          imgs.map((g, i) => [
            String(i).padStart(2, "0") + "/POSCAR",
            writePoscar(g),
          ]),
        ),
      ),
    );
  });
  if ($("#workflow"))
    $("#workflow").onchange = (e) => {
      const val = e.target.value;
      change("选择计算工作流", (q) => (q.workflow = val));
    };
  const currentResources = () =>
    Object.fromEntries(
      Object.keys(p.resources).map((k) => [k, $("#r-" + k).value]),
    );
  act("apply-res", () => {
    const v = currentResources();
    resources(v, parseIncar(p.incar).tags);
    change("更新资源设置", (q) => (q.resources = v));
    notify("资源组合已通过检查");
  });
  act("band-save", () => {
    const v = $("#band-path").value;
    if (v.trim() && parseKpoints(v).kind !== "line")
      throw Error("请提供线模式路径");
    change("更新能带路径", (q) => (q.bandPath = v));
  });
  act("cluster-helper", async () =>
    save("slurm_job.py", await window.sunDesktop.clusterHelper()),
  );
  act("export-flow", () => {
    const files = exportWorkflow(
      p,
      p.workflow,
      currentResources(),
      $("#band-path").value,
    );
    return save("SunDFT-workflow.zip", zip(files));
  });
  if (page === "library") {
    paintCards();
    $("#search").oninput = (e) => paintCards(e.target.value);
  }
  if (a) a.bind($, act);
}
render();
