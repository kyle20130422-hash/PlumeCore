const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/../js/three-d-system.js','utf8');
const els=new Map(),documentHandlers=new Map(),windowHandlers=new Map(),rafCallbacks=[];
function el(id){
  if(!els.has(id)){
    const handlers=new Map();
    els.set(id,{id,hidden:id!=='threeDCanvas',value:'',style:{},handlers,
      classList:{add(){},remove(){},toggle(){},contains(){return false;}},
      addEventListener(type,fn){handlers.set(type,fn);},setPointerCapture(){},
      getBoundingClientRect(){return{left:0,top:0,width:520,height:340}},
      getContext(){return{setTransform(){},clearRect(){},createLinearGradient(){return{addColorStop(){}}},fillRect(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},fill(){},stroke(){},fillText(){},ellipse(){},save(){},restore(){}}}
    });
  }
  return els.get(id);
}
const document={readyState:'complete',body:{classList:{contains(){return false;}}},getElementById:el,
  addEventListener(type,fn){documentHandlers.set(type,fn);}};
const window={document,devicePixelRatio:1,location:{search:''},
  PlumeComponentSystem:{
    definitions:{wasd:{label:'移動組件',category:'控制',defaults:{speed:200,moveLeft:'A',moveRight:'D',moveUp:'W',moveDown:'S',inputMode:'topdown'}},gravity:{label:'重力組件',category:'物理',defaults:{gravity:700}},jump:{label:'跳躍組件',category:'物理',defaults:{jumpForce:350,jumpKeys:'Space,W,ArrowUp'}},rigid_body:{label:'2D 剛體',category:'物理',defaults:{bodyType:'dynamic',mass:1,gravityScale:1,drag:.02,friction:.12,restitution:0,velocityX:0,velocityY:0,enabled:true}},char_collider:{label:'角色碰撞箱',category:'物理',defaults:{friction:.6}},box_collider:{label:'盒狀碰撞體',category:'物理',defaults:{isTrigger:false,friction:.6,collisionLayer:'Default',collisionMask:['Default']}}},
    getFields(type){return type==='wasd'?[['speed','移動速度','number'],['moveLeft','左移按鍵','text'],['moveRight','右移按鍵','text'],['moveUp','上移按鍵','text'],['moveDown','後退按鍵','text'],['inputMode','移動模式','select',['topdown','platform']]]:[];}
  },
  PlumeComponentRegistry:{wasd:{label:'移動組件',category:'控制'},box_collider:{label:'盒狀碰撞體',category:'物理'}},
  addEventListener(type,fn){windowHandlers.set(type,fn);},
  requestAnimationFrame(fn){rafCallbacks.push(fn);return rafCallbacks.length;},markProjectDirty(){}};
