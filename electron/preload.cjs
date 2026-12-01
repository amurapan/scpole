const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("poleDesktop", {
  network: (enabled) => ipcRenderer.invoke("pole:network", enabled),
  bootstrap: () => ipcRenderer.invoke("pole:bootstrap"),
});
