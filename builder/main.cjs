'use strict';
const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawn, spawnSync } = require('node:child_process');

const ELECTRON_VERSION = '45.7.0';
let mainWindow = null;
let selectedGamePath = '';
let selectedIconPath = '';
let selectedSteamDllPath = '';
let outputDirectory = '';
let buildRunning = false;

function send(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
}
function log(message) { send('build:log', String(message)); }
function safeProductName(value) {
  const name = String(value || 'PlumeCore Game').replace(/[\\/:*?"<>|]/g, '_').trim().replace(/[. ]+$/g, '');
  return name.slice(0, 70) || 'PlumeCore Game';
}
function packageSlug(value) {
  let slug = String(value || '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
  if (!slug) slug = 'game';
  if (!/^[a-z]/.test(slug)) slug = 'game-' + slug;
  return slug;
}
function inspectPlumeSteamSettings(filePath) {
  const html = fs.readFileSync(filePath, 'utf8');
  const marker = 'window.__PC_BROWSER_GAME_DATA__=';
  const endMarker = ';window.__PC_BROWSER_GAME_META__=';
  const start = html.indexOf(marker);
  if (start < 0) return { enabled: false, appId: 0 };
  const jsonStart = start + marker.length;
  const end = html.indexOf(endMarker, jsonStart);
  if (end < 0) return { enabled: false, appId: 0 };
  try {
    const project = JSON.parse(html.slice(jsonStart, end));
    const networking = project && project.networking && typeof project.networking === 'object' ? project.networking : {};
    const config = networking.settings && typeof networking.settings === 'object' ? networking.settings : networking;
    if (config.provider !== 'steam') return { enabled: false, appId: 0 };
    const appId = Number(config.steamAppId);
    return { enabled: true, appId: Number.isSafeInteger(appId) && appId > 0 && appId <= 4294967295 ? appId : 0 };
  } catch (_) {
    return { enabled: false, appId: 0 };
  }
}
function validateSteamDll(candidate) {
  const filePath = path.resolve(String(candidate || ''));
  if (path.basename(filePath).toLowerCase() !== 'steam_api64.dll') throw new Error('請選擇 Steamworks SDK 中的 steam_api64.dll。');
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) throw new Error('找不到 steam_api64.dll。');
  const stat = fs.statSync(filePath);
  if (stat.size < 50000) throw new Error('steam_api64.dll 檔案大小異常，請使用 Steamworks SDK 的 64 位元可轉散發 DLL。');
  const handle = fs.openSync(filePath, 'r');
  try {
    const dos = Buffer.alloc(64);
    fs.readSync(handle, dos, 0, dos.length, 0);
    if (dos.toString('ascii', 0, 2) !== 'MZ') throw new Error('選取的 DLL 不是有效的 Windows PE 檔案。');
    const peOffset = dos.readUInt32LE(0x3c);
    if (peOffset < 64 || peOffset > stat.size - 6) throw new Error('DLL 的 PE 標頭位置無效。');
    const pe = Buffer.alloc(6);
    fs.readSync(handle, pe, 0, pe.length, peOffset);
    if (pe.toString('ascii', 0, 4) !== 'PE\0\0' || pe.readUInt16LE(4) !== 0x8664) throw new Error('Steam 遊戲封裝只接受 Windows x64（AMD64）的 steam_api64.dll。');
  } finally { fs.closeSync(handle); }
  return { filePath, name: path.basename(filePath), size: stat.size };
}

function inspectHtmlFile(candidate) {
  const filePath = path.resolve(String(candidate || ''));
  const extension = path.extname(filePath).toLowerCase();
  if (extension !== '.html' && extension !== '.htm') throw new Error('請選擇 .html 或 .htm 遊戲檔。');
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) throw new Error('找不到指定的 HTML 檔案。');
  const stat = fs.statSync(filePath);
  if (stat.size < 100) throw new Error('HTML 檔案內容太短，可能不是有效的遊戲匯出檔。');
  if (stat.size > 200 * 1024 * 1024) throw new Error('單一 HTML 檔超過 200 MB，請先檢查素材或匯出內容。');
  const head = fs.readFileSync(filePath).subarray(0, 16384).toString('utf8');
  if (!/<(?:!doctype\s+html|html)(?:\s|>)/i.test(head)) throw new Error('選取的檔案不是可識別的 HTML 文件。');
  const steam = inspectPlumeSteamSettings(filePath);
  return { filePath, name: path.basename(filePath), size: stat.size, steam };
}
function ensureOutputDirectory() {
  if (!outputDirectory) outputDirectory = path.join(app.getPath('documents'), 'PlumeCoreExports');
  fs.mkdirSync(outputDirectory, { recursive: true });
  return outputDirectory;
}
function createGameRuntimeMain() {
  return fs.readFileSync(path.join(__dirname, 'templates', 'game-main.cjs'), 'utf8');
}
function resolveBuilderCli() {
  const toolchainCli = path.join(app.getPath('userData'), 'toolchain', 'node_modules', 'electron-builder', 'cli.js');
  const developmentCli = path.join(__dirname, 'node_modules', 'electron-builder', 'cli.js');
  const candidates = app.isPackaged ? [toolchainCli] : [developmentCli, toolchainCli];
  return candidates.find(candidate => fs.existsSync(candidate)) || '';
}
function runProcess(command, args, cwd, onOutput) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd, windowsHide: true,
      shell: process.platform === 'win32' && command.toLowerCase().endsWith('.cmd'),
      env: Object.assign({}, process.env, { CI: process.env.CI || 'false' }),
      stdio: ['ignore', 'pipe', 'pipe']
    });
    child.stdout.on('data', chunk => onOutput(chunk.toString().trimEnd()));
    child.stderr.on('data', chunk => onOutput(chunk.toString().trimEnd()));
    child.on('error', error => reject(new Error('無法啟動程序：' + error.message)));
    child.on('close', code => code === 0 ? resolve() : reject(new Error('程序結束代碼：' + code)));
  });
}
function createWindow() {
  Menu.setApplicationMenu(null);
  const rendererPath = path.join(__dirname, 'renderer', 'index.html');
  const rendererUrl = pathToFileURL(rendererPath).href;
  mainWindow = new BrowserWindow({
    width: 1120, height: 790, minWidth: 850, minHeight: 650,
    autoHideMenuBar: true, backgroundColor: '#11161b', title: 'PlumeCore Builder',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true, nodeIntegration: false, sandbox: true
    }
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url === rendererUrl || url.startsWith(rendererUrl + '#')) return;
    event.preventDefault();
    if (/^https:\/\//i.test(url)) shell.openExternal(url);
  });
  mainWindow.loadFile(rendererPath);
  mainWindow.on('closed', () => { mainWindow = null; });
}

