const assert=require('node:assert/strict');
const calls=[];
class FakeContext {
  save(){calls.push('save');} restore(){calls.push('restore');} setTransform(){calls.push('setTransform');}
  clearRect(){calls.push('clearRect');} drawImage(){calls.push('drawImage');} beginPath(){calls.push('beginPath');}
  rect(){calls.push('rect');} ellipse(){calls.push('ellipse');} moveTo(){calls.push('moveTo');} lineTo(){calls.push('lineTo');}
  closePath(){calls.push('closePath');} clip(){calls.push('clip');} translate(){calls.push('translate');} scale(){calls.push('scale');}
  fillRect(){calls.push('fillRect');} fill(){calls.push('fill');}
  createLinearGradient(){return {addColorStop(){}};}
}
class FakeCanvas { constructor(w,h){this.width=w;this.height=h;this.ctx=new FakeContext();} getContext(){return this.ctx;} }
global.OffscreenCanvas=FakeCanvas;
const Renderer=require('../js/material-renderer.js');
const source=new FakeCanvas(320,180);
const snap=Renderer.capture(source);
assert.ok(snap);assert.ok(calls.includes('drawImage'));
const context=new FakeContext();
assert.equal(Renderer.renderEffect(context,snap,{model:'mirror',reflectivity:.9,roughness:.1,mirrorBlur:.2,clearcoat:.7,metallic:.8,tint:'#ffffff'},{x:10,y:20,width:50,height:40},'circle',1),true);
assert.ok(calls.includes('ellipse'));
assert.equal(Renderer.renderEffect(context,snap,{model:'glass',transmission:.8,refraction:.7,frost:.3,roughness:.2,distortionX:4,distortionY:2,tint:'#aaddff'},{x:30,y:20,width:45,height:50},'triangle',1),true);
assert.ok(calls.includes('clip'));assert.ok(calls.includes('drawImage'));
console.log('PASS: screen-space mirror/metal/glass/frosted material passes and geometry clipping.');


// Detail Editor media must pass through the shared color-replacement processor.
const processedCanvas={width:24,height:24};
let colorSettings=null,sourceMedia=null;
global.PlumeColorReplace={
  getProcessedSource(source,settings){sourceMedia=source;colorSettings=settings;return processedCanvas;}
};
global.Image=class {
  constructor(){this.complete=true;this.naturalWidth=32;this.naturalHeight=32;}
  set src(value){this._src=value;}
};
const mediaContext=new FakeContext();
let drawnSource=null;
mediaContext.drawImage=function(source){drawnSource=source;calls.push('drawImageProcessed');};
const mediaOwner={
  appearanceData:'data:image/png;base64,AA==',
  appearanceType:'image',
  appearanceFit:'contain',
  colorReplace:{enabled:true,sourceColor:'#80ff80',targetColor:'#ff00ff',strength:75,targetOpacity:60}
};
assert.equal(Renderer.drawPrimitiveAppearance(mediaContext,mediaOwner,0,0,32,32,'rect'),true);
assert.ok(sourceMedia,'detail media must be sent to the processor');
assert.equal(colorSettings.sourceColor,'#80ff80');
assert.equal(colorSettings.targetColor,'#ff00ff');
assert.equal(colorSettings.strength,75);
assert.equal(colorSettings.targetOpacity,60);
assert.equal(drawnSource,processedCanvas,'detail shape must draw the processed media, not the original');



// Detail Editor video media must use the same color replacement processor.
const videoListeners={};
const fakeVideo={
  tagName:'VIDEO',readyState:2,videoWidth:48,videoHeight:24,currentTime:0,
  muted:true,loop:true,autoplay:true,playsInline:true,
  addEventListener(name,fn){videoListeners[name]=fn;},
  play(){return Promise.resolve();},
  set src(value){this._src=value;},
  get src(){return this._src;}
};
global.document={createElement(name){assert.equal(name,'video');return fakeVideo;}};
let videoInput=null,videoDrawn=null;
global.PlumeColorReplace={
  getProcessedSource(source,settings){videoInput=source;colorSettings=settings;return processedCanvas;}
};
const videoContext=new FakeContext();
videoContext.drawImage=function(source){videoDrawn=source;};
const videoOwner={
  appearanceData:'data:video/mp4;base64,AA==',
  appearanceType:'video',
  appearanceFit:'contain',
  colorReplace:{enabled:true,sourceColor:'#00ff00',targetColor:'#ff8800',strength:90,targetOpacity:45}
};
assert.equal(Renderer.drawPrimitiveAppearance(videoContext,videoOwner,0,0,48,24,'rect'),true);
assert.equal(videoInput,fakeVideo,'detail video frames must pass through the color replacement processor');
assert.equal(videoDrawn,processedCanvas,'detail video rendering must draw the processed frame');
assert.equal(colorSettings.targetOpacity,45);
