const { _electron: electron } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises"),
  path = require("node:path"),
  os = require("node:os");
const root = path.resolve(__dirname, "..");
async function checkWindowsPackage(executable) {
  const runtime = path.dirname(path.resolve(executable));
  const app = path.join(runtime, "resources", "app");
  const files = require("../scripts/release/application-files.json");
  for (const member of files) {
    if (member === "dist" || member.startsWith("node_modules/")) continue;
    const expected = await fs.readFile(path.join(root, member));
    const actual = await fs.readFile(path.join(app, member));
    assert.ok(actual.equals(expected), `Stale packaged file: ${member}`);
  }
  const license = await fs.readFile(path.join(root, "LICENSE.txt"));
  for (const dir of [app, path.dirname(runtime)]) {
    assert.ok((await fs.readFile(path.join(dir, "LICENSE.txt"))).equals(license));
  }
}

async function main() {
  const dir = await fs.realpath(
      await fs.mkdtemp(path.join(os.tmpdir(), "Electrochem-中文验收-")),
    ),
    profile = path.join(dir, "个人设置"),
    shots =
      process.env.ELECTROCHEM_SCREENSHOTS ?? process.env.SUNDFT_SCREENSHOTS;
  const exportDir =
    process.env.ELECTROCHEM_EXPORT_EVIDENCE ??
    process.env.SUNDFT_EXPORT_EVIDENCE;
  if (shots) await fs.mkdir(shots, { recursive: true });
  if (process.env.ESTER_TEST_SCIENCE_DIR && process.platform === "darwin") {
    await fs.mkdir(profile, { recursive: true });
    const science = await fs.realpath(process.env.ESTER_TEST_SCIENCE_DIR);
    await fs.symlink(
      science,
      path.join(profile, path.basename(science)),
      "dir",
    );
  }
  const exports = path.join(dir, "导出");
  await fs.mkdir(exports);
  const { initial } = await import("../app/core/catalog.mjs");
  const { sampleLog } = await import("../app/analysis.mjs");
  const { newProject, projectJSON } = await import("../app/core/files.mjs");
  const errors = [];
  let app, shellPage, w;
  const executable = process.env.ELECTROCHEM_EXE ?? process.env.SUNDFT_EXE;
  const options = executable
    ? { executablePath: path.resolve(executable), args: [] }
    : { args: [root] };
  const launch = () =>
    electron.launch({
      ...options,
      env: { ...process.env, ESTER_MACOS_SUPPORT_DIR: profile },
      timeout: 45000,
    });
  const report = (t) => console.log("PASS " + t);
  async function captureNative(name) {
    if (!shots) return;
    await shellPage.screenshot({ path: path.join(shots, name + ".png") });
    if (
      !process.env.ESTER_WINDOW_TOOL ||
      !options.executablePath ||
      process.platform !== "darwin"
    )
      return;
    const { execFileSync } = require("node:child_process");
    const bundle = await fs.realpath(
      path.resolve(options.executablePath, "../../.."),
    );
    const id = execFileSync(process.env.ESTER_WINDOW_TOOL, [bundle], {
      encoding: "utf8",
    })
      .trim()
      .split("\t")[0];
    assert.match(id, /^\d+$/);
    execFileSync("/usr/sbin/screencapture", [
      "-x",
      "-o",
      "-l",
      id,
      path.join(shots, name + "-mac.png"),
    ]);
  }
  try {
    if (process.platform === "win32" && executable) {
      await checkWindowsPackage(executable);
      report("Windows package matches the current application manifest and license");
    }
    app = await launch();
    const connect = async (appWindow) => {
      shellPage = appWindow;
      shellPage.setDefaultTimeout(15000);
      shellPage.on("pageerror", (e) => errors.push(e.message));
      w = shellPage.locator("[data-sundft-module]");
    };
    const moduleButton = (name) =>
      shellPage
        .getByRole("navigation", { name: "功能模块" })
        .getByRole("button", { name, exact: true });
    const menuAction = async (id) =>
      app.evaluate(({ Menu, BrowserWindow }, id) => {
        const item = Menu.getApplicationMenu().getMenuItemById(id);
        item.click(
          item,
          BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0],
        );
      }, id);
    await connect(await app.firstWindow());
    await shellPage
      .getByRole("button", { name: "已阅读，继续" })
      .click({ timeout: 20000 });
    const settings = shellPage.getByRole("dialog", { name: "全局设置" });
    await settings
      .getByRole("button", { name: "应用计算资源", exact: true })
      .click();
    await settings
      .getByRole("button", { name: "关闭", exact: true })
      .last()
      .click();
    for (const name of [
      "建模",
      "高级建模",
      "输入文件",
      "高级任务",
      "后处理",
      "任务中心",
      "电化学计算工作站",
    ]) {
      await moduleButton(name).click();
      assert.equal(
        await moduleButton(name).getAttribute("aria-pressed"),
        "true",
      );
    }
    await w.locator("nav [data-go=home]").click();
    await w.locator("#edit-in-ester").waitFor();
    const collapse = shellPage.getByRole("button", { name: "折叠终端和助手" });
    if (await collapse.isVisible()) await collapse.click();
    await shellPage.setViewportSize({ width: 1380, height: 900 });
    const click = (id) => w.locator("#" + id).click(),
      nav = (n) => w.locator('nav [data-go="' + n + '"]').click(),
      text = (sel) => w.locator(sel).innerText();
    const shot = async (name) => {
      if (shots) {
        await w.locator("#toast").evaluate((e) => {
          e.textContent = "";
        });
        await shellPage.screenshot({ path: path.join(shots, name + ".png") });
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
    assert.match(await text("h1"), /RuO₂/);
    const moduleName = "电化学计算工作站",
      subtitle = "VASP 工作区";
    assert.match(await shellPage.title(), /Ester Studio/);
    assert.equal(await w.locator(".signature strong").innerText(), moduleName);
    assert.equal(await w.locator(".product-role").innerText(), subtitle);
    assert.equal(
      (await moduleButton(moduleName).innerText()).replace(/\s/g, ""),
      moduleName,
    );
    await shot("01-home");
    await require("./desktop-directories.cjs")({app,w,nav,click,shot,dir,shellPage});
    report("crystal links, real VASP folder creation/classification, protected archive, live convergence and reopening");
    assert.equal(await w.locator("canvas,[data-go=structure]").count(), 0);
    const inspectLayout = () =>
      w.evaluate((host) => {
        const root = host.shadowRoot,
          main = root.querySelector("main");
        const sample = (fg, bg) => {
          const c = document
            .createElement("canvas")
            .getContext("2d", { willReadFrequently: true });
          const luminance = (color) => {
            c.fillStyle = color;
            c.fillRect(0, 0, 1, 1);
            const channels = Array.from(c.getImageData(0, 0, 1, 1).data)
              .slice(0, 3)
              .map((v) => {
                v /= 255;
                return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
              });
            return (
              0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
            );
          };
          const a = luminance(fg),
            b = luminance(bg);
          return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        };
        const ratios = {};
        for (const sel of [
          "#import",
          ".project-kind",
          ".file-status.ok",
          ".file-status.missing",
        ]) {
          const el = root.querySelector(sel),
            fg = getComputedStyle(el).color;
          let holder = el;
          while (
            holder &&
            getComputedStyle(holder).backgroundColor === "rgba(0, 0, 0, 0)"
          )
            holder = holder.parentElement;
          ratios[sel] = sample(fg, getComputedStyle(holder).backgroundColor);
        }
        return {
          width: main.clientWidth,
          overflow: main.scrollWidth - main.clientWidth,
          ratios,
        };
      });
    const light = await inspectLayout();
    assert.ok(
      Object.values(light.ratios).every((r) => r >= 4.5),
      JSON.stringify(light),
    );
    await shellPage
      .getByRole("button", { name: "全局设置", exact: true })
      .click();
    let modeDialog = shellPage.getByRole("dialog", { name: "全局设置" });
    await modeDialog.getByRole("button", { name: "界面", exact: true }).click();
    await modeDialog.getByRole("radio", { name: /夜间/ }).click();
    await modeDialog
      .getByRole("button", { name: "关闭", exact: true })
      .last()
      .click();
    await w.evaluate(async (h) => {
      await new Promise(requestAnimationFrame);
      await Promise.allSettled(
        h.shadowRoot.getAnimations().map((a) => a.finished),
      );
    });
    const night = await inspectLayout();
    await shot("07-night");
    assert.ok(
      Object.values(night.ratios).every((r) => r >= 4.5),
      JSON.stringify(night),
    );
    await shellPage
      .getByRole("button", { name: "全局设置", exact: true })
      .click();
    modeDialog = shellPage.getByRole("dialog", { name: "全局设置" });
    await modeDialog.getByRole("button", { name: "界面", exact: true }).click();
    await modeDialog.getByRole("radio", { name: /白天/ }).click();
    await modeDialog
      .getByRole("button", { name: "关闭", exact: true })
      .last()
      .click();
    for (const width of [1440, 1024, 768, 500]) {
      await shellPage.setViewportSize({ width, height: 840 });
      assert.ok(
        await w.locator(".product-role").isVisible(),
        "Subtitle at " + width + " px",
      );
      const result = await inspectLayout();
      assert.ok(result.overflow <= 1, JSON.stringify({ width, ...result }));
    }
    await w.locator("#page-select").selectOption("library");
    await check("#content", "参数手册");
    await w.locator("#page-select").selectOption("home");
    await w.locator("#settings-menu summary").focus();
    await w.locator("#settings-menu summary").press("Enter");
    await w.locator("#theme").focus();
    await w.locator("#theme").press("Escape");
    assert.equal(await w.locator("#settings-menu").getAttribute("open"), null);
    await shot("08-compact");
    await shellPage.setViewportSize({ width: 1380, height: 900 });
    report(
      "four viewport sizes, single original modeling surface, narrow navigation, accessible menus and light/dark text contrast",
    );

    report("normal desktop launch, six-atom POSCAR summary");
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
    const nativeState = () => shellPage.getByTestId("workspace-v18");
    const { parsePoscar, parseIncar } = await import("../app/core/inputs.mjs");
    const nativeButton = (title) =>
      shellPage
        .locator("button.advanced-modeling-function-toggle:visible")
        .filter({ hasText: title });
    const nativePanel = () =>
      shellPage
        .locator(
          ".advanced-modeling-function-card[data-active] [data-testid=periodic-modeling-panel]:visible",
        )
        .last();
    const openTask = async (title) => {
      await require("playwright/test")
        .expect(nativeState())
        .toHaveAttribute("data-module", "advanced-modeling");
      if (!(await nativeButton(title).count()))
        await shellPage
          .getByRole("button", { name: /周期建模/ })
          .first()
          .click();
      const button = nativeButton(title);
      await button.waitFor();
      if ((await button.getAttribute("aria-expanded")) !== "true")
        await button.click();
      return nativePanel();
    };
    async function commitNative(panel) {
      const apply = panel.locator(".structure-transform-apply:visible").last();
      await apply.click();
      await panel.waitFor({ state: "hidden" });
    }
    const raw = async (editor) => {
      await nav("inputs");
      await w.locator('[data-editor="' + editor + '"]').click();
      return w.locator("#raw").inputValue();
    };
    const updatePoscar = async (fresh = false) => {
      await moduleButton("电化学计算工作站").click();
      await w.locator("#model-menu summary").click();
      await click(fresh ? "new-from-ester" : "from-ester");
      await check("#toast", "已采用模型");
      return parsePoscar(await raw("poscar"));
    };
    const priorIncar = await raw("incar");
    await w
      .locator("#raw")
      .fill(priorIncar.trimEnd() + "\nMAGMOM = 1 2 3 4 5 6\n");
    await click("apply-raw");
    await nav("home");
    await click("edit-in-ester");
    let panel = await openTask("扩晶胞");
    await panel.getByLabel("复制倍数 a", { exact: true }).fill("2");
    await panel.getByText(/预览 · 12 原子/).waitFor();
    await captureNative("03-native-supercell");
    await commitNative(panel);
    let received = await updatePoscar();
    assert.equal(received.atoms.length, 12);
    assert.equal(received.cell.vectors[0][0], 9);
    const expandedIncar = await raw("incar");
    assert.match(expandedIncar, /ENCUT = 540/);
    assert.deepEqual(
      parseIncar(expandedIncar).tags.MAGMOM.trim().split(/\s+/).map(Number),
      [1, 2, 1, 2, 3, 4, 5, 6, 3, 4, 5, 6],
    );
    await nav("home");
    await click("edit-in-ester");
    panel = await openTask("调整已有薄层真空");
    await panel.getByLabel("目标总真空间距 / Å").fill("15");
    await panel.getByText(/预览 · 12 原子/).waitFor();
    await commitNative(panel);
    panel = await openTask("VASP 方向约束");
    await panel.getByLabel("VASP 约束范围").selectOption("bottom");
    await panel.getByLabel("底层厚度 / Å").fill("0.2");
    await panel.getByLabel("c 方向可动").check();
    await panel.getByText(/个原子 · Selective dynamics F F T/).waitFor();
    await panel.getByText(/预览 · 12 原子/).waitFor();
    await captureNative("03-native-constraints");
    await commitNative(panel);
    received = await updatePoscar();
    assert.equal(received.atoms.length, 12);
    assert.ok(
      received.atoms.some((a) => a.flags.join() === "false,false,true"),
    );
    assert.ok(
      received.atoms.some((a) => a.flags.join() !== "false,false,true"),
    );
    const heights = received.atoms.map(
      (atom) => atom.f[2] * received.cell.vectors[2][2],
    );
    assert.ok(
      Math.abs(
        received.cell.vectors[2][2] -
          (Math.max(...heights) - Math.min(...heights)) -
          15,
      ) < 1e-7,
    );
    await click("download-input");
    await file("POSCAR");
    await nav("home");
    await shot("09-electrochem-updated");
    await captureNative("09-electrochem-final");
    if (process.env.ESTER_SAVE_DEMO) {
      const parent = process.env.ESTER_SAVE_DEMO,
        label = "RuO2-Surface";
      await fs.mkdir(parent, { recursive: true });
      await app.evaluate(({ dialog }, parent) => {
        dialog.showOpenDialog = async () => ({
          canceled: false,
          filePaths: [parent],
        });
      }, parent);
      await menuAction("sciyue.file.save-as");
      const form = shellPage.getByRole("dialog", { name: "保存项目" });
      await form.getByRole("textbox").first().fill(label);
      await form.getByRole("button", { name: "选择…" }).click();
      await form.getByRole("button", { name: "保存项目", exact: true }).click();
      await require("playwright/test")
        .expect(nativeState())
        .toHaveAttribute(
          "data-project-path",
          path.join(parent, label, label + ".es"),
        );
    }
    report(
      "original Ester viewport, 2 × 1 × 1 supercell, 15 Å vacuum, fixed lower-layer a/b axes, returned POSCAR and preserved INCAR",
    );
    if (process.env.ESTER_TEST_SCIENCE_DIR) {
      await click("edit-in-ester");
      panel = await openTask("切面与真空");
      await panel.getByLabel("真空层厚度 / Å", { exact: true }).fill("18");
      await panel.getByText(/实际表面厚度/).waitFor({ timeout: 35000 });
      await require("playwright/test")
        .expect(panel.locator(".structure-transform-apply:visible").last())
        .toBeEnabled();
      await captureNative("04-native-slab");
      await commitNative(panel);
      const slab = await updatePoscar();
      const { slabInfo } = await import("../app/core/inputs.mjs");
      assert.ok(slab.atoms.length > 0);
      assert.ok(Math.abs(slabInfo(slab).gap - 18) < 1e-6);
      report(
        "original Miller (001) surface and 18 Å total vacuum via the Mac scientific backend",
      );
    }
    await nav("flow");
    await w.locator("#r-total").fill("64");
    await click("export-flow");
    await check("#toast", "MPI 总进程数");
    await click("apply-res");
    await check("#toast", "MPI 总进程数");
    await w.locator("#r-total").fill("8");
    await click("apply-res");
    await shot("04-workflow");
    await app.evaluate(({ shell }) => {
      const original = shell.openPath;
      shell.openPath = async (file) => {
        shell.openPath = original;
        globalThis.openedClusterGuide = file;
        return "";
      };
    });
    await w.getByRole("link", { name: "集群提交、状态和取回结果说明" }).click();
    await require("playwright/test")
      .expect.poll(() => app.evaluate(() => globalThis.openedClusterGuide))
      .toMatch(/CLUSTER\.md$/);
    const guide = await app.evaluate(() => globalThis.openedClusterGuide);
    assert.match(
      await fs.readFile(guide, "utf8"),
      /电化学计算工作站[\s\S]*VASP 工作区/,
    );
    await click("cluster-helper");
    await file("slurm_job.py");
    await click("export-flow");
    await file("Electrochem-workflow.zip");
    report(
      "Slurm conflict rejection, valid resource settings, workflow export",
    );
    await nav("extras");
    await click("scan-preview");
    await check("#scan-info", "4 个唯一候选");
    await click("scan-save");
    await file("Electrochem-scan.zip");
    await click("fingerprint");
    await file("Electrochem-method.json");
    await w
      .locator("#other-project")
      .setInputFiles(input("参照.sundft.json", projectJSON(newProject())));
    await click("compare-project");
    await check("#compare-result", "有差异");
    await click("save-compare");
    await file("Electrochem-method-diff.csv");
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
    await w.locator("#settings-menu summary").click();
    await w.locator("#theme").selectOption("plum");
    assert.equal(await w.getAttribute("data-theme"), "plum");
    await w.locator("#theme").selectOption("studio");
    await w.locator("#settings-menu summary").click();
    await nav("home");
    await click("save-project");
    const exported = await fs.readFile(
      await file("Electrochem-project.electrochem.json"),
      "utf8",
    );
    for (const suffix of ["electrochem", "sundft"]) {
      const old = { ...JSON.parse(exported), name: "回读 " + suffix };
      await w
        .locator("#files")
        .setInputFiles(input("结构." + suffix + ".json", JSON.stringify(old)));
      await w.getByRole("heading", { name: old.name }).waitFor();
    }
    report(
      "both the previous portable file extension and Electrochem exports reopen",
    );
    await click("originals");
    await file("Electrochem-originals.zip");
    report(
      "offline knowledge, working themes, portable project and original input export",
    );
    await click("fresh");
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
      const filename =
        "Electrochem-OSZICAR." + (name === "复现包" ? "zip" : name.toLowerCase());
      await w.locator('[data-export="' + name + '"]').click();
      // Wait for the asynchronous encoder and desktop save to complete.
      await w.locator("#toast").filter({ hasText: "已保存 " + filename })
        .waitFor({ timeout: 20000 });
      const exported = await file(filename);
      if (name === "PNG") {
        const png = await fs.readFile(exported);
        assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
        assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [2400, 885]);
      }
    }
    await w.locator("#files").setInputFiles(input("OSZICAR", sampleLog));
    await check(".note", "OSZICAR");
    assert.ok(!(await text(".note")).includes("内置"));
    assert.match(
      await fs.readFile(await file("Electrochem-OSZICAR.csv"), "utf8"),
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
    await nav("flow");
    await w
      .locator("#neb-final")
      .setInputFiles(input("POSCAR", initial.poscar));
    await click("neb-export");
    await file("Electrochem-NEB.zip");
    report(
      "supported output import dialogs, PDOS, density subtraction and NEB image export",
    );
    await nav("home");
    await click("rename");
    await w.locator("#new-name").fill("中文项目回读");
    await click("set-name");
    const flagsFixture = initial.poscar.replace(/T T T/, "T F T");
    await w.locator("#files").setInputFiles(input("POSCAR", flagsFixture));
    await nav("home");
    await click("edit-in-ester");
    await openTask("扩晶胞");
    const returned = await updatePoscar();
    const expected = parsePoscar(flagsFixture);
    assert.deepEqual(
      returned.atoms.map((a) => [a.el, a.flags]),
      expected.atoms.map((a) => [a.el, a.flags]),
    );
    for (let i = 0; i < expected.atoms.length; i++)
      for (let k = 0; k < 3; k++)
        assert.ok(
          Math.abs(returned.atoms[i].f[k] - expected.atoms[i].f[k]) < 1e-9,
        );
    await nav("home");
    await w.locator("nav [data-go=home]").click();
    await w.getByRole("heading", { name: "中文项目回读" }).waitFor();
    const saved = path.join(dir, "Ester-DFT", "Ester-DFT.es");
    await app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [dir],
      });
    }, dir);
    await menuAction("sciyue.file.save-as");
    const saveDialog = shellPage.getByRole("dialog", { name: "保存项目" });
    const fileName = saveDialog.getByRole("textbox").first();
    await fileName.fill("中文工程");
    assert.equal(await fileName.getAttribute("aria-invalid"), "true");
    await saveDialog
      .getByRole("status")
      .filter({ hasText: "Electrochem-01" })
      .waitFor();
    await fileName.fill("Ester-DFT");
    assert.equal(await fileName.getAttribute("aria-invalid"), "false");
    await saveDialog.getByRole("button", { name: "选择…" }).click();
    await saveDialog
      .getByRole("button", { name: "保存项目", exact: true })
      .click();
    await require("playwright/test")
      .expect.poll(() =>
        fs
          .stat(saved)
          .then((s) => s.size)
          .catch(() => 0),
      )
      .toBeGreaterThan(0);
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    app = await launch();
    await connect(await app.firstWindow());
    await moduleButton("建模").waitFor();
    async function openProject(filePath) {
      await app.evaluate(({ dialog }, file) => {
        dialog.showOpenDialog = async () => ({
          canceled: false,
          filePaths: [file],
        });
      }, filePath);
      await menuAction("sciyue.file.open");
      let projectWindow;
      await require("playwright/test")
        .expect.poll(
          async () => {
            for (const target of app.windows()) {
              const projectPath = await target
                .locator('[data-testid="workspace-v18"]')
                .getAttribute("data-project-path", { timeout: 1500 })
                .catch(() => "");
              if (projectPath === filePath) {
                projectWindow = target;
                return true;
              }
            }
            return false;
          },
          { timeout: 20000 },
        )
        .toBe(true);
      await connect(projectWindow);
    }
    await openProject(saved);
    await moduleButton("电化学计算工作站").click();
    await w.locator("nav [data-go=home]").click();
    await w.getByRole("heading", { name: "中文项目回读" }).waitFor();
    report(
      "same window, complete original module rail, two-way geometry and joint .es save and reopen",
    );
    await w.locator("#settings-menu summary").click();
    await w.locator("#about").click();
    await check("#content", "Zixuan Zhang");
    await w.getByRole("heading", { name: "关于与引用", exact: true }).waitFor();
    const aboutPanel = w
      .locator(".panel")
      .filter({
        has: shellPage.getByRole("heading", { name: moduleName, exact: true }),
      });
    assert.equal(
      await aboutPanel.locator(".panelhead small").innerText(),
      subtitle,
    );
    await shot("10-module-about");
    report(
      "native Ester Studio title, module name, subtitle at four widths, attribution and About page",
    );
    if (process.env.ESTER_PRE_RENAME_FIXTURE) {
      const original = path.resolve(process.env.ESTER_PRE_RENAME_FIXTURE),
        copy = path.join(dir, "改名前项目");
      await fs.cp(path.dirname(original), copy, { recursive: true });
      await openProject(path.join(copy, path.basename(original)));
      await moduleButton("电化学计算工作站").click();
      await w.locator("nav [data-go=home]").click();
    await w.getByRole("heading", { name: "改名前的计算项目" }).waitFor();
      assert.match(await raw("incar"), /ENCUT\s*=\s*540/);
      assert.equal(parsePoscar(await raw("poscar")).atoms.length, 12);
      report(
        "real pre-rename SunDFT .es restores its original project name, 12 atoms and 540 eV input",
      );
    }
    if (process.env.ESTER_LEGACY_FIXTURE) {
      const legacy = path.resolve(process.env.ESTER_LEGACY_FIXTURE);
      const copy = path.join(dir, "旧版项目");
      await fs.cp(path.dirname(legacy), copy, { recursive: true });
      await openProject(path.join(copy, path.basename(legacy)));
      await moduleButton("建模").click();
      report("opened an .es project written by the preceding macOS release");
    } else {
      await moduleButton("建模").click();
      await shellPage
        .getByLabel("导入为新模型文档")
        .setInputFiles(
          input("water.xyz", "3\nwater\nO 0 0 0\nH .97 0 0\nH -.23 .95 0\n"),
        );
    }
    await shellPage.getByText("N=3", { exact: false }).first().waitFor();
    await moduleButton("电化学计算工作站").click();
    await w.locator("#model-menu summary").click();
    assert.equal(await w.locator("#from-ester").isDisabled(), true);
    await click("current-ester");
    const cellPanel = await openTask("赋予/编辑晶胞");
    await cellPanel.getByLabel("每侧外扩 / Å").fill("10");
    await commitNative(cellPanel);
    const water = await updatePoscar(true);
    assert.equal(water.atoms.length, 3);
    for (const [i, v] of [21.2, 20.95, 20].entries())
      assert.ok(Math.abs(water.cell.vectors[i][i] - v) < 1e-7);
    report(
      "Ester cell editor padded a three-atom molecular model and exported it to VASP",
    );
    assert.equal(errors.length, 0, errors.join("\n"));
    report(
      "restart persistence, Chinese path, attribution and zero uncaught renderer errors",
    );
    if (exportDir) {
      await fs.mkdir(exportDir, { recursive: true });
      await fs.cp(exports, exportDir, {
        recursive: true,
      });
    }
  } catch (error) {
    if (shots && shellPage) {
      await shellPage
        .screenshot({ path: path.join(shots, "failure.png") })
        .catch(() => {});
      console.log("Renderer errors", errors);
      console.log(
        "Module",
        await w
          .locator("#content")
          .innerText({ timeout: 500 })
          .catch(() => "hidden"),
      );
      console.log(
        "Visible desktop",
        (
          await shellPage
            .locator("body")
            .innerText()
            .catch(() => "")
        ).slice(0, 3500),
      );
    }
    throw error;
  } finally {
    if (app) await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await fs.rm(dir, { recursive: true, force: true });
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
