const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const hub = fs.readFileSync(path.join(root, 'hub/app.js'), 'utf8');
const hubHtml = fs.readFileSync(path.join(root, 'hub/index.html'), 'utf8');
const videoHtml = fs.readFileSync(path.join(root, 'video/index.html'), 'utf8');
const videoApp = fs.readFileSync(path.join(root, 'video/app.js'), 'utf8');
const videoCss = fs.readFileSync(path.join(root, 'video/styles.css'), 'utf8');
const welcomeHtml = fs.readFileSync(path.join(root, 'welcome.html'), 'utf8');
const landingHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const guideHtml = fs.readFileSync(path.join(root, 'guide/index.html'), 'utf8');
const llmsText = fs.readFileSync(path.join(root, 'llms.txt'), 'utf8');
const editorHtml = fs.readFileSync(path.join(root, 'editor/index.html'), 'utf8');
const engineSuite = fs.readFileSync(path.join(root, 'editor/js/engine-suite.js'), 'utf8');
const i18n = fs.readFileSync(path.join(root, 'editor/js/i18n.js'), 'utf8');
const builderHtml = fs.readFileSync(path.join(root, 'builder/index.html'), 'utf8');
const sitemapXml = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
const core = fs.readFileSync(path.join(root, 'editor/js/core.js'), 'utf8');
const serviceWorker = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const versionFile = fs.readFileSync(path.join(root, 'VERSION.txt'), 'utf8');
const webVersion = versionFile.match(/^PlumeCore Web (.+)$/m)?.[1];
const hubVersion = versionFile.match(/^Hub: Web (.+?)\s*\(/m)?.[1];
const cacheVersion = serviceWorker.match(/const CACHE_VERSION = '([^']+)'/)?.[1];
const sql = fs.readFileSync(path.join(root, 'supabase/migrations/202612100001_plumecore_cloud_projects.sql'), 'utf8');
if (!landingHtml.includes('<link rel="canonical" href="https://kyle20130422-hash.github.io/PlumeCore/">')) throw new Error('Public homepage must declare its canonical GitHub Pages URL.');
if (!landingHtml.includes('name="robots" content="index,follow,max-image-preview:large"') || !landingHtml.includes('"@type": "SoftwareApplication"')) throw new Error('Public homepage must expose indexable metadata and SoftwareApplication structured data.');
if (!sitemapXml.includes('<loc>https://kyle20130422-hash.github.io/PlumeCore/</loc>') || !sitemapXml.includes('<loc>https://kyle20130422-hash.github.io/PlumeCore/guide/</loc>') || !sitemapXml.includes('<loc>https://kyle20130422-hash.github.io/PlumeCore/builder/</loc>')) throw new Error('Sitemap must include the homepage, full guide and Builder guide.');
if (!landingHtml.includes('PlumeCore3D') || !landingHtml.includes('PlumeCore2D') || !landingHtml.includes('href="guide/"') || !landingHtml.includes('href="llms.txt"')) throw new Error('Public homepage must represent both engine workspaces and link the documentation and AI index.');
if (!guideHtml.includes('id="components"') || !guideHtml.includes('id="plumecore-ai"') || !guideHtml.includes('id="3d"') || !guideHtml.includes('組件清單與用途')) throw new Error('Full user guide must document components, PlumeCoreAI and the 3D workspace.');
if (!llmsText.includes('## Accuracy rules for AI assistants') || !llmsText.includes('PlumeCore3D: 0.6.0') || !llmsText.includes('inspect_scene')) throw new Error('AI-readable product reference must describe engine maturity, safe operating rules and AI tools.');
if (!serviceWorker.includes('"guide/index.html"') || !serviceWorker.includes('"llms.txt"') || !serviceWorker.includes('"video/index.html"') || !serviceWorker.includes('"video/app.js"')) throw new Error('Service worker must precache the public guide, AI reference and video workspace.');
if (!hubHtml.includes('name="robots" content="noindex,follow"') || !editorHtml.includes('name="robots" content="noindex,follow"')) throw new Error('Interactive Hub and Editor workspaces must not compete with the public landing page in search results.');
if (!builderHtml.includes('name="robots" content="index,follow"') || !builderHtml.includes('/PlumeCore/builder/')) throw new Error('Windows Builder guide must have indexable metadata and a canonical URL.');
if (!welcomeHtml.includes('name="robots" content="noindex,follow"') || !welcomeHtml.includes('rel="canonical" href="https://kyle20130422-hash.github.io/PlumeCore/"')) throw new Error('Legacy welcome page must canonicalize to the public landing page.');
new vm.Script(hub, { filename: 'hub/app.js' });
new vm.Script(videoApp, { filename: 'video/app.js' });
if (!webVersion || cacheVersion !== webVersion || webVersion !== '1.4.88') throw new Error('Service worker cache version must match current PlumeCore Web version 1.4.85.');
if (!hubHtml.includes('src="../editor/assets/plumecore.svg"') || hubHtml.includes('src="../editor/assets/plumecore.png"')) throw new Error('Hub brand must use the current PlumeCore SVG logo.');
if (!welcomeHtml.includes('src="editor/assets/plumecore.svg"') || welcomeHtml.includes('src="editor/assets/plumecore.png"')) throw new Error('Welcome page must use the current PlumeCore SVG logo.');
if (!manifest.icons?.some(icon => icon.src.endsWith('plumecore.svg')) || manifest.icons.some(icon => icon.src.endsWith('plumecore.png'))) throw new Error('PWA must use the current SVG logo only.');
if (!serviceWorker.includes('editor/assets/plumecore.svg') || serviceWorker.includes('editor/assets/plumecore.png')) throw new Error('Offline cache must preload the current SVG logo, not the legacy PNG.');
if (!hubVersion || !hubHtml.includes(`WEB ${hubVersion}`) || !hubHtml.includes(`PlumeCore Hub Web ${hubVersion}`) || !hubHtml.includes('href="../guide/"')) throw new Error('Hub UI version labels and help entry must match the current Hub release.');
for (const token of ['signInWithOAuth', "provider: 'google'", "from('plumecore_projects')", 'PlumeCoreBrowser', "  $$('.nav-item').forEach", 'scanProjectAutosaves', 'getAllKeys', 'recoveredFromAutosave', 'PROJECT_RENAME_CHANNEL', 'renameProject(projectId,name)', 'existing.updatedAt = data.exportedAt || existing.updatedAt', '__PLUME_HUB_APP_READY__', 'DEFAULT_SUPABASE_CONFIG', "storageKey: 'plumecore-hub-auth-token'", 'authErrorMessage', "new URL('./', location.href).href", ".eq('user_id',state.user.id)"]) {
  if (!hub.includes(token)) throw new Error(`Hub missing integration or recovery feature: ${token}`);
}
for (const token of ['data-view="projects"', 'data-view="engine"', 'data-view="studio"', 'data-view="storage"', 'data-view="export"', 'data-view="cloud"', 'data-view="settings"']) {
  if (!hubHtml.includes(token)) throw new Error(`Hub navigation item missing: ${token}`);
}
if (/data-view="templates"|id="view-templates"|templateGrid|loadTemplateCatalog|createProjectFromTemplate/.test(hubHtml + hub)) throw new Error('Template library code must be fully removed from Hub.');
if (!hubHtml.includes("document.addEventListener('click'")) throw new Error('Hub independent sidebar navigation fallback is missing.');
if (!hubHtml.includes('id="view-settings"') || !hubHtml.includes('id="pc-language-setting-mount"')) throw new Error('Hub Settings view must expose the shared language selector mount.');
if (editorHtml.includes('id="engine-settings-dock"') || editorHtml.includes('id="engine-settings-toggle"') || editorHtml.includes('openEngineWorkspaceSettings')) throw new Error('The bottom Studio Settings button must be removed entirely.');
if (!engineSuite.includes('data-suite-tab="settings"') || !engineSuite.includes("state.ui.tab === 'settings'") || !engineSuite.includes("mountSelector?.(root.querySelector('#pc-language-setting-mount'))")) throw new Error('Engine Studio must host the language selector in its Settings tab.');
if (!i18n.includes('function mountSelector(target)') || !i18n.includes("const editorStudio = !!document.getElementById('viewport')")) throw new Error('The shared language selector must mount inside Engine Studio and must not fall back to the editor header.');
const editorMain = editorHtml.slice(editorHtml.indexOf('<main>'), editorHtml.indexOf('</main>'));
if (!editorMain.includes('<section id="viewport">') || !editorMain.includes('<div id="console-wrapper">') || editorMain.includes('workspace-dock-tabs') || editorMain.includes('workspace-console-panel')) throw new Error('Engine Console must remain in its original viewport layout, independent from Studio Settings.');
if (editorHtml.includes('id="engine-settings-dock"') || editorHtml.includes('⚙ 工作室設定')) throw new Error('The editor must not render a separate bottom Settings control.');
if (!hubHtml.includes('supabase-js@2.120.0')) throw new Error('Supabase JS SDK must be pinned.');
if (!core.includes("HUB_URL_PARAMS.get('project')")) throw new Error('Editor project ID URL bridge is missing.');
if (!core.includes("HUB_PROJECT_NAME || data.name")) throw new Error('Editor must prefer the current Hub project name over stale autosave metadata.');
if (!core.includes("rename-project") || !core.includes("hubProjectChannel")) throw new Error('Open editor tabs must receive live Hub project rename events.');
if (!sql.includes('enable row level security') || !sql.includes('(select auth.uid()) = user_id')) throw new Error('Cloud project table must enforce row-level ownership.');
if (!hub.includes('https://lwoitoddgblhfjapyhym.supabase.co') || !hub.includes('sb_publishable_fHaTUsXFaE2pN9ZSDIklFA_2WvTlbO3')) throw new Error('Hub must carry the configured Supabase URL and publishable key.');
if (!hubHtml.includes('id="supabaseProjectRef"') || hubHtml.includes('id="saveCloudConfig"') || hubHtml.includes('id="supabaseKey"')) throw new Error('Hub must use automatic cloud configuration instead of per-browser manual key entry.');
if (!hub.includes('engine_version:\'12.2.15\'')) throw new Error('Cloud sync must record the current Engine version.');

