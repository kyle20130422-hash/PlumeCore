const fs = require('fs');
const vm = require('vm');
const messages = [];
const ctx = {
  console, Math, Date, Map, Set, Object, String, Number, Array, RegExp, Error, JSON,
  log: (message, type) => messages.push({ message, type }),
  gameObjects: []
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname + '/../js/priority-system.js', 'utf8'), ctx, { filename: 'priority-system.js' });

const object = { id: 'hero-1', name: '玩家', x: 0, y: 0, width: 32, height: 32, vx: 0, vy: 0 };
ctx.gameObjects.push(object);
ctx.PlumePriority.beginFrame(ctx.gameObjects);
ctx.PlumePriority.withSource('底層代碼', () => {
  object.x = 10;
  if (object.x !== 10) throw new Error('底層代碼無法讀取自己本層的暫存寫入');
});
ctx.PlumePriority.withSource('組件', () => {
  if (object.x !== 0) throw new Error('組件層讀到了低優先級暫存值');
  object.x = 20;
});
ctx.PlumePriority.withSource('JS', () => {
  if (object.x !== 0) throw new Error('JS 層讀到了低優先級暫存值');
  object.x = 30;
});
ctx.PlumePriority.withSource('指令', () => {
  if (object.x !== 0) throw new Error('指令層讀到了低優先級暫存值');
  object.x = 40;
});
ctx.PlumePriority.commitFrame();
if (object.x !== 40) throw new Error(`最高優先級未勝出，預期 40，實際 ${object.x}`);
if (ctx.PlumePriority.getConflicts().length !== 6) throw new Error('四層同時寫入時未逐項記錄優先級矛盾');
if (!messages.some(item => item.message.includes('優先級衝突'))) throw new Error('優先級矛盾沒有輸出錯誤訊息');

// 已確認的矛盾會跨幀鎖定低層，不能因高層這一幀沒有寫入就自行恢復。
ctx.PlumePriority.beginFrame(ctx.gameObjects);
ctx.PlumePriority.withSource('底層代碼', () => { object.x = 999; object.y = 15; });
ctx.PlumePriority.commitFrame();
if (object.x !== 40 || object.y !== 15) throw new Error('衝突鎖定後低優先級來源仍能覆寫');
if (ctx.PlumePriority.getConflicts().length !== 6) throw new Error('衝突鎖定沒有跨幀保留');

// 開發者修改相關來源後解除鎖定；沒有衝突的底層代碼恢復生效。
ctx.PlumePriority.clearConflicts('測試：已修改指令／程式來源');
ctx.PlumePriority.beginFrame(ctx.gameObjects);
ctx.PlumePriority.withSource('底層代碼', () => { object.y = 25; });
ctx.PlumePriority.commitFrame();
if (object.y !== 25) throw new Error('解除衝突鎖定後低優先級來源未恢復');
if (ctx.PlumePriority.getConflicts().length !== 0) throw new Error('衝突解除後仍保留為作用中的衝突');
if (!messages.some(item => item.message.includes('優先級衝突已解除'))) throw new Error('衝突解除時沒有提示');


// 每個房間獨立保留衝突狀態；低頻房間的 tick 不可把作用中房間的衝突誤判為解除。
const roomObject = { id: 'room-shared', name: '房間物件', x: 0 };
ctx.gameObjects.push(roomObject);
ctx.PlumePriority.beginFrame(ctx.gameObjects, 'room-A');
ctx.PlumePriority.withSource('底層代碼', () => { roomObject.x = 1; });
ctx.PlumePriority.withSource('指令', () => { roomObject.x = 2; });
ctx.PlumePriority.commitFrame();
ctx.PlumePriority.beginFrame(ctx.gameObjects, 'room-B');
ctx.PlumePriority.withSource('組件', () => { roomObject.x = 3; });
ctx.PlumePriority.commitFrame();
if (ctx.PlumePriority.getConflicts('room-A').length !== 1 || ctx.PlumePriority.getConflicts('room-B').length !== 0) {
  throw new Error('不同房間的優先級衝突狀態互相污染');
}

// 序列化需保留值，存檔格式不能因 accessor 包裝而改變。
const serialized = JSON.parse(JSON.stringify(object));
if (serialized.x !== 40 || serialized.y !== 25) throw new Error('優先級包裝影響 JSON 存檔');

console.log('PASS: 指令 > 組件 > JS > 底層代碼仲裁、低層忽略、高層恢復、衝突回報、房間隔離與 JSON 序列化。');
