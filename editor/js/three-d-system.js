(function(root){
'use strict';
const MODES=Object.freeze({
  firstPerson:{label:'第一人稱',freeLook:true,follow:true},
  thirdPerson:{label:'第三人稱',freeLook:true,follow:true},
  fixed:{label:'非自由視角',freeLook:false,follow:false}
});
const MATERIALS=['standard','mirror','emissive','glass','metal','matte','frosted'];
const COMPONENT_DEFS=Object.freeze({
  'Mesh Renderer':{key:'meshRenderer',defaults:{enabled:true,castShadow:true,receiveShadow:true}},
  '3D 光源':{key:'pointLight',defaults:{enabled:true,color:'#fff1c2',intensity:2.5,distance:14}},
  '3D 碰撞盒':{key:'boxCollider',defaults:{enabled:true,isTrigger:false}},
  '3D 剛體（實驗）':{key:'rigidbody',defaults:{enabled:true,mass:1,useGravity:true,isKinematic:false}}
});
function defaultComponentData(){return Object.fromEntries(Object.entries(COMPONENT_DEFS).map(([name,def])=>[def.key,{...def.defaults}]));}
function normalizeComponentData(raw){
  const out=defaultComponentData();
  if(raw&&typeof raw==='object')for(const def of Object.values(COMPONENT_DEFS)){
    const value=raw[def.key];if(value&&typeof value==='object')Object.assign(out[def.key],value);
  }
  for(const key of ['meshRenderer','pointLight','boxCollider','rigidbody'])out[key].enabled=out[key].enabled!==false;
  out.meshRenderer.castShadow=out.meshRenderer.castShadow!==false;out.meshRenderer.receiveShadow=out.meshRenderer.receiveShadow!==false;
  out.pointLight.color=/^#[0-9a-f]{6}$/i.test(String(out.pointLight.color))?out.pointLight.color:'#fff1c2';
  out.pointLight.intensity=clamp(out.pointLight.intensity,0,20);out.pointLight.distance=clamp(out.pointLight.distance,0,500);
  out.boxCollider.isTrigger=!!out.boxCollider.isTrigger;
  out.rigidbody.mass=clamp(out.rigidbody.mass,.01,10000);out.rigidbody.useGravity=!!out.rigidbody.useGravity;out.rigidbody.isKinematic=!!out.rigidbody.isKinematic;
  return out;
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
    color:'#4b9ed1',visible:true,material:material(),meshData:null,scriptText:'',commandText:'',components:[],componentData:defaultComponentData()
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
  object.components=['Mesh Renderer','3D 光源'];
  object.componentData=normalizeComponentData();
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
  const p=newObject('cube','玩家');p.id='3d-player';p.position=vec(0,.9,0);p.scale=vec(.8,1.8,.8);p.color='#43a879';state.objects.push(p);
  const a=newObject('cube','主立方體');a.id='3d-main-cube';a.position=vec(0,.85,-3);a.scale=vec(1.7,1.7,1.7);state.objects.push(a);
  const b=newObject('cube','測試立方體');b.id='3d-test-cube';b.position=vec(3,.5,-1.5);b.color='#d58b53';state.objects.push(b);
  const s=newObject('sphere','小型球體');s.id='3d-small-sphere';s.position=vec(-2,.65,-2);s.scale=vec(.65,.65,.65);s.color='#75b987';state.objects.push(s);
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
function setPreviewMode(value){
  state.previewMode=!!value;state.keys.clear();state.flyActive=false;state.drag=null;draw();
  return state.previewMode;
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
    const checkbox=(key,label)=>'<label class="three-d-component-check"><input type="checkbox" data-three-d-component="'+esc(name)+'" data-three-d-key="'+key+'" '+(data[key]?'checked':'')+'>'+label+'</label>';
    let controls='';
    if(name==='Mesh Renderer')controls=checkbox('enabled','啟用')+checkbox('castShadow','投射陰影')+checkbox('receiveShadow','接收陰影');
    else if(name==='3D 光源')controls=checkbox('enabled','啟用光源')+
      '<label>光源顏色<input type="color" data-three-d-component="'+esc(name)+'" data-three-d-key="color" value="'+esc(data.color)+'"></label>'+
      '<label>光照強度<input type="range" min="0" max="20" step=".1" data-three-d-component="'+esc(name)+'" data-three-d-key="intensity" value="'+data.intensity+'"><small>'+Number(data.intensity).toFixed(1)+'</small></label>'+
      '<label>照射距離<input type="number" min="0" max="500" step=".5" data-three-d-component="'+esc(name)+'" data-three-d-key="distance" value="'+data.distance+'"></label>';
    else if(name==='3D 碰撞盒')controls=checkbox('enabled','顯示碰撞盒')+checkbox('isTrigger','觸發器（不阻擋）')+'<small class="three-d-component-note">目前提供編輯器碰撞輪廓預覽；3D 物理求解尚未接入。</small>';
    else if(name==='3D 剛體（實驗）')controls=checkbox('enabled','啟用資料設定')+
      '<label>質量<input type="number" min=".01" max="10000" step=".1" data-three-d-component="'+esc(name)+'" data-three-d-key="mass" value="'+data.mass+'"></label>'+
      checkbox('useGravity','受重力')+checkbox('isKinematic','運動學物件')+
      '<small class="three-d-component-note">目前保存剛體參數；3D 物理求解尚未接入。</small>';
    cards.push('<section class="three-d-component-card"><header><b>'+esc(name)+'</b><button type="button" data-three-d-remove="'+esc(name)+'">移除</button></header><div class="three-d-component-controls">'+controls+'</div></section>');
  }
  container.innerHTML=cards.join('')||'<span class="comp-tip">尚未新增元件</span>';
}
function updateComponentSetting(name,key,value){
  const object=getObject(state.selectedId),def=COMPONENT_DEFS[name];if(!object||!def)return false;
  object.componentData=normalizeComponentData(object.componentData);
  const data=object.componentData[def.key];
  if(['enabled','castShadow','receiveShadow','isTrigger','useGravity','isKinematic'].includes(key))data[key]=!!value;
  else if(key==='color')data.color=/^#[0-9a-f]{6}$/i.test(String(value))?value:data.color;
  else if(['intensity','distance','mass'].includes(key)){
    const n=Number(value);if(!Number.isFinite(n))return false;
    data[key]=clamp(n,key==='mass'?.01:0,key==='mass'?10000:key==='distance'?500:20);
  }else return false;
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
    state.keys.clear();state.drag=null;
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
  const object=getObject(state.selectedId),def=COMPONENT_DEFS[name];
  if(!object||!def)return false;
  if(!Array.isArray(object.components))object.components=[];
  if(!object.components.includes(name))object.components.push(name);
  object.componentData=normalizeComponentData(object.componentData);
  renderInspector();draw();root.markProjectDirty?.();return true;
}
function removeComponent(name){
  const object=getObject(state.selectedId),def=COMPONENT_DEFS[name];if(!object||!def)return false;
  object.components=(object.components||[]).filter(item=>item!==name);
  object.componentData=normalizeComponentData(object.componentData);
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
  const k=String(e.key||'').toLowerCase();
  if(isEditorViewport()){
    if(k==='f'&&on&&!e.repeat){focusSelected();e.preventDefault?.();return;}
    if(on&&!e.repeat&&!state.flyActive){const tools={q:'select',w:'move',e:'rotate',r:'scale'};if(tools[k]){setTransformMode(tools[k]);e.preventDefault?.();return;}}
    if(!state.flyActive||!['w','a','s','d','q','e','shift'].includes(k))return;
    if(on){state.keys.add(k);e.preventDefault?.();}else state.keys.delete(k);
    return;
  }
  if(state.mode==='fixed'||!['w','a','s','d','shift'].includes(k))return;
  if(on){state.keys.add(k);e.preventDefault?.();}else state.keys.delete(k);
}
function tick(now){
  if(state.active&&state.keys.size){
    const dt=state.lastFrame?Math.min(.05,(now-state.lastFrame)/1000):.016;
    if(isEditorViewport()&&state.flyActive){
      const c=state.editorCamera,cp=Math.cos(c.pitch),forward=state.keys.has('w')?1:0,back=state.keys.has('s')?1:0;
      const strafe=(state.keys.has('d')?1:0)-(state.keys.has('a')?1:0),vertical=(state.keys.has('e')?1:0)-(state.keys.has('q')?1:0);
      const longitudinal=forward-back,fx=-Math.sin(c.yaw)*cp,fz=-Math.cos(c.yaw)*cp,fy=-Math.sin(c.pitch);
      const rx=Math.cos(c.yaw),rz=-Math.sin(c.yaw),length=Math.hypot(longitudinal,strafe,vertical)||1;
      const speed=Math.max(3,c.distance*.45)*(state.keys.has('shift')?2.5:1)*dt;
      c.target.x+=(fx*longitudinal+rx*strafe)/length*speed;
      c.target.y+=(fy*longitudinal+vertical)/length*speed;
      c.target.z+=(fz*longitudinal+rz*strafe)/length*speed;
      draw();
    }else if(!isEditorViewport()&&state.mode!=='fixed'){
      const speed=(state.keys.has('shift')?8:4)*dt,fx=Math.sin(state.yaw),fz=-Math.cos(state.yaw),t=targetPosition();
      if(state.keys.has('w')){t.x+=fx*speed;t.z+=fz*speed;}
      if(state.keys.has('s')){t.x-=fx*speed;t.z-=fz*speed;}
      if(state.keys.has('a')){t.x-=fz*speed;t.z+=fx*speed;}
      if(state.keys.has('d')){t.x+=fz*speed;t.z-=fx*speed;}
      draw();root.markProjectDirty?.();renderHierarchy();
    }
  }
  state.lastFrame=now||0;
  root.requestAnimationFrame?.(tick);
}
function serialize(){
  return{
    version:'0.5.0',mode:state.mode,targetId:state.targetId,selectedId:state.selectedId,transformMode:state.transformMode,snapEnabled:state.snapEnabled,
    yaw:state.yaw,pitch:state.pitch,distance:state.distance,fov:state.fov,
    target:clone(state.target),fixedCamera:clone(state.fixedCamera),fixedLook:clone(state.fixedLook),
    lighting:clone(state.lighting),editorCamera:clone(state.editorCamera),
    objects:state.objects.map(o=>({
      id:o.id,name:o.name,type:o.type,position:clone(o.position),rotation:clone(o.rotation),scale:clone(o.scale),
      color:o.color,visible:o.visible!==false,material:material(o.material),meshData:o.meshData?clone(o.meshData):null,
      scriptText:o.scriptText||'',commandText:o.commandText||'',components:o.components.slice(),componentData:clone(o.componentData||defaultComponentData())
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
    o.components=Array.isArray(raw.components)?raw.components.filter(x=>typeof x==='string').slice(0,64).map(name=>name==='3D 碰撞體（實驗）'?'3D 碰撞盒':name):[];
    o.componentData=normalizeComponentData(raw.componentData);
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
  bind('threeDComponentAdd',()=>{const e=$('threeDComponentPicker');if(e?.value)attachComponent(e.value);},'click');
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
  version:'0.5.0',modes:MODES,state,setCameraMode,bindTarget,toggleMode,setPreviewMode,editorCameraPose,focusSelected,setTransformMode,setSnapEnabled,
  addCube:()=>addObject('cube'),addObject,addLight,duplicateSelected,deleteSelected,selectObject,updateObjectField,updateFixed,parseOBJ,importOBJText,
  setLighting,attachComponent,removeComponent,updateComponentSetting,resetScene,clearScene,serialize,load,draw,camera,getObject,renderUI,
  attachRenderer,rendererFailed
};
root.PlumeCore3D=api;
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})(window);
