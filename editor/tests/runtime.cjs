const fs = require('fs');
const vm = require('vm');
const ctx = {
  console, Math, Date, Map, Set, Object, String, Number, Array, RegExp, Error, JSON, Function, PlumeContactEvents: require('../js/contact-event-system.js'), document: { getElementById: () => null },
  setTimeout, clearTimeout,
  gameObjects: [], keys: {}, log: () => {},
  findObject: id => ctx.gameObjects.find(o => String(o.id) === String(id)) || null,
  getChildren: id => ctx.gameObjects.filter(o => String(o.parentId) === String(id)),
  rebuildObjectIndex() {},
};
ctx.window = ctx;
vm.createContext(ctx);
for (const name of ['priority-system.js', 'command-system.js', 'low-level-code.js', 'room-system.js', 'component-system.js']) vm.runInContext(fs.readFileSync(__dirname + '/../js/' + name, 'utf8'), ctx, { filename: name });
const parent = { id:'root', name:'方塊', nodeType:'rect', x:10, y:20, width:40, height:40, color:'#123456', parentId:null, roomId:'room-1' };
const comp = { id:'wasd1', name:'移動組件', nodeType:'wasd', parentId:'root', roomId:'room-1', commandText:':/move @方塊 {W=y+5}' };
ctx.gameObjects.push(parent, comp);
ctx.keys.W = true;
ctx.PlumeCommands.tick(1/60);
if (parent.y !== 25) throw new Error(`指令執行失敗，預期 y=25，實際 ${parent.y}`);

ctx.PlumeContactEvents.reset();
ctx.PlumeContactEvents.beginStep();
ctx.PlumeContactEvents.beginContacts('runtime');
ctx.PlumeContactEvents.record({ aId:'player-contact', bId:'wall-contact', aName:'Player', bName:'Wall', source:'physics' });
ctx.PlumeContactEvents.endContacts();
ctx.PlumeContactEvents.beginStep();
if (!ctx.PlumeCommands.evaluateTrigger('ContactEnter(@Player,@Wall)')) throw new Error('指令系統無法讀取通用碰撞進入事件');
if (ctx.PlumeCommands.evaluateTrigger('ContactExit(@Player,@Wall)')) throw new Error('指令系統誤判不存在的碰撞離開事件');
ctx.PlumeContactEvents.reset();

// 無 @ 目標時，預設指向指令掛載組件，再由 /move 映射到宿主節點。
comp.commandText = ':/move {W1=y+3}';
parent.y = 20; ctx.keys.W = false; ctx.PlumeCommands.reset(); ctx.keys.W = true;
ctx.PlumeCommands.tick(1/60);
if (parent.y !== 23) throw new Error(`預設組件目標失敗，預期 y=23，實際 ${parent.y}`);
comp.commandText = '';

// 跨實體屬性取值。
const player = { id:'player', name:'Player', nodeType:'rect', x:123, y:234, width:30, height:30, parentId:null, roomId:'room-1' };
ctx.gameObjects.push(player);
ctx.PlumeCommands.executeAction('move', '(x,y)=(@Player.x,@Player.y)', parent, comp);
if (parent.x !== 123 || parent.y !== 234) throw new Error('跨實體座標取值失敗');
const parsedMode = ctx.PlumeCommands.parseModeAction('[(Gravity Inversion{W=y+5}{A=x+5})@移動組件]');
if (!parsedMode || parsedMode.name !== 'Gravity Inversion' || parsedMode.params.W !== 'y+5' || parsedMode.target.name !== '移動組件') throw new Error('模式語法解析失敗');
const status = { id:'status1', name:'狀態', nodeType:'status_effect', effect:'poison', active:true, parentId:'root' };
ctx.gameObjects.push(status);
if (!ctx.PlumeCommands.evaluateTrigger('@狀態=poison')) throw new Error('狀態值比較條件失敗');
ctx.keys.MouseLeft = true;
if (!ctx.PlumeCommands.evaluateTrigger('滑鼠左鍵')) throw new Error('滑鼠按鍵別名測試無法執行');

ctx.PlumeCommands.executeAction('button', '*生成物*', parent, comp);
if (!ctx.gameObjects.some(o => o.__runtimeGenerated && o.name === '生成物')) throw new Error('生成物未寫入 gameObjects');
ctx.PlumeCommands.executeAction('button', '-*生成物*', parent, comp);
if (ctx.gameObjects.some(o => o.__runtimeGenerated && o.name === '生成物')) throw new Error('FIFO 清除未從 gameObjects 移除生成物');
const template = { id:'template', name:'模板A', nodeType:'rect', x:5, y:6, width:70, height:80, color:'#ff0000', parentId:null, roomId:'room-1' };
ctx.gameObjects.push(template);
ctx.PlumeCommands.executeAction('button', '*生成副本*= @模板A'.replace(' ', ''), parent, comp);
const cloned = ctx.gameObjects.find(o => o.__runtimeGenerated && o.name === '生成副本');
if (!cloned || cloned.color !== '#ff0000' || cloned.width !== 70) throw new Error('場景節點模板複製失敗');
ctx.PlumeCommands.executeAction('button', '*再複製*=#生成副本', parent, comp);
if (!ctx.gameObjects.some(o => o.__runtimeGenerated && o.name === '再複製' && o.color === '#ff0000')) throw new Error('隱形左欄生成物模板複製失敗');
ctx.gameObjects = ctx.gameObjects.filter(o => !o.__runtimeGenerated);
ctx.PlumeCommands.executeAction('button', '*複製自場景*=@模板A', parent, comp);
if (!ctx.gameObjects.some(o => o.__runtimeGenerated && o.name === '複製自場景')) throw new Error('場景模板引用失敗');
ctx.gameObjects = ctx.gameObjects.filter(o => !o.__runtimeGenerated);
ctx.keys.W = true;
parent.y = 20;
ctx.PlumeLowCode.load(`;:/move @方塊\n<\n  {W=y+5}\n>`);
ctx.PlumeLowCode.tick();
if (parent.y !== 25) throw new Error(`底層代碼執行失敗，預期 y=25，實際 ${parent.y}`);

