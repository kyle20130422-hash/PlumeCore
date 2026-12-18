const fs = require('fs');
const path = require('path');
const vm = require('vm');
const Geometry = require('../js/shape-geometry.js');

// 幾何資料：預設矩形、曲線取樣、外觀圖形凸包及 SAT 碰撞測試。
const rect = Geometry.defaultRect();
if (rect.points.length !== 4 || rect.edges.length !== 4) throw new Error('預設碰撞輪廓不是四角矩形。');
const curved = Geometry.normalizeShape({
  points: [{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}],
  edges: [{type:'curve',cx:0.5,cy:-0.2},{type:'line'},{type:'line'},{type:'line'}]
});
const sampled = Geometry.sampleShape(curved, 100, 80, 12);
if (sampled.length <= 4) throw new Error('弧線取樣沒有產生中間點。');
const visualHull = Geometry.shapeFromPrimitives([
  {type:'rect',x:10,y:10,width:30,height:20},
  {type:'circle',x:35,y:15,width:20,height:20},
  {type:'triangle',x:60,y:10,width:25,height:25}
], 100, 60);
if (visualHull.points.length < 3 || visualHull.points.some(p => p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1)) {
  throw new Error('外觀圖形沒有生成有效的標準化碰撞輪廓。');
}
const overlap = Geometry.sat(
  [{x:0,y:0},{x:10,y:0},{x:10,y:10},{x:0,y:10}],
  [{x:8,y:2},{x:18,y:2},{x:18,y:12},{x:8,y:12}]
);
const separated = Geometry.sat(
  [{x:0,y:0},{x:10,y:0},{x:10,y:10},{x:0,y:10}],
  [{x:11,y:0},{x:21,y:0},{x:21,y:10},{x:11,y:10}]
);
if (!overlap || !(overlap.depth > 0) || separated !== null) throw new Error('SAT 碰撞測試結果不正確。');

// Key Component：確認它會在一般節點輸入處理前取得同一父節點的按鍵所有權。
let pressed = true;
let triggeredScript = false;
let dirtyCalls = 0;
const hero = {id:'hero',nodeType:'rect',name:'測試角色',visible:true};
const keyComponent = {id:'key-1',parentId:'hero',nodeType:'key_trigger',key:'K',action:'run_script',eventName:'KeyTriggered',enabled:true};
const sandbox = {
  window: {
    PlumeInput: { isKeyPressed: key => pressed && String(key).toUpperCase() === 'K' },
    __plumeTriggerNodeScript: id => { if (id === 'hero') triggeredScript = true; return true; },
    markProjectDirty: () => { dirtyCalls++; }
  },
  document: { getElementById: () => null },
  gameObjects: [hero,keyComponent],
  findObject: id => [hero,keyComponent].find(o => String(o.id) === String(id)) || null,
  getChildren: id => [hero,keyComponent].filter(o => String(o.parentId) === String(id)),
  createNewObject: () => null,
  refreshHierarchy: () => {},
  renderScene: () => {},
  markProjectDirty: () => { dirtyCalls++; },
  log: () => {}
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname,'..','js','component-system.js'),'utf8'),sandbox);
sandbox.window.PlumeComponentSystem.prepareKeyClaims();
if (!sandbox.window.PlumeComponentSystem.isKeyClaimed('hero','K')) throw new Error('Key Component 沒有先取得父節點按鍵所有權。');
sandbox.window.PlumeComponentSystem.tick(1/60);
if (!triggeredScript) throw new Error('Key Component 沒有在按鍵剛按下時觸發父節點程式。');
pressed = false;
sandbox.window.PlumeComponentSystem.prepareKeyClaims();
if (sandbox.window.PlumeComponentSystem.isKeyClaimed('hero','K')) throw new Error('放開按鍵後仍保留按鍵所有權。');

