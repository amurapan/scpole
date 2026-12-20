const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("poleDesktop", {
  presence: (data) => ipcRenderer.invoke("pole:presence", data),
  onMini: (fn) => {
    const listener = (_event, value) => fn(value);
    ipcRenderer.on("pole:mini-state", listener);
    ipcRenderer
      .invoke("pole:mini-status")
      .then(fn)
      .catch(() => {});
    return () => ipcRenderer.removeListener("pole:mini-state", listener);
  },
  mini: () => ipcRenderer.invoke("pole:mini"),
  network: (enabled) => ipcRenderer.invoke("pole:network", enabled),
  bootstrap: () => ipcRenderer.invoke("pole:bootstrap"),
});
