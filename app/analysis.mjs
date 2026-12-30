import metadata from "../package.json" with { type: "json" };
import {
  oszicar,
  outcar,
  doscar,
  eigenval,
  bader,
  nebProfile,
  adsorption,
  planar,
  grid,
  difference,
} from "./core/results.mjs";
import { attachReadout, esc, chart } from "./view.mjs";
import { delimited, xlsx, zip } from "./core/files.mjs";
// Checked for color-vision deficiency; the app's dark variants live in style.css.
const tone = ["#257de0", "#f47230"];
const seriesNames = {
  free: "自由能 F",
  e0: "零展宽外推能 E0",
  energy: "能量",
  maxForce: "最大原子力",
  projection: "投影 DOS",
  electrons: "分区电子数",
  relative: "相对能量",
  value: "平面平均",
};
const S = (key, i = 0) => ({
  key,
  color: tone[i],
  label: seriesNames[key] ?? key,
});
const opt = (k, s) => '<option value="' + esc(k) + '">' + esc(s) + "</option>";
export const sampleLog =
  "  DAV: 4  -.42E+02\n  1 F= -.4210000E+02 E0= -.4211000E+02\n  DAV: 5  -.43E+02\n  2 F= -.4258000E+02 E0= -.4259000E+02\n  DAV: 4  -.43E+02\n  3 F= -.4280000E+02 E0= -.4281000E+02\n  DAV: 3  -.43E+02\n  4 F= -.4287000E+02 E0= -.4288000E+02\n  DAV: 3  -.43E+02\n  5 F= -.4288400E+02 E0= -.4289400E+02\n";
