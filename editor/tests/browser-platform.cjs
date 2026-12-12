const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:child_process');

const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const platform = read('js/browser-platform.js');
const core = read('js/core.js');
const storage = read('js/browser-storage.js');
const html = read('index.html');
const manifest = JSON.parse(fs.readFileSync(path.join(root, '..', 'manifest.webmanifest'), 'utf8'));
const worker = fs.readFileSync(path.join(root, '..', 'sw.js'), 'utf8');

const syntaxFiles = [
  'js/browser-platform.js', 'js/browser-storage.js', 'js/world-streaming-system.js', 'js/core.js',
  'js/authoring-system.js', 'js/plumecore-ai.js', 'js/color-replace.js', 'js/contact-physics.js', 'js/three-d-system.js', 'js/three-d-renderer.mjs'
];
for (const file of syntaxFiles) {
  const result = vm.spawnSync(process.execPath, ['--check', path.join(root, file)], { encoding: 'utf8' });
  assert.equal(result.status, 0, `${file} syntax check failed: ${result.stderr}`);
}

const engineFiles = [...platform.matchAll(/'((?:js|css|assets|native)\/[^']+)'/g)].map(match => match[1]);
for (const file of engineFiles) assert.ok(fs.existsSync(path.join(root, file)), `Missing browser export dependency: ${file}`);
assert.ok(core.includes("let startupProjectData = (window.__PC_BROWSER_GAME_DATA__"), 'Standalone browser game data is not detected before engine boot.');
assert.match(core, /if \(IS_NWJS\) \{\s*const fs = require\(['"]fs['"]\);/, 'Native file access must remain guarded by NW.js detection.');
assert.ok(platform.includes("'js/color-replace.js'"), 'Color replacement module is missing from standalone exports.');
assert.ok(platform.includes("'js/contact-physics.js'"), 'Contact friction module is missing from standalone exports.');
assert.ok(platform.includes("'js/world-streaming-system.js'"), 'World streaming module is missing from standalone exports.');
assert.ok(worker.includes('"editor/js/world-streaming-system.js"'), 'Service worker does not cache the world streaming module.');
assert.ok(core.includes('worldStreaming: window.PlumeWorldStreaming?.serialize?.() || null'), 'World streaming settings are not saved in project JSON.');
assert.ok(core.includes('window.PlumeWorldStreaming?.load?.(data.worldStreaming || {})'), 'World streaming settings are not restored from project JSON.');
assert.ok(worker.includes('"editor/js/contact-physics.js"'), 'Service worker does not cache the contact friction module.');
assert.ok(worker.includes('"editor/js/color-replace.js"'), 'Service worker does not cache the color replacement module.');
assert.ok(core.includes('PlumeColorReplace.getProcessedSource(media, app.colorReplace)'), 'Appearance component rendering does not apply color replacement.');
assert.ok(core.includes("sourceColor: document.getElementById('propAppSourceColor').value"), 'Appearance Inspector does not persist the selected source color.');
assert.ok(core.includes('window.PlumeColorReplace') || core.includes('PlumeColorReplace.normalize'), 'Appearance color replacement settings are not connected to the core.');
assert.ok(platform.includes("'js/color-replace.js'"), 'Color replacement module is not included in browser export dependencies.');
assert.ok(core.includes('window.PlumeCoreBrowserStore.set(PROJECT_STORAGE_KEY, json)'), 'Autosave does not write to IndexedDB.');
assert.ok(core.includes('await window.PlumeCoreBrowserStore.get(PROJECT_STORAGE_KEY)'), 'Autosave restore does not read IndexedDB.');
assert.ok(storage.includes("indexedDB.open(DB_NAME, DB_VERSION)"), 'IndexedDB database is not initialized.');
assert.ok(storage.includes('onversionchange'), 'IndexedDB connections must release stale database handles after schema changes.');
assert.match(core, /const ENGINE_VERSION = '12\.2\.15'/, 'Engine runtime version metadata is stale.');
assert.match(platform, /engineVersion: '12\.2\.15'/, 'Standalone export metadata is stale.');
assert.match(html, /v12\.2\.15/, 'Editor page title does not match the engine release.');
assert.ok(html.includes('js/browser-storage.js') && html.includes('js/browser-platform.js'), 'Browser scripts are not wired into editor page.');
assert.ok(html.includes('匯出遊戲'), 'Browser editor export button label is incorrect.');
assert.ok(platform.includes('pcExportCenter') && platform.includes('匯出 Windows 建置檔'), 'Export center is not wired into the browser editor.');
assert.ok(platform.includes('匯出瀏覽器版 ZIP') && platform.includes('data-export-browser-zip'), 'Multi-file browser ZIP export must be available in the export center.');
assert.ok(platform.includes('buildBrowserZip') && platform.includes('data/project-data.js'), 'Browser ZIP must contain an independent project bootstrap and JS modules.');
assert.ok(platform.includes("run('deflate-raw')") && platform.includes("run('deflate')"), 'Browser ZIP must use native DEFLATE compression with a compatible fallback.');
assert.ok(platform.includes('function nestBrowserZipEntries(entries, folderName)') && platform.includes('nestBrowserZipEntries(entries, projectName)'), 'Browser ZIP must wrap all game files inside one project-named folder.');
assert.ok(platform.includes('dataset?.plumeLogicalHeight') && platform.includes('resetExportCanvasLayers(body, liveCanvas)'), 'Exports must normalize all logical canvas layers before high-resolution startup.');
assert.ok(platform.includes('assets/plumecore.png') && platform.includes('css/editor.css'), 'Browser ZIP must include local image and CSS resources.');
assert.ok(platform.includes('window.__PC_BROWSER_GAME_META__'), 'Windows build metadata is missing from exported game HTML.');
assert.ok(platform.includes("mode: windowsPackage ? 'expand' : 'fit'"), 'HTML keeps a centered fixed 16:9 viewport while Windows expands to the display ratio.');
assert.ok(platform.includes("viewport: { mode: 'expand'"), 'Browser ZIP must use the expanded viewport mode.');
assert.ok(platform.includes("aspectRatio: '16:9'") && platform.includes('renderHeight: 1080'), 'Standalone exports must declare a 1920x1080 Full HD 16:9 render target.');
assert.ok(platform.includes('const logicalWidth = logicalHeight * 16 / 9'), 'All export canvas layers must be normalized to an exact 16:9 logical world.');
assert.ok(platform.includes("body.game-mode #canvasStage{position:relative;width:100vw;height:100vh;height:100dvh"), 'Windows/ZIP game canvas must fill the display without letterbox bars.');
assert.ok(platform.includes("['gameCanvas', 'postProcessCanvas', 'uiCanvas']"), 'All game canvas layers must start with matching logical dimensions.');
assert.ok(platform.includes("body.querySelector('#bottomCodeDrawer')?.remove()"), 'Windows/ZIP exports must remove the editor bottom code drawer button.');
assert.ok(platform.includes("exportedViewportCss('expand')"), 'Browser ZIP must use the expanded game viewport CSS.');
assert.ok(platform.includes('aspect-ratio:16 / 9'), 'HTML standalone export must preserve the shared 16:9 game aspect ratio.');
assert.ok(platform.includes('177.777778dvh'), 'HTML export stage must fit a 16:9 viewport without cropping.');
assert.ok(platform.includes('renderWidth: 1920') && platform.includes('logicalWidth:'), 'Export metadata must separate physical render pixels from logical camera dimensions.');
assert.ok(fs.existsSync(path.join(root, '..', 'builder', 'index.html')), 'Builder landing page is missing.');
assert.equal(manifest.start_url, './hub/index.html');
const precacheMatch = worker.match(/const PRECACHE = (\[[^;]+\]);/);
assert.ok(precacheMatch, 'Service worker precache list is missing.');
const precache = JSON.parse(precacheMatch[1]);
assert.equal(new Set(precache).size, precache.length, 'Service worker precache list contains duplicate URLs.');
assert.ok(platform.includes('body.game-mode #bottomCodeDrawer'), 'Standalone game mode does not hide the editor code drawer.');
assert.ok(platform.includes("exportedViewportCss(windowsPackage ? 'expand' : 'fit')"), 'Only Windows build exports should switch the standalone HTML layout to expanded viewport mode.');
assert.ok(worker.includes('"editor/js/browser-platform.js"'), 'Service worker does not precache browser adapter.');
assert.ok(worker.includes('"builder/index.html"'), 'Service worker does not precache Builder landing page.');
assert.ok(html.includes('id="threeDInspectorContent"') && html.includes('id="threeDHierarchyPanel"'), 'PlumeCore3D hierarchy and Inspector UI are missing.');
assert.ok(core.includes('threeDScene: window.PlumeCore3D?.serialize?.() || null'), '3D scene is not included in project serialization.');
assert.ok(core.includes('window.PlumeCore3D.load(data.threeDScene || null)'), '3D scene is not restored when loading a project.');
assert.ok(worker.includes('"editor/js/three-d-system.js"'), 'Service Worker does not cache the 3D engine module.');
assert.ok(platform.includes("threeDEngineVersion: '0.3.0'"), 'Browser platform metadata has the wrong 3D engine version.');
const colorReplaceSource = read('js/color-replace.js');
assert.ok(colorReplaceSource.includes('function processPixels'), 'Color replacement pixel processor is missing.');
assert.ok(colorReplaceSource.includes('function sampleFromElement'), 'Color replacement source-color sampling is missing.');
const rendererSource = read('js/three-d-renderer.mjs');
const threeSource = read('vendor/three.core.js');
assert.ok(rendererSource.includes("from '../vendor/three.module.js'"), 'WebGL renderer must use the bundled local Three.js runtime.');
for (const token of ['new THREE.WebGLRenderer', 'new THREE.PerspectiveCamera', 'new THREE.BoxGeometry', 'new THREE.MeshPhysicalMaterial', 'new THREE.Raycaster', 'THREE.PCFShadowMap']) assert.ok(rendererSource.includes(token), 'WebGL renderer missing real 3D feature: ' + token);
assert.ok(threeSource.includes("const REVISION = '187'"), 'Bundled Three.js runtime must be pinned to r187.');
assert.ok(worker.includes('"editor/vendor/three.module.js"') && worker.includes('"editor/vendor/three.core.js"') && worker.includes('"editor/js/three-d-renderer.mjs"'), 'Service worker must precache local Three.js and WebGL renderer.');
assert.ok(html.includes('id="threeDRotX"') && html.includes('id="threeDRotY"') && html.includes('id="threeDRotZ"'), '3D Inspector must expose XYZ rotation.');
console.log('PASS: PlumeCore browser platform integrity checks.');

assert.ok(core.includes("HUB_PROJECT_ENGINE_TYPE = String(HUB_URL_PARAMS.get('engine') || '').toLowerCase() === '3d' ? '3d' : '2d'"), 'Editor must read the Hub-selected engine type.');
assert.ok(core.includes("engineType: window.PlumeProjectMeta?.engineType === '3d' ? '3d' : '2d'"), 'Project JSON must persist its engine type.');
assert.ok(core.includes("window.PlumeCore3D.toggleMode?.(window.PlumeProjectMeta.engineType === '3d')"), 'Restoring a project must activate the corresponding 2D or 3D workspace.');
assert.ok(read('js/three-d-system.js').includes("engine=3d"), 'A newly created 3D project must open directly in the 3D workspace.');
