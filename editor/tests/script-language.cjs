const assert = require('node:assert/strict');
const ScriptLanguage = require('../js/script-language.js');
const fs = require('node:fs');
assert.deepEqual(ScriptLanguage.LANGUAGES.map(x => x.id), ['javascript','csharp','cpp','python']);
assert.equal(ScriptLanguage.normalizeLanguage('C#'), 'csharp');
assert.equal(ScriptLanguage.normalizeLanguage('C++'), 'cpp');
const js=['let speed = 5;','function update() {','  if (self.x > 0) {','    self.x += speed;','  }','}'].join('\n');
const py=ScriptLanguage.convert(js,'javascript','python').code;
assert.match(py,/^def update\(\):/m);assert.match(py,/^    if self\.x > 0:/m);
const pyBack=ScriptLanguage.toJavaScript(py,'python');assert.match(pyBack,/function update\(\) \{/);assert.match(pyBack,/self\.x \+= speed/);
const cs=ScriptLanguage.convert(js,'javascript','csharp').code;assert.match(cs,/^var speed = 5;/m);assert.match(cs,/^dynamic update\(\) \{/m);assert.match(ScriptLanguage.toJavaScript(cs,'csharp'),/function update\(\) \{/);
const cpp=ScriptLanguage.convert(js,'javascript','cpp').code;assert.match(cpp,/^auto speed = 5;/m);assert.match(cpp,/^auto update\(\) \{/m);assert.match(ScriptLanguage.toJavaScript(cpp,'cpp'),/function update\(\) \{/);
for (const [language, code] of [['javascript', js], ['python', py], ['csharp', cs], ['cpp', cpp]]) new Function('self','dt','Input','canvas','log','gameObjects','Physics',ScriptLanguage.toJavaScript(code,language));
const pyInput=['speed = 5','def update():','    if self.x > 0:','        self.x += speed','    else:','        self.x = 0'].join('\n');const normPy=ScriptLanguage.toJavaScript(pyInput,'python');assert.match(normPy,/\} else \{/);assert.match(normPy,/self\.x = 0/);
const commentPy=ScriptLanguage.fromJavaScript('// move the player\nself.x += 1;', 'python');assert.match(commentPy,/^# move the player/m);
const csInput=['using System;','int speed = 5;','void update() {','  if (self.x > 0) {','    self.x += speed;','  }','}'].join('\n');const normCs=ScriptLanguage.toJavaScript(csInput,'csharp');assert.match(normCs,/let speed = 5/);assert.match(normCs,/function update\(\) \{/);assert.match(normCs,/self\.x \+= speed/);
const cppOutput=ScriptLanguage.toJavaScript('#include <iostream>\nstd::cout << \'HP: \' << self.hp << std::endl;', 'cpp');assert.match(cppOutput,/log\('HP: ' \+ self\.hp\)/);
assert.throws(()=>ScriptLanguage.toJavaScript('class Player:\n    pass','python'),e=>e.name==='UnsupportedScriptSyntaxError'&&e.line===1);
assert.throws(()=>ScriptLanguage.convert('const fn = (x) => x + 1;','javascript','python'),e=>e.name==='UnsupportedScriptSyntaxError'&&e.line===1);
assert.deepEqual(ScriptLanguage.createProjectProfile('C#'), {
  language:'csharp', profileId:'plumecore-portable-v1', profileVersion:1, apiVersion:1, minEngineVersion:'12.6.20'
});
assert.deepEqual(ScriptLanguage.createTemplateScripting('python'), {
  language:'python', profile:'plumecore-portable-v1', profileVersion:1, apiVersion:1
});
assert.equal(ScriptLanguage.normalizeProjectProfile({ language:'cpp' },'javascript').language,'cpp');

const core=fs.readFileSync(__dirname+'/../js/core.js','utf8');
assert.match(core,/PlumeScriptLanguage\.toJavaScript/);
assert.match(core,/scriptLanguageProfile/);
assert.match(core,/scriptLanguage:\s*normalizeImportedScriptLanguage/);
assert.match(core,/scriptLifecycle:\s*\{/);
assert.match(core,/loaded\.forEach\(obj => compileScript\(obj\)\)/);
assert.match(core,/scriptLanguageBackups/);

const panels=fs.readFileSync(__dirname+'/../js/editor-panels.js','utf8');
assert.match(panels,/projectScriptLanguageObjects/);
assert.match(panels,/PROJECT_SCRIPT_HOOKS/);
assert.match(panels,/collectProjectScriptLanguageConversion/);
assert.match(panels,/previewProjectScriptLanguageConversion/);
assert.match(panels,/convertProjectScriptLanguageAI/);
assert.match(panels,/applyProjectScriptLanguagePreview/);
assert.match(panels,/restoreProjectScriptLanguageBackup/);
assert.match(panels,/projectScriptLanguageSignature/);
assert.match(panels,/new Function\('self'/);
assert.doesNotMatch(panels,/__unusedProjectScriptLanguageField/);

const suite=fs.readFileSync(__dirname+'/../js/engine-suite.js','utf8');
assert.match(suite,/function renderSettingsTab/);
assert.match(suite,/scriptLanguageTarget/);
assert.match(suite,/previewProjectScriptLanguageConversion/);
assert.match(suite,/convertProjectScriptLanguageAI/);
assert.match(suite,/applyProjectScriptLanguagePreview/);
assert.match(suite,/restoreProjectScriptLanguageBackup/);
assert.match(suite,/updateProjectScriptLanguageControls/);
assert.doesNotMatch(suite,/目前選取節點/);

const schema=JSON.parse(fs.readFileSync(__dirname+'/../../templates/template-manifest.schema.json','utf8'));
assert.equal(schema.properties.format.const,'PlumeCoreTemplate');
assert.deepEqual(schema.properties.scripting.properties.language.enum,['javascript','csharp','cpp','python']);
assert.equal(schema.properties.scripting.properties.profile.const,'plumecore-portable-v1');
const templateExample=JSON.parse(fs.readFileSync(__dirname+'/../../templates/manifest.example.json','utf8'));
assert.equal(templateExample.scripting.language,'javascript');

const editorHtml=fs.readFileSync(__dirname+'/..\/index.html','utf8');
assert.doesNotMatch(editorHtml,/<div id="scriptLanguageToolbar">/);
const html=fs.readFileSync(__dirname+'/../index.html','utf8');
assert.doesNotMatch(html,/scriptLanguageToolbar/);
assert.match(html,/script-language\.js/);
assert.match(suite,/scriptLanguageRestoreButton/);
const serviceWorker=fs.readFileSync(__dirname+'/../../sw.js','utf8');
assert.match(serviceWorker,/editor\/js\/script-language\.js/);
assert.match(serviceWorker,/CACHE_VERSION = '1\.4\.82'/);
console.log('PlumeCore script-language conversion tests passed.');
