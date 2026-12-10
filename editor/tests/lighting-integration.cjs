const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const core = fs.readFileSync(path.join(root, 'js/core.js'), 'utf8');
const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const authoring = fs.readFileSync(path.join(root, 'js/authoring-system.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'css/editor.css'), 'utf8');
const lighting = fs.readFileSync(path.join(root, 'js/lighting-system.js'), 'utf8');
const required = [
  ['render settings serialization', 'renderSettings: PlumeLighting.normalizeSettings(renderSettings)'],
  ['legacy settings fallback', 'renderSettings = PlumeLighting.normalizeSettings(data.renderSettings)'],
  ['per-object material application', 'PlumeLighting.applyMaterial(ctx,obj)'],
  ['light pass compositing', 'PlumeLighting.renderLightPass('],
  ['material opacity update', 'function updateMaterialProps()'],
  ['light component normalization', 'PlumeLighting.normalizePointLight(raw)'],
  ['light inspector update', "obj.nodeType === 'light_point'"]
];
for (const [label, token] of required) if (!core.includes(token)) throw new Error(`核心缺少${label}`);
if (!lighting.includes('material.opacity > 0') || !lighting.includes('settings.shadowsEnabled') || !lighting.includes('destination-out')) throw new Error('半透明陰影衰減邏輯遺失。');
if (!index.includes('id="propMaterialOpacity"') || !index.includes('id="propMaterialCastsShadow"') || !index.includes('id="lightingToggle"') || !index.includes('id="lightingShadows"')) throw new Error('Inspector／Viewport 光影控制 UI 未整合。');
if (!index.includes('js/lighting-system.js') || !index.includes('js/authoring-system.js')) throw new Error('光影或組件工作流程模組引用遺失。');
if (!authoring.includes("type:'light_point'")) throw new Error('新增組件視窗未提供 2D 點光源。');
if (!html.includes('#lightingPanel.open') || !html.includes('#props-material-group')) throw new Error('光影面板 CSS 遺失。');
// The original accidental-2D prototype's advanced authoring features must remain intact.
for (const token of ['PlumeShapeGeometry', 'detailShapes', 'customShape', 'PlumeComponentSystem.prepareKeyClaims?.()']) {
  if (!core.includes(token)) throw new Error(`整合時遺失原型既有功能：${token}`);
}
if (!authoring.includes('PlumeCore.SingleComponent') || !authoring.includes('exportSingleComponent')) throw new Error('單組件 JSON 匯入／匯出工作流程遺失。');
console.log('PASS: v11 組件工作流程與材質／光照／半透明功能已整合，原型細部編輯與碰撞輪廓功能保留。');