const accountRenderer = hub.slice(hub.indexOf('function renderAccount()'), hub.indexOf('async function login()'));
if (!accountRenderer.includes("'匿名'") || !accountRenderer.includes("'帳號資訊已隱藏'") || !accountRenderer.includes("user_metadata?.display_name")) throw new Error('Signed-in Hub accounts must display the saved anonymous name.');
if (!hub.includes("auth.updateUser({ data: { display_name: nextName } })") || !hub.includes('function openAnonymousNameEditor()') || !hub.includes('function saveAnonymousName()')) throw new Error('Hub must allow users to edit and save their anonymous display name.');
for (const id of ['editAnonymousNameBtn','topEditAnonymousNameBtn','anonymousNameModal','anonymousNameInput','anonymousNameSave']) {
  if (!hubHtml.includes('id="'+id+'"')) throw new Error(`Hub anonymous-name editor is missing ${id}.`);
}
if (hub.includes("prompt('輸入要顯示的匿名名稱")) throw new Error('Anonymous-name editing must use the Hub dialog, not a browser prompt.');
if (/state\.user\?\.email|user_metadata\?\.full_name|user_metadata\?\.name|Google 帳號已連接/.test(accountRenderer)) throw new Error('Signed-in Hub UI must not expose Google profile names or email addresses.');
console.log('PASS: Stable Hub core, anonymous account display, Google OAuth, cloud sync and RLS.');

