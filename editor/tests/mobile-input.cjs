const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const core = fs.readFileSync(__dirname + '/../js/core.js', 'utf8');
const start = core.indexOf('    const physicalKeyStates = new Set();');
const end = core.indexOf('    let cameraX', start);
if (start < 0 || end <= start) throw new Error('Could not locate PlumeInput key-state bridge in core.js.');
const bridgeSource = core.slice(start, end);
const context = { window: {}, Set, Object, String, Number };
vm.createContext(context);
vm.runInNewContext('const keys = {};\n' + bridgeSource + '\nwindow.__testKeys = keys;', context, { filename: 'plumecore-input-bridge.js' });

const input = context.window.PlumeInput;
const keys = context.window.__testKeys;
if (!input) throw new Error('PlumeInput API was not installed.');
input.setVirtualKey('Space', true, 'jump-1');
assert.equal(input.isPressed('Space'), true, 'Space alias must be held by virtual touch input.');
assert.equal(input.isPressed(' '), true, 'The physical keyboard Space character alias must stay in sync.');
input.setVirtualKey('Space', true, 'jump-2');
input.setVirtualKey('Space', false, 'jump-1');
assert.equal(input.isPressed('Space'), true, 'Releasing one pointer must not release another pointer holding the same key.');
input.setVirtualKey('Space', false, 'jump-2');
assert.equal(input.isPressed('Space'), false, 'Space must release after its final source releases.');

input.setVirtualKey('ArrowLeft', true, 'joystick');
assert.equal(input.isPressed('ArrowLeft'), true, 'Arrow key aliases must be exposed to keyboard-based gameplay.');
assert.equal(input.isPressed('arrowleft'), true, 'Arrow key lowercase aliases must be exposed to command parsing.');
assert.equal(keys.ArrowLeft, true, 'Virtual arrow keys must preserve the exact keyboard event key alias.');
input.clearVirtualSource('joystick');
assert.equal(input.isPressed('ArrowLeft'), false, 'Clearing a virtual source must release its held keys.');

input.setVirtualKey('KeyA', true, 'physical-code-alias');
assert.equal(input.isPressed('A'), true, 'KeyboardEvent code names must normalize to their corresponding gameplay key.');
input.clearVirtualInputs();
input.setVirtualKey('A', true, 'joystick-1');
assert.equal(keys.KeyA, true, 'Virtual letter keys must preserve the KeyboardEvent code alias.');
input.setVirtualKey('A', true, 'joystick-2');
input.clearVirtualInputs();
assert.equal(input.isPressed('A'), false, 'Clearing virtual inputs must release every touch key source.');
assert.equal(keys.KeyA, false, 'Clearing virtual keys must also clear their KeyboardEvent code alias.');
assert.equal(input.getPressedKeys().length, 0, 'No virtual key should remain after cleanup.');
console.log('PASS: PlumeInput virtual keys, Space aliases, arrow and physical key codes, multi-source holds and touch cleanup.');
