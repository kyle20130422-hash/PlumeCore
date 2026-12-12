const assert=require('node:assert/strict');
const ColorReplace=require('../js/color-replace.js');

const defaults=ColorReplace.normalize(null);
assert.equal(defaults.enabled,false);
assert.equal(defaults.sourceColor,'#80ff80');
assert.equal(defaults.targetOpacity,100);
assert.ok(ColorReplace.toleranceForStrength(100)>ColorReplace.toleranceForStrength(20));

const exact=new Uint8ClampedArray([128,255,128,255]);
const exactResult=ColorReplace.processPixels(exact,{
  enabled:true,sourceColor:'#80ff80',targetColor:'#ff00ff',strength:0,targetOpacity:50
});
assert.equal(exactResult.matched,1);
assert.deepEqual([...exact],[255,0,255,128]);

const fullyTransparent=new Uint8ClampedArray([128,255,128,255]);
ColorReplace.processPixels(fullyTransparent,{
  enabled:true,sourceColor:'#80ff80',targetColor:'#ff00ff',strength:0,targetOpacity:0
});
assert.deepEqual([...fullyTransparent],[255,0,255,0],'target opacity 0% must write fully transparent pixels');

const darkGreen=new Uint8ClampedArray([0,80,0,255]);
const narrow=ColorReplace.processPixels(new Uint8ClampedArray(darkGreen),{
  enabled:true,sourceColor:'#80ff80',targetColor:'#ff0000',strength:0,targetOpacity:100
});
const broadPixels=new Uint8ClampedArray(darkGreen);
const broad=ColorReplace.processPixels(broadPixels,{
  enabled:true,sourceColor:'#80ff80',targetColor:'#ff0000',strength:90,targetOpacity:100
});
assert.equal(narrow.matched,0,'low detection strength must keep distant shades unchanged');
assert.equal(broad.matched,1,'high detection strength must include darker nearby shades');
assert.ok(broadPixels[0]>=250&&broadPixels[1]<=5&&broadPixels[2]<=5,'high detection strength must convert dark green almost entirely to the target red while preserving a soft edge');
assert.equal(broadPixels[3],255);

const disabled=new Uint8ClampedArray([128,255,128,255]);
ColorReplace.processPixels(disabled,{enabled:false,sourceColor:'#80ff80',targetColor:'#ff0000'});
assert.deepEqual([...disabled],[128,255,128,255]);

const transparent=new Uint8ClampedArray([128,255,128,0]);
ColorReplace.processPixels(transparent,{enabled:true,sourceColor:'#80ff80',targetColor:'#ff0000',strength:100,targetOpacity:100});
assert.deepEqual([...transparent],[128,255,128,0]);

class FakeContext{
  drawImage(){}
  clearRect(){}
  putImageData(image){this.lastImage=image;}
  getImageData(){return{data:new Uint8ClampedArray([18,52,86,255])};}
}
class FakeCanvas{
  constructor(w,h){this.width=w;this.height=h;this.context=new FakeContext();}
  getContext(){return this.context;}
}
global.OffscreenCanvas=FakeCanvas;
const sampled=ColorReplace.sampleFromElement({
  naturalWidth:100,naturalHeight:50,
  getBoundingClientRect(){return{left:10,top:20,width:200,height:100};}
},110,70);
assert.equal(sampled,'#123456','image/video sampling must return the pixel at the clicked preview coordinate');

console.log('PASS: color replacement matching, strength expansion, target opacity and original-media color sampling.');

const sampledVideo=ColorReplace.sampleFromElement({
  tagName:'VIDEO',videoWidth:100,videoHeight:50,
  getBoundingClientRect(){return{left:0,top:0,width:200,height:100};}
},100,50);
assert.equal(sampledVideo,'#123456','video frame sampling must use the clicked preview coordinate');
