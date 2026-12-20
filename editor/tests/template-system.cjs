const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ScriptLanguage = require('../js/script-language.js');
const TemplateSystem = require('../js/template-system.js');

const manifest = {
  format: 'PlumeCoreTemplate',
  formatVersion: 1,
  name: 'JavaScript 範本',
  engine: { id: 'PlumeCore', minVersion: '12.6.23', apiVersion: 1 },
  scripting: { language: 'javascript' },
  projectFile: 'project.json',
  dependencies: [],
  tags: ['2D']
};

const project = {
  name: '範本測試',
  scriptLanguage: 'javascript',
  objects: [
    { id: 'n1', name: '玩家', scriptLanguage: 'javascript', scriptText: 'function update() {\n  log("ready");\n}', scriptLifecycle: { onStart: 'log("start");' } },
    { id: 'n2', name: '牆壁', scriptLanguage: 'javascript', scriptText: '', scriptLifecycle: {} }
  ]
};

const options = { languageApi: ScriptLanguage, engineVersion: '12.6.22' };
assert.equal(TemplateSystem.validateManifest(manifest, options).valid, true);
assert.equal(TemplateSystem.validateProject(project, manifest, options).valid, true);
assert.equal(
  TemplateSystem.createManifest(project, { scriptingLanguage: 'javascript' }, options).scripting.language,
  'javascript'
);

const projectSnapshot = JSON.stringify(project);
const accepted = TemplateSystem.validateProject(project, manifest, options);
assert.equal(accepted.language, 'javascript');
assert.equal(JSON.stringify(project), projectSnapshot, 'language validation must never rewrite source scripts');

const mismatchProject = { ...project, scriptLanguage: 'python' };
assert.equal(TemplateSystem.validateProject(mismatchProject, manifest, options).valid, false);
const mismatchNode = {
  ...project,
  objects: project.objects.map((node, index) => index === 0 ? { ...node, scriptLanguage: 'python' } : node)
};
assert.equal(TemplateSystem.validateProject(mismatchNode, manifest, options).valid, false);

const unsupportedLanguage = { ...manifest, scripting: { language: 'ruby' } };
assert.equal(TemplateSystem.validateManifest(unsupportedLanguage, options).valid, false);
const tooNew = { ...manifest, engine: { ...manifest.engine, minVersion: '99.0.0' } };
assert.equal(TemplateSystem.validateManifest(tooNew, options).valid, false);
const unsafePath = { ...manifest, projectFile: '../outside.json' };
assert.equal(TemplateSystem.validateManifest(unsafePath, options).valid, false);
const unsafePreview = { ...manifest, preview: '../../preview.png' };
assert.equal(TemplateSystem.validateManifest(unsafePreview, options).valid, false);

// Legacy manifests that still contain old profile fields remain readable.
const legacyManifest = {
  ...manifest,
  scripting: { ...manifest.scripting, profile: 'plumecore-portable-v1', profileVersion: 1, apiVersion: 1 }
};
assert.equal(TemplateSystem.validateManifest(legacyManifest, options).valid, true);

const schema = JSON.parse(fs.readFileSync(path.join(__dirname, '../../templates/template-manifest.schema.json'), 'utf8'));
assert.deepEqual(schema.properties.scripting.required, ['language']);
assert.deepEqual(schema.properties.scripting.properties.language.enum, ['javascript', 'csharp', 'cpp', 'python']);
const templateExample = JSON.parse(fs.readFileSync(path.join(__dirname, '../../templates/manifest.example.json'), 'utf8'));
assert.equal(templateExample.scripting.language, 'javascript');
assert.deepEqual(Object.keys(templateExample.scripting), ['language']);

const core = fs.readFileSync(path.join(__dirname, '../js/core.js'), 'utf8');
const editorHtml = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const serviceWorker = fs.readFileSync(path.join(__dirname, '../../sw.js'), 'utf8');
const browserPlatform = fs.readFileSync(path.join(__dirname, '../js/browser-platform.js'), 'utf8');
const panels = fs.readFileSync(path.join(__dirname, '../js/editor-panels.js'), 'utf8');
const suite = fs.readFileSync(path.join(__dirname, '../js/engine-suite.js'), 'utf8');
assert.match(core, /PlumeTemplateSystem\.validateProject/);
assert.doesNotMatch(core, /PlumeTemplateSystem\.prepareProject|targetLanguage|轉換後匯入/);
assert.match(core, /PlumeTemplateSystem\.importArchive/);
assert.match(core, /原始碼保持不變/);
assert.match(browserPlatform, /async function exportTemplateZip/);
assert.match(browserPlatform, /scriptingLanguage: languageInput\.value/);
assert.match(browserPlatform, /data-template-language/);
assert.match(browserPlatform, /PlumeTemplateSystem\.validateProject\(project, manifest/);
assert.match(browserPlatform, /blob\.size > 64 \* 1024 \* 1024/);
assert.match(panels, /setScriptLanguageForNode/);
assert.match(panels, /setProjectScriptLanguage/);
assert.doesNotMatch(panels, /convertScriptLanguage|previewProjectScriptLanguageConversion|restoreProjectScriptLanguageBackup/);
assert.match(suite, /scriptLanguageDefault/);
assert.doesNotMatch(suite, /AI 整批轉換|套用整批轉換|目標程式語言/);
assert.match(editorHtml, /id="scriptLanguageNode"/);
assert.match(editorHtml, /js\/template-system\.js/);
assert.match(serviceWorker, /editor\/js\/template-system\.js/);

console.log('PlumeCore template language declaration tests passed.');
