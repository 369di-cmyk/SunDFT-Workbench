"use strict";
const fs = require("node:fs/promises");
const { constants } = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

const categories = [
  ["计算输入", /^(?:INCAR|POSCAR|KPOINTS|POTCAR|KPOINTS_OPT)(?:$|[._-])/i],
  [
    "运行记录",
    /^(?:OUTCAR|OSZICAR|REPORT|vasprun\.xml|vaspout\.h5)(?:$|[._-])|^slurm[-.]|\.(?:log|out|err)$/i,
  ],
  ["结构与轨迹", /^(?:CONTCAR|XDATCAR|PCDAT)(?:$|[._-])|\.(?:cif|xyz|vasp)$/i],
  [
    "电子结构与续算",
    /^(?:DOSCAR|EIGENVAL|PROCAR|WAVECAR|WAVEDER|CHGCAR|CHG|AECCAR[012]|PARCHG|LOCPOT|ELFCAR|IBZKPT|ACF\.dat)(?:$|[._-])/i,
  ],
  ["脚本与说明", /\.(?:sh|slurm|sbatch|pbs|py|txt|json|md)$/i],
];
const classify = (name) =>
  categories.find(([, pattern]) => pattern.test(name))?.[0] ?? "其他文件";
const marker =
  /^(?:INCAR|POSCAR|KPOINTS|POTCAR|CONTCAR|OUTCAR|OSZICAR|DOSCAR|EIGENVAL|WAVECAR|CHGCAR|vasprun\.xml|vaspout\.h5)(?:$|\.gz$)/i;
const stageNames = new Set(["01_relax", "02_static", "03_dos", "04_bands"]);
const generatedNames = new Set([
  "INCAR",
  "POSCAR",
  "KPOINTS",
  "submit.sh",
  "步骤说明.txt",
]);
const maxFiles = 2500;
const outLimit = 1024 * 1024;
const oszLimit = 256 * 1024;

