import resources from "../desktop/vasp-crystals.json" with { type: "json" };
import { stages, exportWorkflow } from "./core/workflows.mjs";
import { convergence } from "./core/convergence.mjs";
import { attachReadout, chart, esc } from "./view.mjs";

const icon = (kind) =>
  '<svg class="icon" aria-hidden="true"><use href="#sun-' + kind + '"/></svg>';
export function crystalLinks() {
  return (
    '<section id="crystal-resources" class="panel"><div class="panelhead"><h2>晶体数据库</h2></div><div class="crystal-links">' +
    resources
      .map(
        (site) =>
          '<a href="' +
          esc(site.url) +
          '"><span><b>' +
          esc(site.name) +
          "</b><small>" +
          esc(site.description) +
          "</small></span>" +
          icon("open") +
          "</a>",
      )
      .join("") +
    "</div></section>"
  );
}
function volume(n) {
  const u = ["B", "KiB", "MiB", "GiB", "TiB"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) {
    n /= 1024;
    i++;
  }
  return (i ? Number(n.toFixed(1)) : n) + " " + u[i];
}
function metric(title, value) {
  return (
    "<div><dt>" + esc(title) + "</dt><dd>" + esc(value ?? "—") + "</dd></div>"
  );
}
function trendMode(m, selection) {
  let mode = selection;
  if (mode === "auto")
    mode =
      m.history.length >= 2
        ? "energy"
        : m.scf.length >= 2
          ? "electronic"
          : m.forceHistory.length
            ? "force"
            : "energy";
  return mode;
}

function highlightNewPoint(container, before, after, selection) {
  if (!before || container.ownerDocument.defaultView.matchMedia("(prefers-reduced-motion: reduce)").matches)
    return;
  const mode = trendMode(after, selection);
  if (trendMode(before, selection) !== mode) return;
  const series = mode === "energy" ? "history" : mode === "force" ? "forceHistory" : "scf";
  const key = mode === "energy" ? "free" : mode === "force" ? "maxForce" : "delta";
  const prior = before[series].findLast((row) => Number.isFinite(row[key]));
  const fresh = after[series].findLast((row) => Number.isFinite(row[key]));
  if (!prior || !fresh) return;
  const newCycle = mode === "electronic" && after.ionicStep > before.ionicStep;
  if (!newCycle && fresh.step <= prior.step) return;
  const point = container.querySelector(".run-trend svg circle:last-of-type");
  point?.animate?.(
    [{ r: "3px" }, { r: "6px", offset: 0.28 }, { r: "3px" }],
    { duration: 430, easing: "ease-out" },
  );
}

/** What the trend chart shows for a mode, including the VASP stopping criterion when it applies. */
export function trendSpec(m, selection) {
  const mode = trendMode(m, selection);
  if (mode === "electronic")
    return {
      rows: m.scf,
      series: [{ key: "delta", color: "#257de0", label: "ΔE / eV" }],
      xLabel: "电子步",
      yLabel: "能量变化 |ΔE| (eV)",
      options: {
        log: true,
        threshold:
          m.tags.EDIFF > 0
            ? { value: m.tags.EDIFF, label: "EDIFF " + m.tags.EDIFF }
            : undefined,
      },
    };
  if (mode === "force")
    return {
      rows: m.forceHistory,
      series: [{ key: "maxForce", color: "#257de0", label: "eV/Å" }],
      xLabel: "离子步",
      yLabel: "原始最大原子力 (eV/Å)",
      options: {
        threshold:
          m.tags.EDIFFG < 0
            ? {
                value: Math.abs(m.tags.EDIFFG),
                label: "|EDIFFG| " + Math.abs(m.tags.EDIFFG),
              }
            : undefined,
      },
    };
  return {
    rows: m.history,
    series: [{ key: "free", color: "#257de0", label: "F / eV" }],
    xLabel: "离子步",
    yLabel: "自由能 F (eV)",
    options: {},
  };
}
function drawMonitor(container, m, selection) {
  container.innerHTML = monitorBody(m, selection);
  const t = trendSpec(m, selection);
  attachReadout(
    container.querySelector(".run-trend"),
    t.rows,
    "step",
    t.series,
    t.xLabel,
    t.options,
  );
}
/** Quiet time of an unfinished run, in words, once it is long enough to deserve a look. */
export function quietFor(m, now = Date.now()) {
  const minutes = Math.floor((now - m.updated) / 60000);
  if (m.terminal || !m.updated || minutes < 30) return "";
  if (minutes < 120) return minutes + " 分钟";
  if (minutes < 2880) return Math.floor(minutes / 60) + " 小时";
  return Math.floor(minutes / 1440) + " 天";
}
function verdict(title, value) {
  const state = /未收敛|NELM|NSW，/.test(value)
    ? "warning"
    : /^(已达到|两项变化低于|已读到)/.test(value)
      ? "done"
      : "open";
  return (
    '<div class="verdict ' +
    state +
    '"><dt>' +
    esc(title) +
    "</dt><dd>" +
    icon(state === "done" ? "check" : state === "warning" ? "alert" : "clock") +
    "<span>" +
    esc(value) +
    "</span></dd></div>"
  );
}

