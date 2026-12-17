(function(root){
'use strict';
const MODES=Object.freeze({
  firstPerson:{label:'第一人稱',freeLook:true,follow:true},
  thirdPerson:{label:'第三人稱',freeLook:true,follow:true},
  fixed:{label:'非自由視角',freeLook:false,follow:false}
});
const MATERIALS=['standard','mirror','emissive','glass','metal','matte','frosted'];

const THREE_D_LABELS={
 wasd:'3D 移動組件',gravity:'3D 重力組件',jump:'3D 跳躍組件',gravity_inversion:'3D 重力反轉組件',life:'3D 生命組件',damage:'3D 傷害組件',projectile:'3D 投射物組件',skill:'3D 技能組件',timer:'3D 計時器組件',random:'3D 隨機組件',trigger_area:'3D 觸發區域組件',status_effect:'3D 狀態效果組件',state_machine:'3D 狀態機組件',object_pool:'3D 物件池組件',audio:'3D 音源組件',rigid_body:'3D 剛體',wall_collider:'3D 碰撞箱',char_collider:'3D 角色碰撞箱',box_collider:'3D 盒狀碰撞體',room_portal:'3D 房間傳送組件',click_teleport:'3D 點擊傳送組件',ui_canvas:'3D UI 畫布',ui_panel:'3D UI 面板',ui_text:'3D UI 文字',ui_button:'3D UI 按鈕',ui_timer:'3D UI 計時器',ui_health_bar:'3D UI 血條',ui_random_number:'3D UI 隨機數字',ui_progress_bar:'3D UI 進度條',ui_checkbox:'3D UI 勾選框',ui_slider:'3D UI 滑桿',ui_virtual_joystick:'3D UI 虛擬搖桿',ui_touch_button:'3D UI 觸控按鈕',light_point:'3D 點光源',mesh_renderer:'3D 網格渲染器',bounce:'3D 邊界彈跳',camera_follow:'3D 攝影機跟隨',world_bounds:'3D 世界邊界',particle:'3D 粒子系統',appearance:'3D 外觀組件',shape_rect:'3D 子矩形',shape_text:'3D 文字',shape_sprite:'3D 圖片'
};
const THREE_D_EXTRA_COMPONENTS={
 mesh_renderer:{category:'渲染',defaults:{enabled:true,castShadow:true,receiveShadow:true},fields:[['enabled','啟用渲染','checkbox'],['castShadow','投射陰影','checkbox'],['receiveShadow','接收陰影','checkbox']]},
 light_point:{category:'光影',defaults:{enabled:true,color:'#fff1c2',intensity:2.5,distance:14},fields:[['enabled','啟用光源','checkbox'],['color','光源顏色','color'],['intensity','光照強度','number'],['distance','照射距離','number']]},
 bounce:{category:'物理',defaults:{enabled:true,speedX:100,speedY:0,speedZ:0},fields:[['enabled','啟用','checkbox'],['speedX','X 彈跳速度','number'],['speedY','Y 彈跳速度','number'],['speedZ','Z 彈跳速度','number']]},
 shape_rect:{category:'外觀',defaults:{enabled:true,width:1,height:1,depth:.1,color:'#47a3ff',opacity:1},fields:[['enabled','顯示','checkbox'],['width','寬度','number'],['height','高度','number'],['depth','厚度','number'],['color','顏色','color'],['opacity','不透明度','number']]},
 shape_text:{category:'外觀',defaults:{enabled:true,text:'3D 文字',size:1,color:'#ffffff',billboard:false},fields:[['enabled','顯示','checkbox'],['text','文字內容','text'],['size','文字大小','number'],['color','文字顏色','color'],['billboard','面向攝影機','checkbox']]},
 shape_sprite:{category:'外觀',defaults:{enabled:true,srcData:'',width:1,height:1,billboard:true,opacity:1},fields:[['enabled','顯示','checkbox'],['srcData','圖片資料','text'],['width','寬度','number'],['height','高度','number'],['billboard','面向攝影機','checkbox'],['opacity','不透明度','number']]},
 particle:{category:'特效',defaults:{enabled:true,emissionMode:'burst',particleCount:15,particleSpeed:3,particleLifetime:1,particleSize:.08,particleColor:'#ffaa00',gravityY:-9.81,spread:25},fields:[['enabled','啟用','checkbox'],['emissionMode','發射模式','select',['burst','continuous']],['particleCount','粒子數量','number'],['particleSpeed','初始速度','number'],['particleLifetime','存活時間','number'],['particleSize','粒子大小','number'],['particleColor','粒子顏色','color'],['gravityY','Y 軸重力','number'],['spread','發射角度','number']]},
 appearance:{category:'外觀',defaults:{enabled:true,srcType:'image',srcData:'',fit:'cover',billboard:false,opacity:1},fields:[['enabled','啟用','checkbox'],['srcType','資源類型','select',['image','video']],['srcData','資源資料','text'],['fit','填滿方式','select',['cover','contain','stretch']],['billboard','面向攝影機','checkbox'],['opacity','不透明度','number']]},
 world_bounds:{category:'世界',defaults:{enabled:true,minX:-50,minY:-50,minZ:-50,width:100,height:100,depth:100},fields:[['enabled','啟用','checkbox'],['minX','最小 X','number'],['minY','最小 Y','number'],['minZ','最小 Z','number'],['width','寬度 X','number'],['height','高度 Y','number'],['depth','深度 Z','number']]},
 camera_follow:{category:'世界',defaults:{enabled:true,cameraOffsetX:0,cameraOffsetY:2,cameraOffsetZ:6,smoothing:8,lookAtTarget:true},fields:[['enabled','啟用','checkbox'],['cameraOffsetX','攝影機偏移 X','number'],['cameraOffsetY','攝影機偏移 Y','number'],['cameraOffsetZ','攝影機偏移 Z','number'],['smoothing','跟隨平滑度','number'],['lookAtTarget','持續看向目標','checkbox']]}
};
const THREE_D_FIELD_OVERRIDES={
 wasd:[['enabled','啟用','checkbox'],['speed','移動速度','number'],['moveLeft','左移按鍵','text'],['moveRight','右移按鍵','text'],['moveUp','前移按鍵','text'],['moveDown','後退按鍵','text'],['inputMode','移動模式','select',['third_person','first_person','topdown']]],
 gravity:[['enabled','啟用','checkbox'],['gravity','重力加速度（向下）','number']],
 jump:[['enabled','啟用','checkbox'],['jumpForce','跳躍力度（Y 軸）','number'],['jumpKeys','跳躍按鍵','text']],
 gravity_inversion:[['enabled','啟用','checkbox'],['inverted','目前反轉','checkbox'],['toggleKey','切換按鍵','text'],['gravityMultiplier','倍率','number']],
 rigid_body:[['enabled','啟用','checkbox'],['bodyType','剛體類型','select',['dynamic','static','kinematic']],['mass','質量','number'],['gravityScale','重力倍率','number'],['drag','線性阻尼','number'],['angularDrag','角阻尼','number'],['friction','摩擦力','number'],['restitution','彈性','number'],['velocityX','初始速度 X','number'],['velocityY','初始速度 Y','number'],['velocityZ','初始速度 Z','number']],
 wall_collider:[['enabled','啟用','checkbox'],['isTrigger','僅觸發、不阻擋','checkbox'],['sizeX','碰撞寬度 X','number'],['sizeY','碰撞高度 Y','number'],['sizeZ','碰撞深度 Z','number'],['friction','表面摩擦力','number'],['collisionLayer','碰撞圖層','text']],
 char_collider:[['enabled','啟用','checkbox'],['isTrigger','僅觸發、不阻擋','checkbox'],['sizeX','碰撞寬度 X','number'],['sizeY','碰撞高度 Y','number'],['sizeZ','碰撞深度 Z','number'],['friction','表面摩擦力','number'],['collisionLayer','碰撞圖層','text']],
 box_collider:[['enabled','啟用','checkbox'],['isTrigger','僅觸發、不阻擋','checkbox'],['sizeX','碰撞寬度 X','number'],['sizeY','碰撞高度 Y','number'],['sizeZ','碰撞深度 Z','number'],['friction','表面摩擦力','number'],['collisionLayer','碰撞圖層','text']],
 trigger_area:[['enabled','啟用','checkbox'],['triggerMode','觸發方式','select',['enter','exit','stay']],['sizeX','範圍 X','number'],['sizeY','範圍 Y','number'],['sizeZ','範圍 Z','number'],['eventName','事件名稱','text']],
 projectile:[['enabled','啟用','checkbox'],['speed','飛行速度','number'],['damage','傷害','number'],['lifetime','存活時間（秒）','number'],['directionX','方向 X','number'],['directionY','方向 Y','number'],['directionZ','方向 Z','number']],
 room_portal:[['enabled','啟用','checkbox'],['targetRoomId','目標房間','room'],['transitionType','轉換方式','select',['portal','seamless']],['destinationX','抵達 X','number'],['destinationY','抵達 Y','number'],['destinationZ','抵達 Z','number'],['preserveVelocity','保留傳送前速度','checkbox']],
 click_teleport:[['enabled','啟用點擊傳送','checkbox'],['targetName','要傳送的玩家','object'],['destinationMode','目的地類型','select',['position','object']],['destinationObjectName','目的物件','object'],['destinationRoomId','座標目的房間','room'],['destinationX','抵達 X','number'],['destinationY','抵達 Y','number'],['destinationZ','抵達 Z','number'],['offsetX','額外 X 偏移','number'],['offsetY','額外 Y 偏移','number'],['offsetZ','額外 Z 偏移','number'],['preserveVelocity','保留傳送前速度','checkbox']],
 audio:[['enabled','啟用','checkbox'],['volume','音量','number'],['loop','循環播放','checkbox'],['autoplay','自動播放','checkbox'],['spatialAudio','3D 空間音效','checkbox'],['minDistance','最小距離','number'],['maxDistance','最大距離','number']]
};
function makeComponentDefinitions(){
 const source=root.PlumeComponentSystem?.definitions||{},registry=root.PlumeComponentRegistry||{},types=new Set([...Object.keys(source),...Object.keys(THREE_D_EXTRA_COMPONENTS)]),result={};
 for(const type of types){
  const base=source[type]||{},extra=THREE_D_EXTRA_COMPONENTS[type]||{},id='3d_'+type,defaults={...(base.defaults||{}),...(extra.defaults||{})};
  const fields=(THREE_D_FIELD_OVERRIDES[type]||extra.fields||root.PlumeComponentSystem?.getFields?.(type)||[]).map(field=>field.slice());
  if(type==='wasd')defaults.speed=5;
  if(type==='gravity')defaults.gravity=9.81;
  if(type==='jump'){defaults.jumpForce=6.5;defaults.jumpKeys='Space';}
  if(type==='rigid_body'){defaults.velocityZ??=0;defaults.angularDrag??=.05;}
  if(['wall_collider','char_collider','box_collider','trigger_area'].includes(type)){defaults.sizeX??=1;defaults.sizeY??=1;defaults.sizeZ??=1;}
  if(type==='projectile'){defaults.directionX??=0;defaults.directionY??=0;defaults.directionZ??=-1;}
  if(type==='room_portal'||type==='click_teleport'){defaults.destinationZ??=0;if(type==='click_teleport')defaults.offsetZ??=0;}
  if(type==='audio'){defaults.spatialAudio=true;defaults.minDistance=1;defaults.maxDistance=20;}
  if(type.startsWith('ui_')){defaults.worldSpace=true;defaults.depthZ??=0;defaults.billboard=true;fields.push(['worldSpace','世界空間 UI','checkbox'],['depthZ','深度 Z','number'],['billboard','面向攝影機','checkbox']);}
  if(!Object.prototype.hasOwnProperty.call(defaults,'enabled'))defaults.enabled=true;
  if(!fields.some(field=>field[0]==='enabled'))fields.unshift(['enabled','啟用','checkbox']);
  const label=THREE_D_LABELS[type]||('3D '+(base.label||registry[type]?.label||extra.label||type));
  result[id]={key:id,type,label,category:base.category||registry[type]?.category||extra.category||'其他',defaults,fields,note:''};
 }
 return Object.freeze(result);
}
const COMPONENT_DEFS=makeComponentDefinitions();
const LEGACY_COMPONENT_IDS=Object.freeze({'Mesh Renderer':'3d_mesh_renderer','3D 光源':'3d_light_point','3D 碰撞盒':'3d_box_collider','3D 剛體（實驗）':'3d_rigid_body','3D 碰撞體（實驗）':'3d_box_collider'});
function componentId(value){
 const name=String(value||'');if(LEGACY_COMPONENT_IDS[name])return LEGACY_COMPONENT_IDS[name];
 if(COMPONENT_DEFS[name])return name;const id=name.startsWith('3d_')?name:'3d_'+name;return COMPONENT_DEFS[id]?id:null;
}
function defaultComponentData(){return {};}
function normalizeComponentData(raw){
 const source=raw&&typeof raw==='object'?raw:{},out={};
 for(const [key,value] of Object.entries(source))if(value&&typeof value==='object'&&!Array.isArray(value))out[key]=JSON.parse(JSON.stringify(value));
 for(const [oldKey,newKey] of [['meshRenderer','3d_mesh_renderer'],['pointLight','3d_light_point'],['boxCollider','3d_box_collider'],['rigidbody','3d_rigid_body']]){
  if(source[oldKey]&&typeof source[oldKey]==='object'){out[newKey]={...(COMPONENT_DEFS[newKey]?.defaults||{}),...(out[newKey]||{}),...source[oldKey]};delete out[oldKey];}
 }
 for(const [name,def] of Object.entries(COMPONENT_DEFS))if(out[name])out[name]={...def.defaults,...out[name]};
 if(out['3d_gravity']?.gravity===700)out['3d_gravity'].gravity=9.81;
 if(out['3d_jump']?.jumpForce===350)out['3d_jump'].jumpForce=6.5;
 return out;
}
function makeComponentEntry(item){
 const baseType=String(item?.type||''),type='3d_'+baseType,def=COMPONENT_DEFS[type];if(!def)return null;
 return {type,baseType,label:def.label,category:def.category,icon:item.icon||'◇',description:'3D 版本：'+String(item.description||def.category+'組件')};
}
function getComponentEntries(items){
 const result=(Array.isArray(items)?items:[]).map(makeComponentEntry).filter(Boolean);
 if(!result.some(item=>item.type==='3d_mesh_renderer'))result.unshift(makeComponentEntry({type:'mesh_renderer',label:'網格渲染器',category:'渲染',icon:'◇',description:'控制網格顯示、陰影與渲染狀態'}));
 return result;
}

const state={
  active:false,mode:'firstPerson',targetId:'3d-player',selectedId:'3d-player',
  yaw:0,pitch:-.18,distance:8,fov:70,objects:[],target:{x:0,y:0,z:0},
  fixedCamera:{x:7,y:7,z:8},fixedLook:{x:0,y:0,z:0},
  editorCamera:{target:{x:0,y:0,z:0},yaw:.65,pitch:.42,distance:14},
  previewMode:false,flyActive:false,transformMode:'move',snapEnabled:false,
  lighting:{ambient:.85,intensity:2.2},keys:new Set(),drag:null,nextId:1,lastFrame:0,
  rendererError:''
};
let renderer=null;
const $=id=>document.getElementById(id),canvas=()=>$('threeDCanvas');
const vec=(x=0,y=0,z=0)=>({x:Number(x)||0,y:Number(y)||0,z:Number(z)||0});
const clamp=(n,a,b)=>Math.max(a,Math.min(b,Number(n)||0));
const clone=o=>JSON.parse(JSON.stringify(o));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function material(m){
  m=m&&typeof m==='object'?m:{};
  return {model:MATERIALS.includes(m.model)?m.model:'standard',opacity:clamp(m.opacity??1,0,1),roughness:clamp(m.roughness??.55,0,1),metalness:clamp(m.metalness??0,0,1),emissive:clamp(m.emissive??0,0,8)};
}
function newObject(type='cube',name){
  const safeType=['cube','sphere','plane','mesh'].includes(type)?type:'cube';
  const isPlane=safeType==='plane';
  return {
    id:'3d-'+state.nextId++,name:name||({cube:'立方體',sphere:'球體',plane:'平面',mesh:'匯入模型'}[safeType]||'3D 物件'),
    type:safeType,
    position:vec(),rotation:vec(),scale:isPlane?vec(5,1,5):safeType==='sphere'?vec(1.15,1.15,1.15):vec(1,1,1),
    color:'#4b9ed1',visible:true,material:material(),meshData:null,scriptText:'',commandText:'',components:[],componentData:{}
  };
}
function normalizeMeshData(raw){
  if(!raw||!Array.isArray(raw.positions)||raw.positions.length<9||raw.positions.length>900000||raw.positions.length%3!==0)return null;
  const positions=new Array(raw.positions.length);
  for(let i=0;i<raw.positions.length;i++){
    const n=Number(raw.positions[i]);
    if(!Number.isFinite(n)||Math.abs(n)>1000000)return null;
    positions[i]=n;
  }
  const dimensions=raw.sourceDimensions&&typeof raw.sourceDimensions==='object'?raw.sourceDimensions:{};
  const readDimension=key=>{const n=Number(dimensions[key]);return Number.isFinite(n)&&n>=0&&n<=1000000?n:0;};
  return {id:String(raw.id||'mesh-'+positions.length).slice(0,100),positions,sourceFormat:'obj',sourceDimensions:{x:readDimension('x'),y:readDimension('y'),z:readDimension('z')}};
}
function parseOBJ(source){
  const input=String(source??'');
  if(!input.trim())throw new Error('OBJ 檔案是空的。');
  if(input.length>20*1024*1024)throw new Error('OBJ 文字不可超過 20 MB。');
  const vertices=[],positions=[];
  const lines=input.replace(/^\uFEFF/,'').split(/\r?\n/);
  for(let lineIndex=0;lineIndex<lines.length;lineIndex++){
    const line=lines[lineIndex].trim();
    if(!line||line[0]==='#')continue;
    const fields=line.split(/\s+/),kind=fields[0];
    if(kind==='v'){
      if(fields.length<4)continue;
      const vertex=fields.slice(1,4).map(Number);
      if(!vertex.every(Number.isFinite))throw new Error('OBJ 第 '+(lineIndex+1)+' 行含有無效頂點。');
      vertices.push(vertex);
      if(vertices.length>300000)throw new Error('OBJ 頂點數量超過 300,000 上限。');
    }else if(kind==='f'){
      if(fields.length<4)continue;
      const indices=fields.slice(1).map(token=>{
        const raw=Number.parseInt(token.split('/')[0],10);
        if(!Number.isInteger(raw)||raw===0)throw new Error('OBJ 第 '+(lineIndex+1)+' 行含有無效面索引。');
        const index=raw<0?vertices.length+raw:raw-1;
        if(index<0||index>=vertices.length)throw new Error('OBJ 第 '+(lineIndex+1)+' 行引用不存在的頂點。');
        return index;
      });
      for(let i=1;i<indices.length-1;i++){
        for(const index of [indices[0],indices[i],indices[i+1]])positions.push(...vertices[index]);
        if(positions.length>900000)throw new Error('OBJ 三角面頂點數量超過 300,000 上限。');
      }
    }
  }
  if(positions.length<9)throw new Error('OBJ 沒有可匯入的三角面。請確認檔案包含 v 與 f 資料。');
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<positions.length;i+=3)for(let axis=0;axis<3;axis++){min[axis]=Math.min(min[axis],positions[i+axis]);max[axis]=Math.max(max[axis],positions[i+axis]);}
  const center=min.map((value,axis)=>(value+max[axis])/2),dimensions=max.map((value,axis)=>value-min[axis]);
  const longest=Math.max(...dimensions);
  if(!Number.isFinite(longest)||longest<=0)throw new Error('OBJ 模型尺寸無效。');
  const factor=2/longest;
  for(let i=0;i<positions.length;i+=3)for(let axis=0;axis<3;axis++)positions[i+axis]=(positions[i+axis]-center[axis])*factor;
  return {id:'obj-mesh-'+state.nextId+'-'+positions.length,positions,sourceFormat:'obj',sourceDimensions:{x:dimensions[0],y:dimensions[1],z:dimensions[2]}};
}
function importOBJText(source,name){
  const meshData=normalizeMeshData(parseOBJ(source));
  if(!meshData)throw new Error('OBJ 模型資料無效或超出支援範圍。');
  const object=newObject('mesh',String(name||'匯入 OBJ 模型').replace(/\.obj$/i,'').slice(0,80));
  object.meshData=meshData;
  object.position=vec(2,1,0);
  object.scale=vec(1,1,1);
  state.objects.push(object);
  state.selectedId=object.id;
  renderUI();draw();root.markProjectDirty?.();
  root.log?.('已匯入 OBJ 網格「'+object.name+'」；模型尺寸已正規化，可在 Inspector 調整位置、旋轉、縮放與材質。','sys');
  return object;
}
function getObject(id){return state.objects.find(o=>String(o.id)===String(id))||null;}
function clearScene(){
  state.objects=[];state.targetId='player';state.selectedId=null;state.target=vec();
  state.nextId=1;renderUI();draw();root.markProjectDirty?.();return true;
}
function targetPosition(){return getObject(state.targetId)?.position||state.target;}
function addObject(type='cube',name){
  const o=newObject(type,name),n=state.objects.length;
  o.position=vec((n%3-1)*2,type==='plane'?0:.5,Math.floor(n/3)*-2);
  state.objects.push(o);state.selectedId=o.id;renderUI();draw();root.markProjectDirty?.();return o;
}
function addLight(){
  const object=newObject('sphere','點光源');
  object.position=vec((state.objects.length%3-1)*2,2,-2);
  object.scale=vec(.22,.22,.22);object.color='#fff1c2';
  object.material=material({model:'emissive',emissive:1.4});
  object.components=['3d_mesh_renderer','3d_light_point'];
  object.componentData=normalizeComponentData({'3d_mesh_renderer':{enabled:true,castShadow:true,receiveShadow:true},'3d_light_point':{enabled:true,color:'#fff1c2',intensity:2.5,distance:14}});
  state.objects.push(object);state.selectedId=object.id;renderUI();draw();root.markProjectDirty?.();
  return object;
}
function duplicateSelected(){
  const original=getObject(state.selectedId);if(!original)return null;
  const copy=clone(original);copy.id='3d-'+state.nextId++;copy.name=String(original.name||'3D 物件')+' 副本';
  copy.position=vec(original.position.x+1,original.position.y,original.position.z+1);
  copy.meshData=original.meshData?clone(original.meshData):null;
  copy.components=Array.isArray(original.components)?original.components.slice():[];
  copy.componentData=normalizeComponentData(original.componentData);
  state.objects.push(copy);state.selectedId=copy.id;renderUI();draw();root.markProjectDirty?.();return copy;
}
function deleteSelected(){
  const object=getObject(state.selectedId);if(!object)return false;
  state.objects=state.objects.filter(item=>String(item.id)!==String(object.id));
  if(String(state.targetId)===String(object.id))state.targetId=state.objects[0]?.id||'player';
  state.selectedId=state.objects[0]?.id||null;renderUI();draw();root.markProjectDirty?.();return true;
}
function resetScene(){
  state.objects=[];
  const p=newObject('cube','玩家');p.id='3d-player';p.position=vec(0,.9,0);p.scale=vec(.8,1.8,.8);p.color='#43a879';
  p.components=['3d_wasd','3d_gravity','3d_jump','3d_rigid_body','3d_char_collider'];
  p.componentData=normalizeComponentData({'3d_wasd':{enabled:true,speed:5,moveLeft:'A',moveRight:'D',moveUp:'W',moveDown:'S',inputMode:'third_person'},'3d_gravity':{enabled:true,gravity:9.81},'3d_jump':{enabled:true,jumpForce:6.5,jumpKeys:'Space'},'3d_rigid_body':{enabled:true,bodyType:'dynamic',mass:1,gravityScale:1,drag:.02,friction:.12,restitution:0,velocityX:0,velocityY:0,velocityZ:0},'3d_char_collider':{enabled:true,isTrigger:false,friction:.6}});
  state.objects.push(p);
  const a=newObject('cube','主立方體');a.id='3d-main-cube';a.position=vec(0,.85,-3);a.scale=vec(1.7,1.7,1.7);
  a.components=['3d_box_collider'];a.componentData=normalizeComponentData({'3d_box_collider':{enabled:true,isTrigger:false,friction:.6}});state.objects.push(a);
  const b=newObject('cube','測試立方體');b.id='3d-test-cube';b.position=vec(3,.5,-1.5);b.color='#d58b53';
  b.components=['3d_box_collider'];b.componentData=normalizeComponentData({'3d_box_collider':{enabled:true,isTrigger:false,friction:.6}});state.objects.push(b);
  const s=newObject('sphere','小型球體');s.id='3d-small-sphere';s.position=vec(-2,.65,-2);s.scale=vec(.65,.65,.65);s.color='#75b987';
  s.components=['3d_box_collider'];s.componentData=normalizeComponentData({'3d_box_collider':{enabled:true,isTrigger:false,friction:.6}});state.objects.push(s);
  state.nextId=1;state.targetId=p.id;state.selectedId=p.id;state.target=vec();renderUI();draw();
}
function camera(){
  const t=targetPosition();
  if(state.mode==='fixed')return{position:clone(state.fixedCamera),look:clone(state.fixedLook),fov:55};
  if(state.mode==='firstPerson'){
    const cp=Math.cos(state.pitch),sp=Math.sin(state.pitch);
    return{position:vec(t.x,t.y+.65,t.z),look:vec(t.x+Math.sin(state.yaw)*cp,t.y+.65+sp,t.z-Math.cos(state.yaw)*cp),fov:state.fov};
  }
  const h=Math.cos(state.pitch)*state.distance;
  return{position:vec(t.x-Math.sin(state.yaw)*h,t.y+Math.sin(state.pitch)*state.distance+2,t.z+Math.cos(state.yaw)*h),look:vec(t.x,t.y+.8,t.z),fov:60};
}
function isEditorViewport(){
  const body=root.document?.body;
  return state.active&&!state.previewMode&&!body?.classList?.contains?.('game-mode');
}
function editorCameraPose(){
  const c=state.editorCamera,cp=Math.cos(c.pitch),distance=c.distance;
  return {
    position:vec(c.target.x+Math.sin(c.yaw)*cp*distance,c.target.y+Math.sin(c.pitch)*distance,c.target.z+Math.cos(c.yaw)*cp*distance),
    look:clone(c.target),fov:60
  };
}
function clearRuntimeBodies(){for(const object of state.objects)delete object._plume3DRuntime;}
function setPreviewMode(value){
  state.previewMode=!!value;state.keys.clear();state.flyActive=false;state.drag=null;
  clearRuntimeBodies();draw();return state.previewMode;
}
function focusSelected(){
  const o=getObject(state.selectedId);if(!o)return false;
  state.editorCamera.target=clone(o.position);
  state.editorCamera.distance=clamp(Math.max(o.scale.x,o.scale.y,o.scale.z)*4.5,3,200);
  draw();return true;
}
function draw(){
  if(!renderer||!state.active)return false;
  const cameraState=isEditorViewport()?editorCameraPose():camera();
  renderer.syncObjects?.(state.objects,state.selectedId,isEditorViewport()?'editor':state.mode,state.targetId,isEditorViewport()?state.transformMode:'select');
  renderer.updateCamera?.(cameraState);
  renderer.updateLighting?.(state.lighting);
  renderer.render?.();
  return true;
}
function attachRenderer(instance){
  if(!instance||typeof instance.render!=='function')throw new TypeError('PlumeCore3D renderer is invalid.');
  renderer=instance;state.rendererError='';draw();return true;
}
function rendererFailed(error){
  state.rendererError=String(error?.message||error||'WebGL 初始化失敗');
  const stage=$('canvasStage');if(!stage)return;
  let note=$('threeDRendererError');
  if(!note){note=root.document.createElement('div');note.id='threeDRendererError';note.className='three-d-renderer-error';stage.appendChild(note);}
  note.textContent='3D 渲染器啟動失敗：'+state.rendererError;
}
function renderHierarchy(){
  const p=$('threeDHierarchyPanel'),l=$('threeDObjectList');if(!p||!l)return;
  l.innerHTML=state.objects.map(o=>'<div class="tree-item '+(o.id===state.selectedId?'selected':'')+'" data-three-d-id="'+esc(o.id)+'"><span>◇</span><span>'+esc(o.name)+'</span><small class="tree-node-type">'+esc(o.type)+'</small></div>').join('');
  const n=$('threeDObjectCount');if(n)n.textContent=String(state.objects.length);
}
function field(id,value){const e=$(id);if(e&&String(e.value)!==String(value))e.value=value;}
function renderComponentCards(object){
  const container=$('threeDComponentCards');if(!container)return;
  if(!object){container.innerHTML='';return;}
  const cards=[];
  for(const name of object.components||[]){
    const def=COMPONENT_DEFS[name];if(!def)continue;
    const data=object.componentData?.[def.key]||def.defaults;
    const inputAttrs=key=>' data-three-d-component="'+esc(name)+'" data-three-d-key="'+esc(key)+'"';
    const controls=def.fields.map(field=>{
      const [key,label,type,options]=field,value=data[key]??def.defaults[key]??'';
      if(type==='checkbox')return '<label class="three-d-component-check"><input type="checkbox"'+inputAttrs(key)+' '+(value?'checked':'')+'>'+esc(label)+'</label>';
      if(type==='select'||type==='room'||type==='object'){
        let values=Array.isArray(options)?options.slice():[];
        if(type==='room')values=typeof RoomSystem!=='undefined'?RoomSystem.getRooms().map(room=>room.id):[];
        if(type==='object')values=state.objects.map(item=>item.name);
        const choices=values.map(option=>{
          const roomInfo=type==='room'&&typeof RoomSystem!=='undefined'?RoomSystem.getRoom?.(option):null;
          const caption=type==='room'?(roomInfo?.name||option):option;
          return '<option value="'+esc(option)+'" '+(String(option)===String(value)?'selected':'')+'>'+esc(caption)+'</option>';
        }).join('');
        return '<label>'+esc(label)+'<select'+inputAttrs(key)+'><option value="">未指定</option>'+choices+'</select></label>';
      }
      const inputType=type==='color'?'color':type==='number'?'number':type==='range'?'range':'text';
      return '<label>'+esc(label)+'<input type="'+inputType+'"'+inputAttrs(key)+' value="'+esc(value)+'"></label>';
    }).join('');
    let note=def.note||'';
    if(['3d_rigid_body','3d_box_collider','3d_wall_collider','3d_char_collider','3d_trigger_area'].includes(name))note=note||'Play 模式支援基本 3D 重力與 AABB 碰撞；旋轉網格以軸對齊範圍近似，Trigger 事件尚未接入。';
    cards.push('<section class="three-d-component-card"><header><b>'+esc(def.label)+'</b><button type="button" data-three-d-remove="'+esc(name)+'">移除</button></header><div class="three-d-component-controls">'+controls+'</div>'+(note?'<small class="three-d-component-note">'+esc(note)+'</small>':'')+'</section>');
  }
  container.innerHTML=cards.join('')||'<span class="comp-tip">尚未新增組件，請使用左側「新增組件」。</span>';
}
function updateComponentSetting(name,key,value){
  const object=getObject(state.selectedId),def=COMPONENT_DEFS[name];if(!object||!def)return false;
  object.componentData=normalizeComponentData(object.componentData);
  const data=object.componentData[def.key]||(object.componentData[def.key]={...def.defaults});
  const field=def.fields.find(item=>item[0]===key),type=field?.[2]||'text';
  if(type==='checkbox')data[key]=!!value;
  else if(type==='number'||type==='range'){const n=Number(value);if(!Number.isFinite(n))return false;data[key]=n;}
  else if(type==='color'){if(!/^#[0-9a-f]{6}$/i.test(String(value)))return false;data[key]=String(value);}
  else data[key]=String(value);
  renderComponentCards(object);draw();root.markProjectDirty?.();return true;
}
function renderInspector(){
  field('threeDCameraMode',state.mode);
  const o=getObject(state.selectedId),wrap=$('threeDObjectProperties');if(wrap)wrap.hidden=!o;
  if(o){
    field('threeDName',o.name);
    ['x','y','z'].forEach(k=>{
      const K=k.toUpperCase();
      field('threeDPos'+K,o.position[k]);field('threeDRot'+K,o.rotation[k]);field('threeDScale'+K,o.scale[k]);
    });
    field('threeDColor',o.color);field('threeDMaterial',o.material.model);
    field('threeDOpacity',o.material.opacity);field('threeDRoughness',o.material.roughness);
    field('threeDMetalness',o.material.metalness);field('threeDEmissive',o.material.emissive);
    field('threeDScript',o.scriptText);field('threeDCommand',o.commandText);
  }
  renderComponentCards(o);
  ['x','y','z'].forEach(k=>{const K=k.toUpperCase();field('threeDCamera'+K,state.fixedCamera[k]);field('threeDLook'+K,state.fixedLook[k]);});
  field('threeDLightingAmbient',state.lighting.ambient);field('threeDLightingIntensity',state.lighting.intensity);
  const fixed=$('threeDFixedCameraFields');if(fixed)fixed.hidden=state.mode!=='fixed';
  const target=$('threeDCameraTargetLabel');if(target)target.textContent=getObject(state.targetId)?.name||state.targetId;
}
function renderTargets(){
  const e=$('threeDCameraTarget');if(!e)return;
  const opts=state.objects.map(o=>({id:o.id,name:o.name}));
  if(!opts.some(o=>o.id===state.targetId))opts.unshift({id:'player',name:'虛擬玩家目標'});
  e.innerHTML=opts.map(o=>'<option value="'+esc(o.id)+'">'+esc(o.name)+'</option>').join('');
  e.value=state.targetId;
}
function renderTransformTools(){
  const group=$('threeDTransformTools');if(!group)return;
  const buttons=group.querySelectorAll?.('[data-three-d-tool]')||[];
  for(const button of buttons){
    const selected=button.dataset.threeDTool===state.transformMode;
    button.classList?.toggle?.('active',selected);
    button.setAttribute?.('aria-pressed',selected?'true':'false');
  }
  const snap=$('threeDSnapToggle');
  if(snap){snap.textContent=state.snapEnabled?'吸附：開':'吸附：關';snap.classList?.toggle?.('active',state.snapEnabled);snap.setAttribute?.('aria-pressed',state.snapEnabled?'true':'false');}
}
function setTransformMode(mode){
  if(!['select','move','rotate','scale'].includes(mode))return false;
  state.transformMode=mode;renderTransformTools();draw();root.markProjectDirty?.();return true;
}
function setSnapEnabled(value){
  state.snapEnabled=typeof value==='boolean'?value:!state.snapEnabled;
  renderTransformTools();root.markProjectDirty?.();return state.snapEnabled;
}
function renderUI(){renderHierarchy();renderInspector();renderTargets();renderTransformTools();}
function selectObject(id){
  if(!getObject(id))return false;
  state.selectedId=String(id);renderUI();draw();return true;
}
function setCameraMode(mode){
  if(!MODES[mode])return false;
  state.mode=mode;
  const e=$('threeDCameraMode');if(e)e.value=mode;
  renderInspector();draw();root.markProjectDirty?.();return true;
}
function bindTarget(id){
  const next=String(id||'player');
  if(next!=='player'&&!getObject(next))return false;
  state.targetId=next;renderInspector();renderTargets();draw();root.markProjectDirty?.();return true;
}
function toggleMode(force){
  const next=typeof force==='boolean'?force:!state.active;
  if(next===state.active){draw();return state.active;}
  state.active=next;
  const stage=$('canvasStage'),hierarchy=$('hierarchy'),inspector=$('inspector'),twoD=$('inspector-content'),threeD=$('threeDInspectorContent');
  if(stage)stage.classList.toggle('three-d-active',state.active);
  const viewport=$('viewport');if(viewport)viewport.classList.toggle('three-d-workspace-active',state.active);
  if(hierarchy)hierarchy.classList.toggle('three-d-hierarchy-active',state.active);
  const hierarchyPanel=$('threeDHierarchyPanel');if(hierarchyPanel)hierarchyPanel.hidden=!state.active;
  if(inspector)inspector.classList.toggle('three-d-inspector-active',state.active);
  if(state.active){
    state.previousInspectorDisplay=twoD?.style.display||'none';
    if(twoD)twoD.style.display='none';
    if(threeD)threeD.hidden=false;
    renderUI();
  }else{
    state.previewMode=false;state.keys.clear();state.drag=null;clearRuntimeBodies();
    if(twoD)twoD.style.display=state.previousInspectorDisplay||'none';
    if(threeD)threeD.hidden=true;
  }
  ['threeDCameraMode','threeDCameraTarget','threeDTransformTools','threeDAddCube','threeDAddSphere','threeDAddPlane','threeDAddLight','threeDDuplicateSelected','threeDDeleteSelected','threeDImportObj'].forEach(id=>{const e=$(id);if(e)e.hidden=!state.active;});
  const c=canvas();if(c)c.hidden=!state.active;
  const physicsDebugButton=$('physicsDebugToggle');
  if(physicsDebugButton)physicsDebugButton.hidden=state.active;
  if(state.active)root.togglePhysicsDebug?.(false);
  draw();return state.active;
}
function updateObjectField(key,value){
  const o=getObject(state.selectedId);if(!o)return false;
  if(key==='name')o.name=String(value).slice(0,80);
  else if(key==='color')o.color=/^#[0-9a-f]{6}$/i.test(value)?value:'#4b9ed1';
  else if(key==='material')o.material.model=MATERIALS.includes(value)?value:'standard';
  else if(key==='scriptText')o.scriptText=String(value);
  else if(key==='commandText')o.commandText=String(value).replace(/[\r\n]+/g,' ').trim();
  else if(['opacity','roughness','metalness','emissive'].includes(key))o.material[key]=clamp(value,0,key==='emissive'?8:1);
  else{
    const m=key.match(/^(position|rotation|scale)\.([xyz])$/);if(!m)return false;
    const n=Number(value);if(!Number.isFinite(n))return false;
    o[m[1]][m[2]]=m[1]==='scale'?Math.max(.01,Math.min(100,n)):Math.max(-100000,Math.min(100000,n));
  }
  renderHierarchy();draw();root.markProjectDirty?.();return true;
}
function updateFixed(kind,axis,value){
  const n=Number(value);if(!Number.isFinite(n)||!['x','y','z'].includes(axis))return false;
  (kind==='camera'?state.fixedCamera:state.fixedLook)[axis]=Math.max(-100000,Math.min(100000,n));
  draw();root.markProjectDirty?.();return true;
}
function setLighting(key,value){
  if(!['ambient','intensity'].includes(key))return false;
  state.lighting[key]=clamp(value,0,4);draw();root.markProjectDirty?.();return true;
}
function attachComponent(name){
  const id=componentId(name),def=id&&COMPONENT_DEFS[id];if(!def)return false;
  let object=getObject(state.selectedId);if(!object)object=addObject('cube','新 3D 物件');
  if(!Array.isArray(object.components))object.components=[];
  if(!object.components.includes(id))object.components.push(id);
  object.componentData=normalizeComponentData(object.componentData);
  if(!object.componentData[id])object.componentData[id]={...def.defaults};
  renderInspector();draw();root.markProjectDirty?.();return object;
}
function removeComponent(name){
  const id=componentId(name)||String(name||''),object=getObject(state.selectedId);
  if(!object||!object.components?.includes(id))return false;
  object.components=object.components.filter(item=>item!==id);
  renderInspector();draw();root.markProjectDirty?.();return true;
}
function down(e){
  if(!isEditorViewport())return;
  const button=Number(e.button??0);
  if(button===0&&!e.altKey&&state.transformMode!=='select'){
    const handle=renderer?.pickTransformHandle?.(e.clientX,e.clientY);
    const object=getObject(state.selectedId);
    const dragInfo=handle&&renderer?.getTransformDragInfo?.(handle.axis,state.transformMode);
    if(object&&dragInfo){
      state.drag={x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,moved:false,button,mode:'transform',transformMode:state.transformMode,axis:handle.axis,screenVector:clone(dragInfo.screenVector),axisVector:clone(dragInfo.axisVector),gizmoScale:Number(dragInfo.scale)||1,startPosition:clone(object.position),startRotation:clone(object.rotation),startScale:clone(object.scale)};
      canvas()?.setPointerCapture?.(e.pointerId);e.preventDefault?.();return;
    }
  }
  let mode='select';
  if(button===2)mode='rotate';
  else if(button===1)mode='pan';
  else if(button===0&&e.altKey)mode='rotate';
  else if(button!==0)return;
  state.drag={x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,moved:false,button,mode};
  state.flyActive=mode==='rotate'&&button===2;
  canvas()?.setPointerCapture?.(e.pointerId);
  if(mode!=='select')e.preventDefault?.();
}
function move(e){
  if(!state.drag||!isEditorViewport())return;
  const dx=e.clientX-state.drag.lastX,dy=e.clientY-state.drag.lastY;
  state.drag.lastX=e.clientX;state.drag.lastY=e.clientY;
  if(Math.abs(e.clientX-state.drag.x)+Math.abs(e.clientY-state.drag.y)>4)state.drag.moved=true;
  if(!state.drag.moved)return;
  if(state.drag.mode==='transform'){
    const drag=state.drag,object=getObject(state.selectedId);if(!object)return;
    const v=drag.screenVector||{x:0,y:0},denominator=v.x*v.x+v.y*v.y;if(denominator<1)return;
    const progress=((e.clientX-drag.x)*v.x+(e.clientY-drag.y)*v.y)/denominator;if(!Number.isFinite(progress))return;
    const axis=drag.axis,amount=progress*drag.gizmoScale;
    if(drag.transformMode==='move'){
      const next={...drag.startPosition};
      for(const key of ['x','y','z']){const direction=Number(drag.axisVector[key])||0;if(Math.abs(direction)<0.0001)continue;let value=drag.startPosition[key]+direction*amount;if(state.snapEnabled)value=Math.round(value/.5)*.5;next[key]=value;}
      object.position=next;
    }else if(drag.transformMode==='rotate'){
      let value=drag.startRotation[axis]+progress*180/Math.PI;if(state.snapEnabled)value=Math.round(value/15)*15;object.rotation={...drag.startRotation,[axis]:value};
    }else if(drag.transformMode==='scale'){
      let value=Math.max(.01,drag.startScale[axis]+amount);if(state.snapEnabled)value=Math.max(.01,Math.round(value/.1)*.1);object.scale={...drag.startScale,[axis]:value};
    }
    renderInspector();draw();root.markProjectDirty?.();return;
  }
  const c=state.editorCamera;
  if(state.drag.mode==='rotate'){
    c.yaw-=dx*.006;
    c.pitch=clamp(c.pitch+dy*.005,-1.45,1.45);
  }else if(state.drag.mode==='pan'){
    const units=c.distance*.0015,rightX=Math.cos(c.yaw),rightZ=-Math.sin(c.yaw);
    c.target.x-=rightX*dx*units;
    c.target.z-=rightZ*dx*units;
    c.target.y+=dy*units;
  }
  if(state.drag.mode!=='select')draw();
}
function up(e){
  if(!state.drag)return;
  const drag=state.drag;state.drag=null;
  if(drag.button===2){state.flyActive=false;state.keys.clear();}
  if(drag.mode==='select'&&!drag.moved&&renderer?.pick){
    const id=renderer.pick(e.clientX,e.clientY);
    if(id)selectObject(id);
  }
  draw();
}
function key(e,on){
  if(!state.active||/INPUT|TEXTAREA|SELECT/.test(e.target?.tagName||''))return;
  const k=normalizeInputKey(e.code==='Space'?'space':e.key);
  if(isEditorViewport()){
    if(k==='f'&&on&&!e.repeat){focusSelected();e.preventDefault?.();return;}
    if(on&&!e.repeat&&!state.flyActive){const tools={q:'select',w:'move',e:'rotate',r:'scale'};if(tools[k]){setTransformMode(tools[k]);e.preventDefault?.();return;}}
    if(!state.flyActive||!['w','a','s','d','q','e','shift'].includes(k))return;
    if(on){state.keys.add(k);e.preventDefault?.();}else state.keys.delete(k);
    return;
  }
  if(!state.previewMode||!runtimeInputKeySet().has(k))return;
  if(on){state.keys.add(k);e.preventDefault?.();}else state.keys.delete(k);
}
const RUNTIME_COLLIDERS=['3d_char_collider','3d_box_collider','3d_wall_collider'];
const RUNTIME_EPSILON=0.00001;
const RUNTIME_GROUND_Y=0;
function normalizeInputKey(value){const key=String(value??'').trim().toLowerCase();return !key||key===' '||key==='spacebar'?'space':key;}
function configuredKeys(value){return String(value??'').split(/[,\s]+/).map(normalizeInputKey).filter(Boolean);}
function componentRuntimeData(object,name){
  if(!object?.components?.includes(name))return null;
  return {...(COMPONENT_DEFS[name]?.defaults||{}),...(object.componentData?.[name]||{})};
}
function activeCollider(object){
  for(const name of RUNTIME_COLLIDERS){const data=componentRuntimeData(object,name);if(data&&data.enabled!==false&&data.isTrigger!==true)return{name,data};}
  return null;
}
function runtimeBounds(object,position=object?.position){
  const collider=activeCollider(object);if(!collider||!position)return null;
  const sx=Math.max(.01,Math.abs(Number(object.scale?.x)||1)),sy=Math.max(.01,Math.abs(Number(object.scale?.y)||1)),sz=Math.max(.01,Math.abs(Number(object.scale?.z)||1));
  const sizeX=Math.max(.01,Number(collider.data.sizeX??1)||1),sizeY=Math.max(.01,Number(collider.data.sizeY??1)||1),sizeZ=Math.max(.01,Number(collider.data.sizeZ??1)||1);
  const half=object.type==='plane'?{x:sx*sizeX*.5,y:.025,z:sz*sizeZ*.5}:{x:sx*sizeX*.5,y:sy*sizeY*.5,z:sz*sizeZ*.5};
  const center={x:Number(position.x)||0,y:Number(position.y)||0,z:Number(position.z)||0};
  return{half,min:{x:center.x-half.x,y:center.y-half.y,z:center.z-half.z},max:{x:center.x+half.x,y:center.y+half.y,z:center.z+half.z},data:collider.data};
}
function overlapsOnOtherAxes(a,b,axis){
  for(const key of ['x','y','z']){if(key===axis)continue;if(a.max[key]<=b.min[key]+RUNTIME_EPSILON||a.min[key]>=b.max[key]-RUNTIME_EPSILON)return false;}
  return true;
}
function runtimeBodyData(object){const body=componentRuntimeData(object,'3d_rigid_body');return body&&body.enabled!==false?body:null;}
function runtimeControlledObject(){
  const selected=getObject(state.targetId),selectedMovement=componentRuntimeData(selected,'3d_wasd');
  if(selectedMovement&&selectedMovement.enabled!==false)return selected;
  return state.objects.find(object=>{const movement=componentRuntimeData(object,'3d_wasd');return movement&&movement.enabled!==false;})||null;
}
function runtimeInputKeySet(){
  const keys=new Set(['shift']),object=runtimeControlledObject(),wasd=componentRuntimeData(object,'3d_wasd'),jump=componentRuntimeData(object,'3d_jump'),inversion=componentRuntimeData(object,'3d_gravity_inversion');
  if(wasd)for(const field of ['moveLeft','moveRight','moveUp','moveDown'])for(const key of configuredKeys(wasd[field]))keys.add(key);
  if(jump&&jump.enabled!==false)for(const key of configuredKeys(jump.jumpKeys||'Space'))keys.add(key);
  if(inversion&&inversion.enabled!==false)for(const key of configuredKeys(inversion.toggleKey||'G'))keys.add(key);
  return keys;
}
function ensureRuntimeBody(object,body){
  if(!object._plume3DRuntime)object._plume3DRuntime={velocity:{x:Number(body.velocityX)||0,y:Number(body.velocityY)||0,z:Number(body.velocityZ)||0},grounded:false,jumpHeld:false,inversionHeld:false};
  return object._plume3DRuntime;
}
function moveRuntimeAxis(object,axis,delta,obstacles,runtime,body){
  if(Math.abs(delta)<RUNTIME_EPSILON)return false;
  const start=Number(object.position[axis])||0,startBounds=runtimeBounds(object);
  if(!startBounds){object.position[axis]=start+delta;return false;}
  let candidate=start+delta,hit=false,groundHit=false;
  for(const otherObject of obstacles){
    if(otherObject===object)continue;
    const other=runtimeBounds(otherObject);if(!other)continue;
    const probe=runtimeBounds(object,{...object.position,[axis]:candidate});
    if(!probe||!overlapsOnOtherAxes(probe,other,axis))continue;
    if(delta>0&&startBounds.max[axis]<=other.min[axis]+RUNTIME_EPSILON&&probe.max[axis]>other.min[axis]){
      const allowed=other.min[axis]-startBounds.half[axis];if(allowed<candidate){candidate=allowed;hit=true;}
    }else if(delta<0&&startBounds.min[axis]>=other.max[axis]-RUNTIME_EPSILON&&probe.min[axis]<other.max[axis]){
      const allowed=other.max[axis]+startBounds.half[axis];if(allowed>candidate){candidate=allowed;hit=true;}
    }
  }
  const finalBounds=runtimeBounds(object,{...object.position,[axis]:candidate});
  if(axis==='y'&&delta<0&&startBounds.min.y>=RUNTIME_GROUND_Y-RUNTIME_EPSILON&&finalBounds?.min.y<RUNTIME_GROUND_Y){
    candidate=RUNTIME_GROUND_Y+startBounds.half.y;groundHit=true;
  }
  object.position[axis]=candidate;
  if(hit||groundHit){
    const restitution=Math.max(0,Math.min(1,Number(body.restitution)||0)),incoming=runtime.velocity[axis];
    runtime.velocity[axis]=(axis==='y'&&delta<0&&incoming<-.5)?incoming*-restitution:0;
    if(axis==='y'&&delta<0)runtime.grounded=true;
    return true;
  }
  return false;
}
function step(delta=1/60){
  if(!state.active||!state.previewMode)return false;
  const dt=Math.max(.0001,Math.min(.05,Number(delta)||1/60)),controlled=runtimeControlledObject(),wasd=componentRuntimeData(controlled,'3d_wasd'),keys=state.keys;
  const dynamicObjects=state.objects.filter(object=>{const body=runtimeBodyData(object);return body&&body.bodyType!=='static'&&(body.bodyType==='dynamic'||body.bodyType==='kinematic');});
  for(const object of dynamicObjects){
    const body=runtimeBodyData(object),runtime=ensureRuntimeBody(object,body),velocity=runtime.velocity,isControlled=object===controlled&&wasd&&wasd.enabled!==false;
    const jump=componentRuntimeData(object,'3d_jump'),gravity=componentRuntimeData(object,'3d_gravity'),inversion=componentRuntimeData(object,'3d_gravity_inversion'),collider=activeCollider(object);
    if(inversion&&inversion.enabled!==false){
      const inversionKey=configuredKeys(inversion.toggleKey||'G')[0]||'g',pressed=keys.has(inversionKey);
      if(pressed&&!runtime.inversionHeld&&object.componentData?.['3d_gravity_inversion']){
        object.componentData['3d_gravity_inversion'].inverted=!object.componentData['3d_gravity_inversion'].inverted;
        inversion.inverted=object.componentData['3d_gravity_inversion'].inverted;
      }
      runtime.inversionHeld=pressed;
    }else runtime.inversionHeld=false;
    if(isControlled){
      const forward=(configuredKeys(wasd.moveUp||'W').some(key=>keys.has(key))?1:0)-(configuredKeys(wasd.moveDown||'S').some(key=>keys.has(key))?1:0);
      const side=(configuredKeys(wasd.moveRight||'D').some(key=>keys.has(key))?1:0)-(configuredKeys(wasd.moveLeft||'A').some(key=>keys.has(key))?1:0),length=Math.hypot(forward,side)||1;
      if(forward||side){
        const mode=String(wasd.inputMode||'third_person');let dx,dz;
        if(mode==='topdown'){dx=side/length;dz=-forward/length;}
        else{const yaw=state.mode==='fixed'?0:state.yaw;dx=(Math.sin(yaw)*forward+Math.cos(yaw)*side)/length;dz=(-Math.cos(yaw)*forward+Math.sin(yaw)*side)/length;}
        const rawSpeed=Number(wasd.speed),speed=Math.max(0,Math.min(100,Number.isFinite(rawSpeed)?rawSpeed:5));
        velocity.x=dx*speed;velocity.z=dz*speed;
        if(mode==='third_person')object.rotation.y=Math.atan2(dx,-dz)*180/Math.PI;
      }else{
        const friction=Math.max(0,Number(collider?.data?.friction)||0),drag=Math.max(0,Number(body.drag)||0),damping=Math.exp(-(drag+friction*10)*dt);
        velocity.x*=damping;velocity.z*=damping;
      }
    }
    const jumpKeys=jump&&jump.enabled!==false?configuredKeys(jump.jumpKeys||'Space'):[];
    const jumpDown=!!jumpKeys.length&&jumpKeys.some(key=>keys.has(key));
    if(jump&&jump.enabled!==false&&jumpDown&&!runtime.jumpHeld&&runtime.grounded){
      const rawJump=Number(jump.jumpForce);velocity.y=Math.max(0,Math.min(100,Number.isFinite(rawJump)?rawJump:6.5));runtime.grounded=false;
    }
    runtime.jumpHeld=jumpDown;
    if(gravity&&gravity.enabled!==false&&body.bodyType!=='kinematic'){
      const rawGravity=Number(gravity.gravity),magnitude=Math.max(0,Math.min(200,Number.isFinite(rawGravity)?rawGravity:9.81))*Math.max(0,Number(body.gravityScale)||0);
      velocity.y+=(inversion?.inverted?1:-1)*magnitude*dt;
    }
    const drag=Math.max(0,Number(body.drag)||0);if(drag>0)velocity.y*=Math.exp(-drag*dt);
    runtime.grounded=false;
    const obstacles=state.objects.filter(other=>{
      if(other===object||other.visible===false||!activeCollider(other))return false;
      const otherBody=runtimeBodyData(other);return !otherBody||otherBody.bodyType!=='dynamic';
    });
    for(const axis of ['x','z','y'])moveRuntimeAxis(object,axis,velocity[axis]*dt,obstacles,runtime,body);
  }
  return true;
}
function tick(now){
  if(state.active&&state.previewMode)draw();
  else if(state.active&&state.keys.size&&isEditorViewport()&&state.flyActive){
    const dt=state.lastFrame?Math.min(.05,(now-state.lastFrame)/1000):.016;
    const c=state.editorCamera,cp=Math.cos(c.pitch),forward=state.keys.has('w')?1:0,back=state.keys.has('s')?1:0;
    const strafe=(state.keys.has('d')?1:0)-(state.keys.has('a')?1:0),vertical=(state.keys.has('e')?1:0)-(state.keys.has('q')?1:0);
    const longitudinal=forward-back,fx=-Math.sin(c.yaw)*cp,fz=-Math.cos(c.yaw)*cp,fy=-Math.sin(c.pitch);
    const rx=Math.cos(c.yaw),rz=-Math.sin(c.yaw),length=Math.hypot(longitudinal,strafe,vertical)||1;
    const speed=Math.max(3,c.distance*.45)*(state.keys.has('shift')?2.5:1)*dt;
    c.target.x+=(fx*longitudinal+rx*strafe)/length*speed;
    c.target.y+=(fy*longitudinal+vertical)/length*speed;
    c.target.z+=(fz*longitudinal+rz*strafe)/length*speed;
    draw();
  }
  state.lastFrame=now||0;root.requestAnimationFrame?.(tick);
}
function serialize(){
  return{
    version:'0.6.0',mode:state.mode,targetId:state.targetId,selectedId:state.selectedId,transformMode:state.transformMode,snapEnabled:state.snapEnabled,
    yaw:state.yaw,pitch:state.pitch,distance:state.distance,fov:state.fov,
    target:clone(state.target),fixedCamera:clone(state.fixedCamera),fixedLook:clone(state.fixedLook),
    lighting:clone(state.lighting),editorCamera:clone(state.editorCamera),
    objects:state.objects.map(o=>({
      id:o.id,name:o.name,type:o.type,position:clone(o.position),rotation:clone(o.rotation),scale:clone(o.scale),
      color:o.color,visible:o.visible!==false,material:material(o.material),meshData:o.meshData?clone(o.meshData):null,
      scriptText:o.scriptText||'',commandText:o.commandText||'',components:o.components.map(componentId).filter(Boolean),componentData:clone(normalizeComponentData(o.componentData))
    }))
  };
}
function load(data){
  if(!data||typeof data!=='object'){resetScene();return false;}
  state.objects=(Array.isArray(data.objects)?data.objects:[]).slice(0,10000).filter(o=>o&&typeof o==='object').map((raw,i)=>{
    const meshData=raw.type==='mesh'?normalizeMeshData(raw.meshData):null;
    const o=newObject(meshData?'mesh':raw.type,raw.name);
    o.id=String(raw.id||('3d-loaded-'+i));o.name=String(raw.name||'3D 物件').slice(0,80);
    o.type=meshData?'mesh':(['cube','sphere','plane'].includes(raw.type)?raw.type:'cube');
    o.meshData=meshData;
    o.position=vec(raw.position?.x,raw.position?.y,raw.position?.z);
    o.rotation=vec(raw.rotation?.x,raw.rotation?.y,raw.rotation?.z);
    o.scale=vec(raw.scale?.x??1,raw.scale?.y??1,raw.scale?.z??1);
    o.scale.x=Math.max(.01,o.scale.x);o.scale.y=Math.max(.01,o.scale.y);o.scale.z=Math.max(.01,o.scale.z);
    o.color=/^#[0-9a-f]{6}$/i.test(String(raw.color||''))?raw.color:'#4b9ed1';
    o.visible=raw.visible!==false;o.material=material(raw.material);
    o.scriptText=String(raw.scriptText||'');o.commandText=String(raw.commandText||'');
    o.components=Array.isArray(raw.components)?raw.components.filter(x=>typeof x==='string').slice(0,128).map(name=>componentId(name)||name):[];
    o.componentData=normalizeComponentData(raw.componentData);
    for(const name of o.components)if(COMPONENT_DEFS[name]&&!o.componentData[name])o.componentData[name]={...COMPONENT_DEFS[name].defaults};
    return o;
  });
  state.mode=MODES[data.mode]?data.mode:'firstPerson';
  state.transformMode=['select','move','rotate','scale'].includes(data.transformMode)?data.transformMode:'move';
  state.snapEnabled=!!data.snapEnabled;
  state.targetId=getObject(data.targetId)?String(data.targetId):'player';
  state.selectedId=getObject(data.selectedId)?String(data.selectedId):(state.objects[0]?.id||null);
  state.yaw=Number.isFinite(Number(data.yaw))?Number(data.yaw):0;
  state.pitch=clamp(data.pitch??-.18,-1.45,1.45);
  state.distance=clamp(data.distance??8,2,100);state.fov=clamp(data.fov??70,35,100);
  state.target=vec(data.target?.x,data.target?.y,data.target?.z);
  state.fixedCamera=vec(data.fixedCamera?.x??7,data.fixedCamera?.y??7,data.fixedCamera?.z??8);
  state.fixedLook=vec(data.fixedLook?.x,data.fixedLook?.y,data.fixedLook?.z);
  if(data.lighting){state.lighting.ambient=clamp(data.lighting.ambient??.85,0,4);state.lighting.intensity=clamp(data.lighting.intensity??2.2,0,4);}
  if(data.editorCamera){state.editorCamera={target:vec(data.editorCamera.target?.x,data.editorCamera.target?.y,data.editorCamera.target?.z),yaw:Number(data.editorCamera.yaw)||.65,pitch:clamp(data.editorCamera.pitch??.42,-1.45,1.45),distance:clamp(data.editorCamera.distance??14,1.5,500)};}
  state.nextId=state.objects.length+1;renderUI();draw();return true;
}
function init(){
  const c=canvas();
  if(c){
    c.addEventListener('pointerdown',down);c.addEventListener('pointermove',move);
    c.addEventListener('pointerup',up);
    const cancelDrag=()=>{state.drag=null;state.flyActive=false;state.keys.clear();};
    c.addEventListener('pointercancel',cancelDrag);c.addEventListener('lostpointercapture',cancelDrag);
    c.addEventListener('contextmenu',e=>{if(isEditorViewport())e.preventDefault();});
    c.addEventListener('wheel',e=>{
      if(isEditorViewport()){
        e.preventDefault();
        state.editorCamera.distance=clamp(state.editorCamera.distance*Math.exp(e.deltaY*.001),1.5,500);
        draw();return;
      }
      if(!state.active||state.mode==='fixed')return;
      e.preventDefault();
      if(state.mode==='thirdPerson')state.distance=clamp(state.distance*Math.exp(e.deltaY*.001),2,100);
      else state.fov=clamp(state.fov+Math.sign(e.deltaY)*2,35,100);
      draw();
    },{passive:false});
  }
  const list=$('threeDObjectList');
  if(list)list.onclick=e=>{const item=e.target?.closest?.('[data-three-d-id]');if(item)selectObject(item.dataset.threeDId);};
  const bind=(id,fn,event='input')=>$(id)?.addEventListener(event,fn);
  bind('threeDName',e=>updateObjectField('name',e.target.value));
  bind('threeDTransformTools',e=>{const tool=e.target?.closest?.('[data-three-d-tool]');if(tool)setTransformMode(tool.dataset.threeDTool);if(e.target?.closest?.('#threeDSnapToggle'))setSnapEnabled();},'click');
  ['X','Y','Z'].forEach(k=>{
    const axis=k.toLowerCase();
    bind('threeDPos'+k,e=>updateObjectField('position.'+axis,e.target.value));
    bind('threeDRot'+k,e=>updateObjectField('rotation.'+axis,e.target.value));
    bind('threeDScale'+k,e=>updateObjectField('scale.'+axis,e.target.value));
    bind('threeDCamera'+k,e=>updateFixed('camera',axis,e.target.value));
    bind('threeDLook'+k,e=>updateFixed('look',axis,e.target.value));
  });
  bind('threeDColor',e=>updateObjectField('color',e.target.value),'change');
  bind('threeDMaterial',e=>updateObjectField('material',e.target.value),'change');
  ['Opacity','Roughness','Metalness','Emissive'].forEach(k=>bind('threeD'+k,e=>updateObjectField(k.toLowerCase(),e.target.value)));
  bind('threeDScript',e=>updateObjectField('scriptText',e.target.value));
  bind('threeDCommand',e=>updateObjectField('commandText',e.target.value));
  bind('threeDLightingAmbient',e=>setLighting('ambient',e.target.value));
  bind('threeDLightingIntensity',e=>setLighting('intensity',e.target.value));
  bind('threeDComponentCards',e=>{
    const input=e.target?.closest?.('[data-three-d-component][data-three-d-key]');if(!input)return;
    updateComponentSetting(input.dataset.threeDComponent,input.dataset.threeDKey,input.type==='checkbox'?input.checked:input.value);
  },'change');
  bind('threeDComponentCards',e=>{
    const remove=e.target?.closest?.('[data-three-d-remove]');if(remove)removeComponent(remove.dataset.threeDRemove);
  },'click');
  bind('threeDAddLight',addLight,'click');
  bind('threeDDuplicateSelected',duplicateSelected,'click');
  bind('threeDDeleteSelected',deleteSelected,'click');
  bind('threeDImportObj',()=> $('threeDModelInput')?.click(),'click');
  bind('threeDModelInput',event=>{
    const file=event.target.files?.[0];event.target.value='';if(!file)return;
    if(file.size>20*1024*1024){root.alert?.('OBJ 檔案不可超過 20 MB。');return;}
    const reader=new FileReader();
    reader.onload=()=>{try{importOBJText(String(reader.result||''),file.name);}catch(error){root.alert?.('OBJ 匯入失敗：'+error.message);}};
    reader.onerror=()=>root.alert?.('無法讀取 OBJ 檔案。');
    reader.readAsText(file);
  },'change');
  root.addEventListener('keydown',e=>{
    if(isEditorViewport()&&!/INPUT|TEXTAREA|SELECT/.test(e.target?.tagName||'')){
      if((e.ctrlKey||e.metaKey)&&String(e.key).toLowerCase()==='d'){duplicateSelected();e.preventDefault?.();return;}
      if(e.key==='Delete'){deleteSelected();e.preventDefault?.();return;}
    }
    key(e,true);
  });
  root.addEventListener('keyup',e=>key(e,false));
  root.document?.addEventListener('click',e=>{
    if(e.target?.id==='playBtn'||e.target?.closest?.('#playBtn'))setPreviewMode(!!$('playBtn')?.classList?.contains('running'));
  });
  root.addEventListener('resize',draw);
  resetScene();
  root.requestAnimationFrame?.(tick);
}
const api={
  version:'0.6.0',modes:MODES,state,setCameraMode,bindTarget,toggleMode,setPreviewMode,step,editorCameraPose,focusSelected,setTransformMode,setSnapEnabled,
  addCube:()=>addObject('cube'),addObject,addLight,duplicateSelected,deleteSelected,selectObject,updateObjectField,updateFixed,parseOBJ,importOBJText,
  setLighting,attachComponent,removeComponent,updateComponentSetting,makeComponentEntry,getComponentEntries,componentDefinitions:COMPONENT_DEFS,resetScene,clearScene,serialize,load,draw,camera,getObject,renderUI,
  attachRenderer,rendererFailed
};
root.PlumeCore3D=api;
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})(window);