ipcMain.handle('builder:init', () => ({
  outputDirectory: ensureOutputDirectory(),
  nodeVersion: spawnSync('node', ['--version'], { encoding: 'utf8', windowsHide: true }).stdout?.trim() || '未偵測到 Node.js'
}));
ipcMain.handle('game:select', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '選擇 PlumeCore 匯出的遊戲 HTML', properties: ['openFile'],
    filters: [{ name: 'HTML 遊戲', extensions: ['html', 'htm'] }]
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const inspected = inspectHtmlFile(result.filePaths[0]);
  selectedGamePath = inspected.filePath;
  return { name: inspected.name, size: inspected.size, steam: inspected.steam };
});
ipcMain.handle('game:drop', async (_event, candidate) => {
  const inspected = inspectHtmlFile(candidate);
  selectedGamePath = inspected.filePath;
  return { name: inspected.name, size: inspected.size, steam: inspected.steam };
});
ipcMain.handle('steam-dll:select', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '選擇 Steamworks SDK 的 steam_api64.dll', properties: ['openFile'],
    filters: [{ name: 'Steamworks x64 DLL', extensions: ['dll'] }]
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const inspected = validateSteamDll(result.filePaths[0]);
  selectedSteamDllPath = inspected.filePath;
  return { name: inspected.name, size: inspected.size };
});
ipcMain.handle('icon:select', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '選擇 Windows 圖示（選填）', properties: ['openFile'],
    filters: [{ name: 'Windows 圖示', extensions: ['ico'] }]
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const candidate = path.resolve(result.filePaths[0]);
  if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) throw new Error('找不到圖示檔。');
  selectedIconPath = candidate;
  return { name: path.basename(candidate) };
});
ipcMain.handle('output:select', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '選擇 EXE 輸出資料夾', properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || !result.filePaths[0]) return null;
  outputDirectory = path.resolve(result.filePaths[0]);
  return outputDirectory;
});
ipcMain.handle('output:open', async () => {
  const target = ensureOutputDirectory();
  const error = await shell.openPath(target);
  if (error) throw new Error(error);
  return target;
});

