const assert = require('node:assert/strict');
const fs = require('node:fs');
const Core = require('../js/material-core.js');
(async () => {
  const wasm = fs.readFileSync(require('node:path').join(__dirname,'../native/plume_material_core.wasm'));
  assert.equal(await Core.init(wasm), true, 'C++/WASM material core did not initialize');
  assert.equal(Core.wasmReady, true);
  assert.equal(Core.wasmVersion, 1);
  const m = Core.normalize({
    model:'glass', opacity:2, emission:20, roughness:-1, metallic:1.5,
    reflectivity:0.7, ior:0.3, refraction:0.6, transmission:1.2, frost:-1,
    thickness:8, tint:'#abc', emissionColor:'#12abef', clearcoat:2,
    clearcoatRoughness:-1, mirrorBlur:30, glowRadius:300, distortionX:90,
    distortionY:-90, castsShadow:false, blendMode:'screen'
  });
  assert.equal(m.model,'glass'); assert.equal(m.opacity,1); assert.equal(m.emission,8);
  assert.equal(m.roughness,0); assert.equal(m.metallic,1); assert.equal(m.ior,1);
  assert.equal(m.transmission,1); assert.equal(m.frost,0); assert.equal(m.thickness,5);
  assert.equal(m.tint,'#aabbcc'); assert.equal(m.emissionColor,'#12abef');
  assert.equal(m.clearcoat,1); assert.equal(m.clearcoatRoughness,0); assert.equal(m.mirrorBlur,24);
  assert.equal(m.glowRadius,160); assert.equal(m.distortionX,32); assert.equal(m.distortionY,-32);
  assert.equal(m.castsShadow,false); assert.equal(m.blendMode,'screen');
  const mirror=Core.applyPreset('mirror',{}); assert.equal(mirror.model,'mirror'); assert.ok(mirror.reflectivity>.9);
  const glass=Core.applyPreset('glass',{}); assert.equal(glass.model,'glass'); assert.ok(glass.transmission>.9);
  const emission=Core.applyPreset('emissive',{}); assert.ok(emission.emission>1);
  const fresnelNormal=Core.fresnel({model:'glass',ior:1.52,metallic:0,reflectivity:.1},1);
  const fresnelEdge=Core.fresnel({model:'glass',ior:1.52,metallic:0,reflectivity:.1},0);
  assert.ok(fresnelEdge>fresnelNormal,'Fresnel reflection should increase at grazing angles');
  assert.equal(Core.glowRadius({emission:4,glowRadius:10}),80);
  assert.ok(Core.refractionOffset({ior:1.5,thickness:.5,refraction:1,distortionX:8},'x')>0);
  console.log('PASS: C++/WASM material normalization, Fresnel, glow, refraction, bounds, color conversion and presets.');
})().catch(error=>{console.error(error);process.exitCode=1;});
