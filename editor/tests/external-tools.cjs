const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const nodes = new Map();
function node(id) {
  if (!nodes.has(id)) {
    nodes.set(id, {
      id, value:'', innerHTML:'', hidden:false, attributes:{}, handlers:{}, clicks:0,
      classList:{ values:new Set(), add(name){this.values.add(name);}, remove(name){this.values.delete(name);}, contains(name){return this.values.has(name);} },
      addEventListener(type, callback){this.handlers[type]=callback;},
      setAttribute(key,value){this.attributes[key]=value;},
      getAttribute(key){return this.attributes[key];},
      focus(){}, click(){this.clicks++;}
    });
  }
  return nodes.get(id);
}
const document = {
  readyState:'complete',
  getElementById:node,
  addEventListener(){}
};
let globalKeyHandler = null;
const window = {
  document,
  addEventListener(type, callback){if(type==='keydown')globalKeyHandler=callback;},
  PlumeEngineSuite:{open(tab){window.openedTab=tab;return true;}},
  PlumeCore3D:{toggleMode(value){window.threeDMode=value;}}
};
const context = { window, document, Object, Array, String, RegExp, Set, Map, Number, JSON };
vm.createContext(context);
vm.runInContext(fs.readFileSync(__dirname + '/../js/external-tools.js','utf8'),context);
const api = window.PlumeExternalTools;
assert.ok(api && Array.isArray(api.tools),'External Tools API must be installed.');
assert.ok(api.tools.length >= 15,'External Tools catalog should include a useful range of production tools.');
assert.equal(api.getById('blender').category,'3d');
assert.equal(api.getById('tiled').category,'map');
assert.equal(api.getById('audacity').category,'audio');
assert.ok(api.tools.every(tool => tool.url.startsWith('https://')),'Every external link must use HTTPS.');
assert.ok(api.tools.every(tool => tool.workflow && tool.limit),'Every tool must explain the PlumeCore exchange workflow and current limitations.');
assert.ok(api.tools.some(tool => tool.id==='blockbench') && api.tools.some(tool => tool.id==='fontforge'));

node('externalToolsSearch').value='';
node('externalToolsCategory').value='all';
let rendered = api.render();
assert.ok(rendered.length >= 15 && node('externalToolsList').innerHTML.includes('Blender'));
node('externalToolsSearch').value='obj';
rendered = api.render();
assert.ok(rendered.some(tool=>tool.id==='blender') && rendered.some(tool=>tool.id==='blockbench'));
node('externalToolsSearch').value='';
node('externalToolsCategory').value='audio';
rendered = api.render();
assert.ok(rendered.length >= 3 && rendered.every(tool=>tool.category==='audio'));
assert.ok(node('externalToolsList').innerHTML.includes('Audacity') && !node('externalToolsList').innerHTML.includes('Blender'));

assert.equal(api.open(),true);
assert.equal(node('externalToolsModal').classList.contains('open'),true);
assert.equal(node('externalToolsModal').attributes['aria-hidden'],'false');
assert.equal(api.close(),true);
assert.equal(node('externalToolsModal').attributes['aria-hidden'],'true');

assert.equal(api.importMedia(),true);
assert.equal(window.openedTab,'assets');
assert.equal(node('pc-asset-input').clicks,1);
assert.equal(api.importOBJ(),true);
assert.equal(window.threeDMode,true);
assert.equal(node('threeDModelInput').clicks,1);
assert.equal(typeof globalKeyHandler,'function');
globalKeyHandler({key:'Escape'});
assert.equal(node('externalToolsModal').classList.contains('open'),false);

console.log('PASS: External Tools catalog, categories, search, safe links, modal controls and direct asset/OBJ import shortcuts.');
