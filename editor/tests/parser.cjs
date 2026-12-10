const fs = require('fs');
const vm = require('vm');
const context = {
  console,
  setTimeout, clearTimeout, setInterval, clearInterval,
  Math, Date, Map, Set, Object, String, Number, Array, RegExp, Error, JSON, Function,
  gameObjects: [], keys: {},
  log: (...args) => {},
  findObject: id => context.gameObjects.find(o => String(o.id) === String(id)) || null,
  getChildren: id => context.gameObjects.filter(o => String(o.parentId) === String(id)),
  rebuildObjectIndex: () => {},
  document: { getElementById: () => null },
};
context.window = context;
vm.createContext(context);
for (const file of ['command-system.js', 'low-level-code.js']) {
  vm.runInContext(fs.readFileSync(__dirname + '/../js/' + file, 'utf8'), context, { filename: file });
}
const commandCases = [
  ':/move @方塊 {W1=$x+1} {A1=-$x+1}',
  ':/button {W=1*方塊*1}',
  ':/resize @方塊 {W=a+1~10}',
  ':/button {W=*方塊*=@方塊1}',
  ':/button {W=*方塊*=#方塊1}',
  ':/button {W=*方塊*~*方塊1*~*方塊2*}',
  ':/button {W=1-*方塊*}',
  ':/button {@生命組件<10 & @狀態=中毒=1*爆炸*}',
  ':/move @重力組件 [(Gravity Inversion{W=y+5}{A=x+5})@移動組件]',
  ':/button {M1=*手槍規則*}',
  ':/button {滑鼠左鍵1=#手槍規則&1*子彈*}',
  ''
];
for (const input of commandCases) {
  const parsed = context.PlumeCommands.parseLine(input);
  if (parsed.error) throw new Error(`指令解析失敗: ${input}\n${parsed.error}`);
  const val = context.PlumeCommands.validate(input);
  if (val.length) throw new Error(`指令驗證失敗: ${input}`);
}
const lowCases = [
  `;:/move @方塊\n<\n  {W=y+5}\n  {A=x+5}\n  {S=y-5}\n  {D=x-5}\n>`,
  `;:/move @方塊 {W=<>}\n<\n  x+5\n  ;:/resize @方塊 {A=<>}\n  <\n    a+10\n  >\n>`,
  `;: @方塊\n<\n  /move {W=y+5}\n  /move @方塊2 {A=x+5}\n>`,
  `;:#手槍規則\n<\n  /move {W=y+5}\n>`
];
for (const source of lowCases) {
  const result = context.PlumeLowCode.compile(source);
  if (result.errors.length) throw new Error('底層代碼解析失敗:\n' + result.errors.map(e => e.message).join('\n') + '\n' + source);
}
const conditionMapping = context.PlumeCommands.parseMappings('{@生命組件<10 & @狀態=中毒=1*爆炸*}');
if (conditionMapping.error || conditionMapping.mappings[0].source !== '@生命組件<10 & @狀態=中毒' || conditionMapping.mappings[0].action !== '1*爆炸*') throw new Error('多條件輸入來源分隔失敗。');
const modeCommand = context.PlumeCommands.parseLine(':/move @重力組件 [(Gravity Inversion{W=y+5}{A=x+5})@移動組件]');
if (modeCommand.error || modeCommand.modes.length !== 1) throw new Error('獨立模式指令解析失敗：' + (modeCommand.error || 'no mode'));
const delayedDelete = context.PlumeCommands.parseTimedAction('1-*方塊*');
if (delayedDelete.delay !== 1 || delayedDelete.action !== '-*方塊*') throw new Error('延遲清除語法解析失敗。');
let deep = [];
const depth = 3000;
for (let i = 0; i < depth; i++) deep.push(';:/move @方塊 {W=<>}', '<');
deep.push('x+1');
for (let i = 0; i < depth; i++) deep.push('>');
const deepResult = context.PlumeLowCode.compile(deep.join('\n'));
if (deepResult.errors.length) throw new Error('深層巢狀解析失敗: ' + deepResult.errors[0].message);
console.log(`PASS: ${commandCases.length} 個指令案例、${lowCases.length} 個底層代碼案例、${depth} 層巢狀解析。`);