function unchanged(a, b) {
  return (
    a.dev === b.dev &&
    a.ino === b.ino &&
    a.size === b.size &&
    a.mtimeMs === b.mtimeMs &&
    a.ctimeMs === b.ctimeMs
  );
}
async function checkedDirectory(p) {
  const stat = await fs.lstat(p);
  if (
    !stat.isDirectory() ||
    stat.isSymbolicLink() ||
    (await fs.realpath(p)) !== p
  )
    throw Error("目录已移动或变成链接，请重新选择。");
  return stat;
}
async function directoryIndex(root) {
  await checkedDirectory(root);
  const runs = [],
    queue = [{ rel: ".", depth: 0 }];
  let seen = 0,
    limited = false;
  for (let i = 0; i < queue.length; i++) {
    const { rel, depth } = queue[i];
    const folder = path.resolve(root, rel);
    if (!(await checkedDirectory(folder).catch(() => null))) {
      if (rel === ".") throw Error("无法读取所选目录");
      limited = true;
      continue;
    }
    let hit = false;
    let handle;
    try {
      handle = await fs.opendir(folder);
    } catch (error) {
      if (rel === ".") throw error;
      limited = true;
      continue;
    }
    for await (const entry of handle) {
      if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
      if (++seen > 24000) {
        limited = true;
        break;
      }
      if (entry.isFile() && marker.test(entry.name)) hit = true;
      if (entry.isDirectory()) {
        if (depth >= 6 || queue.length >= 600) {
          limited = true;
          continue;
        }
        queue.push({
          rel: rel === "." ? entry.name : rel + "/" + entry.name,
          depth: depth + 1,
        });
      }
    }
    if (hit || rel === "." || stageNames.has(path.basename(rel)))
      runs.push({ path: rel, hasVasp: hit });
    if (seen > 24000) break;
  }
  runs.sort((a, b) =>
    a.path === "."
      ? -1
      : b.path === "."
        ? 1
        : a.path.localeCompare(b.path, undefined, { numeric: true }),
  );
  return { runs, limited };
}
async function inventory(folder) {
  const rows = [];
  let limited = false;
  for await (const entry of await fs.opendir(folder)) {
    if (!entry.isFile() || entry.name.startsWith(".")) continue;
    if (rows.length >= maxFiles) {
      limited = true;
      break;
    }
    const st = await fs.lstat(path.join(folder, entry.name)).catch((e) => {
      if (e.code === "ENOENT") return null;
      throw e;
    });
    if (st?.isFile())
      rows.push({
        name: entry.name,
        size: st.size,
        category: classify(entry.name),
      });
  }
  return {
    files: rows.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true }),
    ),
    limited,
  };
}
async function readSlice(handle, start, end) {
  const bytes = Buffer.alloc(end - start);
  let offset = 0;
  while (offset < bytes.length) {
    const r = await handle.read(
      bytes,
      offset,
      bytes.length - offset,
      start + offset,
    );
    if (!r.bytesRead) break;
    offset += r.bytesRead;
  }
  let txt = bytes.toString("utf8", 0, offset);
  if (start) {
    const first = txt.indexOf("\n");
    txt = first === -1 ? "" : txt.slice(first + 1);
  }
  // A writer may have stopped midway through a number or a convergence message.
  const last = txt.lastIndexOf("\n");
  return last === -1 ? "" : txt.slice(0, last + 1);
}
async function logSample(folder, name, cache) {
  const where = path.join(folder, name);
  let stat;
  try {
    stat = await fs.lstat(where);
  } catch (e) {
    if (e.code === "ENOENT") {
      cache.delete(name);
      return null;
    }
    throw e;
  }
  if (!stat.isFile()) {
    cache.delete(name);
    return null;
  }
  const prev = cache.get(name);
  if (prev && unchanged(prev.stat, stat)) return prev.value;
  const file = await fs.open(
    where,
    constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
  );
  try {
    const st = await file.stat();
    if (!st.isFile() || st.dev !== stat.dev || st.ino !== stat.ino)
      throw Error("日志在读取时已替换，请刷新。");
    const cap = name === "OUTCAR" ? outLimit : oszLimit;
    const start = name === "INCAR" ? 0 : Math.max(0, st.size - cap - 1);
    let text,
      header = "";
    if (name === "INCAR") {
      const len = Math.min(st.size, 65536);
      const buf = Buffer.alloc(len);
      const { bytesRead } = await file.read(buf, 0, len, 0);
      text = buf.toString("utf8", 0, bytesRead);
      if (st.size > len) text = text.slice(0, text.lastIndexOf("\n") + 1);
    } else {
      text = await readSlice(file, start, st.size);
      if (start && name === "OUTCAR")
        header = await readSlice(file, 0, Math.min(65536, start));
    }
    const value = {
      text,
      header,
      truncated: start > 0 || (name === "INCAR" && st.size > 65536),
      size: st.size,
      mtime: st.mtimeMs,
      revision: [st.dev, st.ino, st.size, st.mtimeMs, st.ctimeMs].join("/"),
    };
    const end = await fs.lstat(where).catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (!end || !unchanged(st, end)) {
      cache.delete(name);
      return null;
    }
    cache.set(name, { stat: st, value });
    return value;
  } finally {
    await file.close();
  }
}
async function monitorSample(folder, cache = new Map()) {
  const [out, osz, incar] = await Promise.all(
    ["OUTCAR", "OSZICAR", "INCAR"].map((name) =>
      logSample(folder, name, cache),
    ),
  );
  return { out, osz, incar };
}
function validateWorkflow(files) {
  if (!files || typeof files !== "object" || Array.isArray(files))
    throw Error("无法读取当前工作流。");
  const items = Object.entries(files);
  if (!items.length || items.length > 30) throw Error("工作流文件数量不正确。");
  let size = 0;
  for (const [name, body] of items) {
    const parts = name.split("/");
    if (!(
      name === "工作流.json" ||
      (parts.length === 2 &&
        stageNames.has(parts[0]) &&
        generatedNames.has(parts[1]))
    ))
      throw Error("工作流文件名无效。");
    if (
      typeof body !== "string" ||
      (size += Buffer.byteLength(body)) > 24 * 1024 * 1024
    )
      throw Error("工作流内容超出限制。");
  }
  return items;
}
// Reserve an entirely new directory. If an operation fails, undo only entries we created.
async function writeNewFolder(target, items, write, verify) {
  await fs.mkdir(target, { mode: 0o700 }).catch((e) => {
    if (e.code === "EEXIST") throw Error("同名目录或文件已存在，请另选名称。");
    throw e;
  });
  const files = [],
    folders = [];
  try {
    for (const [relative, body] of items) {
      const dest = path.join(target, relative),
        parent = path.dirname(dest);
      if (parent !== target && !folders.includes(parent)) {
        await fs.mkdir(parent);
        folders.push(parent);
      }
      // Exclusive creation keeps files added independently during the operation intact.
      const fd = await fs.open(dest, "wx");
      files.push(dest);
      try {
        await write(fd, body, dest);
      } finally {
        await fd.close();
      }
    }
    if (verify) await verify();
  } catch (e) {
    for (const f of files.reverse()) await fs.unlink(f).catch(() => {});
    for (const d of folders.reverse()) await fs.rmdir(d).catch(() => {});
    await fs.rmdir(target).catch(() => {});
    throw e;
  }
}
async function createWorkflow(target, files) {
  return writeNewFolder(target, validateWorkflow(files), (fd, body) =>
    fd.writeFile(body, "utf8"),
  );
}
async function copyArchive(folder, target, includeLarge) {
  const listing = await inventory(folder);
  if (listing.limited)
    throw Error("单个目录文件超过 2500 个，请选择较小的算例目录。");
  const chosen = listing.files.filter(
    (f) => includeLarge || f.size <= 32 * 1024 * 1024,
  );
  if (!chosen.length) throw Error("没有符合归档条件的文件。");
  const originals = new Map();
  for (const row of chosen)
    originals.set(row.name, await fs.lstat(path.join(folder, row.name)));
  const items = chosen.map((f) => [f.category + "/" + f.name, f]);
  await writeNewFolder(
    target,
    items,
    async (dest, row) => {
      const source = path.join(folder, row.name);
      const st = originals.get(row.name);
      if (!st.isFile() || st.size !== row.size)
        throw Error("源文件已变化，请刷新后重试。");
      const fd = await fs.open(
        source,
        constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
      );
      try {
        const before = await fd.stat();
        if (!unchanged(st, before)) throw Error("源文件已变化，请刷新后重试。");
        const buf = Buffer.alloc(Math.min(1024 * 1024, before.size));
        let pos = 0;
        while (pos < before.size) {
          const { bytesRead } = await fd.read(
            buf,
            0,
            Math.min(buf.length, before.size - pos),
            pos,
          );
          if (!bytesRead) throw Error("源文件已截断，归档取消。");
          await dest.writeFile(buf.subarray(0, bytesRead));
          pos += bytesRead;
        }
        if (
          !unchanged(before, await fd.stat()) ||
          !unchanged(before, await fs.lstat(source))
        )
          throw Error("计算仍在改写文件，归档取消，请在输出稳定后重试。");
      } finally {
        await fd.close();
      }
    },
    async () => {
      for (const [name, prior] of originals) {
        if (!unchanged(prior, await fs.lstat(path.join(folder, name))))
          throw Error("计算文件在归档期间发生变化，请稍后重试。");
      }
    },
  );
  return {
    count: chosen.length,
    skipped: listing.files.length - chosen.length,
  };
}

