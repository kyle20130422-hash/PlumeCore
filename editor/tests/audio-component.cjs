const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(__dirname + '/../js/component-system.js', 'utf8');
new vm.Script(source, { filename: 'component-system.js' });

function element(tagName) {
  const item = {
    tagName: String(tagName).toUpperCase(),
    children: [],
    dataset: {},
    style: {},
    className: '',
    textContent: '',
    value: '',
    checked: false,
    disabled: false,
    hidden: false,
    append(...items) { this.children.push(...items); },
    appendChild(child) { this.children.push(child); return child; },
    click() { this.clicked = true; this.onclick?.(); },
    replaceChildren() { this.children = []; }
  };
  Object.defineProperty(item, 'innerHTML', {
    get() { return item._innerHTML || ''; },
    set(value) { item._innerHTML = String(value); item.children = []; }
  });
  return item;
}
const group = element('div');
const title = element('strong');
const fields = element('div');
const alerts = [];
const logLines = [];
let dirtyCount = 0;
let renderCount = 0;
const played = [];
const stopped = [];
class FakeFileReader {
  readAsDataURL(file) {
    this.result = file.type
      ? 'data:' + file.type + ';base64,QUJD'
      : 'data:application/octet-stream;base64,QUJD';
    this.onload?.();
  }
}
const document = {
  getElementById(id) {
    return ({ 'props-extension-group': group, extensionComponentTitle: title, extensionComponentFields: fields })[id] || null;
  },
  createElement: element
};
const context = {
  document,
  FileReader: FakeFileReader,
  console,
  Math, Date, Map, Set, Object, String, Number, Array, RegExp, Error, JSON,
  PlumeAudio: {
    play(source, options) { played.push({ source, options }); return {}; },
    stop(key) { stopped.push(key); return true; }
  },
  PlumeUISystem: null,
  markProjectDirty() { dirtyCount++; },
  renderScene() { renderCount++; },
  alert(message) { alerts.push(String(message)); },
  log(message) { logLines.push(String(message)); }
};
context.window = context;
vm.createContext(context);
vm.runInContext(source, context, { filename: 'component-system.js' });

const defaults = context.PlumeComponentSystem.createDefaults('audio');
assert.equal(defaults.srcData, '');
assert.equal(defaults.srcName, '');
assert.equal(defaults.assetId, '');

const component = {
  id: 'audio-1', parentId: 'player-1', nodeType: 'audio', name: '腳步音效',
  volume: 0.65, loop: false, autoplay: false, srcData: '', srcName: '', assetId: ''
};
context.PlumeComponentSystem.renderInspector(component);
assert.equal(title.textContent, '音效組件設定');
const fieldKeys = fields.children.filter(item => item.tagName === 'DIV' && item.children.length >= 2)
  .flatMap(row => row.children.filter(child => child.dataset?.componentField).map(child => child.dataset.componentField));
assert.deepEqual(fieldKeys, ['volume', 'loop', 'autoplay'], 'The inspector should keep standard parameters but not expose raw Asset ID text.');

const panel = fields.children.find(item => item.className === 'prop-row audio-upload-panel');
assert.ok(panel, 'Audio component inspector must have its own upload panel.');
const [heading, controls, status, fileInput] = panel.children;
assert.equal(heading.textContent, '音效檔案');
assert.equal(fileInput.type, 'file');
assert.ok(fileInput.accept.includes('audio/*'));
const [uploadButton, previewButton, stopButton, clearButton] = controls.children;

uploadButton.onclick();
assert.equal(fileInput.clicked, true, 'Upload button must open the audio file picker.');
const file = { name: 'footstep.mp3', type: 'audio/mpeg', size: 4 };
fileInput.onchange({ target: { files: [file], value: 'selected' } });
assert.equal(component.srcName, 'footstep.mp3');
assert.equal(component.srcData, 'data:audio/mpeg;base64,QUJD');
assert.equal(component.assetId, '', 'Direct upload should clear an older asset-library reference.');
assert.equal(status.textContent, '已上傳：footstep.mp3');
assert.equal(dirtyCount, 1, 'Uploading must mark the project dirty.');
assert.equal(renderCount, 1, 'Uploading must refresh the preview.');
assert.ok(logLines.some(line => line.includes('footstep.mp3')));
const serializedAudio = JSON.parse(JSON.stringify(component));
assert.equal(serializedAudio.srcData, component.srcData, 'Uploaded audio must remain in serializable project component data.');
assert.equal(serializedAudio.srcName, 'footstep.mp3');

previewButton.onclick();
assert.equal(played.length, 1);
assert.equal(played[0].source, component.srcData);
assert.equal(played[0].options.volume, 0.65);
stopButton.onclick();
assert.ok(stopped.includes('plume-audio-inspector-audio-1'));

clearButton.onclick();
assert.equal(component.srcData, '');
assert.equal(component.srcName, '');
assert.equal(component.assetId, '');
assert.equal(status.textContent.startsWith('尚未上傳音效'), true);
assert.equal(dirtyCount, 2);
assert.equal(renderCount, 2);

fileInput.onchange({ target: { files: [{ name: 'ambient.ogg', type: '', size: 4 }], value: '' } });
assert.equal(component.srcName, 'ambient.ogg');
assert.equal(component.srcData, 'data:audio/ogg;base64,QUJD', 'Unknown binary MIME should be inferred from a supported audio extension.');
assert.equal(dirtyCount, 3);
assert.equal(renderCount, 3);

fileInput.onchange({ target: { files: [{ name: 'movie.mp4', type: 'video/mp4', size: 4 }], value: '' } });
assert.ok(alerts.some(message => message.includes('音訊檔案')));
fileInput.onchange({ target: { files: [{ name: 'huge.wav', type: 'audio/wav', size: 20 * 1024 * 1024 + 1 }], value: '' } });
assert.ok(alerts.some(message => message.includes('20 MB')));

console.log('PASS: Audio component upload, file validation, persistent source fields, preview, stop and clear controls.');
