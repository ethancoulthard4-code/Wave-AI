const { app, BrowserWindow, ipcMain, safeStorage, shell, dialog, session } = require('electron');
const fs = require('fs'); const path = require('path');
const { routeChat, testProvider, transcribeGroq, PROVIDERS, KEY_PROVIDERS, accessMode } = require('./router');
const { echoLogin, echoLogin2fa, echoLogout, ECHO_CAPS } = require('./echo');
const { proxyHealth, PROXY_BASE } = require('./proxy');
const { withLiveContext } = require('./clock');
const { setupUpdater } = require('./updater');
let mainWin = null, updater = null;
const cfgPath = () => path.join(app.getPath('userData'), 'wave-config.json');
function loadConfig() {
  try {
    const raw = JSON.parse(fs.readFileSync(cfgPath(), 'utf8')); const out = {};
    for (const id of KEY_PROVIDERS) {
      const e = raw[id] || {}; let key = '';
      if (e.keyEnc && safeStorage.isEncryptionAvailable())
        try { key = safeStorage.decryptString(Buffer.from(e.keyEnc, 'base64')); } catch {}
      out[id] = { key, model: e.model || PROVIDERS[id].defaultModel };
    }
    // Echo session cookie only (never the password), encrypted like keys.
    let cookie = '';
    if (raw.echo?.cookieEnc && safeStorage.isEncryptionAvailable())
      try { cookie = safeStorage.decryptString(Buffer.from(raw.echo.cookieEnc, 'base64')); } catch {}
    out.echo = { cookie, username: raw.echo?.username || '', enabled: raw.echo?.enabled !== false };
    return out;
  } catch { return { ...Object.fromEntries(KEY_PROVIDERS.map(id => [id, { key: '', model: PROVIDERS[id].defaultModel }])),
    echo: { cookie: '', username: '', enabled: true } }; }
}
function saveConfig(cfg) {
  const raw = {};
  for (const id of KEY_PROVIDERS) {
    const e = cfg[id] || {};
    raw[id] = { model: e.model || PROVIDERS[id].defaultModel,
      keyEnc: e.key && safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(e.key).toString('base64') : '' };
  }
  raw.echo = { username: cfg.echo?.username || '', enabled: cfg.echo?.enabled !== false,
    cookieEnc: cfg.echo?.cookie && safeStorage.isEncryptionAvailable()
      ? safeStorage.encryptString(cfg.echo.cookie).toString('base64') : '' };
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
  // Wave Live mic: allow only audio capture for our own window, deny everything else.
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb, details) => {
    cb(permission === 'media' && (!details?.mediaTypes || details.mediaTypes.every(t => t === 'audio')));
  });
  session.defaultSession.setPermissionCheckHandler((wc, permission, origin, details) =>
    permission === 'media' && (!details?.mediaType || details.mediaType === 'audio'));
  win.removeMenu(); win.loadFile(path.join(__dirname, 'index.html'));
  updater = setupUpdater({ app, dialog, getWindow: () => mainWin });
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
});
ipcMain.handle('config:get', () => { // keys/cookie never sent back, only presence
  const c = loadConfig();
  const out = Object.fromEntries(KEY_PROVIDERS.map(id => [id, { hasKey: !!c[id].key, model: c[id].model }]));
  out.echo = { signedIn: !!c.echo.cookie, username: c.echo.username, enabled: c.echo.enabled, caps: ECHO_CAPS };
  out.access = accessMode(c);
  out.proxy = { url: PROXY_BASE };
  return out;
});
ipcMain.handle('proxy:health', async () => {
  try { return { ok: true, ...(await proxyHealth((u, o) => fetch(u, { ...o, signal: AbortSignal.timeout(8000) }))) }; }
  catch (e) { return { ok: false, error: e.message }; }
});
let pendingEchoChallenge = ''; // 2FA challenge stays in main, never in renderer storage
ipcMain.handle('echo:login', async (_e, { username, password }) => {
  try {
    const r = await echoLogin(username, password,
      (u, o) => fetch(u, { ...o, signal: AbortSignal.timeout(20000) }));
    if (r.twoFactorRequired) { pendingEchoChallenge = r.challengeToken;
      return { ok: false, twoFactorRequired: true, message: 'Enter your authenticator / recovery code.' }; }
    const c = loadConfig(); c.echo = { cookie: r.cookie, username: r.user.username || String(username).trim(), enabled: true };
    saveConfig(c);
    return { ok: true, username: c.echo.username, message: 'Signed in to Echo as ' + c.echo.username + ' ✓ Wave works now, no keys needed (Echo caps apply).' };
  } catch (e) { return { ok: false, message: e.message }; }
});
ipcMain.handle('echo:2fa', async (_e, { code }) => {
  try {
    if (!pendingEchoChallenge) return { ok: false, message: 'That sign-in expired. Sign in again.' };
    const r = await echoLogin2fa(pendingEchoChallenge, code,
      (u, o) => fetch(u, { ...o, signal: AbortSignal.timeout(20000) }));
    pendingEchoChallenge = '';
    const c = loadConfig(); c.echo = { cookie: r.cookie, username: r.user.username || c.echo.username, enabled: true };
    saveConfig(c);
    return { ok: true, username: c.echo.username, message: 'Signed in to Echo ✓ Wave works now, no keys needed (Echo caps apply).' };
  } catch (e) { return { ok: false, message: e.message }; }
});
ipcMain.handle('echo:logout', async () => {
  const c = loadConfig(); await echoLogout(c.echo.cookie);
  c.echo = { cookie: '', username: '', enabled: true }; pendingEchoChallenge = ''; saveConfig(c);
  return { ok: true, message: 'Signed out of Echo on this PC.' };
});
ipcMain.handle('echo:setEnabled', (_e, { enabled }) => {
  const c = loadConfig(); c.echo.enabled = !!enabled; saveConfig(c); return { ok: true, enabled: c.echo.enabled };
});
ipcMain.handle('config:set', (_e, incoming) => {
  const c = loadConfig();
  for (const id of KEY_PROVIDERS) {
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
ipcMain.handle('open', (_e, url) => { if (/^https:\/\/(console\.groq\.com|aistudio\.google\.com|openrouter\.ai|github\.com|echochatuk\.pages\.dev)\//.test(url)) shell.openExternal(url); });
ipcMain.handle('update:check', async () => {
  if (!updater?.enabled) return { ok: false, message: 'Auto-update only works in the installed version (not the portable zip).' };
  updater.check(); return { ok: true, message: 'Checking for updates…' };
});

ipcMain.handle('live:transcribe', async (_e, { audio, mime }) => {
  try {
    const key = loadConfig().groq?.key;
    const buf = Buffer.from(audio || []);
    const text = await transcribeGroq(key, buf, mime || 'audio/webm',
      (u, o) => fetch(u, { ...o, signal: AbortSignal.timeout(45000) }));
    return { ok: true, text };
  } catch (e) { return { ok: false, error: e.message }; }
});
