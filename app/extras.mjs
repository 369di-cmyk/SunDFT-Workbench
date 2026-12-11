import metadata from "../package.json" with { type: "json" };
import {
  batch,
  compareProjects,
  restartAdvice,
  fingerprint,
} from "./core/tools.mjs";
import { readProject, zip, delimited } from "./core/files.mjs";
import { esc } from "./view.mjs";
export function extraPanel(p, save) {
  const body =
    '<div class="grid halves"><div><section class="panel"><h2>收敛参数扫描</h2><p class="muted">为同一结构生成独立静态算例。重复值合并，预算使用节点小时。</p><label>参数<select id="batch-key"><option>ENCUT</option><option>SIGMA</option><option>EDIFF</option><option>KGRID</option></select></label><label>候选值<input id="batch-values" value="400, 450, 500, 550"></label><div class="row"><label>预计每算例时长 / h<input id="job-hours" value="2"></label><label>总预算 / 节点小时<input id="budget" value="12"></label></div><div class="actions space"><button id="scan-preview">估算</button><button id="scan-save" class="primary">导出候选目录</button></div><div id="scan-info"></div><small>KGRID 生成 n × n × n 的 Γ 网格，适用于选定的三维体相收敛扫描。</small></section><section class="panel"><h2>方法指纹</h2><p>记录当前显式参数、k 点、晶胞、成分和势标题。可和另一个项目逐项比较。</p><button id="fingerprint">导出当前方法 JSON</button><label>比较项目文件（兼容旧格式）<input id="other-project" type="file"></label><button id="compare-project">对比两份方法</button><div id="compare-result"></div></section></div><section class="panel"><h2>续算检查</h2><p>先读取 CONTCAR 的完整几何。WAVECAR、CHGCAR 在这里仅确认存在和大小，二进制兼容性须结合产生它们的计算核对。</p><label>CONTCAR<input id="restart-pos" type="file"></label><label>WAVECAR（可选）<input id="restart-wave" type="file"></label><label>CHGCAR（可选）<input id="restart-charge" type="file"></label><label>续算方式<select id="restart-mode"><option value="geometry">仅从几何重新开始</option><option value="wave">读取波函数</option><option value="density">从电荷密度开始自洽</option></select></label><label><input type="checkbox" style="display:inline;width:auto" id="matched"> 已核实版本、晶胞、自旋和输入兼容性</label><button id="restart-check">生成续算说明</button><div id="restart-info"></div></section></div>';
  return {
    body,
    bind($, act) {
      for (const id of ["other-project", "restart-pos", "restart-wave", "restart-charge"]) {
        const input = $("#" + id);
        if (!input || input.dataset.enhanced) continue;
        input.dataset.enhanced = "true";
        input.classList.add("mac-file-native");
        const field = document.createElement("span");
        field.className = "mac-file-picker";
        const name = document.createElement("span");
        name.className = "mac-file-name";
        name.textContent = "尚未选择文件";
        const choose = document.createElement("button");
        choose.type = "button"; choose.textContent = "选择文件";
        choose.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); input.click(); });
        const clear = document.createElement("button");
        clear.type = "button"; clear.textContent = "清除"; clear.disabled = true;
        clear.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); input.value = ""; input.dispatchEvent(new Event("change", {bubbles:true})); });
        input.addEventListener("change", () => {name.textContent = input.files?.[0]?.name ?? "尚未选择文件"; clear.disabled = !input.files?.length;});
        field.append(name, choose, clear); input.insertAdjacentElement("afterend", field);
      }
      const scan = () => {
        const r = batch(
          p,
          $("#batch-key").value,
          $("#batch-values").value,
          $("#budget").value,
          $("#job-hours").value,
        );
        $("#scan-info").innerHTML =
          '<p class="note">' +
          r.jobs.length +
          " 个唯一候选 · " +
          r.nodeHours +
          " 节点小时 · 手动提交</p>";
        return r;
      };
      act("scan-preview", scan);
      act("scan-save", () => save("Electrochem-scan.zip", zip(scan().files)));
      act("fingerprint", () =>
        save(
          "Electrochem-method.json",
          JSON.stringify(fingerprint(p), null, 2),
        ),
      );
      act("compare-project", async () => {
        const f = $("#other-project").files[0];
        if (!f || f.size > 32 * 1024 * 1024)
          throw Error(
            "请选择有效的「" + metadata.electrochemModule.name + "」项目文件",
          );
        const rows = compareProjects(p, readProject(await f.text()));
        $("#compare-result").innerHTML =
          '<div class="tablewrap"><table><tr><th>字段</th><th>状态</th></tr>' +
          rows
            .map(
              (r) =>
                "<tr><td>" +
                esc(r.field) +
                "</td><td>" +
                esc(r.status) +
                "</td></tr>",
            )
            .join("") +
          '</table></div><button id="save-compare">导出完整比较 CSV</button>';
        act("save-compare", () =>
          save(
            "Electrochem-method-diff.csv",
            delimited(
              rows.map((r) => ({
                ...r,
                a: JSON.stringify(r.a),
                b: JSON.stringify(r.b),
              })),
            ),
          ),
        );
      });
      act("restart-check", async () => {
        const f = $("#restart-pos").files[0];
        if (!f || f.size > 16 * 1024 * 1024)
          throw Error("请选择一个有效 CONTCAR");
        const r = restartAdvice({
          mode: $("#restart-mode").value,
          contcar: await f.text(),
          wave: $("#restart-wave").files[0]?.size,
          charge: $("#restart-charge").files[0]?.size,
          matched: $("#matched").checked,
        });
        $("#restart-info").innerHTML =
          "<pre>" +
          esc(
            Object.entries(r.tags)
              .map(([k, v]) => k + " = " + v)
              .join("\n") +
              "\n" +
              r.notes.join("\n"),
          ) +
          "</pre>";
      });
    },
  };
}
