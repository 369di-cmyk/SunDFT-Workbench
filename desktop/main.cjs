const {
  app,
  BrowserWindow,
  Menu,
  shell,
  dialog,
  ipcMain,
} = require("electron");
const path = require("node:path"),
  fs = require("node:fs/promises");
const root = path.join(__dirname, "..", "app");
if (process.env.SUNDFT_TEST_PROFILE)
  app.setPath("userData", path.resolve(process.env.SUNDFT_TEST_PROFILE));
app.setName("SunDFT Workbench");
const allowed = new Set([
  "vasp.at",
  "www.vasp.at",
  "github.com",
  "slurm.schedmd.com",
]);
const external = (raw) => {
  try {
    const u = new URL(raw);
    if (u.protocol === "https:" && allowed.has(u.hostname))
      void shell.openExternal(u.href);
  } catch {}
};
function windowFor() {
  const w = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 860,
    minHeight: 620,
    backgroundColor: "#f3f5f1",
    title: "SunDFT Workbench",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      sandbox: true,
      nodeIntegration: false,
      contextIsolation: true,
    },
  });
  w.webContents.setWindowOpenHandler(({ url }) => {
    external(url);
    return { action: "deny" };
  });
  w.webContents.on("will-navigate", (e, url) => {
    if (url !== w.webContents.getURL()) {
      e.preventDefault();
      external(url);
    }
  });
  w.loadFile(path.join(root, "index.html"));
  return w;
}
ipcMain.handle("cluster-helper", () =>
  fs.readFile(path.join(__dirname, "..", "scripts", "slurm_job.py"), "utf8"),
);
ipcMain.handle("save", async (event, name, data) => {
  if (
    !/^[\p{L}\p{N} _().-]{1,160}$/u.test(name) ||
    !(data instanceof Uint8Array) ||
    data.byteLength > 150 * 1024 * 1024
  )
    throw Error("无效的导出数据");
  const { filePath, canceled } = await dialog.showSaveDialog(
    BrowserWindow.fromWebContents(event.sender),
    { defaultPath: path.join(app.getPath("downloads"), name) },
  );
  if (canceled || !filePath) return false;
  const tmp = await fs.mkdtemp(path.join(path.dirname(filePath), ".sundft-"));
  try {
    const f = path.join(tmp, "export");
    await fs.writeFile(f, data);
    await fs.rename(f, filePath);
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
  return true;
});
app.whenReady().then(() => {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(process.platform === "darwin" ? [{ role: "appMenu" }] : []),
      { role: "editMenu" },
      { role: "viewMenu" },
      { role: "windowMenu" },
    ]),
  );
  windowFor();
  app.on("activate", () => {
    if (!BrowserWindow.getAllWindows().length) windowFor();
  });
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
