const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("sunDesktop", {
  save: (name, data) => ipcRenderer.invoke("save", name, data),
});
