const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const hub = fs.readFileSync(path.join(root, 'hub/app.js'), 'utf8');
const hubHtml = fs.readFileSync(path.join(root, 'hub/index.html'), 'utf8');
const core = fs.readFileSync(path.join(root, 'editor/js/core.js'), 'utf8');
const serviceWorker = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const versionFile = fs.readFileSync(path.join(root, 'VERSION.txt'), 'utf8');
const webVersion = versionFile.match(/^PlumeCore Web (.+)$/m)?.[1];
const cacheVersion = serviceWorker.match(/const CACHE_VERSION = '([^']+)'/)?.[1];
const sql = fs.readFileSync(path.join(root, 'supabase/migrations/202612100001_plumecore_cloud_projects.sql'), 'utf8');
new vm.Script(hub, { filename: 'hub/app.js' });
if (!webVersion || cacheVersion !== webVersion) throw new Error('Service worker cache version must match the current PlumeCore Web version.');
if (!hubHtml.includes(`WEB ${webVersion}`) || !hubHtml.includes(`PlumeCore Hub Web ${webVersion}`)) throw new Error('Hub UI version labels must match the current Web version.');
for (const token of ['signInWithOAuth', "provider:'google'", "from('plumecore_projects')", 'PlumeCoreBrowser', "  $$('.nav-item').forEach", 'scanProjectAutosaves', 'getAllKeys', 'recoveredFromAutosave', '__PLUME_HUB_APP_READY__']) {
  if (!hub.includes(token)) throw new Error(`Hub missing integration or recovery feature: ${token}`);
}
for (const token of ['data-view="projects"', 'data-view="engine"', 'data-view="storage"', 'data-view="export"', 'data-view="cloud"']) {
  if (!hubHtml.includes(token)) throw new Error(`Hub navigation item missing: ${token}`);
}
if (/data-view="templates"|id="view-templates"|templateGrid|loadTemplateCatalog|createProjectFromTemplate/.test(hubHtml + hub)) throw new Error('Template library code must be fully removed from Hub.');
if (!hubHtml.includes("document.addEventListener('click'")) throw new Error('Hub independent sidebar navigation fallback is missing.');
if (!hubHtml.includes('supabase-js@2.120.0')) throw new Error('Supabase JS SDK must be pinned.');
if (!core.includes("HUB_URL_PARAMS.get('project')")) throw new Error('Editor project ID URL bridge is missing.');
if (!sql.includes('enable row level security') || !sql.includes('(select auth.uid()) = user_id')) throw new Error('Cloud project table must enforce row-level ownership.');
const ids = new Set([...hubHtml.matchAll(/\\bid="([^"]+)"/g)].map(match => match[1]));
for (const match of hub.matchAll(/\\$\\(['"]#([^'"]+)['"]\\)/g)) {
  if (!ids.has(match[1])) throw new Error(`Hub references a missing element: #${match[1]}`);
}
console.log('PASS: Stable Hub core, sidebar navigation, IndexedDB project recovery, Google OAuth, cloud sync and RLS.');
