const { contextBridge, ipcRenderer } = require("electron");
const api = {};
for (const action of [
  "read",
  "save",
  "patch",
  "stats",
  "displayScale",
  "bookSource",
  "ai",
  "lookup",
  "cover",
  "enrich",
  "attach",
  "scan",
  "parseList",
  "reveal",
  "backup",
  "restore",
  "folder",
]) {
  api[action] = (...args) => ipcRenderer.invoke("atlas:" + action, ...args);
}
contextBridge.exposeInMainWorld("atlas", api);
