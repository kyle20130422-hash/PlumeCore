const fs = require('fs');
const vm = require('vm');

const offscreens = [];
function createFakeCanvas() {
  const calls = [];
  const gradient = { stops: [], addColorStop(at, color) { this.stops.push([at, color]); } };
  const ctx = {
    calls,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    setTransform(...args) { calls.push(['setTransform', ...args]); },
    clearRect(...args) { calls.push(['clearRect', ...args]); },
    fillRect(...args) { calls.push(['fillRect', ...args]); },
    createRadialGradient(...args) { calls.push(['createRadialGradient', ...args]); return gradient; },
    save() { calls.push(['save']); },
    restore() { calls.push(['restore']); },
    drawImage(...args) { calls.push(['drawImage', ...args]); },
    beginPath() { calls.push(['beginPath']); },
    moveTo(...args) { calls.push(['moveTo', ...args]); },
    lineTo(...args) { calls.push(['lineTo', ...args]); },
    closePath() { calls.push(['closePath']); },
    fill() { calls.push(['fill', { globalAlpha: this.globalAlpha, globalCompositeOperation: this.globalCompositeOperation }]); }
  };
  const canvas = { width: 0, height: 0, getContext: () => ctx, context: ctx, calls, gradient };
  offscreens.push(canvas);
  return canvas;
}

const document = { createElement(tag) { if (tag !== 'canvas') throw new Error('Expected canvas'); return createFakeCanvas(); } };
const context = { window: {}, document, Math, Number, Object, String, Array };
vm.createContext(context);
vm.runInContext(fs.readFileSync(__dirname + '/../js/lighting-system.js', 'utf8'), context, { filename: 'lighting-system.js' });
const Lighting = context.window.PlumeLighting;

const defaultMat = Lighting.defaultMaterial();
if (defaultMat.opacity !== 1 || defaultMat.emission !== 0 || defaultMat.blendMode !== 'normal' || defaultMat.castsShadow !== true) throw new Error('材質預設值錯誤');
const material = Lighting.normalizeMaterial({ opacity: 0.5, emission: -1, emissionColor: '#12abef', blendMode: 'screen', castsShadow: true });
if (material.opacity !== 0.5 || material.emission !== 0 || material.emissionColor !== '#12abef' || material.blendMode !== 'screen' || !material.castsShadow) throw new Error('半透明材質正規化錯誤');
const invalid = Lighting.normalizeMaterial({ opacity: 2, blendMode: 'not-a-mode', emissionColor: 'red', castsShadow: false });
if (invalid.opacity !== 1 || invalid.blendMode !== 'normal' || invalid.emissionColor !== '#ffffff' || invalid.castsShadow !== false) throw new Error('材質無效欄位回退錯誤');

const materialContext = { globalAlpha: 0.8, globalCompositeOperation: 'source-over', shadowColor: 'transparent', shadowBlur: 0 };
const applied = Lighting.applyMaterial(materialContext, { material: { opacity: 0.5, emission: 0.75, emissionColor: '#abcdef', blendMode: 'add' } });
if (materialContext.globalAlpha !== 0.4 || materialContext.globalCompositeOperation !== 'lighter' || materialContext.shadowColor !== '#abcdef' || materialContext.shadowBlur !== 18 || applied.blendMode !== 'add') throw new Error('材質未正確套用到 Canvas 狀態');

const defaultSettings = Lighting.defaultSettings();
if (defaultSettings.enabled !== false || defaultSettings.shadowsEnabled !== true) throw new Error('光照預設設定錯誤');
const settings = Lighting.normalizeSettings({ enabled: true, ambientIntensity: 5, ambientColor: '#102030', shadowsEnabled: true });
if (!settings.enabled || settings.ambientIntensity !== 1 || settings.ambientColor !== '#102030' || !settings.shadowsEnabled) throw new Error('光照場景設定正規化錯誤');
const noShadows = Lighting.normalizeSettings({ enabled: true, shadowsEnabled: false });
if (noShadows.shadowsEnabled) throw new Error('全域陰影開關無法關閉');
const light = Lighting.normalizePointLight({ lightRadius: 0, lightIntensity: 3, lightEnabled: false });
if (light.lightRadius !== 16 || light.lightIntensity !== 1.5 || light.lightEnabled !== false) throw new Error('點光源參數正規化錯誤');

const targetCanvas = { width: 320, height: 180 };
const targetCalls = [];
const targetStateStack = [];
const targetContext = {
  globalAlpha: 1,
  globalCompositeOperation: 'source-over',
  save() { targetStateStack.push({ globalAlpha: this.globalAlpha, globalCompositeOperation: this.globalCompositeOperation }); targetCalls.push(['save']); },
  restore() { const state = targetStateStack.pop(); if (state) Object.assign(this, state); targetCalls.push(['restore']); },
  setTransform(...args) { targetCalls.push(['setTransform', ...args]); },
  drawImage(...args) { targetCalls.push(['drawImage', ...args]); }
};
const lightObjects = [
  { nodeType: 'light_point', visible: true, lightEnabled: true, x: 50, y: 60, lightRadius: 140, lightIntensity: 0.8, lightColor: '#fff0c2' },
  { nodeType: 'rect', visible: true, x: 100, y: 55, width: 28, height: 28, material: { opacity: 0.5, castsShadow: true } },
  { nodeType: 'rect', visible: true, x: 180, y: 55, width: 28, height: 28, material: { opacity: 1, castsShadow: false } },
  { nodeType: 'light_point', visible: false, lightEnabled: true, x: 0, y: 0, lightRadius: 50, lightIntensity: 1, lightColor: '#ffffff' },
  { nodeType: 'particle', visible: true, x: 0, y: 0 }
];
const rendered = Lighting.renderLightPass(targetContext, targetCanvas, lightObjects, obj => ({ x: obj.x, y: obj.y }), 0, 0, 1, settings);
if (!rendered) throw new Error('光照合成 pass 沒有執行');
if (offscreens.length !== 2) throw new Error('沒有建立累積光照與單光源遮罩畫布');
const singleLightCalls = offscreens[1].calls;
if (!singleLightCalls.some(call => call[0] === 'createRadialGradient')) throw new Error('點光源沒有建立徑向漸層');
if (!singleLightCalls.some(call => call[0] === 'fill' && call[1].globalCompositeOperation === 'destination-out')) throw new Error('遮擋物沒有從光源遮罩中扣除陰影');
if (!singleLightCalls.some(call => call[0] === 'fill' && call[1].globalCompositeOperation === 'destination-out' && call[1].globalAlpha === 0.5)) throw new Error('半透明遮擋物沒有按透明度衰減陰影');
if (!targetCalls.some(call => call[0] === 'drawImage')) throw new Error('光照圖沒有合成到主畫面');
if (targetContext.globalCompositeOperation !== 'source-over') throw new Error('主畫面混合狀態未由 save/restore 還原');

console.log('PASS: 材質正規化、半透明、自發光、混合模式、環境光、點光源、陰影遮擋與半透明陰影衰減。');
