/* Lightweight 2D scene queries: point/shape overlap and ray casting. */
(function(root,factory){
  const api=factory(root);
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(root)root.PlumePhysicsQuery=api;
})(typeof window!=='undefined'?window:globalThis,function(root){
  'use strict';
  const EPSILON=1e-9;
  const WORLD_TYPES=new Set(['rect','shape_rect','shape_sprite','shape_text']);
  const finite=(value,fallback=0)=>Number.isFinite(Number(value))?Number(value):fallback;
  function normalizeRect(rect){
    // Accept both public x/y/width/height rectangles and the normalized
    // left/right/top/bottom rectangles produced internally by scene queries.
    if (rect && ['left','right','top','bottom'].every(key => Number.isFinite(Number(rect[key])))) {
      return {
        left: Math.min(Number(rect.left), Number(rect.right)),
        right: Math.max(Number(rect.left), Number(rect.right)),
        top: Math.min(Number(rect.top), Number(rect.bottom)),
        bottom: Math.max(Number(rect.top), Number(rect.bottom))
      };
    }
    const x=finite(rect?.x),y=finite(rect?.y),w=finite(rect?.width),h=finite(rect?.height);
    return {left:Math.min(x,x+w),right:Math.max(x,x+w),top:Math.min(y,y+h),bottom:Math.max(y,y+h)};
  }
  function intersects(a,b){
    return a.left<=b.right&&a.right>=b.left&&a.top<=b.bottom&&a.bottom>=b.top;
  }
  function contains(rect,point){
    return point.x>=rect.left&&point.x<=rect.right&&point.y>=rect.top&&point.y<=rect.bottom;
  }
  function rayAabb(origin,direction,rect,maxDistance=Infinity){
    let near=0,far=maxDistance,normal={x:0,y:0};
    for(const axis of ['x','y']){
      const min=axis==='x'?rect.left:rect.top;
      const max=axis==='x'?rect.right:rect.bottom;
      const o=finite(origin?.[axis]),d=finite(direction?.[axis]);
      if(Math.abs(d)<EPSILON){if(o<min||o>max)return null;continue;}
      let t1=(min-o)/d,t2=(max-o)/d;
      let n1=axis==='x'?{x:-1,y:0}:{x:0,y:-1};
      if(t1>t2){const swap=t1;t1=t2;t2=swap;n1=axis==='x'?{x:1,y:0}:{x:0,y:1};}
      if(t1>near){near=t1;normal=n1;}
      far=Math.min(far,t2);
      if(near>far)return null;
    }
    if(far<0||near>maxDistance)return null;
    const distance=Math.max(0,near);
    return {distance,normal,point:{x:finite(origin?.x)+finite(direction?.x)*distance,y:finite(origin?.y)+finite(direction?.y)*distance}};
  }
  function sweepAABB(movingRect,displacement,targetRect){
    const a=normalizeRect(movingRect),b=normalizeRect(targetRect);
    const dx=finite(displacement?.x),dy=finite(displacement?.y);
    const overlapX=Math.min(a.right-b.left,b.right-a.left);
    const overlapY=Math.min(a.bottom-b.top,b.bottom-a.top);
    if(overlapX>EPSILON&&overlapY>EPSILON){
      const acx=(a.left+a.right)/2,bcx=(b.left+b.right)/2;
      const acy=(a.top+a.bottom)/2,bcy=(b.top+b.bottom)/2;
      return overlapX<overlapY
        ? {hit:true,time:0,normal:{x:acx<bcx?-1:1,y:0},penetration:overlapX,startedOverlapping:true}
        : {hit:true,time:0,normal:{x:0,y:acy<bcy?-1:1},penetration:overlapY,startedOverlapping:true};
    }
    if(Math.abs(dx)<EPSILON&&Math.abs(dy)<EPSILON)return null;
    let xEntry=-Infinity,xExit=Infinity,yEntry=-Infinity,yExit=Infinity;
    let xNormal={x:0,y:0},yNormal={x:0,y:0};
    if(Math.abs(dx)<EPSILON){if(a.right<=b.left||a.left>=b.right)return null;}
    else{
      const t1=(b.left-a.right)/dx,t2=(b.right-a.left)/dx;
      xEntry=Math.min(t1,t2);xExit=Math.max(t1,t2);
      xNormal=t1<t2?{x:-1,y:0}:{x:1,y:0};
    }
    if(Math.abs(dy)<EPSILON){if(a.bottom<=b.top||a.top>=b.bottom)return null;}
    else{
      const t1=(b.top-a.bottom)/dy,t2=(b.bottom-a.top)/dy;
      yEntry=Math.min(t1,t2);yExit=Math.max(t1,t2);
      yNormal=t1<t2?{x:0,y:-1}:{x:0,y:1};
    }
    const entry=Math.max(xEntry,yEntry),exit=Math.min(xExit,yExit);
    if(entry>exit||exit<0||entry<0||entry>1)return null;
    return {hit:true,time:entry,normal:xEntry>yEntry?xNormal:yNormal,penetration:0,startedOverlapping:false};
  }
  function createSceneQuery(options={}){
    const getObjects=typeof options.getObjects==='function'?options.getObjects:()=>[];
    const getGlobalPos=typeof options.getGlobalPos==='function'?options.getGlobalPos:o=>({x:finite(o.x),y:finite(o.y)});
    const spatialIndex=options.spatialIndex&&typeof options.spatialIndex.queryAABB==='function'?options.spatialIndex:null;
    const shouldUseSpatialIndex=typeof options.shouldUseSpatialIndex==='function'?options.shouldUseSpatialIndex:()=>true;
    function rows(queryOptions={},broadphaseArea=null){
      const opts=queryOptions||{};
      const allow=new Set(Array.isArray(opts.types)?opts.types:WORLD_TYPES);
      const ignore=new Set((Array.isArray(opts.ignore)?opts.ignore:[]).map(String));
      const indexed=spatialIndex&&broadphaseArea&&shouldUseSpatialIndex()?spatialIndex.queryAABB(broadphaseArea):null;
      const source=indexed||getObjects();
      const list=Array.isArray(source)?source:[];
      const result=[];
      for(const object of list){
        if(!object||!allow.has(object.nodeType)||ignore.has(String(object.id)))continue;
        if(object.enabled===false||(!opts.includeInvisible&&object.visible===false))continue;
        if(opts.includeTriggers===false&&object.objectType==='Trigger')continue;
        if(opts.roomId!=null&&String(object.roomId)!==String(opts.roomId)&&!object.isGlobal)continue;
        if(typeof opts.filter==='function'&&!opts.filter(object))continue;
        const pos=getGlobalPos(object)||{x:0,y:0};
        const rect=normalizeRect({x:pos.x,y:pos.y,width:object.width,height:object.height});
        result.push({object,rect});
      }
      return result;
    }
    function overlapPoint(point,queryOptions={}){
      const p={x:finite(point?.x),y:finite(point?.y)};
      return rows(queryOptions,{x:p.x,y:p.y,width:0,height:0}).filter(row=>contains(row.rect,p)).map(row=>row.object);
    }
    function overlapRect(rect,queryOptions={}){
      const area=normalizeRect(rect);
      return rows(queryOptions,rect).filter(row=>intersects(row.rect,area)).map(row=>row.object);
    }
    function overlapCircle(circle,queryOptions={}){
      const cx=finite(circle?.x),cy=finite(circle?.y),radius=Math.max(0,finite(circle?.radius));
      const result=[];
      const broadphase={x:cx-radius,y:cy-radius,width:radius*2,height:radius*2};
      for(const row of rows(queryOptions,broadphase)){
        const px=Math.max(row.rect.left,Math.min(cx,row.rect.right));
        const py=Math.max(row.rect.top,Math.min(cy,row.rect.bottom));
        const dx=cx-px,dy=cy-py;
        if(dx*dx+dy*dy<=radius*radius)result.push(row.object);
      }
      return result;
    }
    function raycastAll(origin,direction,maxDistance=1000,queryOptions={}){
      const length=Math.hypot(finite(direction?.x),finite(direction?.y));
      if(length<EPSILON)return [];
      const dir={x:finite(direction.x)/length,y:finite(direction.y)/length};
      const limit=Math.max(0,finite(maxDistance,1000));
      const ox=finite(origin?.x),oy=finite(origin?.y);
      const endX=ox+dir.x*limit,endY=oy+dir.y*limit;
      const broadphase={x:Math.min(ox,endX),y:Math.min(oy,endY),width:Math.abs(endX-ox),height:Math.abs(endY-oy)};
      return rows(queryOptions,broadphase).map(row=>{
        const hit=rayAabb(origin,dir,row.rect,limit);
        return hit?{object:row.object,...hit}:null;
      }).filter(Boolean).sort((a,b)=>a.distance-b.distance);
    }
    function shapeCast(caster,displacement,queryOptions={}){
      const castRect=normalizeRect(caster);
      const delta={x:finite(displacement?.x),y:finite(displacement?.y)};
      if(Math.abs(delta.x)<EPSILON&&Math.abs(delta.y)<EPSILON)return [];
      const broadphase={x:Math.min(castRect.left,castRect.left+delta.x),y:Math.min(castRect.top,castRect.top+delta.y),width:(castRect.right-castRect.left)+Math.abs(delta.x),height:(castRect.bottom-castRect.top)+Math.abs(delta.y)};
      return rows(queryOptions,broadphase).map(row=>{
        const hit=sweepAABB(castRect,delta,row.rect);
        if(!hit)return null;
        const t=Math.max(0,Math.min(1,hit.time));
        const centerX=(castRect.left+castRect.right)/2;
        const centerY=(castRect.top+castRect.bottom)/2;
        return {
          object:row.object,time:t,normal:hit.normal,penetration:hit.penetration||0,
          startedOverlapping:!!hit.startedOverlapping,
          position:{x:centerX+delta.x*t,y:centerY+delta.y*t}
        };
      }).filter(Boolean).sort((a,b)=>a.time-b.time);
    }
    function refreshSpatialIndex(){
      if(!spatialIndex)return {indexed:false,reason:'no spatial index supplied'};
      spatialIndex.clear();
      const source=getObjects();
      const list=Array.isArray(source)?source:[];
      for(const object of list){
        if(!object||object.id==null)continue;
        const pos=getGlobalPos(object)||{x:0,y:0};
        spatialIndex.set(String(object.id),{x:pos.x,y:pos.y,width:object.width,height:object.height},object);
      }
      return {indexed:true,...spatialIndex.stats()};
    }
    function updateSpatialIndexObject(object){
      if(!spatialIndex||!object||object.id==null)return false;
      const pos=getGlobalPos(object)||{x:0,y:0};
      spatialIndex.set(String(object.id),{x:pos.x,y:pos.y,width:object.width,height:object.height},object);
      return true;
    }
    function removeSpatialIndexObject(id){return spatialIndex?spatialIndex.remove(String(id)):false;}
    return Object.freeze({
      overlapPoint,overlapRect,overlapCircle,
      raycast:(origin,direction,maxDistance=1000,queryOptions={})=>raycastAll(origin,direction,maxDistance,queryOptions)[0]||null,
      raycastAll, shapeCast, refreshSpatialIndex, updateSpatialIndexObject, removeSpatialIndexObject,
      get spatialIndexEnabled(){return !!spatialIndex;}
    });
  }
  return Object.freeze({normalizeRect,intersects,contains,rayAabb,sweepAABB,createSceneQuery});
});
