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
