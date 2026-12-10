const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
class FakeNode {
  constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.style={};this.listeners={};this.value='';this.checked=false;this.textContent='';this.className='';this.classList={contains:()=>false};}
  append(...nodes){this.children.push(...nodes);}
  appendChild(node){this.children.push(node);return node;}
  replaceChildren(...nodes){this.children=[...nodes];}
  addEventListener(name,fn){this.listeners[name]=fn;}
}
const host=new FakeNode('div');
const modal=new FakeNode('div');
const document={
  getElementById:id=>id==='uiDynamicInspectorFields'?host:(id==='uiEditorModal'?modal:null),
  createElement:tag=>new FakeNode(tag),
  addEventListener(){}
};
let dirty=0,rendered=0;
const window={document,markProjectDirty(){dirty++;},renderScene(){rendered++;}};
const context={window,document,Math,Number,Object,String,Array,Set,Date,CustomEvent:function(){}};
vm.createContext(context);
vm.runInContext(fs.readFileSync(__dirname+'/../js/ui-system.js','utf8'),context,{filename:'ui-system.js'});
const UI=window.PlumeUISystem;
const button={id:'u1',nodeType:'ui_button',name:'開始按鈕',text:'開始',action:'emit_event',eventName:'StartGame',enabled:true};
UI.renderInspector(button);
assert.ok(host.children.length>=3,'UI inspector creates heading, fields and hint');
const grid=host.children.find(n=>n.className==='ui-inspector-grid');
assert.ok(grid,'dynamic field grid is rendered');
function field(key){for(const row of grid.children){for(const child of row.children){if(child.dataset?.uiProperty===key)return child;}}return null;}
const text=field('text');assert.ok(text,'button text field exists');text.value='進入遊戲';text.listeners.input();assert.equal(button.text,'進入遊戲');
const action=field('action');assert.ok(action,'button action select exists');action.value='hide';action.listeners.change();assert.equal(button.action,'hide');
const enabled=field('enabled');assert.ok(enabled,'button enabled checkbox exists');enabled.checked=false;enabled.listeners.change();assert.equal(button.enabled,false);
assert.ok(dirty>=3&&rendered>=3,'Inspector edits mark project dirty and redraw the scene');
console.log('PASS: UI Inspector 會依元件類型建立實際屬性欄位，修改後更新物件、標記存檔並重繪。');
