/* PlumeCore2D Material Renderer — screen-space 2D material effects.
 * Mirrors and refractive glass are screen-space approximations, not a 3D PBR renderer.
 */
(function (root) {
  'use strict';
  let snapshotCanvas = null, snapshotContext = null;
  const mediaCache = new Map();
  const ownerMediaCache = new WeakMap();
  const clamp = (v,min,max) => Math.max(min,Math.min(max,Number(v)||0));
  function ensureSnapshot(width,height) {
    if (!snapshotCanvas) {
      snapshotCanvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(width,height) : root.document?.createElement('canvas');
      if (!snapshotCanvas) return false;
      snapshotContext = snapshotCanvas.getContext('2d', {willReadFrequently:false});
    }
    if (snapshotCanvas.width !== width) snapshotCanvas.width = width;
    if (snapshotCanvas.height !== height) snapshotCanvas.height = height;
    return !!snapshotContext;
  }
  function capture(canvas) {
    if (!canvas || !ensureSnapshot(canvas.width,canvas.height)) return null;
    try {
      snapshotContext.setTransform(1,0,0,1,0,0);
      snapshotContext.globalAlpha=1; snapshotContext.globalCompositeOperation='source-over'; snapshotContext.filter='none';
      snapshotContext.clearRect(0,0,snapshotCanvas.width,snapshotCanvas.height);
      snapshotContext.drawImage(canvas,0,0);
      return snapshotCanvas;
    } catch (_) { return null; }
  }
  function pathFor(ctx,type,x,y,w,h) {
    ctx.beginPath();
    if (type === 'circle') ctx.ellipse(x+w/2,y+h/2,Math.max(.5,w/2),Math.max(.5,h/2),0,0,Math.PI*2);
    else if (type === 'triangle') { ctx.moveTo(x+w/2,y);ctx.lineTo(x+w,y+h);ctx.lineTo(x,y+h);ctx.closePath(); }
    else ctx.rect(x,y,w,h);
  }
  function clip(ctx,type,x,y,w,h) { pathFor(ctx,type,x,y,w,h);ctx.clip(); }
  function drawImageFit(ctx,image,x,y,w,h,fit='cover') {
    if (!image || !(image.videoWidth || image.naturalWidth || image.width) || !(image.videoHeight || image.naturalHeight || image.height)) return false;
    const iw=image.videoWidth||image.naturalWidth||image.width, ih=image.videoHeight||image.naturalHeight||image.height;
    if (fit==='stretch') { ctx.drawImage(image,x,y,w,h);return true; }
    const scale=fit==='contain'?Math.min(w/iw,h/ih):Math.max(w/iw,h/ih);
    const dw=iw*scale,dh=ih*scale;ctx.drawImage(image,x+(w-dw)/2,y+(h-dh)/2,dw,dh);return true;
  }
  function getMedia(owner) {
    if (!owner || !owner.appearanceData) return null;
    const mediaType=owner.appearanceType==='video'?'video':'image';
    const cached=ownerMediaCache.get(owner);
    if(cached && cached.data===owner.appearanceData && cached.type===mediaType) return cached.media;
    const key=mediaType+'|'+owner.appearanceData;
    if(mediaCache.has(key)){
      const existing=mediaCache.get(key);ownerMediaCache.set(owner,{data:owner.appearanceData,type:mediaType,media:existing});return existing;
    }
    let media=null;
    if(mediaType==='video' && root.document?.createElement){
      media=root.document.createElement('video');media.src=owner.appearanceData;media.muted=true;media.loop=true;media.autoplay=true;media.playsInline=true;media.preload='auto';
      media.addEventListener?.('loadeddata',()=>{try{media.play?.().catch?.(()=>{});root.renderScene?.();root.__plumeRefreshDetailCanvas?.();}catch(_){}});
      media.addEventListener?.('timeupdate',()=>{try{root.renderScene?.();root.__plumeRefreshDetailCanvas?.();}catch(_){}});
      media.play?.().catch?.(()=>{});
    }else if(root.Image){
      media=new root.Image();media.onload=()=>{try{root.renderScene?.();root.__plumeRefreshDetailCanvas?.();}catch(_){}};media.src=owner.appearanceData;
    }
    if(!media)return null;
    ownerMediaCache.set(owner,{data:owner.appearanceData,type:mediaType,media});mediaCache.set(key,media);
    if(mediaCache.size>64)mediaCache.delete(mediaCache.keys().next().value);
    return media;
  }
  function isMediaReady(media){
    if(!media)return false;
    if(media.tagName==='VIDEO'||'videoWidth' in media)return media.readyState>=2&&media.videoWidth>0;
    return !!(media.complete&&media.naturalWidth>0);
  }
  function drawPrimitiveAppearance(ctx, owner, x,y,w,h,type) {
    const media=getMedia(owner);if(!isMediaReady(media))return false;
    const source=root.PlumeColorReplace?.getProcessedSource(media,owner.colorReplace)||media;
    ctx.save();pathFor(ctx,type,x,y,w,h);ctx.clip();
    const result=drawImageFit(ctx,source,x,y,w,h,owner.appearanceFit||'cover');
    ctx.restore();return result;
  }
  function rgba(hex,alpha) {
    let s=String(hex||'#ffffff').replace('#','');if(s.length===3)s=s.split('').map(c=>c+c).join('');
    if(!/^[0-9a-f]{6}$/i.test(s))s='ffffff';
    return `rgba(${parseInt(s.slice(0,2),16)},${parseInt(s.slice(2,4),16)},${parseInt(s.slice(4,6),16)},${clamp(alpha,0,1)})`;
  }
  function renderEffect(ctx, snapshot, material, bounds, shapeType='rect', zoom=1) {
    if (!ctx || !snapshot || !material || !bounds) return false;
    const model=material.model;
    if (!['mirror','metal','glass','frosted'].includes(model)) return false;
    const x=bounds.x*zoom,y=bounds.y*zoom,w=Math.max(1,bounds.width*zoom),h=Math.max(1,bounds.height*zoom);
    ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';ctx.filter='none';
    clip(ctx,shapeType,x,y,w,h);
    if (model==='mirror'||model==='metal') {
      const fresnel=root.PlumeMaterialCore?.fresnel(material,.72) ?? material.reflectivity;
      const strength=clamp(Math.max(material.reflectivity,fresnel)*(model==='metal'?Math.max(.3,material.metallic):1),0,1);
      if (strength>0) {
        const blur=clamp((material.mirrorBlur||0)+material.roughness*7,0,28);
        ctx.globalAlpha=strength;ctx.filter=blur>0.2?`blur(${blur}px)`:'none';
        ctx.translate(x*2+w,0);ctx.scale(-1,1);ctx.drawImage(snapshot,0,0);
        ctx.setTransform(1,0,0,1,0,0);ctx.filter='none';ctx.globalAlpha=1;
        ctx.fillStyle=rgba(material.tint||'#ffffff',model==='metal'?.16:.06);ctx.fillRect(x,y,w,h);
      }
      const shine=ctx.createLinearGradient(x,y,x+w,y+h);
      shine.addColorStop(0,'rgba(255,255,255,0.56)');shine.addColorStop(.18,'rgba(255,255,255,0.12)');
      shine.addColorStop(.52,'rgba(255,255,255,0)');shine.addColorStop(1,'rgba(255,255,255,0.08)');
      ctx.globalAlpha=clamp(material.clearcoat*.75+.12,0,.85);ctx.fillStyle=shine;ctx.fillRect(x,y,w,h);
    } else {
      const transmit=clamp(material.transmission,0,1);
      const blur=clamp((material.frost||0)*14+material.roughness*2,0,22);
      const dx=clamp(root.PlumeMaterialCore?.refractionOffset(material,'x') ?? (material.distortionX*(material.refraction||0.3)), -32,32)*zoom;
      const dy=clamp(root.PlumeMaterialCore?.refractionOffset(material,'y') ?? (material.distortionY*(material.refraction||0.3)), -32,32)*zoom;
      ctx.globalAlpha=transmit;ctx.filter=blur>.2?`blur(${blur}px)`:'none';
      ctx.drawImage(snapshot,dx,dy);ctx.filter='none';ctx.globalAlpha=1;
      const fresnel=root.PlumeMaterialCore?.fresnel(material,.72) ?? .04;
      ctx.fillStyle=rgba(material.tint||'#bdeaff',clamp((1-transmit)*.35+.055+fresnel*.35,0,.55));ctx.fillRect(x,y,w,h);
      const shine=ctx.createLinearGradient(x,y,x+w*.85,y+h);
      shine.addColorStop(0,'rgba(255,255,255,0.50)');shine.addColorStop(.14,'rgba(255,255,255,0.16)');
      shine.addColorStop(.4,'rgba(255,255,255,0)');shine.addColorStop(1,'rgba(255,255,255,0.10)');
      ctx.fillStyle=shine;ctx.fillRect(x,y,w,h);
    }
    ctx.restore();return true;
  }
  function previewPrimitive(ctx, owner, x,y,w,h,type, material) {
    const m=material||owner?.material||{};
    ctx.save();
    ctx.shadowColor=m.emissionColor||'#ffffff';ctx.shadowBlur=clamp(m.emission,0,8)*clamp(m.glowRadius,0,160)*.32;
    ctx.fillStyle=owner?.color||'#47a3ff';pathFor(ctx,type,x,y,w,h);ctx.fill();ctx.shadowBlur=0;
    drawPrimitiveAppearance(ctx,owner,x,y,w,h,type);
    if (m.model==='glass'||m.model==='frosted') { ctx.fillStyle=rgba(m.tint||'#bdeaff',clamp(m.transmission,0,1)*.22);pathFor(ctx,type,x,y,w,h);ctx.fill(); }
    if (m.model==='mirror'||m.model==='metal') {
      const g=ctx.createLinearGradient(x,y,x+w,y+h);g.addColorStop(0,'rgba(255,255,255,.62)');g.addColorStop(.3,'rgba(255,255,255,.08)');g.addColorStop(1,'rgba(0,0,0,.22)');
      ctx.fillStyle=g;pathFor(ctx,type,x,y,w,h);ctx.fill();
    }
    ctx.restore();
  }
  const api=Object.freeze({capture,renderEffect,drawImageFit,drawPrimitiveAppearance,previewPrimitive,pathFor,rgba});
  root.PlumeMaterialRenderer=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
