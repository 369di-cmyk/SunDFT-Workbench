import metadata from "../package.json" with { type: "json" };
import { crystalLinks, directoryPanel } from "./directories.mjs";
import { extraPanel } from "./extras.mjs";

import {
  parseIncar,
  parsePoscar,
  parseKpoints,
  potMetadata,
  setTag,
  diffIncar,
  normalized,
  writePoscar,
} from "./core/inputs.mjs";
import { dot3, cross3 } from "./core/lattice.mjs";
import { catalog, templates } from "./core/catalog.mjs";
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
import { esc } from "./view.mjs";
export function mountWorkbench(root, host) {
  const $ = (sel) => root.querySelector(sel),
    all = (sel) => [...root.querySelectorAll(sel)];
  const { name, subtitle } = metadata.electrochemModule;
  $("#module-name").textContent = name;
  $("#module-subtitle").textContent = subtitle;
  let alive = true;
  const icon = (name) =>
    '<svg aria-hidden="true" class="icon"><use href="#sun-' +
    name +
    '"/></svg>';
  const pageSelect = $("#page-select");
  const menus = [...root.querySelectorAll(".menu")];
  function closeMenus(except) {
    for (const menu of menus) if (menu !== except) menu.open = false;
  }
  const outside = (event) => {
    if (!menus.some((menu) => event.composedPath().includes(menu)))
      closeMenus();
  };
  document.addEventListener("pointerdown", outside, true);
  for (const menu of menus) {
    menu.addEventListener("toggle", () => {
      if (menu.open) closeMenus(menu);
    });
    menu.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        menu.open = false;
        menu.querySelector("summary").focus();
        event.stopPropagation();
      }
    });
  }
  const directories = directoryPanel(host);
  const pages = [
    ["home", "项目概览"],
    ["inputs", "输入与体检"],
    ["flow", "工作流与 Slurm"],
    ["folders", "计算目录与收敛监控"],
    ["results", "结果分析"],
    ["extras", "扫描与续算"],
    ["library", "资料与参数手册"],
  ];
  const headers = {
    extras: ["扫描与续算", "规划参数收敛测试、比较计算方法、检查续算条件。"],
    home: ["项目概览", "当前项目的结构、输入文件和计算准备状态。"],
    inputs: ["输入与体检", "保留原文，逐项核对参数和模板差异。"],
    flow: ["工作流与 Slurm", "逐步准备计算目录，明确上游文件和运行资源。"],
    results: ["结果分析", "从已有输出读取数据、绘图和导出。"],
    library: [
      "资料与参数手册",
      "查找晶体结构，查阅 INCAR 中文参数卡与 VASP 官方文档。",
    ],
    folders: [
      "计算目录与收敛监控",
      "按算例整理 VASP 文件，跟踪 OSZICAR 和 OUTCAR 的最新记录。",
    ],
    about: ["关于与引用", "版本、原作者、修改者和反馈渠道。"],
  };

  let p = newProject(),
    recovery = "",
    page = "folders",
    editor = "incar",
    compare = templates.bulk,
    compareName = "bulk",
    tagKey = "EDIFFG",
    mode = { col: 1 },
    data = {},
    tab = "semantic";
  // Text typed but not applied yet. Rendering a page again must never discard it.
  let drafts = {},
    form = {};
  const forget = () => {
    drafts = {};
    form = {};
  };
  const pending = () => Object.keys(drafts).map((key) => key.toUpperCase());
  function requireApplied(task) {
    if (pending().length)
      throw Error(
        pending().join("、") +
          " 有未应用的修改。请先在「输入体检」中应用或放弃，再" +
          task +
          "。",
      );
  }
  /** Apply an edited input file; keep the text on screen if it is rejected. */
  function applyInput(key, text, why) {
    const held = drafts[key];
    delete drafts[key];
    try {
      change(why, (q) => (q[key] = text));
    } catch (error) {
      if (held != null) drafts[key] = held;
      throw error;
    }
  }
  try {
    if (host.initialProject) p = readProject(host.initialProject);
  } catch (error) {
    recovery = "无法读取「" + name + "」的计算输入：" + error.message;
  }
  const undo = [],
    redo = [];
  let timer;
  const notify = (t, kind = "info") => {
    if (!alive) return;
    clearTimeout(timer);
    const toast = $("#toast");
    toast.dataset.kind = kind;
    toast.setAttribute("aria-live", kind === "error" ? "assertive" : "polite");
    toast.textContent = t;
    timer = setTimeout(
      () => (toast.textContent = ""),
      kind === "error" ? 12000 : 5000,
    );
  };
  const fail = (error) => notify(error.message, "error");
  function persist() {
    if (!alive) return;
    host.writeProject(projectJSON(p));
  }
  function checkpoint(q, why) {
    if (!alive) return;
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
    const changed = page !== k,
      fromNav = root.activeElement?.closest("#nav");
    page = k;
    closeMenus();
    render();
    if (fromNav) $('#nav [aria-current="page"]')?.focus();
    $("main").scrollTo(0, 0);
    if (changed && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const content = $("#content");
      content.getAnimations().forEach((animation) => animation.cancel());
      content.animate([{ opacity: 0.85, transform: "translateY(3px)" }, { opacity: 1, transform: "translateY(0)" }], {duration:150, easing:"cubic-bezier(.2,.65,.3,1)"});
    }
  }
  const act = (id, fn) => {
    const e = $("#" + id);
    if (e)
      e.onclick = async () => {
        try {
          await fn();
        } catch (err) {
          fail(err);
        }
      };
  };
  async function save(name, data) {
    if (typeof data === "string") data = new TextEncoder().encode(data);
    if (await host.save(name, data)) notify("已保存 " + name);
  }
  function restoreStack(a, b) {
    if (!a.length) return;
    b.push(projectJSON(p));
    p = readProject(a.pop());

    forget();
    data = {};
    persist();
    render();
  }
  $("#undo").onclick = () => restoreStack(undo, redo);
  $("#redo").onclick = () => restoreStack(redo, undo);
  $("#about").onclick = () => navigate("about");
  $("#import").onclick = () => $("#files").click();
  $("#theme").value = localStorage.getItem("sundft.theme") || "studio";
  root.host.dataset.theme = $("#theme").value;
  $("#theme").onchange = (e) => {
    root.host.dataset.theme = e.target.value;
    localStorage.setItem("sundft.theme", e.target.value);
  };
  pageSelect.onchange = () => navigate(pageSelect.value);
  $("#nav").onkeydown = (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const at = pages.findIndex(([id]) => id === page);
    navigate(pages[(at + step + pages.length) % pages.length][0]);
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
    const project = files.find((f) =>
      /\.(?:electrochem|jingxu|sundft)\.json$/i.test(f.name),
    );
    if (project) {
      if (files.length !== 1) throw Error("项目包请单独打开");
      if (project.size > 32 * 1024 * 1024) throw Error("项目包超出本地限额");
      const opened = readProject(await project.text());
      forget();
      checkpoint(opened, "打开便携项目");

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
      for (const key of found) delete drafts[key];
      checkpoint(q, "导入 " + [...found].join("、"));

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
    const files = [...e.currentTarget.files];
    e.currentTarget.value = "";
    try {
      await importFiles(files);
    } catch (err) {
      fail(err);
    }
  };
  const shellElement = $(".sun-shell");
  shellElement.ondragover = (e) => {
    e.preventDefault();
    if (e.dataTransfer?.types.includes("Files"))
      shellElement.classList.add("dropping");
  };
  shellElement.ondragleave = (e) => {
    if (!shellElement.contains(e.relatedTarget))
      shellElement.classList.remove("dropping");
  };
  shellElement.ondrop = async (e) => {
    e.preventDefault();
    shellElement.classList.remove("dropping");
    try {
      await importFiles([...e.dataTransfer.files]);
    } catch (err) {
      fail(err);
    }
  };
  const panel = (title, content, sub = "", id = "") =>
    '<section class="panel"' +
    (id ? ' id="' + id + '"' : "") +
    '><div class="panelhead"><h2>' +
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
    '<div class="metric"><b>' +
    esc(v) +
    "</b><span>" +
    esc(k) +
    "</span></div>";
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
  const head = (action = "") =>
    '<div class="pagehead"><div><h1>' +
    esc(headers[page][0]) +
    "</h1><p>" +
    esc(headers[page][1]) +
    "</p></div>" +
    action +
    "</div>";
  function home(s, issues) {
    let k;
    try {
      k = parseKpoints(p.kpoints);
    } catch {}
    const vectors = s?.cell.vectors;
    const volume = vectors
      ? Math.abs(dot3(vectors[0], cross3(vectors[1], vectors[2])))
      : null;
    const metrics =
      '<div class="cell-metrics">' +
      kv("晶胞原子", s?.atoms.length ?? "—") +
      kv("晶胞体积 (Å³)", volume?.toFixed(2) ?? "—") +
      kv("k 点网格", k?.grid?.join(" × ") ?? k?.kind ?? "—") +
      "</div>";
    const fixed =
      s?.atoms.filter((atom) => atom.flags.every((v) => !v)).length ?? 0;
    const partial =
      s?.atoms.filter(
        (atom) => atom.flags.some(Boolean) && atom.flags.some((v) => !v),
      ).length ?? 0;
    const constraints =
      s && (fixed || partial)
        ? '<div class="model-constraints"><span>原子约束</span><b>' +
          [fixed && fixed + " 个完全固定", partial && partial + " 个逐轴固定"]
            .filter(Boolean)
            .join(" · ") +
          "</b></div>"
        : "";
    const inputs = [
      ["INCAR", "计算参数", p.incar.trim()],
      ["POSCAR", "晶体结构", p.poscar.trim()],
      ["KPOINTS", "k 点采样", p.kpoints.trim()],
      ["POTCAR", "赝势元数据", p.pot.length],
    ];
    const files = inputs
      .map(
        ([file, desc, ok]) =>
          '<button class="file-row" data-file="' +
          file.toLowerCase() +
          '"><span class="file-icon">' +
          icon("file") +
          '</span><span class="file-name"><b>' +
          file +
          "</b><small>" +
          desc +
          '</small></span><span class="file-status ' +
          (ok && drafts[file.toLowerCase()] == null ? "ok" : "missing") +
          '">' +
          icon(ok && drafts[file.toLowerCase()] == null ? "check" : "alert") +
          (drafts[file.toLowerCase()] != null
            ? "有未应用的修改"
            : ok
              ? file === "POTCAR"
                ? "已读取"
                : "已载入"
              : "待补充") +
          "</span>" +
          icon("right") +
          "</button>",
      )
      .join("");
    const urgent = issues.filter(
      (issue) => issue.level === "错误" || issue.level === "待核实",
    );
    return (
      '<div class="overview-title"><div><p class="project-kind">' +
      icon("folder") +
      (p.example ? "教学项目" : "当前项目") +
      "</p><h1>" +
      esc(p.name) +
      "</h1></div>" +
      '<button id="rename" class="icon-button" title="修改项目名" aria-label="修改项目名">' +
      icon("edit") +
      '</button></div><div id="name-editor"></div>' +
      '<div class="overview-grid"><section class="panel file-list"><div class="panelhead"><h2>计算输入</h2><span class="file-count">' +
      inputs.filter((row) => row[2]).length +
      " / 4</span></div>" +
      files +
      '</section><section class="panel model-source"><div class="panelhead"><h2>结构来源</h2><span class="file-count">POSCAR</span></div>' +
      (s
        ? '<div class="composition">' +
          s.species
            .map((el) => {
              const count = s.atoms.filter((atom) => atom.el === el).length;
              return esc(el) + (count > 1 ? "<sub>" + count + "</sub>" : "");
            })
            .join("") +
          "</div>"
        : "<p>尚未载入结构</p>") +
      metrics +
      constraints +
      '<button class="text-action" id="edit-in-ester"' +
      (s ? "" : " disabled") +
      ">在 Ester Studio 中建模 " +
      icon("open") +
      "</button></section></div>" +
      '<section class="panel diagnosis"><div class="panelhead"><h2>输入体检</h2><span class="count">' +
      urgent.length +
      " 项待处理</span></div>" +
      issueList((urgent.length ? urgent : issues).slice(0, 2)) +
      '<button class="section-link" data-go="inputs">查看完整体检 ' +
      icon("right") +
      "</button></section>" +
      '<section class="panel pipeline"><div class="panelhead"><h2>计算步骤</h2><button class="text-action" data-go="flow">配置工作流 ' +
      icon("open") +
      '</button></div><div class="pipeline-items">' +
      stageList() +
      "</div></section>" +
      '<div class="project-files home-resources"><span>工作资料</span><div class="actions"><button data-go="folders">计算目录与收敛监控</button><button data-go="library">晶体数据库</button></div></div>' +
      '<div class="project-files"><span>' +
      icon("folder") +
      '项目文件</span><div class="actions">' +
      btn("save-project", "导出项目") +
      btn("originals", "导出导入原文") +
      btn("fresh", "新建教学项目") +
      "</div></div>"
    );
  }
  function inputs(issues) {
    const tabs = ["incar", "poscar", "kpoints"]
      .map(
        (t) =>
          '<button data-editor="' +
          t +
          '" class="' +
          (t === editor ? "current" : "") +
          (drafts[t] != null ? " unsaved" : "") +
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
          textArea("raw", drafts[editor] ?? p[editor], 13) +
          '<div class="actions editor-actions">' +
          btn("apply-raw", "应用原文", "primary") +
          btn("discard-raw", "放弃修改") +
          btn("download-input", "导出 " + editor.toUpperCase()) +
          '<span id="draft-state" class="muted" role="status"></span></div>',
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
          btn(
            "diff-mode",
            tab === "semantic" ? "查看两份原文" : "查看语义差异",
          ) +
          "</div>" +
          (compareName === "custom"
            ? textArea("custom-ref", compare, 4) +
              btn("custom-apply", "更新参考")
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
        "",
        "pot-metadata",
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
                esc(form["r-" + k] ?? r[k]) +
                '"></label>',
            )
            .join("") +
          '</div><label>执行程序<select id="r-engine">' +
          ["vasp_std", "vasp_gam", "vasp_ncl"]
            .map((k) => opt(k, k, form["r-engine"] ?? r.engine))
            .join("") +
          "</select></label>" +
          btn("apply-res", "检查并应用", "primary") +
          '<p class="muted">脚本使用 srun。内存、模块、MPI 及硬件映射依本地集群设置。<br><a href="ester-guide:cluster">集群提交、状态和取回结果说明</a></p>',
      ) +
      panel(
        "能带 KPOINTS",
        '<p class="muted">可附上实际晶胞的线模式路径。留空时，能带目录会提示补充。</p>' +
          textArea("band-path", form["band-path"] ?? p.bandPath, 5) +
          btn("band-save", "保留路径"),
      ) +
      "</div></div>" +
      panel(
        "NEB 初始路径",
        '<p class="muted">以当前 POSCAR 为初态，选择相同晶胞及原子顺序的终态生成插值目录。</p><div class="row"><label>终态 POSCAR<input type="file" id="neb-final"></label><label>中间像数<input type="number" id="neb-n" value="5" min="1" max="32"></label></div>' +
          btn("neb-export", "导出 NEB 图像目录"),
      )
    );
  }
  function lib() {
    return (
      head() +
      crystalLinks() +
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
  const { source: repo, upstream, sourceArchive } = metadata.macPort;
  function about() {
    return (
      head() +
      panel(
        name,
        `<p>Ester Studio ${esc(metadata.displayVersion)} · 非官方修改版。原作者为 Zixuan Zhang（Ahey1）。SUNDI（369di-cmyk）负责 macOS 移植和「${esc(name)}」模块的开发维护。本版对应源码包为 ${esc(sourceArchive)}。</p>` +
          '<p>本版沿用 Zixuan Zhang 的《Ester Studio（ES）免费源码公开许可协议》1.0，适用于上游 ' +
          esc(upstream.split("/v").at(-1)) +
          '。允许依约免费使用、修改与免费再分发。销售软件或修改版须事先取得原作者本人书面同意。对外分发修改版或提供修改版在线软件功能时须提供对应源码，科研引用按协议第八条执行。第三方组件遵循各自许可。</p><div class="actions"><a href="' +
          upstream +
          '" target="_blank">原作版本</a><a href="' +
          "https://github.com/369di-cmyk/Ester-Studio-macOS" +
          '" target="_blank">移植底座</a><a href="' +
          repo +
          '/issues" target="_blank">向维护者反馈</a></div>',
        subtitle,
      ) +
      panel(
        "计算与样例",
        "<p>内置 RuO₂ 为原创理想几何，教学日志为合成数据。此模块可准备用于计算的输入文件和脚本，也可解析已有结果。实际 VASP 计算需要用户许可、势文件和合适的运行环境。</p>",
      )
    );
  }
  function render() {
    if (!alive) return;
    directories.leave();
    const short = {
      home: "概览",
      inputs: "输入体检",
      flow: "工作流",
      results: "结果分析",
      extras: "扫描与续算",
      library: "资料手册",
      folders: "目录与监控",
    };
    $("#nav").innerHTML = pages
      .map(
        ([id, title]) =>
          '<button class="navitem" data-go="' +
          id +
          '" aria-label="' +
          title +
          '" aria-current="' +
          (page === id ? "page" : "false") +
          '">' +
          icon(id === "folders" ? "folder" : id) +
          short[id] +
          "</button>",
      )
      .join("");
    pageSelect.innerHTML = [...pages, ["about", "关于与引用"]]
      .map(([id, title]) => opt(id, title, page))
      .join("");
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
          : page === "folders"
            ? head() + directories.body(p)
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
                        notify: (message) => notify(message, "error"),
                        refresh: render,
                        save,
                      })),
                      head() + a.body);
    $("#content").innerHTML =
      (recovery ? '<p class="note alert">' + esc(recovery) + "</p>" : "") +
      body;
    for (const row of all("[data-file]"))
      row.onclick = () => {
        if (row.dataset.file === "potcar") {
          navigate("inputs");
          $("#pot-metadata")?.scrollIntoView({ block: "center" });
        } else {
          editor = row.dataset.file;
          navigate("inputs");
        }
      };
    for (const el of all("[data-go]"))
      el.onclick = () => navigate(el.dataset.go);
    act("edit-in-ester", editInEster);
    act("rename", () => {
      $("#name-editor").innerHTML =
        '<label>项目名称<input id="new-name" maxlength="180" value="' +
        esc(p.name) +
        '"></label>' +
        btn("set-name", "保存名称");
      $("#new-name").focus();
      $("#new-name").select();
      $("#new-name").onkeydown = (e) => {
        if (e.isComposing) return;
        if (e.key === "Enter") $("#set-name").click();
        if (e.key === "Escape") {
          e.stopPropagation();
          render();
          $("#rename").focus();
        }
      };
      act("set-name", () => {
        const val = $("#new-name").value.trim();
        if (!val) throw Error("请输入名称");
        change("修改项目名", (q) => (q.name = val));
      });
    });
    act("save-project", () =>
      save("Electrochem-project.electrochem.json", projectJSON(p)),
    );
    act("originals", () =>
      save(
        "Electrochem-originals.zip",
        zip(
          Object.fromEntries(
            Object.entries(p.original).map(([k, v]) => [k.toUpperCase(), v]),
          ),
        ),
      ),
    );
    act("fresh", () => {
      forget();
      checkpoint(newProject(), "新建教学项目");
      data = {};

      render();
    });
    for (const e of all("[data-editor]"))
      e.onclick = () => {
        editor = e.dataset.editor;
        render();
      };
    act("apply-raw", () => {
      const v = $("#raw").value;
      applyInput(editor, v, "编辑 " + editor.toUpperCase());
      notify("已应用，可在体检栏查看问题");
    });
    act("discard-raw", () => {
      delete drafts[editor];
      render();
    });
    if ($("#raw")) {
      const showDraft = () => {
        const edited = drafts[editor] != null;
        $("#draft-state").textContent = edited
          ? "有未应用的修改 · ⌘↩ 应用"
          : "";
        $("#discard-raw").disabled = !edited;
        $('[data-editor="' + editor + '"]').classList.toggle(
          "unsaved",
          edited,
        );
      };
      $("#raw").oninput = (e) => {
        if (e.target.value === p[editor]) delete drafts[editor];
        else drafts[editor] = e.target.value;
        showDraft();
      };
      $("#raw").onkeydown = (e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          $("#apply-raw").click();
        }
      };
      showDraft();
    }
    act("download-input", () => save(editor.toUpperCase(), $("#raw").value));
    if ($("#tag"))
      $("#tag").onchange = (e) => {
        tagKey = e.target.value;
        render();
      };
    act("tag-apply", () => {
      const v = $("#tag-val").value,
        edited = drafts.incar != null;
      applyInput(
        "incar",
        setTag(drafts.incar ?? p.incar, tagKey, v),
        "修改 " + tagKey,
      );
      notify(
        "已写入 " + tagKey + (edited ? "，并应用了 INCAR 中的其他修改" : ""),
      );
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
    act("neb-export", async () => {
      const f = $("#neb-final").files[0];
      if (!f || f.size > 16 * 1024 * 1024) throw Error("请选择有效终态 POSCAR");
      const imgs = interpolate(
        s,
        parsePoscar(await f.text()),
        Number($("#neb-n").value),
      );
      await save(
        "Electrochem-NEB.zip",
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
    for (const field of all('[id^="r-"], #band-path'))
      field.oninput = () => (form[field.id] = field.value);
    const currentResources = () =>
      Object.fromEntries(
        Object.keys(p.resources).map((k) => [k, $("#r-" + k).value]),
      );
    act("apply-res", () => {
      const v = currentResources();
      resources(v, parseIncar(p.incar).tags);
      for (const k of Object.keys(v)) delete form["r-" + k];
      change("更新资源设置", (q) => (q.resources = v));
      notify("资源组合已通过检查");
    });
    act("band-save", () => {
      const v = $("#band-path").value;
      if (v.trim() && parseKpoints(v).kind !== "line")
        throw Error("请提供线模式路径");
      delete form["band-path"];
      change("更新能带路径", (q) => (q.bandPath = v));
    });
    act("cluster-helper", async () => save("slurm_job.py", host.clusterHelper));
    act("export-flow", () => {
      requireApplied("导出计算目录");
      const files = exportWorkflow(
        p,
        p.workflow,
        currentResources(),
        $("#band-path").value,
      );
      return save("Electrochem-workflow.zip", zip(files));
    });
    if (page === "library") {
      paintCards();
      $("#search").oninput = (e) => paintCards(e.target.value);
    }
    if (page === "folders") directories.bind($);
    if (a) a.bind($, act, all);
  }
  async function editInEster() {
    if (drafts.poscar != null) requireApplied("建模");
    const original = p;
    const s = parseS();
    if (s.hasTail)
      throw Error("POSCAR 含速度或附加块。请先导出原文，再用纯几何副本建模。");
    const hash = await digest(new TextEncoder().encode(p.poscar));
    if (alive && original === p) host.openModel(writePoscar(s), p.name, hash);
  }
  async function useModel(fresh) {
    if (!fresh) requireApplied("更新 POSCAR");
    const original = p;
    const hash = await digest(new TextEncoder().encode(p.poscar));
    if (!alive || original !== p) return;
    const model = host.readModel(hash);
    const next = fresh ? newProject() : readProject(p);
    if (fresh) {
      next.name = model.name.slice(0, 180);
      next.incar = next.kpoints = "";
      next.original = { poscar: model.poscar, incar: "", kpoints: "" };
    } else if (p.poscar.trim()) {
      const before = parseS(),
        after = parsePoscar(model.poscar);
      if (before.hasTail)
        throw Error(
          "当前 POSCAR 含速度或附加块。请使用新建计算输入保留原项目。",
        );
      const tags = parseIncar(p.incar).tags;
      for (const tag of ["MAGMOM", "M_CONSTR"]) {
        if (!tags[tag]) continue;
        const count =
          tag === "M_CONSTR" ||
          [tags.LSORBIT, tags.LNONCOLLINEAR].some((value) =>
            /^\.?t/i.test(value ?? ""),
          )
            ? 3
            : 1;
        const values = normalized(tag, tags[tag]),
          order = model.sourceOrder;
        if (
          !order ||
          values.length !== count * before.atoms.length ||
          !values.every(Number.isFinite) ||
          order.some((i) => i < 0 || i >= before.atoms.length)
        ) {
          throw Error(
            tag +
              " 需要逐原子对应。请先移除或重新设置该标签，或从当前模型新建输入。",
          );
        }
        next.incar = setTag(
          next.incar,
          tag,
          order
            .flatMap((i) => values.slice(i * count, i * count + count))
            .join(" "),
        );
      }
      if (
        before.species.join() !== after.species.join() &&
        ["LDAUL", "LDAUU", "LDAUJ", "RWIGS", "LANGEVIN_GAMMA"].some(
          (tag) => tags[tag],
        )
      ) {
        throw Error(
          "元素组顺序已变化。请先复核或移除按元素设置的 INCAR 标签，或新建计算输入。",
        );
      }
    }
    const nextHash = await digest(new TextEncoder().encode(model.poscar));
    if (!alive || original !== p) return;
    next.poscar = model.poscar;
    next.example = false;
    host.rememberModel(model.documentId, model.atomIds, nextHash);
    data = {};
    forget();
    checkpoint(
      next,
      fresh ? "从原建模区新建计算输入" : "从原建模区更新 POSCAR",
    );
    navigate("home");
    notify("已采用模型 " + model.name);
  }
  act("from-ester", () => useModel(false));
  act("new-from-ester", () => useModel(true));
  act("current-ester", () => host.openCurrentModel());
  act("to-ester", editInEster);
  $(".sun-shell").addEventListener("click", (event) => {
    const link = event.target.closest("a[href]");
    if (link) {
      event.preventDefault();
      host.openReference(link.href).catch(fail);
    }
  });
  render();
  return () => {
    alive = false;
    directories.dispose();
    document.removeEventListener("pointerdown", outside, true);
    clearTimeout(timer);
  };
}
