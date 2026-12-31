const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('wave', {
  getConfig: () => ipcRenderer.invoke('config:get'),
  setConfig: c => ipcRenderer.invoke('config:set', c),
  chat: (messages, mode) => ipcRenderer.invoke('chat', { messages, mode }),
  open: url => ipcRenderer.invoke('open', url),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  onUpdateProgress: cb => ipcRenderer.on('update-progress', (_e, pct) => cb(pct)),
});
