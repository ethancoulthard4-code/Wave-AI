// Auto-updates like Velo: check GitHub Releases, ask, download, restart to install.
// Only works in the NSIS-installed build; portable zip/dev runs skip silently.
function setupUpdater({ app, dialog, getWindow, autoUpdater }) {
  if (!app.isPackaged) return { enabled: false, reason: 'dev' };
  let updater = autoUpdater;
  if (!updater) {
    try { ({ autoUpdater: updater } = require('electron-updater')); }
    catch { return { enabled: false, reason: 'missing' }; }
  }
  updater.autoDownload = false;        // ask first
  updater.autoInstallOnAppQuit = true; // "Later" still installs on quit
  updater.allowDowngrade = false;
  updater.on('update-available', async info => {
    const win = getWindow();
    const r = await dialog.showMessageBox(win, {
      type: 'info', buttons: ['Download update', 'Later'], defaultId: 0, cancelId: 1,
      title: 'Wave AI update',
      message: `Wave AI ${info.version} is available.`,
      detail: 'Download it now? Your chats and keys stay as they are.',
    });
    if (r.response === 0) { try { await updater.downloadUpdate(); } catch {} }
  });
  updater.on('download-progress', p => { const win = getWindow(); if (win) win.setProgressBar((p.percent || 0) / 100); });
  updater.on('update-downloaded', async info => {
    const win = getWindow(); if (win) win.setProgressBar(-1);
    const r = await dialog.showMessageBox(win, {
      type: 'info', buttons: ['Restart & install', 'Later'], defaultId: 0, cancelId: 1,
      title: 'Wave AI update ready',
      message: `Wave AI ${info.version} has downloaded.`,
      detail: 'Restart Wave AI to install it now, or it will install when you quit.',
    });
    if (r.response === 0) updater.quitAndInstall(false, true);
  });
  updater.on('error', () => { const win = getWindow(); if (win) win.setProgressBar(-1); });
  const check = () => updater.checkForUpdates().catch(() => {});
  check();
  const timer = setInterval(check, 4 * 60 * 60 * 1000); // every 4 hours
  if (timer.unref) timer.unref();
  return { enabled: true, check };
}
module.exports = { setupUpdater };
