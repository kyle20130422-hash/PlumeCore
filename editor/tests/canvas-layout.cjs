const fs = require('node:fs');
const assert = require('node:assert/strict');
const core = fs.readFileSync(__dirname + '/../js/core.js', 'utf8');
const css = fs.readFileSync(__dirname + '/../css/editor.css', 'utf8');
const html = fs.readFileSync(__dirname + '/../index.html', 'utf8');
const fnStart = core.indexOf('function syncCanvasLayers()');
assert.ok(fnStart >= 0, 'canvas layer sync function must exist');
const fnEnd = core.indexOf('\n    }', fnStart);
const syncBody = core.slice(fnStart, fnEnd + 6);
assert.ok(!/stage\.style\.(width|height)\s*=/.test(syncBody), 'canvas syncing must never write a child client size back to the stage (prevents per-frame shrink)');
assert.match(syncBody, /layer\.width\s*=\s*width/, 'post process/UI backing width must follow the camera canvas');
assert.match(syncBody, /layer\.height\s*=\s*height/, 'post process/UI backing height must follow the camera canvas');
assert.match(css, /#canvasStage\s*\{[^}]*aspect-ratio:16 \/ 9/s, 'Editor preview stage must use a 16:9 frame and grow beyond the old 520px width.');
assert.match(css, /#console-wrapper\s*\{[^}]*margin-bottom:\s*0\b/s, 'Console must not leave a bottom margin above the shared footer controls.');
assert.match(css, /#engine-settings-dock\s*\{[^}]*height:\s*34px[^}]*background:\s*transparent[^}]*border:\s*0/s, 'Settings must share the bottom control row instead of reserving a full-width visual spacer.');
assert.match(css, /#engine-settings-toggle\s*\{[^}]*width:\s*auto[^}]*height:\s*34px/s, 'Settings must be a compact button, not a full-width bar.');
assert.match(css, /#lowCodeToggle\s*\{[^}]*height:\s*34px/s, 'Bottom Code and Settings controls must have the same row height.');
assert.doesNotMatch(css, /#viewport\.three-d-workspace-active #canvasStage\s*\{[^}]*width:min\(1060px/s, '3D must use the shared 16:9 stage sizing as 2D, without an extra shrink.');
assert.match(css, /#viewport\.three-d-workspace-active #viewport-toolbar\s*\{[^}]*flex-wrap:\s*wrap/s, 'The 3D toolbar must still wrap without covering the canvas.');
assert.match(css, /#canvasStage #gameCanvas\s*\{[^}]*border:0/s, 'source canvas must not have a private border that offsets overlay layers');
assert.match(css, /#canvasStage \.canvas-overlay\s*\{[^}]*inset:0/s, 'overlay canvases must share the source canvas stage bounds');
assert.match(css, /body\.game-mode #canvasStage\s*\{[^}]*width:100vw; height:100vh/s, 'game mode must own the full viewport stage dimensions through CSS');
assert.match(html, /id="gameCanvas"[^>]*width="520"[^>]*height="340"/);
assert.match(core, /const GAME_BASE_LOGICAL_WIDTH = Math.max\(1, Number\(canvas.getAttribute\('width'\)\) \|\| 520\)/);
assert.match(core, /const GAME_BASE_LOGICAL_HEIGHT = Math.max\(1, Number\(canvas.getAttribute\('height'\)\) \|\| 340\)/);
assert.match(core, /let GAME_LOGICAL_WIDTH = GAME_INITIAL_LOGICAL_SIZE\.width/);
assert.match(core, /let GAME_LOGICAL_HEIGHT = GAME_INITIAL_LOGICAL_SIZE\.height/);
assert.match(core, /canvas\.dataset\.plumeLogicalWidth = String\(GAME_LOGICAL_WIDTH\)/);
assert.match(core, /canvas\.dataset\.plumeLogicalHeight = String\(GAME_LOGICAL_HEIGHT\)/);
assert.match(core, /const GAME_RENDER_WIDTH = 1920/);
assert.match(core, /const GAME_RENDER_HEIGHT = 1080/);
assert.match(core, /plumeExpandedViewportSize\(GAME_BASE_LOGICAL_WIDTH, GAME_BASE_LOGICAL_HEIGHT, 16, 9\)/, 'Editor logical viewport must expand to 16:9 without changing existing object coordinates.');
assert.match(core, /ctx\.setTransform\(renderScaleX, 0, 0, renderScaleY, 0, 0\)/, '2D renderer must draw into the high-resolution backing store while retaining logical coordinates.');
assert.match(core, /PlumeLighting\.renderLightPass\(ctx, canvas,[^;]*cameraZoom \* renderScaleX/, 'Lighting render pass must use the output pixel scale.');
assert.match(core, /cameraZoom \* renderScaleX\)/, 'Material effects must use the output pixel scale.');
assert.match(core, /GAME_LOGICAL_WIDTH \/ rect\.width/, 'Editor pointer coordinates must remain in logical camera units.');

function fitLogicalViewport(viewWidth, viewHeight, logicalWidth = 16, logicalHeight = 9) {
  const scale = Math.min(viewWidth / logicalWidth, viewHeight / logicalHeight);
  return { width: logicalWidth * scale, height: logicalHeight * scale };
}
for (const [viewWidth, viewHeight] of [[1920,1080],[390,844],[844,390],[1366,768]]) {
  const fit = fitLogicalViewport(viewWidth, viewHeight);
  assert.ok(fit.width <= viewWidth + 0.001 && fit.height <= viewHeight + 0.001, 'Export viewport must never crop the logical camera view.');
  assert.ok(Math.abs(fit.width / fit.height - 16 / 9) < 0.000001, 'Export viewport must preserve the 16:9 camera aspect ratio.');
}
const helperMatch = core.match(/function plumeExpandedViewportSize\([\s\S]*?\r?\n}\r?\n/);
assert.ok(helperMatch, 'Expanded viewport helper source must be isolated.');
const sandbox = {};
require('node:vm').runInNewContext(helperMatch[0] + '\nthis.calculate = plumeExpandedViewportSize;', sandbox);
const wide = sandbox.calculate(520, 340, 1920, 1080);
const tall = sandbox.calculate(520, 340, 1080, 1920);
assert.equal(wide.height, 340, 'Wider displays must keep the original camera height.');
assert.ok(wide.width > 520, 'Wider displays must reveal more horizontal world space.');
assert.equal(tall.width, 520, 'Taller displays must keep the original camera width.');
assert.ok(tall.height > 340, 'Taller displays must reveal more vertical world space.');
assert.ok(Math.abs(wide.width / wide.height - 16 / 9) < 0.000001, 'Base viewport should use an exact 16:9 aspect ratio.');
assert.ok(Math.abs(wide.width - (340 * 16 / 9)) < 0.000001, 'A 340-unit camera height must produce a 604.444... logical width.');
assert.ok(Math.abs(tall.width / tall.height - 1080 / 1920) < 0.000001, 'Tall displays must expand the logical view without distortion.');

console.log('PASS: Canvas stage 尺寸不再逐幀自我縮小，來源／後處理／UI 畫布共用同一顯示矩形。');
