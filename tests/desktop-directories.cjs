const fs = require("node:fs/promises");
const path = require("node:path");
const assert = require("node:assert/strict");

module.exports = async function directoryChecks({
  app,
  w,
  nav,
  click,
  shot,
  dir,
  shellPage,
}) {
  const root = path.join(dir, "RuO2-表面计算"),
    archive = path.join(dir, "分类档案");
  await app.evaluate(
    ({ dialog, shell }, paths) => {
      globalThis.directoryQAMethods = [
        dialog.showOpenDialog,
        dialog.showSaveDialog,
        shell.openExternal,
        shell.openPath,
      ];
      globalThis.directoryQACalls = [];
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [paths.root],
      });
      dialog.showSaveDialog = async (_, o) => ({
        canceled: false,
        filePath: o.title.includes("分类") ? paths.archive : paths.root,
      });
      shell.openExternal = async (url) => {
        globalThis.directoryQACalls.push(url);
      };
      shell.openPath = async (p) => {
        globalThis.directoryQACalls.push(p);
        return "";
      };
    },
    { root, archive },
  );
  const expectText = (id, txt) =>
    w
      .locator("#" + id)
      .filter({ hasText: txt })
      .waitFor({ timeout: 12500 });
  try {
    await shellPage.setViewportSize({ width: 1440, height: 1120 });
    await nav("library");
    const resources = w.locator("#crystal-resources a");
    assert.equal(await resources.count(), 5);
    const urls = [];
    for (const site of await resources.all()) {
      urls.push(await site.getAttribute("href"));
      await site.click();
    }
    assert.deepEqual(
      await app.evaluate(() => globalThis.directoryQACalls),
      urls,
    );
    await shot("12-crystals");
    await nav("folders");
    await expectText("root-name", "RuO₂-教学算例");
    await expectText("monitor-data", "-49.04793");
    await click("create-folder");
    await expectText("root-name", "RuO2-表面计算");
    await expectText("folder-files", "INCAR");
    assert.deepEqual((await fs.readdir(root)).sort(), [
      "01_relax",
      "02_static",
      "03_dos",
      "04_bands",
      "工作流.json",
    ]);
    const run = path.join(root, "01_relax"),
      osz = path.join(run, "OSZICAR"),
      out = path.join(run, "OUTCAR");
    await fs.writeFile(
      osz,
      "DAV: 1 -110 -.1 -.1 28 .02\n1 F= -110 E0= -109.98\nDAV: 2 -110.51 -.002 -.003 22 .01\n2 F= -110.51 E0= -110.49\nDAV: 3 -110.63 -.0008 -.0007 16 .004\n3 F= -110.63 E0= -110.61\nDAV: 4 -110.65 -9E-8 -8E-8 12 .00003\n",
    );
    await fs.writeFile(
      out,
      [
        "vasp.6.4 regression sample",
        "NIONS = 6   NELM = 60",
        "Iteration 4(4)",
        "TOTAL-FORCE (eV/Angst)",
        "----------",
        "0 0 0 .006 .008 0",
        "1 1 1 -.006 -.008 0",
        "0 1 2 .002 0 0",
        "1 0 2 -.002 0 0",
        "1 2 0 0 .003 0",
        "2 1 0 0 -.003 0",
        "----------",
        "",
      ].join("\n"),
    );
    await click("choose-folder");
    await expectText("monitor-data", "-110.63");
    await expectText("monitor-state", "尚无结束标记");
    await w.locator("#file-filter").fill("OSZ");
    await expectText("folder-files", "OSZICAR");
    assert.equal(
      await w
        .locator("#folder-files")
        .innerText()
        .then((s) => s.includes("INCAR")),
      false,
    );
    await w.locator("#file-filter").fill("");
    await w.locator("#live-toggle").uncheck();
    await fs.appendFile(osz, "4 F= -110.65 E0= -110.63\n");
    await fs.appendFile(
      out,
      "aborting loop because EDIFF is reached\nreached required accuracy - stopping structural energy minimisation\nGeneral timing and accounting information for this job:\n",
    );
    await click("read-logs");
    await expectText("monitor-state", "已正常结束");
    await expectText("monitor-data", "已达到 EDIFF");
    await expectText("monitor-data", "已达到结构停止条件");
    await w.locator("#monitor-trend").selectOption("force");
    await w.getByRole("img", { name: "原始最大原子力 (eV/Å)" }).waitFor();
    await w.locator("#monitor-trend").selectOption("electronic");
    await w.getByRole("img", { name: "能量变化 ΔE (eV)" }).waitFor();
    await w.locator("#monitor-trend").selectOption("auto");
    await w.locator("#live-toggle").check();
    await shot("11-directory-monitor");
    await w.locator(".run-tree-panel summary").click();
    await shot("13-folder-tree");
    await w.locator(".run-tree-panel summary").click();
    await click("reveal-folder");
    assert.equal(
      path.normalize(
        (await app.evaluate(() => globalThis.directoryQACalls)).at(-1),
      ),
      run,
    );
    await click("archive-run");
    await expectText("dir-status", "已归档");
    assert.equal(
      await fs.readFile(path.join(archive, "运行记录", "OSZICAR"), "utf8"),
      await fs.readFile(osz, "utf8"),
    );
    await click("create-folder");
    await expectText("dir-status", "已存在");
    await w.locator(".run-tree-panel summary").click();
    await w.locator('#run-tree [data-run-path="02_static"]').click();
    assert.equal(await w.locator("#run-select").inputValue(), "02_static");
    await expectText("monitor-state", "等待计算输出");
    await expectText("monitor-data", "静态计算");
    await w.locator("#live-toggle").check();
    await fs.writeFile(
      path.join(root, "02_static", "OSZICAR"),
      "RMM: 1 -7 -1 -1 20 .4\n1 F= -7.125 E0= -7.12\n",
    );
    await expectText("monitor-data", "-7.125");
    await fs.writeFile(
      path.join(root, "02_static", "OSZICAR"),
      "RMM: 1 -8 -1 -1 20 .4\n1 F= -8.25 E0= -8.20\n",
    );
    await expectText("monitor-data", "-8.25");
    await shellPage.setViewportSize({ width: 530, height: 840 });
    await expectText("monitor-data", "-8.25");
    assert.ok(
      await w
        .locator("main")
        .evaluate((m) => m.scrollWidth <= m.clientWidth + 1),
    );
    await shellPage.setViewportSize({ width: 1380, height: 900 });
    await nav("home");
    await nav("folders");
    await expectText("root-name", "RuO2-表面计算");
    await expectText("monitor-data", "-8.25");
    await nav("home");
  } finally {
    await app.evaluate(({ dialog, shell }) => {
      [
        dialog.showOpenDialog,
        dialog.showSaveDialog,
        shell.openExternal,
        shell.openPath,
      ] = globalThis.directoryQAMethods;
      delete globalThis.directoryQAMethods;
      delete globalThis.directoryQACalls;
    });
  }
};
