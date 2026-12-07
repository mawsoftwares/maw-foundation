'use strict';
// Reusable install protection for any Electron app. Copy this folder in (see README.md); no other dependency.
//   const { createActivationGuard } = require('@mawsoftwares/desktop-activation');
//   const guard = createActivationGuard({ appName, scope, publicKey, openApp: () => createWindow() });
//   app.whenReady().then(() => { guard.start(); });
// openApp() is called only when a valid code is held (or in grace). `scope` is what codes are issued for (an https origin or an app id).
const path = require('node:path');
const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const { verifyCode, loadStored, saveStored } = require('./verify.cjs');

function createActivationGuard({ appName, scope, publicKey, openApp, protectedMode = app.isPackaged || !!publicKey }) {
  const userData = () => app.getPath('userData');

  // 'open' | 'grace' | 'locked'
  function state() {
    if (!protectedMode) return { state: 'open' }; // local development only
    if (!publicKey) return { state: 'locked' };  // packaged without a key: refuse rather than run unprotected
    const r = verifyCode(loadStored(userData()), { publicKeyB64: publicKey, scope });
    if (!r.ok) return { state: 'locked' };
    return r.grace ? { state: 'grace', daysLeft: r.daysLeft } : { state: 'open' };
  }

  function showActivation() {
    const win = new BrowserWindow({
      width: 520, height: 420, resizable: false, title: appName, backgroundColor: '#f1f5f9',
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, 'preload.cjs') },
    });
    let failures = 0;
    ipcMain.removeHandler('activation:submit');
    ipcMain.handle('activation:submit', async (_e, code) => {
      if (!publicKey) return { ok: false, reason: 'This build is not set up for activation. Ask us for a new installer.' };
      if (failures > 0) await new Promise((r) => setTimeout(r, Math.min(failures, 5) * 1000)); // slow down guessing
      const r = verifyCode(code, { publicKeyB64: publicKey, scope });
      if (!r.ok) { failures += 1; return r; }
      saveStored(userData(), String(code).trim());
      ipcMain.removeHandler('activation:submit');
      openApp();
      win.close();
      return { ok: true };
    });
    void win.loadFile(path.join(__dirname, 'activate.html'));
  }

  function start() {
    const a = state();
    if (a.state === 'locked') return showActivation();
    openApp();
    if (a.state === 'grace') {
      const days = a.daysLeft === 1 ? '1 day' : `${a.daysLeft} days`;
      void dialog.showMessageBox({
        type: 'warning', buttons: ['Continue', 'Enter new code'], defaultId: 0, cancelId: 0, title: appName,
        message: 'Your activation has expired.',
        detail: `The app will keep working for ${days} more. Ask us for a new code to avoid being locked out.`,
      }).then(({ response }) => { if (response === 1) { BrowserWindow.getAllWindows().forEach((w) => w.close()); showActivation(); } });
    }
  }

  return { start, state };
}

module.exports = { createActivationGuard, verifyCode };
