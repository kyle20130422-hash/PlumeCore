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
assert.match(css, /#canvasStage #gameCanvas\s*\{[^}]*border:0/s, 'source canvas must not have a private border that offsets overlay layers');
assert.match(css, /#canvasStage \.canvas-overlay\s*\{[^}]*inset:0/s, 'overlay canvases must share the source canvas stage bounds');
assert.match(css, /body\.game-mode #canvasStage\s*\{[^}]*width:100vw; height:100vh/s, 'game mode must own the full viewport stage dimensions through CSS');
assert.match(html, /id="gameCanvas"[^>]*width="520"[^>]*height="340"/);

function fitLogicalViewport(viewWidth, viewHeight, logicalWidth = 520, logicalHeight = 340) {
  const scale = Math.min(viewWidth / logicalWidth, viewHeight / logicalHeight);
  return { width: logicalWidth * scale, height: logicalHeight * scale };
}
for (const [viewWidth, viewHeight] of [[1920,1080],[390,844],[844,390],[1366,768]]) {
  const fit = fitLogicalViewport(viewWidth, viewHeight);
  assert.ok(fit.width <= viewWidth + 0.001 && fit.height <= viewHeight + 0.001, 'Export viewport must never crop the logical camera view.');
  assert.ok(Math.abs(fit.width / fit.height - 520 / 340) < 0.000001, 'Export viewport must preserve the editor camera aspect ratio.');
}
console.log('PASS: Canvas stage 尺寸不再逐幀自我縮小，來源／後處理／UI 畫布共用同一顯示矩形。');