function monitorBody(m, selection) {
  const t = trendSpec(m, selection),
    trend = chart(
      t.rows,
      "step",
      t.series,
      t.xLabel,
      t.yLabel,
      true,
      t.options,
    ),
    quiet = quietFor(m);
  return (
    (trend
      ? '<div class="run-trend">' + trend + "</div>"
      : '<p class="run-trend-empty">等待可绘制的完整记录。</p>') +
    (m.errors.length
      ? '<p class="note alert">' + esc(m.errors.join("、")) + "</p>"
      : "") +
    (quiet
      ? '<p class="note caution">没有结束标记，日志已 ' +
        quiet +
        "没有更新。请确认作业仍在运行。</p>"
      : "") +
    '<dl class="monitor-metrics">' +
    metric(
      "离子步 / 电子步",
      (m.ionicStep ?? "—") + " / " + (m.electronicStep ?? "—"),
    ) +
    metric("自由能 F / eV", m.free) +
    metric(
      "最大原子力 / eV·Å⁻¹",
      m.maxForce == null ? "—" : Number(m.maxForce.toPrecision(6)),
    ) +
    '</dl><dl class="monitor-verdicts">' +
    verdict("电子收敛", m.electronic) +
    verdict("离子收敛", m.ionic) +
    verdict("程序结束", m.terminal ? "已读到正常结束标记" : "待确认") +
    '</dl><p class="monitor-meta">EDIFF ' +
    esc(m.tags.EDIFF ?? "—") +
    " eV · EDIFFG " +
    esc(m.tags.EDIFFG ?? "—") +
    (m.tags.EDIFFG < 0 ? " eV/Å" : m.tags.EDIFFG > 0 ? " eV" : "") +
    " · NELM " +
    esc(m.tags.NELM ?? "—") +
    " · NSW " +
    esc(m.tags.NSW ?? "—") +
    "<br>最大原子力取最近一个完整力块。日志最后写入 " +
    (m.updated ? esc(new Date(m.updated).toLocaleString()) : "—") +
    (m.truncated ? " · 大日志显示最近片段，曲线最多 80 步" : "") +
    "</p>"
  );
}
function runTree(runs, selected) {
  const root = { children: new Map(), path: "." };
  for (const run of runs) {
    if (run.path === ".") continue;
    let node = root;
    for (const part of run.path.split("/")) {
      if (!node.children.has(part))
        node.children.set(part, { children: new Map() });
      node = node.children.get(part);
    }
    node.path = run.path;
  }
  function row(label, node) {
    const name = node.path
      ? '<button type="button" data-run-path="' +
        esc(node.path) +
        '" aria-current="' +
        (node.path === selected ? "true" : "false") +
        '">' +
        icon("folder") +
        esc(label) +
        "</button>"
      : "<span>" + esc(label) + "</span>";
    const children = [...node.children]
      .map(([part, child]) => row(part, child))
      .join("");
    return (
      "<li>" + name + (children ? "<ul>" + children + "</ul>" : "") + "</li>"
    );
  }
  return "<ul>" + row("项目根目录", root) + "</ul>";
}
function groupedFiles(list, query) {
  const groups = new Map();
  for (const f of list.files) {
    if (!f.name.toLowerCase().includes(query.trim().toLowerCase())) continue;
    if (!groups.has(f.category)) groups.set(f.category, []);
    groups.get(f.category).push(f);
  }
  const order = [
    "计算输入",
    "运行记录",
    "结构与轨迹",
    "电子结构与续算",
    "脚本与说明",
    "其他文件",
  ];
  return (
    order
      .filter((g) => groups.has(g))
      .map((g) => {
        const files = groups.get(g);
        return (
          '<details class="file-group"' +
          (g === "计算输入" || query ? " open" : "") +
          "><summary>" +
          esc(g) +
          " <small>" +
          files.length +
          " 个文件</small></summary><ul>" +
          files
            .map(
              (f) =>
                "<li><span>" +
                esc(f.name) +
                "</span><small>" +
                volume(f.size) +
                "</small></li>",
            )
            .join("") +
          "</ul></details>"
        );
      })
      .join("") ||
    (query ? "<p>没有匹配的文件。</p>" : "<p>此级目录暂无普通文件。</p>")
  );
}

