// Silent background updates: download automatically, only prompt to restart.
function setupUpdater({ app, dialog, getWindow, autoUpdater }) {
  if (!app.isPackaged) return { enabled: false, reason: 'dev' };
  let updater = autoUpdater;
  if (!updater) {
    try { ({ autoUpdater: updater } = require('electron-updater')); }
    catch { return { enabled: false, reason: 'missing' }; }
  }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.allowDowngrade = false;
  updater.on('download-progress', p => { const win = getWindow(); if (win) { win.setProgressBar((p.percent || 0) / 100); win.webContents.send('update-progress', Math.round(p.percent || 0)); } });
  updater.on('update-downloaded', async info => {
    const win = getWindow(); if (win) { win.setProgressBar(-1); win.webContents.send('update-progress', 100); }
    const r = await dialog.showMessageBox(win, {
      type: 'info', buttons: ['Restart now', 'Later'], defaultId: 0, cancelId: 1,
      title: 'Wave AI update ready',
      message: `Wave AI ${info.version} is ready.`,
      detail: 'Restart now to finish? It installs silently — no wizard. Chats and keys stay.',
    });
    if (r.response === 0) updater.quitAndInstall(true, true);
  });
  updater.on('error', () => { const win = getWindow(); if (win) win.setProgressBar(-1); });
  const check = () => updater.checkForUpdates().catch(() => {});
  const first = setTimeout(check, 20000); if (first.unref) first.unref();
  const timer = setInterval(check, 4 * 60 * 60 * 1000);
  if (timer.unref) timer.unref();
  return { enabled: true, check };
}
module.exports = { setupUpdater };
