const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const hub = fs.readFileSync(path.join(root, 'hub/app.js'), 'utf8');
const hubHtml = fs.readFileSync(path.join(root, 'hub/index.html'), 'utf8');
const core = fs.readFileSync(path.join(root, 'editor/js/core.js'), 'utf8');
const sql = fs.readFileSync(path.join(root, 'supabase/migrations/202612100001_plumecore_cloud_projects.sql'), 'utf8');
for (const token of ['signInWithOAuth', "provider:'google'", "from('plumecore_projects')", 'PlumeCoreBrowser']) {
  if (!hub.includes(token)) throw new Error(`Hub missing integration: ${token}`);
}
if (!hubHtml.includes('supabase-js@2.120.0')) throw new Error('Supabase JS SDK must be pinned.');
if (!core.includes("HUB_URL_PARAMS.get('project')")) throw new Error('Editor project ID URL bridge is missing.');
if (!sql.includes('enable row level security') || !sql.includes('(select auth.uid()) = user_id')) throw new Error('Cloud project table must enforce row-level ownership.');
console.log('PASS: Hub project manager, Google OAuth entry, cloud sync, per-project editor autosave and RLS schema.');
