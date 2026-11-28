const { _electron: electron } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises"),
  path = require("node:path"),
  os = require("node:os");
const root = path.resolve(__dirname, "..");
async function main() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "SunDFT-中文验收-")),
    profile = path.join(dir, "个人设置"),
    shots = process.env.SUNDFT_SCREENSHOTS;
  if (shots) await fs.mkdir(shots, { recursive: true });
  const exports = path.join(dir, "导出");
  await fs.mkdir(exports);
  const { initial } = await import("../app/core/catalog.mjs");
  const { sampleLog } = await import("../app/analysis.mjs");
  const { newProject, projectJSON } = await import("../app/core/files.mjs");
  const errors = [];
  let app;
  const options = process.env.SUNDFT_EXE
    ? { executablePath: process.env.SUNDFT_EXE, args: [] }
    : { args: [root] };
  const launch = () =>
    electron.launch({
      ...options,
      env: { ...process.env, SUNDFT_TEST_PROFILE: profile },
      timeout: 45000,
    });
  const report = (t) => console.log("PASS " + t);
  try {
    app = await launch();
    let w = await app.firstWindow();
    w.on("pageerror", (e) => errors.push(e.message));
    await w.locator("#crystal").waitFor();
    await w.setViewportSize({ width: 1380, height: 900 });
    const click = (id) => w.locator("#" + id).click(),
      nav = (n) => w.locator('nav [data-go="' + n + '"]').click(),
      text = (sel) => w.locator(sel).innerText();
    const shot = async (name) => {
      if (shots) {
        await w.locator("#toast").evaluate((e) => {
          e.textContent = "";
        });
        await w.screenshot({ path: path.join(shots, name + ".png") });
      }
    };
    const input = (name, content) => ({
      name,
      mimeType: "text/plain",
      buffer: Buffer.from(content),
    });
    const check = (sel, v) =>
      w.locator(sel).filter({ hasText: v }).first().waitFor({ timeout: 6000 });
    const dialogSaves = async () =>
      app.evaluate(({ dialog }, d) => {
        dialog.showSaveDialog = async (_, opts) => ({
          canceled: false,
          filePath: d + "/" + opts.defaultPath.split(/[\\/]/).pop(),
        });
      }, exports);
    const file = async (name) => {
      const f = path.join(exports, name);
      for (let i = 0; i < 100; i++) {
        try {
          const s = await fs.stat(f);
          if (s.size) return f;
        } catch {}
        await new Promise((r) => setTimeout(r, 60));
      }
      throw Error("Missing exported file: " + name);
    };
    await dialogSaves();
    assert.match(await text("h1"), /项目概览/);
    await shot("01-home");
    report("normal desktop launch, offline six-atom viewer");
    await nav("inputs");
    await w.locator("#tag").selectOption("ENCUT");
    await w.locator("#tag-val").fill("540");
    await click("tag-apply");
    assert.match(await w.locator("#raw").inputValue(), /ENCUT = 540  #/);
    await w.locator("#template").selectOption("custom");
    await w.locator("#custom-ref").fill("ENCUT=500\nEDIFF=.000001\n");
    await click("custom-apply");
    await check(".tablewrap", "等价");
    await shot("02-inputs");
    await click("diff-mode");
    assert.match(await text("#content"), /参考原文/);
    await click("undo");
    await check("#content", "输入与体检");
    await click("redo");
    report(
      "parameter form, comment preservation, semantic/raw comparison, undo and redo",
    );
    await nav("structure");
    await w.locator('[data-pick="0"]').click();
    await w.locator('[data-pick="1"]').click();
    await check(".note", "最近距离");
    await shot("03-structure");
    await click("fix");
    await check('[data-pick="1"]', "F F F");
    await click("rep");
    assert.equal(await w.locator("[data-pick]").count(), 12);
    await click("add-vacuum");
    assert.equal(await w.locator("[data-pick]").count(), 12);
    await w.locator("#new-el").fill("Li");
    await w.locator("#new-coord").fill(".4 .3 .2");
    await click("insert-atom");
    assert.equal(await w.locator("[data-pick]").count(), 13);
    await w.locator('[data-pick="12"]').click();
    await click("remove-atom");
    assert.equal(await w.locator("[data-pick]").count(), 12);
    await click("scene-png");
    await file("SunDFT-structure.png");
    await click("export-pos");
    await file("POSCAR");
    report(
      "atom selection and distance, constraints, supercell, vacuum, real PNG and POSCAR exports",
    );
    await nav("flow");
    await w.locator("#r-total").fill("64");
    await click("export-flow");
    await check("#toast", "MPI 总进程数");
    await click("apply-res");
    await check("#toast", "MPI 总进程数");
    await w.locator("#r-total").fill("8");
    await click("apply-res");
    await shot("04-workflow");
    await click("cluster-helper");
    await file("slurm_job.py");
    await click("export-flow");
    await file("SunDFT-workflow.zip");
    report(
      "Slurm conflict rejection, valid resource settings, workflow export",
    );
    await nav("extras");
    await click("scan-preview");
    await check("#scan-info", "4 个唯一候选");
    await click("scan-save");
    await file("SunDFT-scan.zip");
    await click("fingerprint");
    await file("SunDFT-method.json");
    await w
      .locator("#other-project")
      .setInputFiles(input("参照.sundft.json", projectJSON(newProject())));
    await click("compare-project");
    await check("#compare-result", "有差异");
    await click("save-compare");
    await file("SunDFT-method-diff.csv");
    await w
      .locator("#restart-pos")
      .setInputFiles(input("CONTCAR", initial.poscar));
    await click("restart-check");
    await check("#restart-info", "ISTART = 0");
    report(
      "batch budgets, scan export, project method comparison, independent restart settings",
    );
    await nav("library");
    await w.locator("#search").fill("EDIFFG");
    assert.equal(await w.locator(".card").count(), 1);
    await check(".card", "单位 eV/Å");
    await w.locator("#theme").selectOption("plum");
    assert.equal(await w.locator("body").getAttribute("data-theme"), "plum");
    await w.locator("#theme").selectOption("sage");
    await nav("home");
    await click("save-project");
    await file("SunDFT-project.sundft.json");
    await click("originals");
    await file("SunDFT-originals.zip");
    report(
      "offline knowledge, working themes, portable project and original input export",
    );
    await w.locator("#files").setInputFiles(input("INCAR", initial.incar));
    await check("#content", "POSCAR 文件不完整");
    await w
      .locator("#files")
      .setInputFiles([
        input("POSCAR", initial.poscar),
        input("KPOINTS", initial.kpoints),
      ]);
    await w
      .locator("#files")
      .setInputFiles(
        input(
          "POTCAR",
          "TITEL=PAW_PBE Ru DEMO\nENMAX=400;\nTITEL=PAW_PBE O DEMO\nENMAX=420;",
        ),
      );
    await check("#content", "ENMAX 420");
    report(
      "real file import paths, missing inputs caught, POTCAR metadata only",
    );
    await nav("results");
    await click("sample-log");
    await check("#plot", "能量 / eV");
    await shot("05-results");
    for (const name of ["CSV", "TSV", "XLSX", "SVG", "PNG", "复现包"]) {
      await w.locator('[data-export="' + name + '"]').click();
      await file(
        "SunDFT-OSZICAR." + (name === "复现包" ? "zip" : name.toLowerCase()),
      );
    }
    await w.locator("#files").setInputFiles(input("OSZICAR", sampleLog));
    await check(".note", "OSZICAR");
    assert.ok(!(await text(".note")).includes("内置"));
    assert.match(
      await fs.readFile(await file("SunDFT-OSZICAR.csv"), "utf8"),
      /-42.1/,
    );
    for (const [i, v] of [-16, -10, -2, 2].entries())
      await w.locator("#ads" + i).fill(String(v));
    await w.locator("#method-check").check();
    await click("ads-go");
    await check("#ads-answer", "-2.000000");
    await w.locator("#neb-energies").fill("0 -4\n1 -2\n2 -3");
    await click("neb-go");
    await check(".note", "正向峰高 2.0000");
    report(
      "logs, real source replacement, six data/figure exports, adsorption and NEB energy profile",
    );
    const shipped = [
      [
        "OUTCAR",
        "NIONS = 1\n TOTAL-FORCE (eV/Angst)\n---\n0 0 0 .3 .4 0\n---\n free energy TOTEN = -3 eV\n",
        "最大原子力",
      ],
      [
        "DOSCAR",
        "1 0 0\nh\nh\nh\nh\n1 -1 2 0 1\n-1 2 0\n1 3 1\n1 -1 2 0 1\n-1 4 2\n1 3 1\n",
        "总 DOS",
      ],
      ["EIGENVAL", "h\nh\nh\nh\nh\n2 1 1\n\n0 0 0 1\n1 -3 1\n", "E − EF"],
      ["ACF.dat", "1 0 0 0 2.1 .6 8\n", "分区电子数"],
      ["CHGCAR", initial.poscar + "\n2 1 2\n1 2 3 4\n", "电子密度"],
      ["LOCPOT", initial.poscar + "\n2 1 2\n1 2 3 4\n", "平面平均势"],
    ];
    for (const [name, raw, label] of shipped) {
      await w.locator("#files").setInputFiles(input(name, raw));
      await check("#plot", label);
      if (name === "DOSCAR") {
        await w.locator("#dos-atom").fill("1");
        await w.locator("#dos-atom").press("Tab");
        await check("#plot", "投影 DOS");
      }
    }
    for (let i = 0; i < 3; i++)
      await w
        .locator("#chg" + i)
        .setInputFiles(input("CHGCAR", initial.poscar + "\n2 1 2\n1 2 3 4\n"));
    await click("diff-charge");
    await check(".note", "网格积分");
    await nav("structure");
    await w
      .locator("#neb-final")
      .setInputFiles(input("POSCAR", initial.poscar));
    await click("neb-export");
    await file("SunDFT-NEB.zip");
    report(
      "all supported output import dialogs, PDOS, density subtraction and NEB image export",
    );
    await nav("home");
    await click("rename");
    await w.locator("#new-name").fill("中文项目回读");
    await click("set-name");
    await app.close();
    app = await launch();
    w = await app.firstWindow();
    w.on("pageerror", (e) => errors.push(e.message));
    await w.getByRole("heading", { name: "中文项目回读" }).waitFor();
    await w.locator("#about").click();
    await check("#content", "Zixuan Zhang");
    assert.equal(errors.length, 0, errors.join("\n"));
    report(
      "restart persistence, Chinese path, attribution and zero uncaught renderer errors",
    );
    if (process.env.SUNDFT_EXPORT_EVIDENCE) {
      await fs.mkdir(process.env.SUNDFT_EXPORT_EVIDENCE, { recursive: true });
      await fs.cp(exports, process.env.SUNDFT_EXPORT_EVIDENCE, {
        recursive: true,
      });
    }
  } finally {
    if (app) await app.close().catch(() => {});
    await fs.rm(dir, { recursive: true, force: true });
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
