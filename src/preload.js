const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('wave', {
  getConfig: () => ipcRenderer.invoke('config:get'),
  setConfig: c => ipcRenderer.invoke('config:set', c),
  chat: (messages, mode) => ipcRenderer.invoke('chat', { messages, mode }),
  open: url => ipcRenderer.invoke('open', url),
  testKey:(id,key,model)=>ipcRenderer.invoke('config:test',{id,key,model}),
  echoLogin:(username,password)=>ipcRenderer.invoke('echo:login',{username,password}),
  echo2fa:code=>ipcRenderer.invoke('echo:2fa',{code}),
  echoLogout:()=>ipcRenderer.invoke('echo:logout'),
  echoSetEnabled:enabled=>ipcRenderer.invoke('echo:setEnabled',{enabled}),
  version:()=>ipcRenderer.invoke('app:version'),
  onUpdateStatus:cb=>ipcRenderer.on('update-status',(_e,s)=>cb(s)),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  transcribe: (audio, mime) => ipcRenderer.invoke('live:transcribe', { audio, mime }),
  proxyHealth: () => ipcRenderer.invoke('proxy:health'),
  onUpdateProgress: cb => ipcRenderer.on('update-progress', (_e, pct) => cb(pct)),
});
