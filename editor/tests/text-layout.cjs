const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const calls = [];
const styles = [];
const window = { RoomSystem: { visible: () => true }, markProjectDirty() {}, __plumeIsPlaying: () => true };
const ctx = new Proxy({ globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left', textBaseline: 'middle', font: '' }, {
  get(target, key) { if (key in target) return target[key]; if (key === 'measureText') return value => ({ width: Array.from(String(value)).length * 8 }); return (...args) => { calls.push([String(key), ...args]); }; },
  set(target, key, value) { target[key] = value; if (key === 'fillStyle') styles.push(value); return true; }
});
const context = { window, document: undefined, Math, Number, Object, String, Array, Set, Date, CustomEvent: function () {} };
vm.createContext(context);
vm.runInContext(fs.readFileSync(__dirname + '/../js/ui-system.js', 'utf8'), context, { filename: 'ui-system.js' });
const UI = window.PlumeUISystem;
const root = { id: 'canvas', nodeType: 'ui_canvas', visible: true, designWidth: 200, designHeight: 120, width: 200, height: 120 };
const label = { id: 'label', nodeType: 'ui_text', parentId: 'canvas', name: '多行文字', x: 0, y: 0, width: 16, height: 60, text: '甲乙丙丁\\n戊己', fontSize: 10, color: '#ff00ff', wrapText: true, visible: true };
const canvas = { width: 200, height: 120, getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 120 }) };
UI.render(ctx, canvas, [root, label], { editMode: false });
const painted = calls.filter(call => call[0] === 'fillText').map(call => call[1]);
assert.deepEqual(painted, ['甲乙', '丙丁', '戊己'], 'UI Text should preserve explicit newlines and wrap long CJK text by width');
assert.ok(styles.includes('#ff00ff'), 'UI Text should render with its selected text colour');
const fields = UI.getEditorFields('ui_text');
assert.equal(fields.find(field => field[0] === 'text')?.[2], 'textarea', 'UI Text content must use a multiline editor');
assert.ok(fields.some(field => field[0] === 'color' && field[2] === 'color'), 'UI Text must expose a colour picker');
assert.ok(fields.some(field => field[0] === 'wrapText' && field[2] === 'checkbox'), 'UI Text must expose automatic wrapping');
const core = fs.readFileSync(__dirname + '/../js/core.js', 'utf8');
const html = fs.readFileSync(__dirname + '/../index.html', 'utf8');
assert.ok(core.includes('function wrapCanvasText(ctx, value, maxWidth, enabled = true)'), 'scene text renderer must have a wrapping layout helper');
assert.ok(core.includes('obj.textWrap = raw.textWrap !== false'), 'scene text wrapping must load from saved project JSON');
assert.ok(core.includes("wrapCanvasText(ctx, obj.text || '', obj.width, obj.textWrap !== false)"), 'scene text renderer must wrap using the text box width');
assert.ok(html.includes('<textarea id="propSTText"'), 'scene text Inspector must allow manual line breaks');
assert.ok(html.includes('id="propSTTextWrap"') && html.includes('id="propSTW"') && html.includes('id="propSTH"'), 'scene text Inspector must expose wrapping and text-box dimensions');
assert.ok(core.includes("document.getElementById('propSTColor').value"), 'scene text must retain a colour setting');
console.log('PASS: 場景文字與 UI 文字支援多行輸入、寬度自動折行及文字顏色。');
