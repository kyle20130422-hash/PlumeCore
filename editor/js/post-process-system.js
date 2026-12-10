/* PlumeCore2D v11.4.3：將遊戲畫面先合成至專用輸出畫布，再套用後處理；UI Canvas 永遠位於其上層。 */
(function (global) {
  'use strict';
  const ALLOWED = new Set(['crt','scanlines','line_gaps','vignette','noise','grayscale','sepia','chromatic','blur','glitch']);
  const clamp = (v,min,max,fallback=0) => { const n=Number(v); return Number.isFinite(n)?Math.max(min,Math.min(max,n)):fallback; };
  function defaults() { return { enabled:false, previewInEditor:false, intensity:1, effects:[] }; }
  function normalizeEffect(raw) {
    if (!raw || !ALLOWED.has(String(raw.type))) return null;
    return { type:String(raw.type), enabled:raw.enabled!==false, intensity:clamp(raw.intensity,0,1,0.5), spacing:clamp(raw.spacing,1,20,3), count:Math.round(clamp(raw.count,1,80,12)), amount:clamp(raw.amount,0,1,0.5) };
  }
  function normalizeSettings(raw) {
    const base=defaults(); if(!raw||typeof raw!=='object')return base;
    return { enabled:!!raw.enabled, previewInEditor:!!raw.previewInEditor, intensity:clamp(raw.intensity,0,1,1), effects:Array.isArray(raw.effects)?raw.effects.map(normalizeEffect).filter(Boolean).slice(0,24):[] };
  }
  function preset(name) {
    const presets={
      crt:{name:'老舊電視機',effects:[{type:'crt',intensity:.9},{type:'scanlines',intensity:.68,spacing:3},{type:'vignette',intensity:.72},{type:'noise',intensity:.16},{type:'line_gaps',intensity:.3,count:10},{type:'chromatic',intensity:.18}]},
      scanlines:{name:'掃描線',effects:[{type:'scanlines',intensity:.72,spacing:3}]},
      line_gaps:{name:'線條空缺',effects:[{type:'line_gaps',intensity:.8,count:26}]},
      monitor:{name:'黑白監視器',effects:[{type:'grayscale',intensity:1},{type:'scanlines',intensity:.5,spacing:4},{type:'vignette',intensity:.62},{type:'noise',intensity:.08}]},
      sepia:{name:'復古暖色',effects:[{type:'sepia',intensity:.82},{type:'noise',intensity:.14},{type:'vignette',intensity:.4}]},
      glitch:{name:'訊號故障',effects:[{type:'glitch',intensity:.7,count:18},{type:'chromatic',intensity:.58},{type:'noise',intensity:.2},{type:'line_gaps',intensity:.3,count:12}]}
    };
    const item=presets[name]; if(!item)return null;
    return {format:'PlumeCore.ScreenEffects',version:1,name:item.name,settings:normalizeSettings({enabled:true,effects:item.effects})};
  }
  function validateImport(data) {
    if(!data||data.format!=='PlumeCore.ScreenEffects'||Number(data.version)!==1) throw new Error('畫面特效檔格式不符。');
    if(!data.settings||!Array.isArray(data.settings.effects)) throw new Error('特效檔缺少 settings.effects 陣列。');
    const effects=data.settings.effects.map(normalizeEffect);
    if(effects.some(x=>!x)) throw new Error('特效檔包含不支援的效果類型。');
    if(effects.length>24) throw new Error('單個特效檔最多可包含 24 個效果。');
    return normalizeSettings(data.settings);
  }
  function exportPreset(settings,name='自訂畫面特效') { return {format:'PlumeCore.ScreenEffects',version:1,name,settings:normalizeSettings(settings)}; }
  function cssFilters(settings) {
    const filters=[];
    for(const fx of settings.effects){if(!fx.enabled)continue;const a=clamp(fx.intensity*settings.intensity,0,1,0);
      if(fx.type==='grayscale')filters.push(`grayscale(${a})`);
      if(fx.type==='sepia')filters.push(`sepia(${a})`);
      if(fx.type==='blur')filters.push(`blur(${(a*2.4).toFixed(2)}px)`);
      if(fx.type==='crt')filters.push(`contrast(${(1+a*.5).toFixed(2)})`,`saturate(${(1-a*.46).toFixed(2)})`,`brightness(${(1-a*.1).toFixed(2)})`);
    }
    return filters.join(' ');
  }
  function seeded(i, salt=0) { const x=Math.sin((i+1)*127.1+salt*311.7)*43758.5453; return x-Math.floor(x); }
  function drawScanlines(ctx,W,H,a,spacing) {
    const gap=Math.max(2,Math.round(spacing||3));
    ctx.save(); ctx.fillStyle=`rgba(0,0,0,${.48*a})`;
    for(let y=0;y<H;y+=gap*2)ctx.fillRect(0,y,W,Math.max(1,Math.ceil(gap*.65)));
    ctx.restore();
  }
  function drawVignette(ctx,W,H,a) {
    const gradient=ctx.createRadialGradient(W/2,H/2,Math.min(W,H)*.16,W/2,H/2,Math.max(W,H)*.76);
    gradient.addColorStop(0,'rgba(0,0,0,0)'); gradient.addColorStop(.66,`rgba(0,0,0,${.08*a})`); gradient.addColorStop(1,`rgba(0,0,0,${.84*a})`);
    ctx.save(); ctx.fillStyle=gradient; ctx.fillRect(0,0,W,H); ctx.restore();
  }
  function renderEffects(ctx, sourceCanvas, settings) {
    const W=sourceCanvas.width,H=sourceCanvas.height,overall=settings.intensity;
    for(const fx of settings.effects){if(!fx.enabled)continue;const a=clamp(fx.intensity*overall,0,1,0);if(a<=0)continue;
      if(fx.type==='scanlines'||fx.type==='crt')drawScanlines(ctx,W,H,a,fx.spacing);
      if(fx.type==='line_gaps'){
        const count=Math.max(1,Math.round((fx.count||20)*a)); ctx.save();
        for(let i=0;i<count;i++) { const y=Math.floor(seeded(i,1)*H), h=1+Math.floor(a*2); ctx.fillStyle=`rgba(0,0,0,${.25+.58*a})`; ctx.fillRect(0,y,W,h); }
        ctx.restore();
      }
      if(fx.type==='glitch'){
        const count=Math.max(1,Math.round((fx.count||12)*a));
        for(let i=0;i<count;i++){
          const y=Math.floor(seeded(i,2)*H), h=Math.max(1,Math.floor(1+a*7)), shift=Math.round((seeded(i,3)-.5)*W*.12*a);
          try { ctx.save(); ctx.globalAlpha=.22+.62*a; ctx.drawImage(sourceCanvas,0,y,W,h,shift,y,W,h); ctx.restore(); } catch(_) {}
          ctx.fillStyle=`rgba(110,210,255,${.08*a})`; ctx.fillRect(0,y,W,h);
        }
      }
      if(fx.type==='noise'){
        const count=Math.floor(W*H/900*a); ctx.save();
        for(let i=0;i<count;i++){const x=Math.floor(seeded(i,4)*W),y=Math.floor(seeded(i,5)*H),bright=seeded(i,6)>.5;ctx.fillStyle=bright?`rgba(255,255,255,${.28*a})`:`rgba(0,0,0,${.3*a})`;ctx.fillRect(x,y,1,1);}
        ctx.restore();
      }
      if(fx.type==='vignette'||fx.type==='crt')drawVignette(ctx,W,H,a*(fx.type==='crt'?.72:1));
      if(fx.type==='chromatic'){
        const shift=Math.max(1,Math.round(1+a*5)); ctx.save(); ctx.globalCompositeOperation='screen'; ctx.globalAlpha=.14*a;
        try { ctx.drawImage(sourceCanvas,shift,0,W,H); ctx.drawImage(sourceCanvas,-shift,0,W,H); } catch(_) {}
        ctx.restore();
        const band=ctx.createLinearGradient(0,0,W,0);band.addColorStop(0,`rgba(255,0,40,${.12*a})`);band.addColorStop(.5,'rgba(0,0,0,0)');band.addColorStop(1,`rgba(0,190,255,${.12*a})`);
        ctx.fillStyle=band;ctx.fillRect(0,0,W,H);
      }
    }
  }
  function render(ctx, outputCanvas, sourceCanvas, rawSettings, active) {
    if(!ctx||!outputCanvas||!sourceCanvas)return {ok:false,reason:'畫布不存在'};
    const settings=normalizeSettings(rawSettings),enabled=!!(active&&settings.enabled&&settings.effects.some(f=>f.enabled));
    const W=outputCanvas.width,H=outputCanvas.height;
    try {
      ctx.save();
      if(typeof ctx.setTransform==='function')ctx.setTransform(1,0,0,1,0,0);
      ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
      ctx.clearRect(0,0,W,H);
      // 核心修正：把攝影機輸出的遊戲畫面內容複製到遊戲畫面輸出層，而非只畫一張疊加濾鏡。
      ctx.drawImage(sourceCanvas,0,0,W,H);
      if(enabled)renderEffects(ctx,sourceCanvas,settings);
      ctx.restore();
      // 濾鏡只套在沒有外框／陰影的遊戲畫面輸出 Canvas；UI Canvas 既不參與也不受影響。
      sourceCanvas.style.filter='';
      sourceCanvas.style.opacity='0';
      sourceCanvas.style.pointerEvents='auto';
      outputCanvas.style.opacity='1';
      outputCanvas.style.filter=enabled?cssFilters(settings):'';
      outputCanvas.dataset.postProcessReady='1';
      return {ok:true,enabled,effectCount:enabled?settings.effects.filter(f=>f.enabled).length:0};
    } catch(error) {
      try { ctx.restore(); } catch(_) {}
      sourceCanvas.style.opacity='1'; sourceCanvas.style.filter='';
      outputCanvas.style.opacity='0'; outputCanvas.style.filter='';
      return {ok:false,reason:error.message};
    }
  }
  global.PlumePostProcess=Object.freeze({defaults,normalizeSettings,normalizeEffect,preset,validateImport,exportPreset,render,cssFilters,allowedTypes:[...ALLOWED]});
})(window);
