const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const stored = new Map();
const launched = [];
let timerCallback = null;
let timerId = 0;
function makeAnchor() {
  return { href:'', target:'', rel:'', style:{}, parentNode:null,
    click(){ launched.push({href:this.href,target:this.target,rel:this.rel}); },
    remove(){ this.parentNode = null; } };
}
const document = {
  body:{ appendChild(anchor){anchor.parentNode=this;}, removeChild(anchor){anchor.parentNode=null;} },
  createElement(name){assert.equal(name,'a');return makeAnchor();},
  getElementById(){return null;}
};
const localStorage = {
  getItem(key){return stored.has(key)?stored.get(key):null;},
  setItem(key,value){stored.set(key,String(value));}
};
function makeDirectory(name='Game') {
  const entries = new Map();
  return {
    name,
    async queryPermission(){return 'granted';},
    async requestPermission(){return 'granted';},
    async getDirectoryHandle(child, options={}) {
      if (!entries.has(child)) {
        if (!options.create) throw new Error('Directory not found: '+child);
        entries.set(child, makeDirectory(child));
      }
      return entries.get(child);
    },
    async getFileHandle(fileName, options={}) {
      if (!entries.has(fileName)) {
        if (!options.create) throw new Error('File not found: '+fileName);
        entries.set(fileName, { contents:'', async getFile(){const value=this.contents;return {async text(){return value;}};},
          async createWritable(){const file=this;return {async write(value){this.next=String(value);},async close(){file.contents=this.next;}};} });
      }
      const value=entries.get(fileName);
      if (typeof value.getFile!=='function') throw new Error('Not a file: '+fileName);
      return value;
    },
    entries
  };
}
const root=makeDirectory();
const object={id:'node-1',scriptText:'// initial',commandText:'/move @self {W=1}'};
const context={
  window:null,document,localStorage,Object,String,Error,JSON,encodeURIComponent,Map,TextEncoder,
  setInterval(callback){timerCallback=callback;return ++timerId;},
  clearInterval(){timerCallback=null;},
  showDirectoryPicker:async()=>root,
  getSelectedObjectId:()=>object.id,
  __plumeDebug:{findObject:id=>String(id)===String(object.id)?object:null},
  PlumeScriptLifecycle:{compile(){}},
  PlumePriority:{clearConflicts(){}},markProjectDirty(){context.dirty=(context.dirty||0)+1;},
  refreshHierarchy(){},renderScene(){},document,
};
context.window=context;
context.PlumeLowCode={text:'// global',getText(){return this.text;},load(value){this.text=String(value);}};
context.__plumeScriptEditingId=object.id;
vm.createContext(context);
vm.runInContext(fs.readFileSync(__dirname+'/../js/external-editor.js','utf8'),context,{filename:'external-editor.js'});

(async()=>{
  const api=context.PlumeExternalEditor;
  assert.ok(api);
  assert.equal(api.normalizeAbsolutePath('C:\\Users\\Test Project\\Game'),'C:/Users/Test Project/Game');
  assert.equal(api.normalizeRelativeFile('scripts\\player.js'),'scripts/player.js');
  assert.throws(()=>api.normalizeAbsolutePath('relative\\folder'),/絕對路徑/);
  assert.throws(()=>api.normalizeRelativeFile('../outside.js'),/不能離開/);
  assert.throws(()=>api.normalizeRelativeFile('C:\\outside.js'),/相對路徑/);
  assert.throws(()=>api.normalizeRelativeFile('nested/../../outside.js'),/不能離開/);
  assert.throws(()=>api.normalizeRelativeFile('Project/current-project.json'),/不能用程式碼同步覆寫/);

  api.saveSettings({workspacePath:'C:\\Users\\Test Project\\Game',relativeFile:'scripts\\player file.js'});
  assert.equal(api.getSettings().relativeFile,'scripts/player file.js');
  assert.equal(stored.size,1);
  const workspace=api.openWorkspace();
  assert.equal(workspace.method,'browser-protocol');
  assert.equal(launched[0].href,'vscode://file/C:/Users/Test%20Project/Game/');

  await api.pickWorkspace();
  assert.equal(api.hasWorkspace(),true);
  await api.exportFile({mode:'script',objectId:object.id,filePath:'scripts/player.js'});
  const jsFile=await (await root.getDirectoryHandle('scripts')).getFileHandle('player.js');
  assert.equal(await jsFile.getFile().then(file=>file.text()),'// initial');

  await api.startSync({mode:'script',objectId:object.id,filePath:'scripts/player.js',initialDirection:'to-file'});
  assert.equal(api.getSyncStatus().running,true);
  object.scriptText='// changed in PlumeCore';
  await api.syncNow();
  assert.equal(await jsFile.getFile().then(file=>file.text()),'// changed in PlumeCore');

  jsFile.contents='// edited in VS Code';
  await api.syncNow();
  assert.equal(object.scriptText,'// edited in VS Code');

  object.scriptText='// PlumeCore concurrent edit';
  jsFile.contents='// VS Code concurrent edit';
  const conflict=await api.syncNow();
  assert.equal(conflict.status,'conflict');
  assert.equal(api.getSyncStatus().conflict,true);
  await api.resolveConflict('file');
  assert.equal(object.scriptText,'// VS Code concurrent edit');
  assert.equal(api.getSyncStatus().conflict,false);

  await api.startSync({mode:'global',filePath:'scripts/global.pc',initialDirection:'to-project'});
  const globalFile=await (await root.getDirectoryHandle('scripts')).getFileHandle('global.pc');
  globalFile.contents='// from global file';
  await api.syncNow();
  assert.equal(context.PlumeLowCode.text,'// from global file');
  api.stopSync();
  await api.startSync({mode:'script',objectId:object.id,filePath:'scripts/empty.js',initialDirection:'to-project'});
  assert.equal(object.scriptText,'','An explicitly selected empty file must initialize the project with empty code.');
  api.stopSync();
  assert.equal(api.getSyncStatus().running,false);

  assert.equal(api.buildUri('/home/test/My Project',true),'vscode://file//home/test/My%20Project/');
  console.log('PASS: External editor launcher, workspace permission, import/export, two-way sync, conflict resolution and global code sync.');
})().catch(error=>{console.error(error);process.exitCode=1;});