// 心心血量要在一般組件新增與舊專案讀取時有穩定預設，既有 bar 專案仍維持原貌。
const healthDefaults = sandbox.window.PlumeComponentSystem.createDefaults('ui_health_bar');
if (healthDefaults.displayMode !== 'bar' || healthDefaults.heartCount !== 10 || healthDefaults.heartFullImage !== '' || healthDefaults.heartEmptyImage !== '') throw new Error('UI Health defaults must preserve legacy bar mode and initialize configurable heart assets.');
const importedHeartHealth = sandbox.window.PlumeComponentSystem.createDefaults('ui_health_bar', { displayMode: 'hearts', heartCount: 7, heartFullImage: 'data:image/png;base64,full', heartEmptyImage: 'data:image/png;base64,empty' });
if (importedHeartHealth.displayMode !== 'hearts' || importedHeartHealth.heartCount !== 7 || !importedHeartHealth.heartFullImage || !importedHeartHealth.heartEmptyImage) throw new Error('Imported heart health settings and image data must survive component normalization.');

// 檢查三套執行路徑都已接入按鍵優先權，匯入也會重新編譯節點腳本。
const core = fs.readFileSync(path.join(__dirname,'..','js','core.js'),'utf8');
const commands = fs.readFileSync(path.join(__dirname,'..','js','command-system.js'),'utf8');
const lowLevel = fs.readFileSync(path.join(__dirname,'..','js','low-level-code.js'),'utf8');
const authoring = fs.readFileSync(path.join(__dirname,'..','js','authoring-system.js'),'utf8');
if (!core.includes('PlumeComponentSystem.prepareKeyClaims?.()') || !core.includes('window.compileScript = compileScript')) throw new Error('核心執行階段未完成 Key Component 預掃描或匯入腳本編譯連接。');
if (!commands.includes('evaluateTrigger(stripped, owner?.id)')) throw new Error('一般指令沒有依節點套用按鍵優先權。');
if (!lowLevel.includes('triggerFire(source, id, force, targetId = null)')) throw new Error('底層代碼沒有依目標節點套用按鍵優先權。');
if (!authoring.includes('PlumeCore.SingleComponent') || !authoring.includes('exportSingleComponent')) throw new Error('單組件 JSON 匯入／匯出模組遺失。');
if (!authoring.includes('global.PlumeCore3D.getComponentEntries(componentEntries(true))') || !authoring.includes("String(type).startsWith('3d_')")) throw new Error('3D 新增組件未共用 2D 組件目錄與新增流程。');
if (!authoring.includes('global.PlumeColorReplace.sampleFromElement') || !authoring.includes('appearanceType=\'video\'')) throw new Error('細部編輯圖片／影片取色與影片支援未連接。');
if (!core.includes('obj.colorReplace = PlumeColorReplace.normalize(raw.colorReplace)')) throw new Error('外觀組件顏色替換設定無法從專案 JSON 還原。');

if (!authoring.includes('detailColorReplaceControlIds') || !authoring.includes("document.addEventListener('input', handleDetailColorReplaceInput)")) throw new Error('細部編輯器顏色替換滑桿沒有直接事件綁定。');
if (!core.includes('appearanceColorReplaceControlIds') || !core.includes('window.updateAppearanceColorReplace = updateAppearanceColorReplace')) throw new Error('外觀組件顏色替換滑桿沒有專用更新事件。');

const components = fs.readFileSync(path.join(__dirname,'..','js','component-system.js'),'utf8');
if (!components.includes("wall_collider: { label: '碰撞箱'") || !components.includes("['friction', '表面摩擦力', 'number']")) throw new Error('碰撞箱組件缺少可保存的表面摩擦力欄位。');
if (!core.includes('PlumeContactPhysics.resolveContactVelocity') || !core.includes('_contactMoveIntent')) throw new Error('碰撞摩擦力尚未接入實際碰撞解算與平台移動意圖。');

console.log('PASS: 細部圖形、碰撞凸包、SAT、Key Component、顏色替換控制、碰撞箱摩擦力與組件 JSON 匯入／匯出連接。');
