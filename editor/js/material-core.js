/* PlumeCore2D Material Core v1 — C++/WASM parameter validation with JS fallback. */
(function (root) {
  'use strict';
  const MODEL_IDS = Object.freeze({ standard:0, mirror:1, emissive:2, glass:3, metal:4, matte:5, frosted:6 });
  const MODEL_NAMES = Object.freeze(['standard','mirror','emissive','glass','metal','matte','frosted']);
  const BLEND_IDS = Object.freeze({ normal:0, add:1, screen:2, multiply:3 });
  const BLEND_NAMES = Object.freeze(['normal','add','screen','multiply']);
  const SLOT_COUNT = 25;
  const DEFAULTS = Object.freeze({
    model:'standard', opacity:1, emission:0, emissionColor:'#ffffff',
    roughness:0.55, metallic:0, reflectivity:0, ior:1.45, refraction:0,
    transmission:0, frost:0, thickness:0.15, tint:'#ffffff',
    clearcoat:0, clearcoatRoughness:0.25, mirrorBlur:0, glowRadius:12,
    distortionX:0, distortionY:0, blendMode:'normal', castsShadow:true
  });
  let wasm = null;
  let wasmReady = false;

  function clamp(value, min, max, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  }
  function normalizeHex(value, fallback) {
    let s = typeof value === 'string' ? value.trim() : '';
    if (/^#[0-9a-f]{3}$/i.test(s)) s = '#' + s.slice(1).split('').map(c => c+c).join('');
    return /^#[0-9a-f]{6}$/i.test(s) ? s.toLowerCase() : fallback;
  }
  function rgb(hex) {
    const s = normalizeHex(hex, '#ffffff');
    return [parseInt(s.slice(1,3),16)/255, parseInt(s.slice(3,5),16)/255, parseInt(s.slice(5,7),16)/255];
  }
  function hex(values) {
    return '#' + values.map(v => Math.round(clamp(v,0,1,1)*255).toString(16).padStart(2,'0')).join('');
  }
  function toSlots(m) {
    const tint = rgb(m.tint), emission = rgb(m.emissionColor);
    return [m.opacity,m.emission,m.roughness,m.metallic,m.reflectivity,m.ior,m.refraction,m.transmission,m.frost,m.thickness,
      tint[0],tint[1],tint[2],emission[0],emission[1],emission[2],m.clearcoat,m.clearcoatRoughness,m.mirrorBlur,m.glowRadius,
      m.distortionX,m.distortionY,m.castsShadow?1:0,BLEND_IDS[m.blendMode]??0,MODEL_IDS[m.model]??0];
  }
  function normalize(raw) {
    const s = raw && typeof raw === 'object' ? raw : {};
    const model = Object.prototype.hasOwnProperty.call(MODEL_IDS, s.model) ? s.model : DEFAULTS.model;
    const blendMode = Object.prototype.hasOwnProperty.call(BLEND_IDS, s.blendMode) ? s.blendMode : DEFAULTS.blendMode;
    const m = {
      ...DEFAULTS, model, blendMode,
      opacity:clamp(s.opacity,0,1,1), emission:clamp(s.emission,0,8,0),
      emissionColor:normalizeHex(s.emissionColor,'#ffffff'),
      roughness:clamp(s.roughness,0,1,0.55), metallic:clamp(s.metallic,0,1,0),
      reflectivity:clamp(s.reflectivity,0,1,0), ior:clamp(s.ior,1,2.5,1.45),
      refraction:clamp(s.refraction,0,1,0), transmission:clamp(s.transmission,0,1,0),
      frost:clamp(s.frost,0,1,0), thickness:clamp(s.thickness,0,5,0.15), tint:normalizeHex(s.tint,'#ffffff'),
      clearcoat:clamp(s.clearcoat,0,1,0), clearcoatRoughness:clamp(s.clearcoatRoughness,0,1,0.25),
      mirrorBlur:clamp(s.mirrorBlur,0,24,0), glowRadius:clamp(s.glowRadius,0,160,12),
      distortionX:clamp(s.distortionX,-32,32,0), distortionY:clamp(s.distortionY,-32,32,0),
      castsShadow:s.castsShadow !== false
    };
    if (wasmReady && wasm) {
      try {
        const ptr = wasm.pc_material_buffer() >>> 0;
        const buffer = new Float32Array(wasm.memory.buffer, ptr, SLOT_COUNT);
        buffer.set(toSlots(m));
        wasm.pc_material_normalize();
        const v = Array.from(buffer);
        m.opacity=v[0]; m.emission=v[1]; m.roughness=v[2]; m.metallic=v[3]; m.reflectivity=v[4]; m.ior=v[5];
        m.refraction=v[6]; m.transmission=v[7]; m.frost=v[8]; m.thickness=v[9];
        m.tint=hex(v.slice(10,13)); m.emissionColor=hex(v.slice(13,16));
        m.clearcoat=v[16]; m.clearcoatRoughness=v[17]; m.mirrorBlur=v[18]; m.glowRadius=v[19];
        m.distortionX=v[20]; m.distortionY=v[21]; m.castsShadow=v[22]>=0.5;
        m.blendMode=BLEND_NAMES[Math.round(v[23])] || 'normal'; m.model=MODEL_NAMES[Math.round(v[24])] || 'standard';
      } catch (_) { /* Safe JS normalization remains authoritative if WASM memory is unavailable. */ }
    }
    return m;
  }
  function fresnel(raw, cosine) {
    const m=normalize(raw), c=clamp(cosine,0,1,1);
    if(wasmReady && wasm?.pc_material_fresnel) return wasm.pc_material_fresnel(c);
    const ratio=(m.ior-1)/(m.ior+1), dielectric=ratio*ratio;
    const f0=dielectric*(1-m.metallic)+m.reflectivity*m.metallic;
    const v=Math.pow(1-c,5);return clamp(f0+(1-f0)*v,0,1,dielectric);
  }
  function glowRadius(raw) {
    const m=normalize(raw);
    return wasmReady && wasm?.pc_material_glow_radius ? wasm.pc_material_glow_radius() : clamp(m.glowRadius*m.emission*2,0,160);
  }
  function refractionOffset(raw, axis) {
    const m=normalize(raw), id=axis==='y'?1:0;
    if(wasmReady && wasm?.pc_material_refraction_offset) return wasm.pc_material_refraction_offset(id);
    return clamp((id?m.distortionY:m.distortionX)*m.refraction*(0.5+m.thickness)/m.ior,-32,32);
  }
  function applyPreset(type, previous) {
    const base = normalize(previous);
    const presets = {
      standard:{model:'standard',opacity:1,emission:0,roughness:0.55,metallic:0,reflectivity:0,transmission:0,refraction:0,frost:0},
      mirror:{model:'mirror',opacity:1,roughness:0.04,metallic:0.8,reflectivity:0.94,mirrorBlur:0.15,clearcoat:0.8},
      emissive:{model:'emissive',opacity:1,emission:3.5,glowRadius:36,emissionColor:'#a8eaff'},
      glass:{model:'glass',opacity:0.28,roughness:0.04,metallic:0,reflectivity:0.12,ior:1.52,refraction:0.72,transmission:0.94,frost:0.02,tint:'#bdeaff',castsShadow:false},
      metal:{model:'metal',opacity:1,roughness:0.24,metallic:0.96,reflectivity:0.68,clearcoat:0.24},
      matte:{model:'matte',opacity:1,roughness:0.94,metallic:0,reflectivity:0.02,clearcoat:0},
      frosted:{model:'frosted',opacity:0.5,roughness:0.86,reflectivity:0.08,ior:1.46,refraction:0.28,transmission:0.7,frost:0.82,tint:'#d6f2ff',castsShadow:false,mirrorBlur:9}
    };
    return normalize({ ...base, ...(presets[type] || presets.standard) });
  }
  async function init(bytes) {
    if (wasmReady) return true;
    let data=bytes;
    if (!data && typeof fetch === 'function') {
      try { const response=await fetch('native/plume_material_core.wasm');if(response.ok)data=await response.arrayBuffer(); } catch (_) {}
    }
    if (!data && typeof root.XMLHttpRequest === 'function') {
      try {
        data=await new Promise((resolve,reject)=>{
          const xhr=new root.XMLHttpRequest();xhr.open('GET','native/plume_material_core.wasm',true);xhr.responseType='arraybuffer';
          xhr.onload=()=>{const validStatus=xhr.status===0||(xhr.status>=200&&xhr.status<300);const validBody=xhr.response instanceof ArrayBuffer&&xhr.response.byteLength>0;if(validStatus&&validBody)resolve(xhr.response);else reject(new Error('WASM request returned no bytes'));};
          xhr.onerror=()=>reject(new Error('WASM request failed'));xhr.send();
        });
      } catch (_) {}
    }
    if (!data && typeof root.require === 'function') {
      try {
        const fs=root.require('fs'),path=root.require('path');
        const candidates=[path.join(root.process?.cwd?.()||'.','native','plume_material_core.wasm')];
        if(typeof __dirname!=='undefined')candidates.push(path.join(__dirname,'..','native','plume_material_core.wasm'));
        for(const candidate of candidates){if(fs.existsSync(candidate)){data=fs.readFileSync(candidate);break;}}
      } catch (_) {}
    }
    if (!data) { wasmReady=false;return false; }
    try {
      const result=await WebAssembly.instantiate(data,{});wasm=result.instance.exports;
      wasmReady=typeof wasm.pc_material_normalize==='function'&&typeof wasm.pc_material_buffer==='function'&&
        typeof wasm.pc_material_fresnel==='function'&&typeof wasm.pc_material_glow_radius==='function'&&
        typeof wasm.pc_material_refraction_offset==='function';
      return wasmReady;
    } catch (_) { wasmReady=false;return false; }
  }
  const api = Object.freeze({ DEFAULTS, MODEL_IDS, MODEL_NAMES, SLOT_COUNT, normalize, applyPreset, fresnel, glowRadius, refractionOffset, init, get wasmReady(){return wasmReady;}, get wasmVersion(){return wasmReady?wasm.pc_material_version():0;} });
  root.PlumeMaterialCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root.document) init();
})(typeof window !== 'undefined' ? window : globalThis);
