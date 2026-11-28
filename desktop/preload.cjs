const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("sunDesktop", {
  clusterHelper: () => ipcRenderer.invoke("cluster-helper"),
  save: (name, data) => ipcRenderer.invoke("save", name, data),
});