function registerDirectories(handle, { dialog, shell }) {
  const owners = new WeakMap();
  function sessions(win) {
    let set = owners.get(win);
    if (!set) {
      set = new Map();
      owners.set(win, set);
    }
    return set;
  }
  async function attach(win, where) {
    const root = await fs.realpath(where),
      st = await checkedDirectory(root),
      index = await directoryIndex(root);
    const token = randomUUID(),
      runSet = new Set(index.runs.map((x) => x.path));
    sessions(win).set(token, { root, st, runSet, cache: new Map() });
    return { token, name: path.basename(root) || root, ...index };
  }
  async function session(win, token) {
    const ctx = sessions(win).get(token);
    if (!ctx) throw Error("请选择计算目录。");
    const st = await checkedDirectory(ctx.root);
    if (st.dev !== ctx.st.dev || st.ino !== ctx.st.ino)
      throw Error("所选目录已被替换，请重新选择。");
    return ctx;
  }
  async function runPath(ctx, rel) {
    if (!ctx.runSet.has(rel)) throw Error("此算例未在当前目录中。");
    const folder = path.resolve(ctx.root, rel);
    await checkedDirectory(folder);
    return folder;
  }
  // The renderer can open only this bundled example. It cannot supply a path.
  handle("vasp-folder-demo", (win) =>
    attach(win, path.join(__dirname, "design-demo", "RuO₂-教学算例")),
  );
  handle("vasp-folder-choose", async (win) => {
    const choice = await dialog.showOpenDialog(win, {
      title: "选择 VASP 项目或计算目录",
      properties: ["openDirectory"],
    });
    return choice.canceled ? null : attach(win, choice.filePaths[0]);
  });
  handle("vasp-folder-create", async (win, name, files) => {
    validateWorkflow(files);
    const choice = await dialog.showSaveDialog(win, {
      title: "新建 VASP 计算目录",
      buttonLabel: "创建目录",
      defaultPath: suggested(name) + "-VASP",
    });
    if (choice.canceled || !choice.filePath) return null;
    await createWorkflow(choice.filePath, files);
    return attach(win, choice.filePath);
  });
  handle("vasp-folder-scan", async (win, token) => {
    const ctx = await session(win, token),
      idx = await directoryIndex(ctx.root);
    ctx.runSet = new Set(idx.runs.map((x) => x.path));
    return idx;
  });
  handle("vasp-folder-inspect", async (win, token, rel) =>
    inventory(await runPath(await session(win, token), rel)),
  );
  handle("vasp-folder-logs", async (win, token, rel, previous) => {
    const ctx = await session(win, token),
      where = await runPath(ctx, rel);
    if (ctx.cacheFolder !== where) {
      ctx.cacheFolder = where;
      ctx.cache = new Map();
    }
    const sample = await monitorSample(where, ctx.cache);
    const stamp = Object.values(sample)
      .map((x) => x?.revision ?? "-")
      .join("|");
    return previous === stamp ? { stamp } : { stamp, sample };
  });
  handle("vasp-folder-reveal", async (win, token, rel) => {
    const error = await shell.openPath(
      await runPath(await session(win, token), rel),
    );
    if (error) throw Error(error);
  });
  handle("vasp-folder-archive", async (win, token, rel, includeLarge) => {
    const folder = await runPath(await session(win, token), rel);
    const choice = await dialog.showSaveDialog(win, {
      title: "保存分类归档副本",
      buttonLabel: "创建分类副本",
      defaultPath: suggested(path.basename(folder)) + "-分类归档",
    });
    if (choice.canceled || !choice.filePath) return null;
    const parent = await fs.realpath(path.dirname(choice.filePath));
    const relative = path.relative(folder, parent);
    if (
      relative === "" ||
      (relative !== ".." &&
        !relative.startsWith(".." + path.sep) &&
        !path.isAbsolute(relative))
    )
      throw Error("请在源算例目录之外保存副本。");
    return copyArchive(
      folder,
      path.join(parent, path.basename(choice.filePath)),
      includeLarge === true,
    );
  });
  handle("vasp-folder-release", (win, token) => {
    sessions(win).delete(token);
  });
}
function suggested(x) {
  return typeof x === "string"
    ? x.replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(0, 64) || "计算项目"
    : "计算项目";
}
module.exports = {
  registerDirectories,
  directoryIndex,
  inventory,
  monitorSample,
  createWorkflow,
  copyArchive,
};
