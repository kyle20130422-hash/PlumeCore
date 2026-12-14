const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(__dirname + '/../js/component-system.js', 'utf8');
new vm.Script(source, { filename: 'component-system.js' });
const context = {
  document: { getElementById: () => null, createElement: () => ({}) },
  console, Math, Date, Map, Set, Object, String, Number, Array, RegExp, Error, JSON
};
context.window = context;
vm.createContext(context);
vm.runInContext(source, context, { filename: 'component-system.js' });
const legacyAudio = context.PlumeComponentSystem.createDefaults('audio');
assert.equal(legacyAudio.volume, 1);
assert.equal(legacyAudio.loop, false);
assert.equal(legacyAudio.autoplay, false);
assert.equal(legacyAudio.srcData, '');
assert.equal(legacyAudio.assetId, '');
assert.equal(source.includes('audio-upload-panel'), false, 'The obsolete standalone audio component uploader must not remain the primary workflow.');
assert.equal(context.PlumeComponentRegistry.audio.label, '舊版音效組件（相容）');
console.log('PASS: Legacy audio component data remains load-compatible without presenting the obsolete uploader.');