ipcMain.handle('build:game', async (_event, rawOptions) => {
  if (buildRunning) throw new Error('目前已有建置工作執行中。');
  if (!selectedGamePath) throw new Error('請先選擇或拖入由 PlumeCore 匯出的 HTML 遊戲檔。');
  if (process.platform !== 'win32') throw new Error('第一版 Builder 只支援 Windows x64 建置。');
  const game = inspectHtmlFile(selectedGamePath);
  const options = rawOptions && typeof rawOptions === 'object' ? rawOptions : {};
  const productName = safeProductName(options.gameName || path.basename(game.filePath, path.extname(game.filePath)));
  const version = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(String(options.version || '')) ? String(options.version) : '1.0.0';
  const width = Math.max(640, Math.min(3840, Math.round(Number(options.width) || 1280)));
  const height = Math.max(360, Math.min(2160, Math.round(Number(options.height) || 720)));
  const target = ['portable', 'nsis', 'dir'].includes(options.target) ? options.target : 'portable';
  const output = ensureOutputDirectory();
  const nodeCheck = spawnSync('node', ['--version'], { encoding: 'utf8', windowsHide: true });
  if (nodeCheck.error || nodeCheck.status !== 0) throw new Error('建置需要 Node.js 22 或更新版本。請先安裝 Node.js，再重新啟動 Builder。');
  const nodeVersion = String(nodeCheck.stdout || '').trim();
  const nodeMajor = Number((nodeVersion.match(/^v?(\d+)/) || [])[1] || 0);
  const nodeMinor = Number((nodeVersion.match(/^v?\d+\.(\d+)/) || [])[1] || 0);
  if (nodeMajor < 22 || (game.steam?.enabled && nodeMajor === 22 && nodeMinor < 18)) {
    throw new Error('目前 Node.js 版本為 ' + nodeVersion + '；Steamworks 遊戲建置需要 Node.js 22.18 或更新版本。');
  }
  if (game.steam?.enabled) {
    if (!game.steam.appId) throw new Error('此遊戲已選擇 Steamworks，但 App ID 尚未設定。請回到 Engine Suite → 網路多人填入有效 App ID 並重新匯出。');
    if (!selectedSteamDllPath) throw new Error('此遊戲已啟用 Steamworks。請先選取 Steamworks SDK 的 steam_api64.dll。');
    validateSteamDll(selectedSteamDllPath);
  }
  let cliPath = resolveBuilderCli();

  buildRunning = true;
  const tempRoot = fs.mkdtempSync(path.join(app.getPath('temp'), 'PlumeCoreBuild-'));
  const stage = path.join(tempRoot, 'game-app');
  try {
    // Keep the runtime log aligned with package.json and the Builder window banner.
    log('PlumeCore Builder 0.1.3');
    log('來源：' + game.name);
    log('輸出：' + output);
    log('格式：' + ({ portable: '單檔可攜 EXE', nsis: '安裝程式 Setup.exe', dir: '未封裝資料夾' })[target]);
    log('Node.js：' + nodeVersion);
    const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    if (!cliPath) {
      const toolchainDirectory = path.join(app.getPath('userData'), 'toolchain');
      const manifestPath = path.join(toolchainDirectory, 'package.json');
      fs.mkdirSync(toolchainDirectory, { recursive: true });
      fs.writeFileSync(manifestPath, JSON.stringify({
        name: 'plumecore-local-build-toolchain',
        private: true,
        dependencies: { 'electron-builder': '26.18.1' }
      }, null, 2), 'utf8');
      log('首次建置：下載 Windows 遊戲封裝工具…');
      await runProcess(npmCommand, ['install', '--no-audit', '--no-fund'], toolchainDirectory, log);
      cliPath = resolveBuilderCli();
      if (!cliPath) throw new Error('Windows 封裝工具安裝後仍找不到 electron-builder。');
    }
    fs.mkdirSync(path.join(stage, 'game'), { recursive: true });
    fs.mkdirSync(path.join(stage, 'resources'), { recursive: true });
    fs.copyFileSync(game.filePath, path.join(stage, 'game', 'index.html'));
    fs.writeFileSync(path.join(stage, 'main.cjs'), createGameRuntimeMain(), 'utf8');
    const settings = {
      productName: productName,
      appId: 'com.plumecore.games.' + packageSlug(productName),
      version: version, width: width, height: height,
      fullscreen: !!options.fullscreen,
      steam: game.steam?.enabled ? { enabled: true, appId: game.steam.appId } : { enabled: false, appId: 0 }
    };
    if (game.steam?.enabled) {
      fs.writeFileSync(path.join(stage, 'steam-main.cjs'), fs.readFileSync(path.join(__dirname, 'templates', 'steam-main.cjs'), 'utf8'), 'utf8');
      fs.writeFileSync(path.join(stage, 'steam-preload.cjs'), fs.readFileSync(path.join(__dirname, 'templates', 'steam-preload.cjs'), 'utf8'), 'utf8');
      fs.mkdirSync(path.join(stage, 'steam-native'), { recursive: true });
      fs.copyFileSync(selectedSteamDllPath, path.join(stage, 'steam-native', 'steam_api64.dll'));
    }
    fs.writeFileSync(path.join(stage, 'game-settings.json'), JSON.stringify(settings, null, 2), 'utf8');
    let iconSetting = {};
    if (selectedIconPath && fs.existsSync(selectedIconPath)) {
      fs.copyFileSync(selectedIconPath, path.join(stage, 'resources', 'app.ico'));
      iconSetting = { icon: 'resources/app.ico' };
    }
    const winTarget = target === 'dir' ? [] : [{ target: target, arch: ['x64'] }];
    const gamePackage = {
      name: 'plumecore-' + packageSlug(productName), version: version,
      description: 'A game exported from PlumeCore', main: 'main.cjs',
      devDependencies: { electron: ELECTRON_VERSION },
      ...(game.steam?.enabled ? { dependencies: { '@node-3d/steam-api': '0.4.2' } } : {}),
      build: {
        appId: settings.appId, productName: productName,
        directories: { output: output },
        files: ['main.cjs', 'game-settings.json', 'game/**/*', 'resources/**/*'].concat(game.steam?.enabled ? ['steam-main.cjs', 'steam-preload.cjs'] : []),
        asar: true,
        ...(game.steam?.enabled ? {
          asarUnpack: ['node_modules/@node-3d/**/*'],
          extraFiles: [{ from: 'steam-native/steam_api64.dll', to: 'steam_api64.dll' }]
        } : {}),
        win: Object.assign({ target: winTarget }, iconSetting),
        nsis: { oneClick: false, allowToChangeInstallationDirectory: true, createDesktopShortcut: true, createStartMenuShortcut: true }
      }
    };
    fs.writeFileSync(path.join(stage, 'package.json'), JSON.stringify(gamePackage, null, 2), 'utf8');
    log('已準備遊戲封裝資料。');
    log('先安裝遊戲執行環境（需要網路）…');
    await runProcess(npmCommand, ['install', '--no-audit', '--no-fund', '--package-lock=false'], stage, log);
    log('執行 Windows x64 打包…');
    const args = [cliPath, '--projectDir', stage, '--win', '--x64'];
    if (target === 'dir') args.push('--dir');
    await runProcess('node', args, stage, log);

    const artifacts = [];
    function scan(dir, depth) {
      if (depth > 4 || !fs.existsSync(dir)) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) scan(full, depth + 1);
        else if (/\.exe$/i.test(entry.name)) artifacts.push(full);
      }
    }
    scan(output, 0);
    log('建置完成。');
    artifacts.forEach(item => log('輸出檔案：' + item));
    send('build:done', { artifacts: artifacts, outputDirectory: output });
    return { ok: true, artifacts: artifacts, outputDirectory: output };
  } catch (error) {
    log('建置失敗：' + error.message);
    send('build:error', { message: error.message });
    return { ok: false, error: error.message };
  } finally {
    buildRunning = false;
    try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch (_) {}
  }
});

app.whenReady().then(() => {
  if (process.platform === 'win32') app.setAppUserModelId('com.plumecore.builder');
  outputDirectory = path.join(app.getPath('documents'), 'PlumeCoreExports');
  createWindow();
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