export function directoryPanel(host) {
  const api = host.directories;
  let folder = null,
    selected = ".",
    list = null,
    model = null,
    stamp = "",
    auto = true,
    term = "",
    includeLarge = false,
    trendChoice = "auto";
  let $ = null,
    project = null,
    timer,
    epoch = 0,
    pollEpoch = -1,
    disposed = false,
    request = 0;
  const announce = (t) => {
    if ($ && $("#dir-status").textContent !== t)
      $("#dir-status").textContent = t;
  };
  const visible = () => Boolean($ && !disposed);
  const current = (n) => visible() && epoch === n;
  function stopTimer() {
    clearTimeout(timer);
  }
  function schedule() {
    stopTimer();
    if (visible() && folder && auto)
      timer = setTimeout(() => void poll(), 3000);
  }
  function resetSelection() {
    epoch++;
    stopTimer();
    list = null;
    model = null;
    stamp = "";
    term = "";
    includeLarge = false;
  }
  function defaultRun() {
    return folder.runs.find((r) => r.hasVasp)?.path ?? ".";
  }
  function markState() {
    const badge = $("#monitor-state");
    badge.dataset.state = !model
      ? "idle"
      : model.errors.length
        ? "error"
        : model.terminal
          ? "done"
          : model.ionicStep || model.electronicStep
            ? "running"
            : "idle";
  }
  function drawFiles() {
    if (!list || !$) return;
    $("#folder-files").innerHTML = groupedFiles(list, term);
    $("#file-total").textContent =
      list.files.length +
      " 个文件" +
      (list.limited ? " · 仅显示前 2500 个" : "");
    $("#archive-run").disabled = !list.files.length || list.limited;
  }
  function showSelection() {
    if (!$) return;
    $("#folder-empty").hidden = Boolean(folder);
    $("#folder-open").hidden = !folder;
    if (!folder) return;
    $("#root-name").textContent = folder.name;
    $("#root-label").textContent = folder.demo ? "教学样例 · 合成日志" : "当前项目目录";
    $("#scan-limit").hidden = !folder.limited;
    $("#run-select").innerHTML = folder.runs
      .map(
        (r) =>
          '<option value="' +
          esc(r.path) +
          '">' +
          esc(r.path === "." ? "项目根目录" : r.path) +
          "</option>",
      )
      .join("");
    $("#run-select").value = selected;
    $("#monitor-trend").value = trendChoice;
    $("#run-tree").innerHTML = runTree(folder.runs, selected);
    $("#tree-count").textContent =
      folder.runs.filter((r) => r.hasVasp).length + " 个算例";
    $("#file-filter").value = term;
    $("#large-files").checked = includeLarge;
    $("#live-toggle").checked = auto;
    $("#folder-files").textContent = "正在读取文件…";
    $("#file-total").textContent = "";
    $("#archive-run").disabled = true;
    $("#monitor-state").textContent = model?.status ?? "正在读取日志…";
    if (model) drawMonitor($("#monitor-data"), model, trendChoice);
    else $("#monitor-data").textContent = "";
    markState();
    drawFiles();
  }
  async function poll(force = false) {
    stopTimer();
    if (!visible() || !folder) return;
    const n = epoch;
    if (pollEpoch === n) return;
    if (!force && !host.isVisible()) {
      schedule();
      return;
    }
    pollEpoch = n;
    try {
      const response = await api.logs(
        folder.token,
        selected,
        force ? "" : stamp,
      );
      if (!current(n)) return;
      if (response.sample) {
        const previous = model;
        model = convergence(response.sample);
        stamp = response.stamp;
        if (model.status !== previous?.status)
          $("#monitor-state").textContent = model.status;
        markState();
        const container = $("#monitor-data");
        drawMonitor(container, model, trendChoice);
        highlightNewPoint(container, previous, model, trendChoice);
      }
    } catch (e) {
      if (current(n)) {
        stamp = "";
        model = null;
        $("#monitor-data").textContent = "";
        $("#monitor-state").textContent = "读取失败";
        $("#monitor-state").dataset.state = "error";
        announce(e.message);
      }
    } finally {
      if (pollEpoch === n) pollEpoch = -1;
      if (current(n)) schedule();
    }
  }
  async function loadRun() {
    resetSelection();
    announce("");
    showSelection();
    const n = epoch,
      token = folder.token,
      rel = selected;
    await Promise.all([
      poll(true),
      (async () => {
        try {
          const fresh = await api.inspect(token, rel);
          if (current(n)) {
            list = fresh;
            drawFiles();
          }
        } catch (e) {
          if (current(n)) {
            $("#folder-files").textContent = "无法列出此目录。";
            announce(e.message);
          }
        }
      })(),
    ]);
  }
  async function attach(mode) {
    const serial = ++request;
    let response;
    if (mode === "demo") response = await api.demo();
    else if (mode === "create")
      response = await api.create(
          project.name,
          exportWorkflow(
            project,
            project.workflow,
            project.resources,
            project.bandPath,
          ),
        );
    else response = await api.choose();
    if (!response) return;
    if (!visible() || serial !== request) {
      await api.release(response.token);
      return;
    }
    const old = folder;
    folder = { ...response, demo: mode === "demo" };
    selected = defaultRun();
    if (mode === "demo") $(".run-tree-panel").open = true;
    if (old) void api.release(old.token).catch(() => {});
    await loadRun();
  }
  async function rescan() {
    const n = epoch;
    const idx = await api.scan(folder.token);
    if (!current(n)) return;
    Object.assign(folder, idx);
    if (!idx.runs.some((r) => r.path === selected)) selected = defaultRun();
    await loadRun();
  }
  function action(id, fn) {
    const el = $("#" + id);
    el.onclick = async () => {
      if (!api) {
        announce("请在 Ester Studio 桌面应用中选择目录。");
        return;
      }
      const view = $;
      el.disabled = true;
      try {
        await fn();
      } catch (e) {
        if ($ === view) announce(e.message);
      } finally {
        if ($ === view && el.isConnected) el.disabled = false;
      }
    };
  }
  return {
    body(p) {
      project = p;
      const stageList = stages(p.workflow)
        .map(
          (s) =>
            "<li><code>" +
            esc(s.dir) +
            "</code><span>" +
            esc(s.label) +
            "</span></li>",
        )
        .join("");
      return (
        '<div class="dir-toolbar actions"><button id="choose-folder" class="primary">' +
        icon("folder") +
        '选择已有目录</button><button id="create-folder">新建计算目录</button>' +
        (api?.demo ? '<button id="demo-folder">打开教学样例</button>' : "") +
        '</div>' +
        '<div id="dir-status" class="dir-status" role="status" aria-atomic="true"></div>' +
        '<section id="folder-empty" class="panel"><div class="panelhead"><h2>当前工作流的目录结构</h2><button class="text-action" data-go="flow">更改工作流 ' +
        icon("open") +
        '</button></div><ul class="stage-tree">' +
        stageList +
        '</ul><p class="muted">新建目录会把当前项目的输入、提交脚本和阶段交接说明写到磁盘。已有计算可以直接选择根目录或某一算例。</p></section>' +
        '<div id="folder-open" hidden><section class="panel folder-bar"><div><small id="root-label">当前项目目录</small><h2 id="root-name"></h2></div><label>计算目录<select id="run-select"></select></label><div class="actions"><button id="scan-folders">刷新目录</button><button id="reveal-folder">打开所在目录 ' +
        icon("open") +
        '</button></div></section><p id="scan-limit" class="note" hidden>已达扫描范围或有目录无法读取，可直接选择下一级目录继续查看。</p>' +
        '<details class="run-tree-panel"><summary>目录树 <small id="tree-count"></small></summary><div id="run-tree" aria-label="计算目录树"></div></details><div class="dir-grid"><section class="panel monitor-card"><div class="panelhead"><h2>收敛监控</h2><span class="monitor-state" id="monitor-state" role="status" aria-atomic="true"></span></div><div class="monitor-controls"><label><input type="checkbox" class="switch" id="live-toggle">每 3 秒刷新</label><button id="read-logs">立即读取</button><label>曲线<select id="monitor-trend"><option value="auto">自动</option><option value="energy">离子步自由能</option><option value="electronic">电子步 ΔE</option><option value="force">最大原子力</option></select></label></div><div id="monitor-data"></div></section>' +
        '<section class="panel"><div class="panelhead"><h2>算例文件</h2><small id="file-total"></small></div><label>筛选文件名<input type="search" id="file-filter" placeholder="例如 CHGCAR"></label><div id="folder-files"></div><div class="archive-actions"><label><input type="checkbox" id="large-files">归档时包含超过 32 MiB 的文件</label><button id="archive-run">保存分类副本</button><small>将此级目录的普通文件按用途复制到新位置，原算例可继续运行。</small></div></section></div></div>'
      );
    },
    bind(find) {
      $ = find;
      epoch++;
      showSelection();
      action("choose-folder", () => attach("choose"));
      action("create-folder", () => attach("create"));
      if (api?.demo) action("demo-folder", () => attach("demo"));
      action("scan-folders", rescan);
      action("reveal-folder", () => api.reveal(folder.token, selected));
      action("read-logs", () => poll(true));
      action("archive-run", async () => {
        const n = epoch,
          r = await api.archive(folder.token, selected, includeLarge);
        if (r && current(n))
          announce(
            "已归档 " + r.count + " 个文件，跳过 " + r.skipped + " 个大文件。",
          );
      });
      $("#run-tree").onclick = async (event) => {
        const btn = event.target.closest("button[data-run-path]");
        if (btn && btn.dataset.runPath !== selected) {
          selected = btn.dataset.runPath;
          await loadRun();
          if ($)
            $("#run-tree")?.querySelector('[aria-current="true"]')?.focus();
        }
      };
      $("#run-select").onchange = async (e) => {
        selected = e.target.value;
        await loadRun();
      };
      $("#monitor-trend").onchange = (e) => {
        trendChoice = e.target.value;
        if (model) drawMonitor($("#monitor-data"), model, trendChoice);
      };
      $("#live-toggle").onchange = (e) => {
        auto = e.target.checked;
        if (auto) void poll(true);
        else stopTimer();
      };
      $("#file-filter").oninput = (e) => {
        term = e.target.value;
        drawFiles();
      };
      $("#large-files").onchange = (e) => {
        includeLarge = e.target.checked;
      };
      if (folder) void loadRun();
      else if (api?.demo) void attach("demo").catch((error) => {
        if ($ === find) announce(error.message);
      });
    },
    leave() {
      stopTimer();
      epoch++;
      request++;
      $ = null;
    },
    dispose() {
      this.leave();
      disposed = true;
      if (folder) void api.release(folder.token).catch(() => {});
      folder = null;
    },
  };
}
