const assert = require('node:assert/strict');
const fs = require('node:fs');
const ScriptLanguage = require('../js/script-language.js');

assert.deepEqual(ScriptLanguage.LANGUAGES.map(x => x.id), ['javascript', 'csharp', 'cpp', 'python']);
assert.equal(ScriptLanguage.normalizeLanguage('C#'), 'csharp');
assert.equal(ScriptLanguage.normalizeLanguage('C++'), 'cpp');
assert.equal(ScriptLanguage.normalizeLanguage('py'), 'python');

// The runtime may adapt supported syntax to the shared JavaScript runtime.
// It must not expose source-to-source conversion or rewrite APIs.
assert.equal(ScriptLanguage.convert, undefined);
assert.equal(ScriptLanguage.fromJavaScript, undefined);

const javascript = [
  'let speed = 5;',
  'function update() {',
  '  if (self.x > 0) {',
  '    self.x += speed;',
  '  }',
  '}'
].join('\n');
const pythonRuntime = ScriptLanguage.toJavaScript([
  'speed = 5',
  'def update():',
  '    if self.x > 0:',
  '        self.x += speed'
].join('\n'), 'python');
assert.match(pythonRuntime, /function update\(\) \{/);
assert.match(pythonRuntime, /self\.x \+= speed/);

const csharpRuntime = ScriptLanguage.toJavaScript([
  'int speed = 5;',
  'void update() {',
  '  if (self.x > 0) {',
  '    self.x += speed;',
  '  }',
  '}'
].join('\n'), 'csharp');
assert.match(csharpRuntime, /function update\(\) \{/);
assert.match(csharpRuntime, /let speed = 5/);

const cppRuntime = ScriptLanguage.toJavaScript([
  'auto speed = 5;',
  'void update() {',
  '  self.x += speed;',
  '}'
].join('\n'), 'cpp');
assert.match(cppRuntime, /function update\(\) \{/);
assert.match(cppRuntime, /let speed = 5/);

for (const source of [javascript, pythonRuntime, csharpRuntime, cppRuntime]) {
  new Function('self', 'dt', 'Input', 'canvas', 'log', 'gameObjects', 'Physics', source);
}
assert.throws(
  () => ScriptLanguage.toJavaScript('class Player:\n    pass', 'python'),
  error => error.name === 'UnsupportedScriptSyntaxError' && error.line === 1
);

const core = fs.readFileSync(__dirname + '/../js/core.js', 'utf8');
assert.match(core, /PlumeScriptLanguage\.toJavaScript/);
assert.doesNotMatch(core, /PlumeScriptLanguage\.convert|prepareProject|scriptLanguageBackups|createProjectProfile/);
assert.match(core, /data\.scriptLanguageProfile\?\.language/, 'Legacy language profile should remain a read-only import fallback.');
assert.match(core, /scriptLanguage:\s*normalizeImportedScriptLanguage/);
assert.match(core, /scriptLifecycle:\s*\{/);
assert.match(core, /loaded\.forEach\(obj => compileScript\(obj\)\)/);

const panels = fs.readFileSync(__dirname + '/../js/editor-panels.js', 'utf8');
assert.match(panels, /setProjectScriptLanguage/);
assert.match(panels, /setScriptLanguageForNode/);
assert.match(panels, /updateScriptLanguageControls/);
assert.doesNotMatch(panels, /convertScriptLanguage|previewProjectScriptLanguageConversion|applyProjectScriptLanguagePreview|restoreProjectScriptLanguageBackup/);
assert.doesNotMatch(panels, /scriptLanguageBackups|PROJECT_SCRIPT_BACKUP_LIMIT/);

const suite = fs.readFileSync(__dirname + '/../js/engine-suite.js', 'utf8');
assert.match(suite, /function renderSettingsTab/);
assert.match(suite, /scriptLanguageDefault/);
assert.match(suite, /setProjectScriptLanguage/);
assert.doesNotMatch(suite, /scriptLanguageTarget|AI 整批轉換|套用整批轉換|restoreProjectScriptLanguageBackup/);

const editorHtml = fs.readFileSync(__dirname + '/../index.html', 'utf8');
assert.match(editorHtml, /id="scriptLanguageNode"/);
assert.match(editorHtml, /setScriptLanguageForNode/);
assert.match(editorHtml, /script-language\.js/);

const serviceWorker = fs.readFileSync(__dirname + '/../../sw.js', 'utf8');
assert.match(serviceWorker, /editor\/js\/script-language\.js/);
assert.match(serviceWorker, /CACHE_VERSION = '1\.4\.85'/);
console.log('PlumeCore runtime language declaration tests passed.');
