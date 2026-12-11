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
if (!webVersion || cacheVersion !== webVersion) throw new Error('Service worker cache version must match the current PlumeCore Web version.');
if (!hubHtml.includes(`WEB ${webVersion}`) || !hubHtml.includes(`PlumeCore Hub Web ${webVersion}`)) throw new Error('Hub UI version labels must match the current Web version.');
const sql = fs.readFileSync(path.join(root, 'supabase/migrations/202612100001_plumecore_cloud_projects.sql'), 'utf8');
new vm.Script(hub, { filename: 'hub/app.js' });
for (const token of ['signInWithOAuth', "provider:'google'", "from('plumecore_projects')", 'PlumeCoreBrowser']) {
  if (!hub.includes(token)) throw new Error(`Hub missing integration: ${token}`);
}
if (!hubHtml.includes('supabase-js@2.120.0')) throw new Error('Supabase JS SDK must be pinned.');
if (!core.includes("HUB_URL_PARAMS.get('project')")) throw new Error('Editor project ID URL bridge is missing.');
if (!sql.includes('enable row level security') || !sql.includes('(select auth.uid()) = user_id')) throw new Error('Cloud project table must enforce row-level ownership.');
console.log('PASS: Hub project manager, Google OAuth entry, cloud sync, per-project editor autosave and RLS schema.');

const templateRoot = path.join(root, 'hub/templates');
const catalog = JSON.parse(fs.readFileSync(path.join(templateRoot, 'index.json'), 'utf8'));
if (!Array.isArray(catalog) || catalog.length < 4) throw new Error('Hub template catalog must include multiple starter projects.');
if (!hubHtml.includes('data-view="templates"') || !hubHtml.includes('id="view-templates"')) throw new Error('Hub template library navigation/view is missing.');
for (const token of ["$$('.nav-item')", 'loadTemplateCatalog', 'downloadTemplate', 'createProjectFromTemplate', "data-template-action=\"download\"", "data-template-action=\"create\""]) {
  if (!hub.includes(token)) throw new Error(`Hub template action is missing: ${token}`);
}
const templateIds = new Set();
for (const item of catalog) {
  if (!item || !item.id || templateIds.has(item.id) || !/^[a-z0-9-]+\.json$/.test(item.file || '')) throw new Error('Template catalog contains an invalid or duplicate entry.');
  templateIds.add(item.id);
  const data = JSON.parse(fs.readFileSync(path.join(templateRoot, item.file), 'utf8'));
  if (Number(data.version) !== 9 || !Array.isArray(data.objects) || !Array.isArray(data.rooms) || !data.objects.length) throw new Error(`Template project payload is invalid: ${item.id}`);
  const ids = new Set(data.objects.map(object => String(object.id)));
  if (ids.size !== data.objects.length) throw new Error(`Template contains duplicate object IDs: ${item.id}`);
  for (const object of data.objects) {
    if (object.parentId !== null && object.parentId !== undefined && !ids.has(String(object.parentId))) throw new Error(`Template contains an orphan object: ${item.id} / ${object.name}`);
  }
}
console.log('PASS: Hub downloadable starter templates and project payloads.');


if (!hub.includes('scanProjectAutosaves') || !hub.includes('getAllKeys') || !hub.includes('recoveredFromAutosave')) {
  throw new Error('Hub must be able to rebuild a missing project index from engine autosaves.');
}
if (!hub.includes('__PLUME_HUB_APP_READY__') || !hubHtml.includes('document.addEventListener(\'click\'')) {
  throw new Error('Hub standalone navigation fallback is missing.');
}
console.log('PASS: Hub autosave recovery and standalone navigation fallback.');
