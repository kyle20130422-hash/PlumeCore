const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const window = {};
const context = { window, Math, Number, Object, String, Array, Set };
vm.createContext(context);
vm.runInContext(fs.readFileSync(__dirname + '/../js/post-process-system.js', 'utf8'), context, { filename: 'post-process-system.js' });
const Post = window.PlumePostProcess;
const crt = Post.preset('crt');
assert.equal(crt.format, 'PlumeCore.ScreenEffects');
assert.ok(crt.settings.effects.some(effect => effect.type === 'scanlines'));
assert.ok(crt.settings.effects.some(effect => effect.type === 'line_gaps'));
const imported = Post.validateImport(Post.exportPreset(crt.settings));
assert.equal(imported.effects.length, crt.settings.effects.length);
assert.throws(() => Post.validateImport({ format: 'wrong', version: 1, settings: { effects: [] } }), /格式不符/);
assert.throws(() => Post.validateImport({ format: 'PlumeCore.ScreenEffects', version: 1, settings: { effects: [{ type: 'javascript' }] } }), /不支援/);

const drawCalls = [];
const gradient = { addColorStop() {} };
const ctx = {
  clearRect(...args) { drawCalls.push(['clearRect', ...args]); },
  fillRect(...args) { drawCalls.push(['fillRect', ...args]); },
  drawImage(...args) { drawCalls.push(['drawImage', ...args]); },
  createRadialGradient() { return gradient; },
  createLinearGradient() { return gradient; },
  save() {}, restore() {}, setTransform() {},
  set globalAlpha(value) { this._globalAlpha=value; }, get globalAlpha(){return this._globalAlpha;},
  set globalCompositeOperation(value) { this._gco=value; }, get globalCompositeOperation(){return this._gco;},
  set fillStyle(value) { this._fillStyle = value; }, get fillStyle() { return this._fillStyle; }
};
const gameCanvas = { width: 520, height: 340, style: { filter: '', opacity:'1', pointerEvents:'auto' } };
const effectOverlay = { width: 520, height: 340, style: { filter:'', opacity:'0' }, dataset:{} };
const uiCanvas = { width: 520, height: 340, style: { filter: '', opacity:'1' } };
const result = Post.render(ctx, effectOverlay, gameCanvas, crt.settings, true);
assert.equal(result.ok,true);
assert.ok(drawCalls.some(call => call[0] === 'drawImage' && call[1] === gameCanvas), 'post-process output must contain the camera-rendered game image itself');
assert.match(effectOverlay.style.filter, /contrast\(/, 'CRT filter must affect the isolated game-frame output canvas');
assert.equal(gameCanvas.style.filter, '', 'source canvas must not receive CSS effects');
assert.equal(gameCanvas.style.opacity, '0', 'raw game canvas should be hidden after being copied to the output frame');
assert.equal(uiCanvas.style.filter, '', 'UI canvas must remain independent from post-processing');
assert.equal(uiCanvas.style.opacity, '1', 'UI canvas must remain visible');
assert.ok(drawCalls.some(call => call[0] === 'fillRect'), 'scanlines/noise overlay must draw inside the game frame');
Post.render(ctx, effectOverlay, gameCanvas, {enabled:false,effects:[]}, false);
assert.equal(effectOverlay.style.filter, '', 'inactive frame must clear old filters');
assert.ok(drawCalls.filter(call => call[0] === 'drawImage').length >= 2, 'raw game frame must remain visible when effects are disabled');

const html = fs.readFileSync('index.html', 'utf8');
const core = fs.readFileSync('js/core.js', 'utf8');
const authoring = fs.readFileSync('js/authoring-system.js','utf8');
assert.ok(html.indexOf('id="postProcessCanvas"') < html.indexOf('id="uiCanvas"'), 'UI canvas must be layered above the post-process canvas');
assert.ok(html.includes('class="post-process-source"'), 'raw camera canvas must be marked as the postprocess input');
assert.ok(html.includes('id="openUieditorBtn"') && html.includes('openUIEditorForSelection()'), 'UI editor must have an always-visible toolbar entry');
for (const type of ['ui_canvas','ui_panel','ui_scroll_view','ui_text','ui_button','ui_timer','ui_health_bar','ui_random_number','ui_progress_bar','ui_checkbox','ui_slider']) {
  assert.ok(authoring.includes(`type:'${type}'`), `Add Component must offer ${type}`);
}
assert.ok(core.includes('cameraSettings: { editorZoom: editorCameraZoom, gameZoom: gameCameraZoom }'), 'camera zoom must be serialized');
assert.ok(html.includes('id="screenEffectImportInput"'), 'custom effect import control must exist');
assert.match(html, /<option value="none"[^>]*>無特效（原始遊戲畫面）<\/option>/, 'effect preset list must provide a no-effects option');
assert.ok(html.includes('onclick="clearScreenEffects()">無特效</button>'), 'effect controls must provide a dedicated no-effects button');
assert.ok(core.includes("if (key === 'none') { clearScreenEffects();"), 'selecting no effects must clear and disable post-processing');
assert.ok(core.includes('原始遊戲畫面：沒有套用任何特效'), 'empty effect state must be explicit in the effects list');
assert.ok(html.includes('id="lightingPanel" class="viewport-popover"'), 'lighting panel must use shared popover layout');
const css = fs.readFileSync('css/editor.css','utf8');
assert.match(css, /#canvasStage\s*\{[^}]*overflow:hidden/s, 'effect pixels must be clipped to the game viewport frame');
console.log('PASS: 畫面特效實際合成至遊戲畫面、UI 保持最上層、UI 新增入口與所有 UI 元件選項存在。');
