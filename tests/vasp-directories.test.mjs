import test from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import * as fs from "node:fs/promises";
import native from "../desktop/vasp-directories.cjs";
import { convergence } from "../app/core/convergence.mjs";
import { newProject } from "../app/core/files.mjs";
import { exportWorkflow } from "../app/core/workflows.mjs";
import sites from "../desktop/vasp-crystals.json" with { type: "json" };

async function temp(t) {
  const folder = await fs.realpath(
    await fs.mkdtemp(path.join(os.tmpdir(), "VASP-目录-")),
  );
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  return folder;
}
const log = (text, mtime = 100) => ({ text, header: "", mtime });
const sample = (out = "", osz = "", incar = "") =>
  convergence({ out: log(out), osz: log(osz), incar: log(incar) });
const footer = "General timing and accounting information for this job:\n";
const reached = "aborting loop because EDIFF is reached\n";
const ionic =
  "reached required accuracy - stopping structural energy minimisation\n";

test("crystal links use five distinct named HTTPS destinations", () => {
  assert.equal(new Set(sites.map((s) => new URL(s.url).host)).size, 5);
  for (const s of sites) {
    assert.equal(new URL(s.url).protocol, "https:");
    assert.ok(s.name && s.description);
  }
});
test("workflow creates independent real stages, detects NEB subfolders and leaves an occupied path intact", async (t) => {
  const parent = await temp(t),
    root = path.join(parent, "工作");
  const p = newProject(),
    entries = exportWorkflow(p, p.workflow, p.resources, p.bandPath);
  const attempts = await Promise.allSettled([
    native.createWorkflow(root, entries),
    native.createWorkflow(root, entries),
  ]);
  assert.equal(attempts.filter((x) => x.status === "fulfilled").length, 1);
  assert.match(
    await fs.readFile(path.join(root, "01_relax/INCAR"), "utf8"),
    /NSW/,
  );
  assert.equal(
    await fs.readFile(path.join(root, "01_relax/POSCAR"), "utf8"),
    p.poscar,
  );
  await assert.rejects(fs.stat(path.join(root, "02_static/POSCAR")), {
    code: "ENOENT",
  });
  await fs.mkdir(path.join(root, "路径", "00"), { recursive: true });
  await fs.writeFile(path.join(root, "路径", "00", "POSCAR"), "a");
  const runs = (await native.directoryIndex(root)).runs.map((r) => r.path);
  assert.deepEqual(
    new Set(runs),
    new Set([".", "01_relax", "02_static", "03_dos", "04_bands", "路径/00"]),
  );
  await assert.rejects(
    native.createWorkflow(path.join(parent, "bad"), { "../a": "x" }),
    /文件名/,
  );
  await assert.rejects(fs.stat(path.join(parent, "bad")), { code: "ENOENT" });
});
test("files are classified physically in a separate archive and large files are opt-in", async (t) => {
  const parent = await temp(t),
    src = path.join(parent, "原始"),
    out = path.join(parent, "副本");
  await fs.mkdir(src);
  await fs.writeFile(path.join(src, "INCAR"), "初始数据");
  await fs.writeFile(path.join(src, "OSZICAR"), "能量");
  const big = await fs.open(path.join(src, "WAVECAR"), "w");
  await big.truncate(32 * 1024 * 1024 + 1);
  await big.close();
  assert.deepEqual(await native.copyArchive(src, out, false), {
    count: 2,
    skipped: 1,
  });
  assert.equal(
    await fs.readFile(path.join(out, "计算输入", "INCAR"), "utf8"),
    "初始数据",
  );
  assert.equal(
    await fs.readFile(path.join(out, "运行记录", "OSZICAR"), "utf8"),
    "能量",
  );
  assert.equal(await fs.readFile(path.join(src, "INCAR"), "utf8"), "初始数据");
  await assert.rejects(native.copyArchive(src, out, false), /已存在/);
  const all = path.join(parent, "全部");
  assert.deepEqual(await native.copyArchive(src, all, true), {
    count: 3,
    skipped: 0,
  });
  assert.equal(
    (await fs.stat(path.join(all, "电子结构与续算", "WAVECAR"))).size,
    32 * 1024 * 1024 + 1,
  );
});
test("directory capabilities belong to one window, ignore symlinks and reject a changed root", async (t) => {
  const tmp = await temp(t),
    root = path.join(tmp, "calc"),
    outside = path.join(tmp, "elsewhere");
  await fs.mkdir(root);
  await fs.mkdir(outside);
  await fs.writeFile(path.join(outside, "OUTCAR"), footer);
  if (process.platform !== "win32") {
    await fs.symlink(outside, path.join(root, "linked"), "dir");
    await fs.symlink(path.join(outside, "OUTCAR"), path.join(root, "OUTCAR"));
    assert.equal((await native.monitorSample(root)).out, null);
    assert.equal((await native.inventory(root)).files.length, 0);
  }
  const ipc = {},
    win = {},
    other = {};
  native.registerDirectories(
    (n, f) => {
      ipc[n] = f;
    },
    {
      dialog: { showOpenDialog: async () => ({ filePaths: [root] }) },
      shell: {},
    },
  );
  const { token, runs } = await ipc["vasp-folder-choose"](win);
  assert.deepEqual(
    runs.map((r) => r.path),
    ["."],
  );
  await assert.rejects(ipc["vasp-folder-logs"](other, token, ".", ""), /选择/);
  await assert.rejects(
    ipc["vasp-folder-inspect"](win, token, "../elsewhere"),
    /当前目录/,
  );
  await fs.rename(root, path.join(tmp, "旧目录"));
  await fs.mkdir(root);
  await assert.rejects(ipc["vasp-folder-scan"](win, token), /替换/);
});
test("live log tails ignore incomplete lines, suppress unchanged transfers and recover after truncation, replacement and deletion", async (t) => {
  const root = await temp(t),
    osz = path.join(root, "OSZICAR"),
    out = path.join(root, "OUTCAR"),
    cache = new Map();
  assert.equal(
    convergence(await native.monitorSample(root, cache)).status,
    "等待计算输出",
  );
  await fs.writeFile(osz, "DAV: 1 -1 -1 -1 10 0.5\n 1 F= -2.");
  await fs.writeFile(out, "Iteration 1(1)\n");
  let result = convergence(await native.monitorSample(root, cache));
  assert.equal(result.history.length, 0);
  assert.equal(result.electronicStep, 1);
  await fs.appendFile(osz, "55 E0= -2.5\n");
  await fs.appendFile(out, reached + ionic + footer);
  result = convergence(await native.monitorSample(root, cache));
  assert.equal(result.free, -2.55);
  assert.equal(result.terminal, true);
  await fs.writeFile(osz, "DAV: 1 -1 -1 -1 10 .5\n");
  await fs.writeFile(out, "Iteration 1(1)\n");
  result = convergence(await native.monitorSample(root, cache));
  assert.equal(result.terminal, false);
  const ipc = {},
    win = {};
  native.registerDirectories(
    (n, f) => {
      ipc[n] = f;
    },
    { dialog: { showOpenDialog: async () => ({ filePaths: [root] }) } },
  );
  const { token } = await ipc["vasp-folder-choose"](win),
    a = await ipc["vasp-folder-logs"](win, token, ".", "");
  assert.ok(a.sample.osz);
  assert.deepEqual(await ipc["vasp-folder-logs"](win, token, ".", a.stamp), {
    stamp: a.stamp,
  });
  await fs.rename(out, path.join(root, "OUTCAR.old"));
  await fs.writeFile(out, "Iteration 2(3)\n");
  assert.equal(
    convergence(
      (await ipc["vasp-folder-logs"](win, token, ".", a.stamp)).sample,
    ).ionicStep,
    2,
  );
  await fs.unlink(out);
  assert.equal((await native.monitorSample(root, cache)).out, null);
});
test("large OUTCAR is bounded and header cannot supply historical convergence from outside the retained tail", async (t) => {
  const dir = await temp(t);
  await fs.writeFile(
    path.join(dir, "OUTCAR"),
    "NIONS = 3 NELM = 60\n" +
      ionic +
      footer +
      "padding\n".repeat(180000) +
      "Iteration 8( 2)\n",
  );
  const partial = await native.monitorSample(dir),
    r = convergence(partial);
  assert.ok(partial.out.text.length <= 1024 * 1024);
  assert.equal(r.truncated, true);
  assert.equal(r.tags.NELM, 60);
  assert.equal(r.terminal, false);
  assert.equal(r.ionic, "待确认");
  assert.equal(r.ionicStep, 8);
});
test("normal exit, electronic convergence and ionic convergence are independently evidenced", () => {
  const first = sample(
    "Iteration 1(2)\n" + footer,
    "1 F= -1 E0= -1\n",
    "NSW=0;IBRION=-1",
  );
  assert.equal(first.terminal, true);
  assert.notEqual(first.electronic, "已达到 EDIFF");
  assert.match(first.ionic, /静态/);
  const incomplete = sample(
    "Iteration 2(1)\n" + reached + "Iteration 3(1)\n",
    "2 F= -2 E0= -2\n",
  );
  assert.notEqual(incomplete.electronic, "已达到 EDIFF");
  const end = sample(
    "Iteration 2(4)\n" + reached + ionic + footer,
    "2 F= -2 E0= -2\n",
    "IBRION=2;NSW=10",
  );
  assert.equal(end.electronic, "已达到 EDIFF");
  assert.equal(end.ionic, "已达到结构停止条件");
  assert.equal(end.terminal, true);
  const failed = sample(
    "Iteration 1(8)\nEDIFF was not reached (unconverged)\n" + footer,
    "",
    "NELM=8",
  );
  assert.equal(failed.electronic, "输出报告未收敛");
});
test("SCF comparisons require both energy changes; NSW/NELM and MD have separate meanings", () => {
  assert.match(
    sample("", " CG : 3 -2 1D-7 2D-7 18 .011\n", "EDIFF=1E-6").electronic,
    /两项/,
  );
  assert.doesNotMatch(
    sample("", "DAV: 3 -2 1E-7 2E-3 18 .011\n", "EDIFF=1E-6").electronic,
    /低于|已达到/,
  );
  assert.match(
    sample("", "RMM: 8 -2 1E-2 2E-3 8 .2\n", "NELM=8").electronic,
    /NELM/,
  );
  assert.match(
    sample("Iteration 5(3)\n" + footer, "5 F= -2 E0= -2\n", "IBRION=2;NSW=5")
      .ionic,
    /NSW/,
  );
  assert.match(
    sample("", "1 T= 300 E= -3 F= -3.4 E0= -3.4\n", "IBRION=0;NSW=20").ionic,
    /分子动力学/,
  );
});
test("restart banners and inconsistent live files do not inherit finished status", () => {
  const restarted = sample(
    "vasp.6.4 old\nIteration 1(6)\n" +
      reached +
      ionic +
      footer +
      "vasp.6.4 restarted\nIteration 1(1)\n",
  );
  assert.equal(restarted.terminal, false);
  assert.notEqual(restarted.electronic, "已达到 EDIFF");
  const ahead = sample(
    "Iteration 1(3)\n" + reached + footer,
    "1 F= -2 E0= -2\nDAV: 1 -3 -.1 -.1 8 .22\n",
  );
  assert.equal(ahead.terminal, false);
  assert.match(ahead.status, /待核对/);
  const err = sample("ZBRENT: fatal error\n");
  assert.equal(err.status, "输出有异常");
});