// 驗證巢狀底層代碼：外層 W 強制整棵子樹；內層 A 也可獨立觸發；W+A 不重複執行內層。
const nestedCode = `;:/move @方塊 {W=<>}\n<\n  x+5\n  ;:/resize @方塊 {A=<>}\n  <\n    a+10\n  >\n>`;
ctx.PlumeLowCode.load(nestedCode);
parent.x = 0; parent.width = 40; ctx.keys.W = true; ctx.keys.A = false;
ctx.PlumeLowCode.tick();
if (parent.x !== 5 || parent.width !== 50) throw new Error('外層 W 未強制執行整個巢狀子樹');
ctx.PlumeLowCode.reset(); ctx.PlumeLowCode.load(nestedCode);
parent.x = 0; parent.width = 40; ctx.keys.W = false; ctx.keys.A = true;
ctx.PlumeLowCode.tick();
if (parent.x !== 0 || parent.width !== 50) throw new Error('內層 A 未能獨立觸發');
ctx.PlumeLowCode.reset(); ctx.PlumeLowCode.load(nestedCode);
parent.x = 0; parent.width = 40; ctx.keys.W = true; ctx.keys.A = true;
ctx.PlumeLowCode.tick();
if (parent.x !== 5 || parent.width !== 50) throw new Error('W+A 觸發時內層內容重複執行');

// 外層強制觸發時仍需記錄內層 W1/A1 的真實鍵位，避免外層結束後誤觸發。
const nestedDiscrete = `;:/move @方塊 {W=<>}\n<\n  ;:/resize @方塊 {A1=<>}\n  <\n    a+10\n  >\n>`;
ctx.PlumeLowCode.reset(); ctx.PlumeLowCode.load(nestedDiscrete);
parent.width = 40; ctx.keys.W = true; ctx.keys.A = true; ctx.PlumeLowCode.tick();
if (parent.width !== 50) throw new Error('外層觸發時未執行內層離散按鍵內容');
ctx.keys.W = false; parent.width = 50; ctx.PlumeLowCode.tick();
if (parent.width !== 50) throw new Error('外層結束後仍按住的內層離散鍵被錯誤重複觸發');

// 編譯錯誤行應跳過，不阻止同一區塊的有效行執行。
ctx.PlumeLowCode.reset();
const invalidLine = ctx.PlumeLowCode.compile(`;:/move @方塊 {W=<>}\n<\n  this is not valid\n  x+7\n>`);
if (!invalidLine.errors.length) throw new Error('錯誤內容行未產生診斷');
ctx.PlumeLowCode.load(`;:/move @方塊 {W=<>}\n<\n  this is not valid\n  x+7\n>`);
parent.x = 0; ctx.keys.W = true; ctx.PlumeLowCode.tick();
if (parent.x !== 7) throw new Error('錯誤內容行未被跳過，或後續有效行未執行');

// 有效語法若在執行期發生引用錯誤，只跳過該行並保留後續行。
ctx.PlumeLowCode.reset();
ctx.PlumeLowCode.load(`;:/move @方塊 {W=<>}\n<\n  x+@不存在.x\n  y+9\n>`);
parent.y = 0; ctx.keys.W = true; ctx.PlumeLowCode.tick();
if (parent.y !== 9) throw new Error('底層代碼單行執行錯誤中斷了後續行');

// /damage 使用生命組件作為預設目標，且能跨組件讀取攻擊數值。
const life = { id:'life1', name:'生命組件', nodeType:'life', parentId:'root', maxHP:100, currentHP:100 };
const attack = { id:'attack1', name:'攻擊力組件', nodeType:'damage', parentId:'root', damage:17 };
ctx.gameObjects.push(life, attack);
ctx.PlumeCommands.executeAction('damage', '@攻擊力組件', life, attack);
if (life.currentHP !== 83) throw new Error(`跨組件傷害值取用失敗，預期 HP=83，實際 ${life.currentHP}`);

// 技能充能不應在施放當下瞬間補滿。
const skill = { id:'skill1', name:'技能一', nodeType:'skill', parentId:'root', skillName:'技能一', actionName:'Skill1', bindingMode:'override', keyOverride:'Q', cooldown:1, duration:0, castTime:0, charges:1, currentCharges:1, state:'ready' };
ctx.gameObjects.push(skill); ctx.keys.Q = true; ctx.PlumeComponentSystem.tick(1/60);
if (skill.currentCharges !== 0 || skill.state !== 'cooldown') throw new Error('技能充能未在施放後扣除');
ctx.keys.Q = false; ctx.PlumeComponentSystem.tick(1.1);
if (skill.currentCharges !== 1 || skill.state !== 'ready') throw new Error('技能冷卻後未補充充能');

let dirtyCount = 0; ctx.markProjectDirty = () => dirtyCount++;
ctx.RoomSystem.load([{id:'room-1', name:'主房間'}, {id:'room-2', name:'第二房間', offsetX:600}], 'room-1');
ctx.RoomSystem.switchRoom('room-2');
ctx.RoomSystem.setObjectGlobal(parent, true);
if (dirtyCount < 2 || !parent.isGlobal) throw new Error('房間設定沒有觸發專案儲存');
console.log('PASS: 指令移動、預設目標、跨實體取值、模式解析、生成/清除/模板、技能充能、房間儲存、巢狀底層代碼、錯誤行跳過與巢狀離散觸發狀態。');
