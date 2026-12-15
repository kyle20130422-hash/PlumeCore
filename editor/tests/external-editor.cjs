const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const stored = new Map();
const launched = [];
function makeAnchor() {
  return {
    href: '', target: '', rel: '', style: {}, parentNode: null,
    click() { launched.push({ href: this.href, target: this.target, rel: this.rel }); },
    remove() { this.parentNode = null; }
  };
}
const document = {
  body: {
    appendChild(anchor) { anchor.parentNode = this; },
    removeChild(anchor) { anchor.parentNode = null; }
  },
  createElement(name) { assert.equal(name, 'a'); return makeAnchor(); }
};
const localStorage = {
  getItem(key) { return stored.has(key) ? stored.get(key) : null; },
  setItem(key, value) { stored.set(key, String(value)); }
};
const context = { window: null, document, localStorage, Object, String, Error, JSON, encodeURIComponent, Map };
context.window = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(__dirname + '/../js/external-editor.js', 'utf8'), context, { filename: 'external-editor.js' });

const api = context.PlumeExternalEditor;
assert.ok(api, 'External editor bridge must install.');
assert.equal(api.normalizeAbsolutePath('C:\\Users\\Test Project\\Game'), 'C:/Users/Test Project/Game');
assert.equal(api.normalizeRelativeFile('scripts\\player.js'), 'scripts/player.js');
assert.throws(() => api.normalizeAbsolutePath('relative\\folder'), /絕對路徑/);
assert.throws(() => api.normalizeRelativeFile('../outside.js'), /不能離開/);
assert.throws(() => api.normalizeRelativeFile('C:\\outside.js'), /相對路徑/);
assert.throws(() => api.normalizeRelativeFile('nested/../../outside.js'), /不能離開/);

const saved = api.saveSettings({
  editor: 'vscode',
  workspacePath: 'C:\\Users\\Test Project\\Game',
  relativeFile: 'scripts\\player file.js'
});
assert.equal(saved.editor, 'vscode');
assert.equal(saved.workspacePath, 'C:\\Users\\Test Project\\Game');
assert.equal(api.getSettings().relativeFile, 'scripts/player file.js');
assert.equal(stored.size, 1, 'Settings should persist locally, outside exported project JSON.');

const workspace = api.openWorkspace();
assert.equal(workspace.method, 'browser-protocol');
assert.equal(launched.length, 1);
assert.equal(launched[0].href, 'vscode://file/C:/Users/Test%20Project/Game/');
assert.equal(launched[0].target, '_blank');

const file = api.openRelativeFile();
assert.equal(file.method, 'browser-protocol');
assert.equal(launched[1].href, 'vscode://file/C:/Users/Test%20Project/Game/scripts/player%20file.js');
assert.throws(() => api.saveSettings({ workspacePath: 'C:\\Game', relativeFile: '../unsafe.js' }), /不能離開/);
assert.equal(api.buildUri('/home/test/My Project', true), 'vscode://file//home/test/My%20Project/');
console.log('PASS: External editor settings persistence, absolute/relative path validation, URI escaping, workspace and file launch.');