export function dataType(name) {
  const n = name.toUpperCase();
  return (
    ["OSZICAR", "OUTCAR", "DOSCAR", "EIGENVAL", "CHGCAR", "LOCPOT"].find(
      (t) => n === t || n.startsWith(t + "."),
    ) ?? (n === "ACF.DAT" ? "ACF" : null)
  );
}
export function decodeData(type, text) {
  switch (type) {
    case "OSZICAR":
      return oszicar(text);
    case "OUTCAR":
      return outcar(text);
    case "DOSCAR":
      return doscar(text);
    case "EIGENVAL":
      return eigenval(text);
    case "ACF":
      return bader(text);
    case "CHGCAR":
    case "LOCPOT":
      return grid(text);
    default:
      throw Error("未知结果文件");
  }
}
export function analysisPanel({
  store,
  mode,
  tab,
  notify,
  refresh,
  save,
  source,
}) {
  const changed = () => refresh(),
    A = store;
  let current = null;
  const types = Object.keys(A),
    select = types.includes(mode.type) ? mode.type : types[0];
  if (select) mode.type = select;
  const data = A[select]?.data;
  function detail() {
    if (!data) return "";
    if (select === "OUTCAR") {
      const x = data;
      return (
        '<div class="pills">' +
        [
          ["电子 EDIFF", x.electronic],
          ["离子停止标记", x.ionic],
          ["计时尾段", x.footer],
        ]
          .map(
            ([k, v]) =>
              '<span class="pill ' +
              (v ? "" : "warn") +
              '">' +
              k +
              " · " +
              (v ? "已读到" : "未读到") +
              "</span>",
          )
          .join("") +
        "</div>" +
        x.diagnostics
          .map((t) => '<p class="note alert">' + esc(t) + "</p>")
          .join("") +
        '<label>曲线<select id="out-mode">' +
        opt("force", "最大原子力（原始三维范数）") +
        opt("energy", "总自由能 TOTEN") +
        "</select></label>"
      );
    }
    if (select === "DOSCAR") {
      return (
        "<p>费米能 " +
        esc(data.fermi) +
        " eV · " +
        data.rows.length +
        " 个能量点 · " +
        data.projections.length +
        " 个原子投影块</p>" +
        (data.projections.length
          ? '<div class="row"><label>原子投影（0 为总 DOS）<input id="dos-atom" type="number" min="0" max="' +
            data.projections.length +
            '" value="' +
            (mode.atom || 0) +
            '"></label><label>投影列（从 1 开始）<input id="dos-col" type="number" min="1" value="' +
            (mode.col || 1) +
            '"></label></div><small>投影列的轨道、自旋含义请和本次 LORBIT、计算类型核对。</small>'
          : "")
      );
    }
    if (select === "EIGENVAL")
      return (
        '<div class="row"><label>费米能参考 / eV<input id="fermi" type="number" step="any" value="' +
        (mode.fermi || 0) +
        '"></label><label>绘制能带编号<input id="band" type="number" min="1" value="' +
        (mode.band || 1) +
        '"></label></div><small>横轴按文件的 k 点顺序。请按路径核实段边界。</small>'
      );
    if (select === "CHGCAR" || select === "LOCPOT")
      return (
        "<p>网格 " +
        data.dims.join(" × ") +
        " · 沿 a×b 法向 · " +
        (data.additional ? "检测到附加块，仅展示首个标量场" : "首个标量场") +
        "</p>"
      );
    if (select === "ACF")
      return "<p>展示 Bader 分区电子数。净电荷还需要同一势的 ZVAL。</p>";
    return "<p>F 为自由能，E0 为外推至零展宽的能量，单位 eV。</p>";
  }
  function dataset() {
    if (!select) return null;
    if (select === "OSZICAR")
      return [data, "step", [S("free"), S("e0", 1)], "离子步", "能量 / eV"];
    if (select === "OUTCAR") {
      if (mode.out === "energy")
        return [
          data.energies.map((energy, i) => ({ step: i + 1, energy })),
          "step",
          [S("energy")],
          "离子步能量记录",
          "TOTEN / eV",
        ];
      return [
        data.forces,
        "step",
        [S("maxForce")],
        "完整力块序号",
        "最大原子力 / eV Å⁻¹",
      ];
    }
    if (select === "DOSCAR") {
      if (mode.atom > 0) {
        const b = data.projections[mode.atom - 1];
        if (!b || !b[0] || mode.col < 1 || mode.col > b[0].length)
          throw Error("投影的原子或列超出范围");
        return [
          data.rows.map((r, i) => ({
            relative: r.relative,
            projection: b[i][mode.col - 1],
          })),
          "relative",
          [S("projection")],
          "E − EF / eV",
          "投影 DOS / states eV⁻¹",
        ];
      }
      return [
        data.rows,
        "relative",
        [S("up"), S("down", 1)],
        "E − EF / eV",
        "总 DOS / states eV⁻¹",
      ];
    }
    if (select === "EIGENVAL") {
      const rows = data
        .filter((r) => r.band === (mode.band || 1))
        .map((r) => ({
          ...r,
          up: r.up - (mode.fermi || 0),
          down: r.down === null ? null : r.down - (mode.fermi || 0),
        }));
      return [rows, "k", [S("up"), S("down", 1)], "k 点序号", "E − EF / eV"];
    }
    if (select === "ACF")
      return [data, "atom", [S("electrons")], "原子序号", "分区电子数 / e"];
    if (select === "CHGCAR" || select === "LOCPOT")
      return [
        planar(data, select),
        "z",
        [S("value")],
        "沿晶胞法向距离 / Å",
        select === "CHGCAR" ? "平面平均电子密度 / e Å⁻³" : "平面平均势 / eV",
      ];
    if (select === "差分电荷")
      return [
        planar(data),
        "z",
        [S("value")],
        "法向距离 / Å",
        "差分电子密度 / e Å⁻³",
      ];
    if (select === "NEB")
      return [data.rows, "image", [S("relative")], "图像编号", "相对能量 / eV"];
    return null;
  }
  let table = "";
  if (select) {
    try {
      current = dataset();
    } catch (e) {
      table = '<p class="note alert">' + esc(e.message) + "</p>";
    }
  }
  let svg = "",
    sample = "",
    plotted = [];
  if (current?.[0].length) {
    const [rows, x, series, xlabel, ylabel] = current;
    const stride = Math.max(1, Math.ceil(rows.length / 4000));
    plotted = rows.filter(
      (_, i) => i % stride === 0 || i === rows.length - 1,
    );
    svg = chart(plotted, x, series, xlabel, ylabel);
    sample =
      (stride > 1 ? "图中每 " + stride + " 行取一点；导出保留全量。" : "") +
      " 共 " +
      rows.length +
      " 条。";
    const names = Object.keys(rows[0]);
    table =
      '<div class="tablewrap"><table><tr>' +
      names.map((k) => "<th>" + esc(k) + "</th>").join("") +
      "</tr>" +
      rows
        .slice(0, 15)
        .map(
          (r) =>
            "<tr>" +
            names
              .map((k) => '<td class="num">' + esc(r[k] ?? "—") + "</td>")
              .join("") +
            "</tr>",
        )
        .join("") +
      "</table></div>";
  }
  const body =
    '<div class="grid two"><div><section class="panel"><div class="panelhead"><h2>曲线与数据</h2>' +
    (select
      ? '<select id="data-kind">' +
        types.map((t) => opt(t, t)).join("") +
        "</select>"
      : "") +
    "</div>" +
    (select
      ? '<div class="note">' + esc(A[select].source) + "</div>" + detail()
      : '<p>导入 OSZICAR、OUTCAR、DOSCAR、EIGENVAL、ACF.dat、CHGCAR 或 LOCPOT，查看相应曲线和数据。</p><button id="sample-log">查看教学曲线</button>') +
    '<div class="analysis-chart" id="plot">' +
    svg +
    "</div>" +
    (current?.[0].length
      ? '<div class="legend">' +
        current[2]
          .filter((s) => current[0].some((r) => r[s.key] != null))
          .map(
            (s) =>
              '<span><i data-series="' +
              (current[2].indexOf(s) + 1) +
              '"></i>' +
              esc(s.label) +
              "</span>",
          )
          .join("") +
        '</div><p class="muted">' +
        sample +
        '</p><div class="actions">' +
        ["CSV", "TSV", "XLSX", "SVG", "PNG", "复现包"]
          .map((s) => '<button data-export="' + s + '">' + s + "</button>")
          .join("") +
        "</div>"
      : "") +
    "</section>" +
    (select
      ? '<section class="panel"><h2>数据预览</h2>' + table + "</section>"
      : "") +
    '</div><div><section class="panel"><h2>吸附能</h2><p class="muted">E<sub>复合</sub> − E<sub>基底</sub> − nE<sub>参考</sub>，单位 eV。输入同一能量定义的已验收结果。</p>' +
    ["复合体系 / eV", "清洁基底 / eV", "参考物 / eV", "参考物系数 n"]
      .map(
        (t, i) =>
          "<label>" +
          t +
          '<input id="ads' +
          i +
          '" type="number" step="any" value="' +
          (i === 3 ? "1" : "") +
          '"></label>',
      )
      .join("") +
    '<label><input type="checkbox" id="method-check"> 已人工核对收敛、势、泛函及参考态</label><button id="ads-go">计算吸附能</button><div id="ads-answer"></div></section><section class="panel"><h2>NEB 能量剖面</h2><p class="muted">每行填入图像编号与能量，从 0 开始。</p><textarea id="neb-energies" rows="3" placeholder="0  E初态&#10;1  E中间像&#10;2  E终态"></textarea><button id="neb-go">绘制剖面</button></section><section class="panel"><h2>三文件差分电荷</h2><p class="muted">按总体系、冻结基底、冻结片段选择三个 CHGCAR。需使用相同晶胞、网格及原点。</p>' +
    ["总体系", "基底", "片段"]
      .map(
        (v, i) =>
          "<label>" + v + '<input type="file" id="chg' + i + '"></label>',
      )
      .join("") +
    '<button id="diff-charge">生成法向曲线</button></section></div></div>';
  return {
    body,
    bind($, act, all) {
      if (svg)
        attachReadout(
          $("#plot"),
          plotted,
          current[1],
          current[2],
          current[3],
        );
      if (select) $("#data-kind").value = select;
      if ($("#out-mode")) $("#out-mode").value = mode.out ?? "force";
      const listen = (id, key, parse) => {
        const el = $(id);
        if (el)
          el.onchange = () => {
            mode[key] = parse(el.value);
            changed();
          };
      };
      listen("#data-kind", "type", String);
      listen("#out-mode", "out", String);
      listen("#dos-atom", "atom", Number);
      listen("#dos-col", "col", Number);
      listen("#fermi", "fermi", Number);
      listen("#band", "band", Number);
      act("sample-log", () => {
        A.OSZICAR = {
          data: oszicar(sampleLog),
          source: "内置合成教学日志 · 仅演示解析",
        };
        mode.type = "OSZICAR";
        changed();
      });
      act("ads-go", () => {
        if (!$("#method-check").checked)
          throw Error("请先核实三项能量的收敛证据、计算设置及参考态");
        const val = adsorption(...[0, 1, 2, 3].map((i) => $("#ads" + i).value));
        $("#ads-answer").innerHTML =
          '<p class="note">吸附能 ' + val.toFixed(6) + " eV</p>";
      });
      act("neb-go", () => {
        const d = nebProfile($("#neb-energies").value);
        A.NEB = {
          data: d,
          source:
            "手动输入能量 · 正向峰高 " +
            d.forward.toFixed(4) +
            " eV · 反向 " +
            d.reverse.toFixed(4) +
            " eV，尚需检查各像力与收敛",
        };
        mode.type = "NEB";
        changed();
      });
      act("diff-charge", async () => {
        const files = [0, 1, 2].map((i) => $("#chg" + i).files[0]);
        if (files.some((f) => !f || f.size > 48 * 1024 * 1024))
          throw Error("请选择三个不超过 48 MiB 的 CHGCAR");
        const gs = [];
        for (const f of files) gs.push(grid(await f.text()));
        const d = difference(gs);
        A["差分电荷"] = {
          data: d,
          source:
            "总体系 − 基底 − 片段 · 网格积分 " +
            d.integral.toPrecision(6) +
            " e · 人工核实原子对应和参考态",
        };
        mode.type = "差分电荷";
        changed();
      });
      for (const b of all("[data-export]"))
        b.onclick = async () => {
          try {
            const ext = b.dataset.export,
              rows = current[0],
              name = "Electrochem-" + select;
            if (ext === "复现包") {
              await save(
                name + ".zip",
                zip({
                  "data.csv": delimited(rows),
                  "plot.svg": svg,
                  "source.json": JSON.stringify(
                    {
                      application: "Ester Studio",
                      version: metadata.displayVersion,
                      module: metadata.electrochemModule,
                      file: A[select].source,
                      sha256: A[select].sha256 ?? null,
                      x: current[3],
                      y: current[4],
                      view: mode,
                      columns: Object.keys(rows[0]),
                    },
                    null,
                    2,
                  ),
                }),
              );
            } else if (ext === "PNG") {
              const im = new Image(),
                u = URL.createObjectURL(
                  new Blob([svg], { type: "image/svg+xml" }),
                );
              try {
                im.src = u;
                await im.decode();
                const c = document.createElement("canvas");
                c.width = 2400;
                c.height = 885;
                c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
                const blob = await new Promise((r) => c.toBlob(r));
                await save(
                  name + ".png",
                  new Uint8Array(await blob.arrayBuffer()),
                );
              } finally {
                URL.revokeObjectURL(u);
              }
            } else
              await save(
                name + "." + ext.toLowerCase(),
                ext === "SVG"
                  ? svg
                  : ext === "XLSX"
                    ? xlsx(rows)
                    : delimited(rows, ext === "TSV" ? "\t" : ","),
              );
          } catch (e) {
            notify(e.message);
          }
        };
    },
  };
}
