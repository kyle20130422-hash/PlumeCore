'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const packageJson = JSON.parse(read('package.json'));
const main = read('main.cjs');
const preload = read('preload.cjs');
const runtime = read('templates/game-main.cjs');
const steamMain = read('templates/steam-main.cjs');
const steamPreload = read('templates/steam-preload.cjs');
const steamTest = read('scripts/steam-bridge.cjs');
const renderer = read('renderer/app.js');
const html = read('renderer/index.html');
for (const [name, source] of [['main.cjs', main], ['preload.cjs', preload], ['game-main.cjs', runtime], ['steam-main.cjs', steamMain], ['steam-preload.cjs', steamPreload], ['steam-bridge.cjs', steamTest], ['renderer/app.js', renderer]]) {
  new vm.Script(source, { filename: name });
}
assert.equal(packageJson.version, '0.1.2');
assert.equal(packageJson.devDependencies.electron, '45.7.0');
assert.equal(packageJson.devDependencies['electron-builder'], '26.18.1');
assert.ok(main.includes("target === 'dir'") && main.includes("'portable', 'nsis', 'dir'"));
assert.ok(main.includes('Node.js 22') && main.includes('resolveBuilderCli'));
assert.ok(main.includes("path.join(app.getPath('userData'), 'toolchain'"), 'Installed Builder must provision its local packaging toolchain outside the app bundle.');
assert.ok(preload.includes('contextBridge.exposeInMainWorld'));
assert.ok(main.includes('contextIsolation: true'));
assert.ok(main.includes('inspectPlumeSteamSettings') && main.includes('validateSteamDll'));
assert.ok(main.includes("'@node-3d/steam-api': '0.4.2'"));
assert.ok(main.includes("to: 'steam_api64.dll'"));
assert.ok(main.includes("'steam-dll:select'"));
assert.ok(main.includes('nodeIntegration: false'));
assert.ok(main.includes('sandbox: true'));
assert.ok(runtime.includes('contextIsolation: true'));
assert.ok(runtime.includes('sandbox: true'));
assert.ok(runtime.includes('webSecurity: true'));
assert.ok(runtime.includes("require('./steam-main.cjs')") && runtime.includes("path.join(__dirname, 'steam-preload.cjs')"));
assert.ok(runtime.includes("dialog.showErrorBox('PlumeCore Steamworks 初始化失敗'"));
assert.ok(steamMain.includes('networking.messages.sendMessageToUser') && steamMain.includes('receiveMessagesOnChannel'));
assert.ok(steamMain.includes('acceptSessionWithUser') && steamMain.includes('activateGameOverlayInviteDialog'));
assert.ok(steamMain.includes('return /^') && steamMain.includes('{1,20}$/'));
assert.ok(steamPreload.includes('contextBridge.exposeInMainWorld') && steamPreload.includes('ipcRenderer.invoke'));
assert.ok(!runtime.includes('nodeIntegration: true') && !runtime.includes('sandbox: false'));
assert.ok(html.includes('單檔可攜 EXE') && html.includes('Setup.exe'));
assert.ok(fs.existsSync(path.join(root, 'renderer', 'assets', 'plumecore.svg')));
assert.ok(renderer.includes('registerDroppedGame') && renderer.includes('startBuild'));
console.log('PASS: PlumeCore Builder Steamworks packaging, bridge, and security checks.');

// Keep Steam Lobby decimal-ID validation contract covered by the Builder test suite.