function emit(id,type,extra={}){
  const fn=el(id).handlers.get(type);assert.equal(typeof fn,'function',id+' should listen for '+type);
  let prevented=false;
  fn({clientX:100,clientY:100,pointerId:1,button:0,altKey:false,deltaY:0,target:{tagName:'CANVAS'},
    preventDefault(){prevented=true;},...extra});
  return prevented;
}
const context={window,document,requestAnimationFrame(){return 1;},Map,Set,Math,Number,String,Object,Array,JSON};
vm.createContext(context);vm.runInContext(source,context);
const api=window.PlumeCore3D;
assert.deepEqual(Object.keys(api.modes),['firstPerson','thirdPerson','fixed']);
assert.equal(api.version,'0.6.0');
assert.equal(api.state.active,false,'3D mode is selected by a room, not a standalone workspace button.');
assert.equal(api.setCameraMode('firstPerson'),true);assert.equal(api.setCameraMode('thirdPerson'),true);assert.equal(api.setCameraMode('fixed'),true);
assert.equal(api.modes.fixed.freeLook,false);assert.equal(api.modes.fixed.follow,false);assert.equal(api.setCameraMode('free'),false);
api.toggleMode(true);
api.resetScene();assert.equal(api.state.objects.length,4);assert.equal(api.state.targetId,'3d-player');assert.ok(api.getObject('3d-player'));
api.setCameraMode('firstPerson');assert.ok(api.camera().position.y>1.4&&api.camera().position.y<1.7);
api.setCameraMode('thirdPerson');assert.notEqual(api.camera().position.z,api.camera().look.z);
api.setCameraMode('fixed');const fixed=api.camera().position;assert.equal(fixed.x,7);assert.equal(fixed.y,7);assert.equal(fixed.z,8);
api.bindTarget('3d-main-cube');api.setCameraMode('thirdPerson');assert.equal(api.camera().look.z,-3);
api.getObject('3d-main-cube').position.z=-9;assert.equal(api.camera().look.z,-9);
const sphere=api.addObject('sphere','測試球體');api.selectObject(sphere.id);api.updateObjectField('position.x',12);assert.equal(sphere.position.x,12);
api.updateObjectField('material','glass');assert.equal(sphere.material.model,'glass');api.attachComponent('Mesh Renderer');assert.ok(sphere.components.includes('3d_mesh_renderer'));
const fakeRenderer={syncObjects(...args){this.syncArgs=args;},updateCamera(data){this.cameraData=data;},updateLighting(data){this.lightingData=data;},render(){this.renderCount=(this.renderCount||0)+1;},pick(){return sphere.id;},dragHandle:null,dragInfo:{axisVector:{x:1,y:0,z:0},screenVector:{x:100,y:0},scale:1},pickTransformHandle(){return this.dragHandle;},getTransformDragInfo(){return this.dragInfo;}};
api.attachRenderer(fakeRenderer);api.toggleMode(true);assert.equal(fakeRenderer.syncArgs[0].length,5);assert.ok(fakeRenderer.renderCount>=2);
api.updateObjectField('rotation.y',90);assert.equal(sphere.rotation.y,90);assert.ok(fakeRenderer.renderCount>=3);
assert.equal(api.setTransformMode('move'),true);assert.equal(api.setTransformMode('invalid'),false);
fakeRenderer.dragHandle={axis:'x'};let dragStart=sphere.position.x;
emit('threeDCanvas','pointerdown',{button:0,clientX:100,clientY:100});emit('threeDCanvas','pointermove',{clientX:150,clientY:100});emit('threeDCanvas','pointerup',{clientX:150,clientY:100});
assert.ok(Math.abs(sphere.position.x-dragStart-0.5)<0.0001,'move gizmo axis dragging failed');
assert.equal(api.setSnapEnabled(true),true);dragStart=sphere.position.x;
emit('threeDCanvas','pointerdown',{button:0,clientX:100,clientY:100});emit('threeDCanvas','pointermove',{clientX:160,clientY:100});emit('threeDCanvas','pointerup',{clientX:160,clientY:100});
assert.ok(Math.abs(sphere.position.x-dragStart-0.5)<0.0001,'move snapping failed');
assert.equal(api.setTransformMode('rotate'),true);const rotationStart=sphere.rotation.x;
emit('threeDCanvas','pointerdown',{button:0,clientX:100,clientY:100});emit('threeDCanvas','pointermove',{clientX:150,clientY:100});emit('threeDCanvas','pointerup',{clientX:150,clientY:100});
assert.ok(Math.abs(sphere.rotation.x-rotationStart-30)<0.0001,'rotation snapping failed');
assert.equal(api.setTransformMode('scale'),true);const scaleStart=sphere.scale.x;
emit('threeDCanvas','pointerdown',{button:0,clientX:100,clientY:100});emit('threeDCanvas','pointermove',{clientX:160,clientY:100});emit('threeDCanvas','pointerup',{clientX:160,clientY:100});
assert.ok(Math.abs(sphere.scale.x-Math.round((scaleStart+0.6)/0.1)*0.1)<0.0001,'scale snapping failed');
assert.equal(api.state.snapEnabled,true);
api.updateObjectField('position.x',12); // Restore the baseline used by the legacy serialization assertion.
const originalEditorDistance=api.state.editorCamera.distance;
assert.equal(emit('threeDCanvas','wheel',{deltaY:-120}),true,'editor wheel navigation must prevent page scrolling');
assert.ok(api.state.editorCamera.distance<originalEditorDistance,'wheel-up should dolly the editor camera forward');
const beforeFly=api.state.editorCamera.target.z;
emit('threeDCanvas','pointerdown',{button:2});
windowHandlers.get('keydown')({key:'w',target:{tagName:'CANVAS'},preventDefault(){},repeat:false});
const tick=rafCallbacks.shift();assert.equal(typeof tick,'function');tick(16);
assert.ok(api.state.editorCamera.target.z<beforeFly,'RMB + W should fly the editor camera forward');
windowHandlers.get('keyup')({key:'w',target:{tagName:'CANVAS'}});
emit('threeDCanvas','pointerup',{button:2});assert.equal(api.state.flyActive,false);
const beforePan={...api.state.editorCamera.target};
emit('threeDCanvas','pointerdown',{button:1});emit('threeDCanvas','pointermove',{button:1,clientX:140,clientY:115});emit('threeDCanvas','pointerup',{button:1});
assert.notDeepEqual(api.state.editorCamera.target,beforePan,'middle-button drag should pan the editor camera');
api.selectObject(sphere.id);assert.equal(api.focusSelected(),true);assert.equal(api.state.editorCamera.target.x,sphere.position.x);
const editorDistance=api.state.editorCamera.distance,playDistance=api.state.distance;
api.setCameraMode('thirdPerson');api.setPreviewMode(true);
emit('threeDCanvas','wheel',{deltaY:120});
assert.ok(api.state.distance>playDistance,'preview mode should retain the project third-person zoom behavior');
assert.equal(api.state.editorCamera.distance,editorDistance,'preview zoom must not overwrite the editor camera');
api.setPreviewMode(false);
const objText=['v 0 0 0','v 1 0 0','v 1 1 0','v 0 1 0','f 1 2 3 4'].join('\n');
const parsedOBJ=api.parseOBJ(objText);assert.equal(parsedOBJ.positions.length,18);assert.equal(parsedOBJ.sourceDimensions.x,1);assert.equal(parsedOBJ.sourceDimensions.y,1);assert.equal(parsedOBJ.sourceDimensions.z,0);
const negativeOBJ=api.parseOBJ(['v 0 0 0','v 1 0 0','v 1 1 0','v 0 1 0','f -4 -3 -2 -1'].join('\n'));assert.equal(negativeOBJ.positions.length,18);
const importedMesh=api.importOBJText(objText,'Square.obj');assert.equal(importedMesh.type,'mesh');assert.equal(importedMesh.name,'Square');assert.equal(importedMesh.meshData.positions.length,18);
api.selectObject(sphere.id);
assert.ok(api.getComponentEntries([{type:'wasd',label:'移動組件',category:'控制',description:'2D 移動'}]).some(item=>item.type==='3d_wasd'&&item.label==='3D 移動組件'));
assert.ok(api.componentDefinitions['3d_wasd'].fields.some(field=>field[0]==='moveUp'));
assert.equal(api.attachComponent('3d_wasd').components.includes('3d_wasd'),true);
assert.equal(api.updateComponentSetting('3d_wasd','speed',320),true);
assert.equal(api.getObject(sphere.id).componentData['3d_wasd'].speed,320);
assert.equal(api.attachComponent('3D 光源').components.includes('3d_light_point'),true);
assert.equal(api.updateComponentSetting('3d_light_point','intensity',4.5),true);
assert.equal(api.getObject(sphere.id).componentData['3d_light_point'].intensity,4.5);
assert.equal(api.attachComponent('3D 碰撞盒').components.includes('3d_box_collider'),true);
assert.equal(api.updateComponentSetting('3d_box_collider','isTrigger',true),true);
assert.equal(api.getObject(sphere.id).componentData['3d_box_collider'].isTrigger,true);
const duplicate=api.duplicateSelected();assert.ok(duplicate&&duplicate.id!==sphere.id);
assert.equal(api.deleteSelected(),true);assert.equal(api.getObject(duplicate.id),null);
const temporaryLight=api.addLight();assert.ok(temporaryLight.components.includes('3d_light_point'));
assert.equal(api.deleteSelected(),true);assert.equal(api.getObject(temporaryLight.id),null);
api.selectObject(sphere.id);
const saved=api.serialize();assert.equal(saved.objects.length,6);assert.equal(saved.version,'0.6.0');assert.equal(saved.transformMode,'scale');assert.equal(saved.snapEnabled,true);
assert.ok(saved.editorCamera&&saved.editorCamera.target);
assert.equal(saved.objects.find(o=>o.id===sphere.id).componentData['3d_light_point'].intensity,4.5);
api.resetScene();assert.equal(api.load(JSON.parse(JSON.stringify(saved))),true);assert.equal(api.state.objects.length,6);
assert.equal(api.getObject(importedMesh.id).type,'mesh');assert.equal(api.getObject(importedMesh.id).meshData.positions.length,18);
assert.equal(api.getObject(sphere.id).position.x,12);assert.equal(api.getObject(sphere.id).rotation.y,90);assert.equal(api.state.targetId,'3d-main-cube');
const legacyScene={objects:[{id:'legacy-3d',name:'Legacy',type:'cube',position:{x:0,y:0,z:0},rotation:{x:0,y:0,z:0},scale:{x:1,y:1,z:1},components:['Mesh Renderer','3D 光源','3D 碰撞盒','3D 剛體（實驗）'],componentData:{meshRenderer:{castShadow:false},pointLight:{intensity:3},boxCollider:{isTrigger:true},rigidbody:{mass:4}}}]};
assert.equal(api.load(legacyScene),true);
const migrated=api.getObject('legacy-3d');
assert.deepEqual(migrated.components,['3d_mesh_renderer','3d_light_point','3d_box_collider','3d_rigid_body']);
assert.equal(migrated.componentData['3d_mesh_renderer'].castShadow,false);
assert.equal(migrated.componentData['3d_light_point'].intensity,3);
assert.equal(migrated.componentData['3d_box_collider'].isTrigger,true);
assert.equal(migrated.componentData['3d_rigid_body'].mass,4);
// Play runtime: the demo Player has working input, gravity, jump and blocking colliders.
api.resetScene();api.setPreviewMode(true);
const runtimePlayer=api.getObject('3d-player');
assert.ok(runtimePlayer.components.includes('3d_wasd')&&runtimePlayer.components.includes('3d_gravity')&&runtimePlayer.components.includes('3d_jump'),'Demo Player must ship with movement components.');
assert.ok(runtimePlayer.components.includes('3d_rigid_body')&&runtimePlayer.components.includes('3d_char_collider'),'Demo Player must have a dynamic body and character collider.');
api.step(1/60);
assert.ok(runtimePlayer._plume3DRuntime.grounded,'Gravity must settle the Player on the world floor.');
const groundY=runtimePlayer.position.y;
api.state.keys.add('space');api.step(1/60);api.state.keys.delete('space');
assert.ok(runtimePlayer.position.y>groundY&&runtimePlayer._plume3DRuntime.velocity.y>0,'Space must launch the grounded Player.');
for(let i=0;i<150;i++)api.step(1/60);
assert.ok(runtimePlayer._plume3DRuntime.grounded,'The Player must land on the world floor after jumping.');
api.state.keys.add('w');for(let i=0;i<100;i++)api.step(1/60);api.state.keys.delete('w');
assert.ok(runtimePlayer.position.z>-1.9&&runtimePlayer.position.z<-1.5,'The Player must be blocked by the static cube collider.');
api.setPreviewMode(false);assert.equal(runtimePlayer._plume3DRuntime,undefined,'Stopping Play must clear transient 3D body state.');
console.log('PASS: PlumeCore3D editor camera navigation, shared component catalog, gizmos, OBJ import, runtime gravity, jumping and blocking AABB collisions.');