if (!hubHtml.includes('id="view-studio"') || !hubHtml.includes('data-view="studio"') || !hubHtml.includes('PlumeCore Studio')) throw new Error('Hub must expose PlumeCore Studio as an independent sidebar workspace.');
if (!hubHtml.includes('name="projectType"') || !hubHtml.includes('value="game"') || !hubHtml.includes('value="video"')) throw new Error('New project dialog must offer Game Engine and Video Editing project types.');
if (!hub.includes("$$('input[name=\"projectType\"]').forEach")) throw new Error('Hub project-type radio listeners must query all radio controls.');
if (!hub.includes("window.open('about:blank','_blank')") || !hub.includes('openEditor(project.id, launchWindow)') || !hub.includes('launchWindow.location.replace(url.href)')) throw new Error('New project launch must reserve a browser tab synchronously before IndexedDB writes.');
if (!hub.includes("new URL(isVideo?'video/':'editor/index.html',baseUrl)")) throw new Error('Game and video projects must route to distinct absolute workspace paths.');

if (!hub.includes("startsWith('video-')")) throw new Error('Hub must recover video projects from the persisted video workspace version marker.');
for (const token of ['function projectType(project)', 'function engineType(project)', 'function engineLabel(project)', 'projectType:type', "const isVideo=projectType(project)==='video'", "url.searchParams.set('engine',engineType(project))", "data.engineType === '3d'"]) {
  if (!hub.includes(token)) throw new Error('Hub project type routing or legacy game persistence is missing: ' + token);
}
if (!hub.includes("$('#inspectorEngine').textContent = p ? (isVideo ? '影片剪輯 · PlumeCore Video' : '遊戲引擎 · PlumeCore') : '—'")) throw new Error('Project Inspector must display the selected project purpose.');
if (!videoHtml.includes('id="mediaInput"') || !videoHtml.includes('id="timelineTrack"') || !videoHtml.includes('id="clipStart"') || !videoHtml.includes('id="clipEnd"')) throw new Error('PlumeCore Video must expose media import, timeline and trim controls.');
if (!videoHtml.includes('id="timelineRuler"') || !videoHtml.includes('id="timelineTracks"') || !videoHtml.includes('id="clipPosition"') || !videoHtml.includes('id="clipVolume"')) throw new Error('Video 0.2 must expose the multi-track timeline, clip position and audio volume controls.');
for (const token of ['function beginClipDrag(event)', 'function finishClipDrag(event)', 'function applyVolume()', 'schemaVersion: 2', 'trackId: track.id', 'startTime: trackEnd(track.id)']) {
  if (!videoApp.includes(token)) throw new Error('PlumeCore Video multi-track editing is missing: ' + token);
}
for (const token of ['PlumeCoreVideoProjects', 'async function importFiles', 'function applyTrim()', 'function moveSelected(offset)', 'async function saveProject()']) {
  if (!videoApp.includes(token)) throw new Error('PlumeCore Video missing local editing feature: ' + token);
}
if (!videoCss.includes('.timeline-track') || !videoCss.includes('.preview-stage')) throw new Error('PlumeCore Video workspace styles are missing.');
