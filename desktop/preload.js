const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("meetflowDesktop", {
  getConfig: () => ipcRenderer.invoke("companion:get-config"),
  saveConfig: (patch) => ipcRenderer.invoke("companion:save-config", patch),
  setExpanded: (expanded) => ipcRenderer.send("companion:set-expanded", expanded),
  hideToTray: () => ipcRenderer.send("companion:hide"),
  quitApp: () => ipcRenderer.send("companion:quit"),
  moveOrb: (dx, dy, persist = false) =>
    ipcRenderer.send("companion:move-orb", { dx, dy, persist }),
  onStateChange: (cb) => {
    const handler = (_e, payload) => cb(payload);
    ipcRenderer.on("companion:state", handler);
    return () => ipcRenderer.removeListener("companion:state", handler);
  },
  onToggleVoice: (cb) => {
    const handler = () => cb();
    ipcRenderer.on("companion:toggle-voice", handler);
    return () => ipcRenderer.removeListener("companion:toggle-voice", handler);
  },
});
