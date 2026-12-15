const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/../js/embedded-command-system.js','utf8');
new vm.Script(source,{filename:'embedded-command-system.js'});
const nodes=[],rooms=[{id:'room-1',name:'主房間'}],logs=[];
let activeRoom='room-1',nextId=1;
const window={
  __plumeIsPlaying:()=>true,
  __plumeDebug:{getObjects:()=>nodes},
  RoomSystem:{
    addRoom(name){const room={id:'room-'+(rooms.length+1),name:name||('房間 '+(rooms.length+1))};rooms.push(room);activeRoom=room.id;return room;},
    switchRoom(id){if(!rooms.some(room=>room.id===id))return false;activeRoom=id;return true;},
    activeRoomId:()=>activeRoom,getRooms:()=>rooms
  },
  createNewObject(parentId,nodeType,name,x,y,width,height,color){
    const parent=parentId==null?null:nodes.find(node=>String(node.id)===String(parentId));
    const node={id:nextId++,parentId,nodeType,name,x,y,width,height,color,roomId:parent?.roomId||activeRoom};
    nodes.push(node);return node;
  },
  PlumeUISystem:{getDefaults:()=>({})},
  PlumeEngineSuite:{createTilemap(name,x,y,columns,rows,tileSize){return window.createNewObject(null,'tilemap',name,x,y,columns*tileSize,rows*tileSize,'#4f9b62');}},
  renderScene(){},log(message,type){logs.push({message,type});}
};
const context={window,Object,Array,String,Number,Map,Set,JSON,Error,RegExp};
vm.createContext(context);
vm.runInContext(source,context,{filename:'embedded-command-system.js'});
const api=window.PlumeEmbeddedCommands;
assert.ok(api);
assert.deepEqual(Array.from(api.commandNames()).sort(),['node.add_component','node.create','node.update','room.create','room.switch','tilemap.create'].sort());
const program=[
  {command:'room.create',parameters:{name:'玩家自創地圖'},save_as:'map'},
  {command:'node.create',parameters:{node_type:'rect',name:'地板',x:0,y:300,width:520,height:40,color:'#777777'},save_as:'floor'},
  {command:'node.add_component',parameters:{node_type:'wall_collider',name:'地板碰撞箱',parent_id:'$floor'},save_as:'floorCollider'},
  {command:'node.create',parameters:{node_type:'rect',name:'Player',x:80,y:180,width:40,height:40,color:'#00e676'},save_as:'player'},
  {command:'node.add_component',parameters:{node_type:'wasd',parent_id:'$player'}},
  {command:'node.add_component',parameters:{node_type:'gravity',parent_id:'$player'}},
  {command:'node.update',parameters:{node_id:'$player',properties:{speed:200}}},
  {command:'room.switch',parameters:{room_id:'$map'}}
];
const result=api.run(JSON.stringify(program),{sourceId:'create-map-button'});
assert.equal(result.ok,true,result.error);
assert.equal(result.completed,program.length);
const mapRoom=rooms.find(room=>room.name==='玩家自創地圖');
assert.ok(mapRoom&&activeRoom===mapRoom.id);
const floor=nodes.find(node=>node.name==='地板'),collider=nodes.find(node=>node.name==='地板碰撞箱'),player=nodes.find(node=>node.name==='Player');
assert.equal(floor.roomId,mapRoom.id);
assert.equal(collider.parentId,floor.id);
assert.equal(player.speed,200);
assert.ok(nodes.some(node=>node.parentId===player.id&&node.nodeType==='wasd'));
assert.ok(nodes.some(node=>node.parentId===player.id&&node.nodeType==='gravity'));
const tilemapResult=api.run('[{\"command\":\"tilemap.create\",\"parameters\":{\"name\":\"測試 Tilemap\",\"columns\":12,\"rows\":8}}]');
assert.equal(tilemapResult.ok,true,tilemapResult.error);
assert.ok(nodes.some(node=>node.name==='測試 Tilemap'&&node.nodeType==='tilemap'));
const countBeforeInvalid=rooms.length+nodes.length;
const invalid=api.run(JSON.stringify([{command:'room.create',parameters:{name:'不可建立'}},{command:'global.eval',parameters:{code:'alert(1)'}}]));
assert.equal(invalid.ok,false);
assert.equal(rooms.length+nodes.length,countBeforeInvalid,'complete sequence must validate before mutating');
assert.equal(api.run('[{"command":"node.create","parameters":{"node_type":"rect","parent_id":"$later"}},{"command":"room.create","parameters":{},"save_as":"later"}]').ok,false);
assert.equal(api.run('[{"command":"node.create","parameters":{"node_type":"rect","scriptText":"alert(1)"}}]').ok,false);
assert.equal(api.run('[{"command":"node.create","parameters":{"node_type":"rect","properties":{"constructor":{}}}}]').ok,false);
assert.equal(api.run('[{"command":"node.create","parameters":{"node_type":"rect","properties":{"toString":"polluted"}}}]').ok,false);
assert.equal(api.run('[{"command":"node.create","parameters":{"node_type":"rect"}}]').ok,true);
assert.equal(api.run('not json').ok,false);
assert.equal(api.run('[]').ok,false);
assert.equal(api.run(JSON.stringify(Array.from({length:65},()=>({command:'room.create',parameters:{}})))).ok,false);
window.__plumeIsPlaying=()=>false;
assert.equal(api.run('[{"command":"room.create","parameters":{}}]').ok,false);
assert.ok(logs.some(item=>item.message.includes('執行完成')));
console.log('PASS: embedded UI command validation, aliases, room and node/component creation, Tilemap API and runtime-only execution.');
