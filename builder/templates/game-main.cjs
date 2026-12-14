'use strict';
const { app, BrowserWindow, Menu, shell, ipcMain, dialog } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const settings = JSON.parse(fs.readFileSync(path.join(__dirname, 'game-settings.json'), 'utf8'));
let gameWindow = null;
let steamBridge = null;

function createGameWindow() {
  Menu.setApplicationMenu(null);
  const gameFile = path.resolve(__dirname, 'game', 'index.html');
  const gameUrl = pathToFileURL(gameFile).href;
  gameWindow = new BrowserWindow({
    title: settings.productName,
    width: settings.width || 1280,
    height: settings.height || 720,
    minWidth: 640, minHeight: 360,
    autoHideMenuBar: true,
    backgroundColor: '#000000',
    fullscreen: !!settings.fullscreen,
    show: false,
    webPreferences: {
      preload: settings.steam?.enabled ? path.join(__dirname, 'steam-preload.cjs') : undefined,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true
    }
  });
  gameWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  gameWindow.webContents.on('will-navigate', (event, url) => {
    if (url === gameUrl || url.startsWith(gameUrl + '#')) return;
    event.preventDefault();
    if (/^https:\/\//i.test(url)) shell.openExternal(url);
  });
  gameWindow.once('ready-to-show', () => {
    if (gameWindow && !gameWindow.isDestroyed()) gameWindow.show();
  });
  gameWindow.on('closed', () => { gameWindow = null; });
  gameWindow.loadFile(gameFile);
}
app.whenReady().then(async () => {
  if (process.platform === 'win32') app.setAppUserModelId(settings.appId || 'com.plumecore.game');
  if (settings.steam?.enabled) {
    const { createSteamBridge } = require('./steam-main.cjs');
    steamBridge = createSteamBridge({ app, ipcMain, getWindow: () => gameWindow, appId: settings.steam.appId });
    await steamBridge.initialize();
  }
  createGameWindow();
}).catch(error => {
  console.error('[PlumeCore Steam]', error);
  dialog.showErrorBox('PlumeCore Steamworks 初始化失敗', String(error?.message || error));
  app.exit(1);
});
app.on('before-quit', () => { try { steamBridge?.close(); } catch (_) {} });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createGameWindow(); });
