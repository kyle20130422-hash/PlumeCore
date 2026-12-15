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
    function rows(queryOptions={}){
      const opts=queryOptions||{};
      const allow=new Set(Array.isArray(opts.types)?opts.types:WORLD_TYPES);
      const ignore=new Set((Array.isArray(opts.ignore)?opts.ignore:[]).map(String));
      const list=Array.isArray(getObjects())?getObjects():[];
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
      return rows(queryOptions).filter(row=>contains(row.rect,p)).map(row=>row.object);
    }
    function overlapRect(rect,queryOptions={}){
      const area=normalizeRect(rect);
      return rows(queryOptions).filter(row=>intersects(row.rect,area)).map(row=>row.object);
    }
    function overlapCircle(circle,queryOptions={}){
      const cx=finite(circle?.x),cy=finite(circle?.y),radius=Math.max(0,finite(circle?.radius));
      const result=[];
      for(const row of rows(queryOptions)){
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
      return rows(queryOptions).map(row=>{
        const hit=rayAabb(origin,dir,row.rect,limit);
        return hit?{object:row.object,...hit}:null;
      }).filter(Boolean).sort((a,b)=>a.distance-b.distance);
    }
    function shapeCast(caster,displacement,queryOptions={}){
      const castRect=normalizeRect(caster);
      const delta={x:finite(displacement?.x),y:finite(displacement?.y)};
      if(Math.abs(delta.x)<EPSILON&&Math.abs(delta.y)<EPSILON)return [];
      return rows(queryOptions).map(row=>{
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
    return Object.freeze({
      overlapPoint,overlapRect,overlapCircle,
      raycast:(origin,direction,maxDistance=1000,queryOptions={})=>raycastAll(origin,direction,maxDistance,queryOptions)[0]||null,
      raycastAll, shapeCast
    });
  }
  return Object.freeze({normalizeRect,intersects,contains,rayAabb,sweepAABB,createSceneQuery});
});
