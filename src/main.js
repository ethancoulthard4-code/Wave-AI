const { app, BrowserWindow, ipcMain, safeStorage, shell, dialog } = require('electron');
const fs = require('fs'); const path = require('path');
const { routeChat, testProvider, PROVIDERS } = require('./router');
const { withLiveContext } = require('./clock');
const { setupUpdater } = require('./updater');
let mainWin = null, updater = null;
const cfgPath = () => path.join(app.getPath('userData'), 'wave-config.json');
function loadConfig() {
  try {
    const raw = JSON.parse(fs.readFileSync(cfgPath(), 'utf8')); const out = {};
    for (const id of Object.keys(PROVIDERS)) {
      const e = raw[id] || {}; let key = '';
      if (e.keyEnc && safeStorage.isEncryptionAvailable())
        try { key = safeStorage.decryptString(Buffer.from(e.keyEnc, 'base64')); } catch {}
      out[id] = { key, model: e.model || PROVIDERS[id].defaultModel };
    } return out;
  } catch { return Object.fromEntries(Object.entries(PROVIDERS).map(([id, p]) => [id, { key: '', model: p.defaultModel }])); }
}
function saveConfig(cfg) {
  const raw = {};
  for (const id of Object.keys(PROVIDERS)) {
    const e = cfg[id] || {};
    raw[id] = { model: e.model || PROVIDERS[id].defaultModel,
      keyEnc: e.key && safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(e.key).toString('base64') : '' };
  }
  fs.writeFileSync(cfgPath(), JSON.stringify(raw, null, 2));
}
if(!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance',()=>{ if(mainWin){ if(mainWin.isMinimized())mainWin.restore(); mainWin.focus(); }});
app.on('window-all-closed',()=>app.quit());
app.whenReady().then(() => {
  const win = new BrowserWindow({ width: 1180, height: 800, minWidth: 760, minHeight: 560,
    backgroundColor: '#0b0f14', title: 'Wave AI',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false } });
  mainWin = win;
  win.removeMenu(); win.loadFile(path.join(__dirname, 'index.html'));
  updater = setupUpdater({ app, dialog, getWindow: () => mainWin });
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
});
ipcMain.handle('config:get', () => { // keys never sent back, only presence
  const c = loadConfig();
  return Object.fromEntries(Object.entries(c).map(([id, e]) => [id, { hasKey: !!e.key, model: e.model }]));
});
ipcMain.handle('config:set', (_e, incoming) => {
  const c = loadConfig();
  for (const id of Object.keys(PROVIDERS)) {
    if (incoming[id]?.model) c[id].model = String(incoming[id].model).trim();
    if (typeof incoming[id]?.key === 'string' && incoming[id].key.trim()) c[id].key = incoming[id].key.trim();
    if (incoming[id]?.clearKey) c[id].key = '';
  }
  saveConfig(c); return true;
});
ipcMain.handle('chat', async (_e, { messages, mode }) => {
  // Fresh local date/time/timezone injected on every message (1.0.1).
  try { return { ok: true, ...(await routeChat({ messages: withLiveContext(messages), mode, config: loadConfig() })) }; }
  catch (e) { return { ok: false, error: e.message, attempts: e.attempts || [] }; }
});
ipcMain.handle('config:test', async (_e,{id,key,model})=>{
  const saved=loadConfig()[id]||{};
  return testProvider(id,(key&&key.trim())||saved.key,model||saved.model);
});
ipcMain.handle('app:version',()=>app.getVersion());
ipcMain.handle('open', (_e, url) => { if (/^https:\/\/(console\.groq\.com|aistudio\.google\.com|openrouter\.ai|github\.com)\//.test(url)) shell.openExternal(url); });
ipcMain.handle('update:check', async () => {
  if (!updater?.enabled) return { ok: false, message: 'Auto-update only works in the installed version (not the portable zip).' };
  updater.check(); return { ok: true, message: 'Checking for updates…' };
});
