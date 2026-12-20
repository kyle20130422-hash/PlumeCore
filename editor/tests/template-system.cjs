const assert = require('node:assert/strict');
const ScriptLanguage = require('../js/script-language.js');
const TemplateSystem = require('../js/template-system.js');

const manifest = {
  format: 'PlumeCoreTemplate',
  formatVersion: 1,
  name: '跨語言範本',
  engine: { id: 'PlumeCore', minVersion: '12.6.20', apiVersion: 1 },
  scripting: { language: 'javascript', profile: 'plumecore-portable-v1', profileVersion: 1, apiVersion: 1 },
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

assert.equal(TemplateSystem.validateManifest(manifest, { converter: ScriptLanguage }).valid, true);
assert.equal(TemplateSystem.validateProject(project, manifest, { converter: ScriptLanguage }).valid, true);
assert.equal(ScriptLanguage.createProjectProfile('javascript').minEngineVersion, '12.6.22');
assert.equal(TemplateSystem.createManifest(project, {}, { converter: ScriptLanguage }).engine.minVersion, '12.6.22');

const prepared = TemplateSystem.prepareProject(project, manifest, {
  converter: ScriptLanguage,
  engineVersion: '12.6.20',
  targetLanguage: 'python'
});
assert.equal(prepared.project.scriptLanguage, 'python');
assert.equal(prepared.project.scriptLanguageMixed, false);
assert.equal(prepared.project.objects.every(node => node.scriptLanguage === 'python'), true);
assert.match(prepared.project.objects[0].scriptText, /def update/);
assert.equal(prepared.project.scriptLanguageBackups.length, 1);
assert.equal(project.scriptLanguage, 'javascript');
assert.match(project.objects[0].scriptText, /function update/);

const sameLanguage = TemplateSystem.prepareProject(project, manifest, { converter: ScriptLanguage });
assert.equal(sameLanguage.targetLanguage, 'javascript');
assert.equal(sameLanguage.project.scriptLanguageBackups?.length || 0, 0);

const unsupportedManifest = { ...manifest, scripting: { ...manifest.scripting, profile: 'native-csharp' } };
assert.equal(TemplateSystem.validateManifest(unsupportedManifest, { converter: ScriptLanguage }).valid, false);

const tooNew = { ...manifest, engine: { ...manifest.engine, minVersion: '99.0.0' } };
assert.equal(TemplateSystem.validateManifest(tooNew, { converter: ScriptLanguage, engineVersion: '12.6.20' }).valid, false);

const unsafePath = { ...manifest, projectFile: '../outside.json' };
assert.equal(TemplateSystem.validateManifest(unsafePath, { converter: ScriptLanguage }).valid, false);
const unsafePreview = { ...manifest, preview: '../../preview.png' };
assert.equal(TemplateSystem.validateManifest(unsafePreview, { converter: ScriptLanguage }).valid, false);

const mismatchProject = { ...project, scriptLanguage: 'python' };
assert.equal(TemplateSystem.validateProject(mismatchProject, manifest, { converter: ScriptLanguage }).valid, false);

const failedProject = {
  scriptLanguage: 'javascript',
  objects: [{ id: 'bad', name: '不支援語法', scriptLanguage: 'javascript', scriptText: 'class Unsupported {}', scriptLifecycle: {} }]
};
assert.throws(() => TemplateSystem.prepareProject(failedProject, manifest, { converter: ScriptLanguage, targetLanguage: 'python' }));
assert.match(failedProject.objects[0].scriptText, /class Unsupported/);


const fs = require('node:fs');
const path = require('node:path');
const core = fs.readFileSync(path.join(__dirname, '../js/core.js'), 'utf8');
const editorHtml = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const serviceWorker = fs.readFileSync(path.join(__dirname, '../../sw.js'), 'utf8');
const browserPlatform = fs.readFileSync(path.join(__dirname, '../js/browser-platform.js'), 'utf8');
const panels = fs.readFileSync(path.join(__dirname, '../js/editor-panels.js'), 'utf8');
assert.match(core, /PlumeTemplateSystem\.prepareProject/);
assert.match(core, /accept = '\.json,\.zip,\.plumetemplate/);
assert.match(core, /PlumeTemplateSystem\.importArchive/);
assert.match(browserPlatform, /async function exportTemplateZip/);
assert.match(browserPlatform, /PlumeTemplateSystem\.validateProject\(project, manifest/);
assert.match(browserPlatform, /data-export-template/);
assert.match(browserPlatform, /manifest\.json/);
assert.match(browserPlatform, /assets\/manifest\.json/);
assert.match(browserPlatform, /blob\.size > 64 \* 1024 \* 1024/);
assert.match(core, /templateManifest: window\.PlumeProjectMeta/);
assert.match(core, /templateManifest: data\.templateManifest/);
assert.match(panels, /templateManifest: meta\.templateManifest/);
assert.match(panels, /meta\.templateManifest\.scripting = global\.PlumeScriptLanguage\.createTemplateScripting\(target\)/);
assert.match(panels, /snapshot\.templateManifest/);
assert.match(editorHtml, /js\/template-system\.js/);
assert.match(serviceWorker, /editor\/js\/template-system\.js/);

console.log('PlumeCore template language compatibility tests passed.');
