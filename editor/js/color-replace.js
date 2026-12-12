(function(root){
'use strict';
const cache=new WeakMap();
const clamp=(n,min,max)=>Math.max(min,Math.min(max,Number.isFinite(Number(n))?Number(n):0));
function validHex(value,fallback){
  const text=String(value||'').trim();
  return /^#[0-9a-f]{6}$/i.test(text)?text.toLowerCase():fallback;
}
function normalize(raw){
  const value=raw&&typeof raw==='object'?raw:{};
  return {
    enabled:value.enabled===true,
    sourceColor:validHex(value.sourceColor,'#80ff80'),
    targetColor:validHex(value.targetColor,'#ff00ff'),
    strength:clamp(value.strength??22,0,100),
    targetOpacity:clamp(value.targetOpacity??100,0,100)
  };
}
function rgb(hex){
  const value=validHex(hex,'#ffffff').slice(1);
  return [parseInt(value.slice(0,2),16),parseInt(value.slice(2,4),16),parseInt(value.slice(4,6),16)];
}
function toleranceForStrength(strength){
  return 6+Math.pow(clamp(strength,0,100)/100,1.12)*320;
}
function processPixels(pixels,rawSettings){
  const settings=normalize(rawSettings);
  if(!settings.enabled||!pixels||typeof pixels.length!=='number')return{matched:0,tolerance:toleranceForStrength(settings.strength)};
  const src=rgb(settings.sourceColor),dst=rgb(settings.targetColor);
  const tolerance=toleranceForStrength(settings.strength),soft=Math.max(3,tolerance*.13);
  const inner=Math.max(0,tolerance-soft),targetAlpha=settings.targetOpacity/100;
  let matched=0;
  for(let i=0;i+3<pixels.length;i+=4){
    const alpha=pixels[i+3]/255;
    if(alpha<=0)continue;
    const dr=pixels[i]-src[0],dg=pixels[i+1]-src[1],db=pixels[i+2]-src[2];
    const distance=Math.sqrt(dr*dr*.92+dg*dg*1.12+db*db*.96);
    if(distance>=tolerance)continue;
    let coverage=1;
    if(distance>inner){
      const t=(tolerance-distance)/(tolerance-inner||1);
      coverage=t*t*(3-2*t);
    }
    if(coverage<=0)continue;
    matched++;
    pixels[i]=Math.round(pixels[i]+(dst[0]-pixels[i])*coverage);
    pixels[i+1]=Math.round(pixels[i+1]+(dst[1]-pixels[i+1])*coverage);
    pixels[i+2]=Math.round(pixels[i+2]+(dst[2]-pixels[i+2])*coverage);
    pixels[i+3]=Math.round(pixels[i+3]*(1-(1-targetAlpha)*coverage));
  }
  return{matched,tolerance};
}
function dimensions(source){
  return{
    width:Number(source?.videoWidth||source?.naturalWidth||source?.width)||0,
    height:Number(source?.videoHeight||source?.naturalHeight||source?.height)||0
  };
}
function makeCanvas(width,height){
  if(typeof root.OffscreenCanvas==='function')return new root.OffscreenCanvas(width,height);
  const canvas=root.document?.createElement?.('canvas');
  if(!canvas)return null;
  canvas.width=width;canvas.height=height;return canvas;
}
function getProcessedSource(source,rawSettings){
  const settings=normalize(rawSettings);
  if(!settings.enabled||!source)return source;
  const {width,height}=dimensions(source);
  if(width<1||height<1)return source;
  const signature=[settings.sourceColor,settings.targetColor,settings.strength,settings.targetOpacity].join('|');
  const isVideo=typeof source.currentTime==='number'&&('videoWidth' in source||source.tagName==='VIDEO');
  const frame=isVideo?Math.floor(source.currentTime*30):0;
  const previous=cache.get(source);
  if(previous&&previous.signature===signature&&previous.width===width&&previous.height===height&&previous.frame===frame)return previous.canvas;
  // Videos are downsampled before CPU pixel replacement, keeping frame processing inexpensive.
  const maxSide=isVideo?720:1400;
  const scale=Math.min(1,maxSide/Math.max(width,height));
  const outWidth=Math.max(1,Math.round(width*scale)),outHeight=Math.max(1,Math.round(height*scale));
  const canvas=previous?.canvas||makeCanvas(outWidth,outHeight);
  if(!canvas)return source;
  canvas.width=outWidth;canvas.height=outHeight;
  const context=canvas.getContext('2d',{willReadFrequently:true});
  if(!context)return source;
  try{
    context.clearRect(0,0,outWidth,outHeight);
    context.drawImage(source,0,0,outWidth,outHeight);
    const image=context.getImageData(0,0,outWidth,outHeight);
    processPixels(image.data,settings);
    context.putImageData(image,0,0);
    cache.set(source,{signature,width,height,frame,canvas});
    return canvas;
  }catch(error){
    // A tainted or temporarily unavailable source should remain visible rather than disappear.
    return source;
  }
}
function sampleFromElement(element,clientX,clientY){
  if(!element||!Number.isFinite(clientX)||!Number.isFinite(clientY))return null;
  const rect=element.getBoundingClientRect?.();
  if(!rect||rect.width<=0||rect.height<=0)return null;
  const size=dimensions(element);
  if(size.width<1||size.height<1)return null;
  const x=Math.max(0,Math.min(size.width-1,Math.floor((clientX-rect.left)/rect.width*size.width)));
  const y=Math.max(0,Math.min(size.height-1,Math.floor((clientY-rect.top)/rect.height*size.height)));
  const canvas=makeCanvas(1,1);
  if(!canvas)return null;
  const context=canvas.getContext('2d',{willReadFrequently:true});
  try{
    context.drawImage(element,x,y,1,1,0,0,1,1);
    const pixel=context.getImageData(0,0,1,1).data;
    if(pixel[3]===0)return null;
    return '#'+[pixel[0],pixel[1],pixel[2]].map(v=>v.toString(16).padStart(2,'0')).join('');
  }catch(_){return null;}
}
function sampleFromCanvas(canvas,canvasX,canvasY){
  if(!canvas)return null;
  const ctx=canvas.getContext?.('2d',{willReadFrequently:true});
  if(!ctx)return null;
  const x=Math.floor(clamp(canvasX,0,canvas.width-1)),y=Math.floor(clamp(canvasY,0,canvas.height-1));
  try{
    const pixel=ctx.getImageData(x,y,1,1).data;
    if(pixel[3]===0)return null;
    return '#'+[pixel[0],pixel[1],pixel[2]].map(v=>v.toString(16).padStart(2,'0')).join('');
  }catch(_){return null;}
}
function clearCache(source){if(source)cache.delete(source);}
const api=Object.freeze({normalize,rgb,toleranceForStrength,processPixels,getProcessedSource,sampleFromElement,sampleFromCanvas,clearCache});
root.PlumeColorReplace=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
