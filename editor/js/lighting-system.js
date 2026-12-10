/* PlumeCore2D v11.1 Lighting & Material Pipeline
 * Canvas 2D compatibility layer: ambient light, radial point lights,
 * projected 2D occlusion shadows, per-object alpha/material blending.
 */
(function () {
  'use strict';

  const clamp = (value, min, max, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };

  function parseColor(value, fallback = '#ffffff') {
    let hex = typeof value === 'string' ? value.trim() : fallback;
    if (/^#[0-9a-f]{3}$/i.test(hex)) hex = '#' + hex.slice(1).split('').map(c => c + c).join('');
    if (!/^#[0-9a-f]{6}$/i.test(hex)) hex = fallback;
    return {
      r: parseInt(hex.slice(1, 3), 16),
      g: parseInt(hex.slice(3, 5), 16),
      b: parseInt(hex.slice(5, 7), 16)
    };
  }

  const MATERIAL_BLEND_MODES = Object.freeze({
    normal: 'source-over',
    add: 'lighter',
    multiply: 'multiply',
    screen: 'screen'
  });

  function defaultMaterial() {
    return window.PlumeMaterialCore
      ? window.PlumeMaterialCore.normalize({})
      : { model:'standard', opacity:1, emission:0, emissionColor:'#ffffff', blendMode:'normal', castsShadow:true,
          roughness:0.55, metallic:0, reflectivity:0, ior:1.45, refraction:0, transmission:0, frost:0,
          thickness:0.15, tint:'#ffffff', clearcoat:0, clearcoatRoughness:0.25, mirrorBlur:0, glowRadius:12,
          distortionX:0, distortionY:0 };
  }

  function normalizeMaterial(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    if (window.PlumeMaterialCore) return window.PlumeMaterialCore.normalize(source);
    const blendMode = Object.prototype.hasOwnProperty.call(MATERIAL_BLEND_MODES, source.blendMode)
      ? source.blendMode : 'normal';
    const models = ['standard','mirror','emissive','glass','metal','matte','frosted'];
    return {
      model: models.includes(source.model) ? source.model : 'standard',
      opacity: clamp(source.opacity,0,1,1), emission: clamp(source.emission,0,8,0),
      emissionColor: /^#[0-9a-f]{6}$/i.test(source.emissionColor || '') ? source.emissionColor : '#ffffff',
      blendMode, castsShadow: source.castsShadow !== false,
      roughness:clamp(source.roughness,0,1,0.55), metallic:clamp(source.metallic,0,1,0),
      reflectivity:clamp(source.reflectivity,0,1,0), ior:clamp(source.ior,1,2.5,1.45),
      refraction:clamp(source.refraction,0,1,0), transmission:clamp(source.transmission,0,1,0),
      frost:clamp(source.frost,0,1,0), thickness:clamp(source.thickness,0,5,0.15),
      tint:/^#[0-9a-f]{6}$/i.test(source.tint || '')?source.tint:'#ffffff',
      clearcoat:clamp(source.clearcoat,0,1,0), clearcoatRoughness:clamp(source.clearcoatRoughness,0,1,0.25),
      mirrorBlur:clamp(source.mirrorBlur,0,24,0), glowRadius:clamp(source.glowRadius,0,160,12),
      distortionX:clamp(source.distortionX,-32,32,0), distortionY:clamp(source.distortionY,-32,32,0)
    };
  }

  function defaultSettings() {
    return {
      enabled: false,
      ambientIntensity: 0.32,
      ambientColor: '#ffffff',
      shadowsEnabled: true
    };
  }

  function normalizeSettings(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    return {
      enabled: source.enabled === true,
      ambientIntensity: clamp(source.ambientIntensity, 0.05, 1, 0.32),
      ambientColor: /^#[0-9a-f]{6}$/i.test(source.ambientColor || '') ? source.ambientColor : '#ffffff',
      shadowsEnabled: source.shadowsEnabled !== false
    };
  }

  function defaultPointLight() {
    return {
      lightColor: '#fff0c2',
      lightRadius: 180,
      lightIntensity: 0.9,
      lightEnabled: true
    };
  }

  function normalizePointLight(light) {
    const source = light && typeof light === 'object' ? light : {};
    return {
      lightColor: /^#[0-9a-f]{6}$/i.test(source.lightColor || '') ? source.lightColor : '#fff0c2',
      lightRadius: clamp(source.lightRadius, 16, 1600, 180),
      lightIntensity: clamp(source.lightIntensity, 0, 1.5, 0.9),
      lightEnabled: source.lightEnabled !== false
    };
  }

  function applyMaterial(ctx, object) {
    const material = normalizeMaterial(object && object.material);
    ctx.globalAlpha *= material.opacity;
    ctx.globalCompositeOperation = MATERIAL_BLEND_MODES[material.blendMode];
    if (material.emission > 0) {
      ctx.shadowColor = material.emissionColor;
      // Capped multi-material glow radius avoids unbounded blur cost while allowing high-intensity emission.
      ctx.shadowBlur = window.PlumeMaterialCore ? window.PlumeMaterialCore.glowRadius(material) : Math.min(160, Math.max(0, material.glowRadius * material.emission * 2));
    }
    return material;
  }

  let lightCanvas = null;
  let lightContext = null;
  let singleLightCanvas = null;
  let singleLightContext = null;

  function createCanvasPair() {
    if (!lightCanvas) {
      lightCanvas = document.createElement('canvas');
      lightContext = lightCanvas.getContext('2d');
    }
    if (!singleLightCanvas) {
      singleLightCanvas = document.createElement('canvas');
      singleLightContext = singleLightCanvas.getContext('2d');
    }
  }

  function resizeOffscreen(width, height) {
    createCanvasPair();
    for (const offscreen of [lightCanvas, singleLightCanvas]) {
      if (offscreen.width !== width) offscreen.width = width;
      if (offscreen.height !== height) offscreen.height = height;
    }
    return !!(lightContext && singleLightContext);
  }

  function isShadowCaster(object) {
    if (!object || object.visible === false || !['rect', 'shape_rect', 'shape_sprite', 'shape_text'].includes(object.nodeType)) return false;
    if (Array.isArray(object.detailShapes) && object.detailShapes.length) {
      return object.detailShapes.some(shape => {
        const material = normalizeMaterial(shape.material || object.material);
        return material.castsShadow && material.opacity > 0;
      });
    }
    const material = normalizeMaterial(object.material);
    return material.castsShadow && material.opacity > 0;
  }

  function eraseProjectedShadow(shadowCtx, object, getGlobalPos, lightX, lightY, cameraX, cameraY, zoom, radius, canvasWidth, canvasHeight) {
    const pos = getGlobalPos(object);
    if (!pos) return;
    const x = (pos.x - cameraX) * zoom;
    const y = (pos.y - cameraY) * zoom;
    const width = Math.max(1, (Number(object.width) || 1) * zoom);
    const height = Math.max(1, (Number(object.height) || 1) * zoom);
    const centerX = x + width / 2;
    const centerY = y + height / 2;
    let dx = centerX - lightX;
    let dy = centerY - lightY;
    const distance = Math.hypot(dx, dy);
    const objectRadius = Math.hypot(width, height) / 2;
    if (distance < 0.001 || distance - objectRadius > radius) return;
    dx /= distance;
    dy /= distance;

    const corners = [
      { x, y }, { x: x + width, y },
      { x: x + width, y: y + height }, { x, y: y + height }
    ];
    corners.sort((a, b) => ((b.x - centerX) * dx + (b.y - centerY) * dy) - ((a.x - centerX) * dx + (a.y - centerY) * dy));
    const farEdge = corners.slice(0, 2);
    const perpX = -dy, perpY = dx;
    farEdge.sort((a, b) => (a.x * perpX + a.y * perpY) - (b.x * perpX + b.y * perpY));

    const shadowLength = Math.hypot(canvasWidth, canvasHeight) + radius;
    const a = farEdge[0], b = farEdge[1];
    const farA = { x: a.x + dx * shadowLength, y: a.y + dy * shadowLength };
    const farB = { x: b.x + dx * shadowLength, y: b.y + dy * shadowLength };
    const material = normalizeMaterial(object.material);

    shadowCtx.save();
    shadowCtx.globalCompositeOperation = 'destination-out';
    // Translucent geometry attenuates the point light instead of blocking it fully.
    shadowCtx.globalAlpha = material.opacity;
    shadowCtx.beginPath();
    shadowCtx.moveTo(a.x, a.y);
    shadowCtx.lineTo(b.x, b.y);
    shadowCtx.lineTo(farB.x, farB.y);
    shadowCtx.lineTo(farA.x, farA.y);
    shadowCtx.closePath();
    shadowCtx.fillStyle = '#000000';
    shadowCtx.fill();
    shadowCtx.restore();
  }

  function renderLightPass(targetContext, targetCanvas, objects, getGlobalPos, cameraX, cameraY, zoom, rawSettings) {
    const settings = normalizeSettings(rawSettings);
    if (!settings.enabled || !targetContext || !targetCanvas || !targetCanvas.width || !targetCanvas.height) return false;
    if (!resizeOffscreen(targetCanvas.width, targetCanvas.height)) return false;

    const ambient = parseColor(settings.ambientColor);
    const ambientLevel = settings.ambientIntensity;
    lightContext.setTransform(1, 0, 0, 1, 0, 0);
    lightContext.globalAlpha = 1;
    lightContext.globalCompositeOperation = 'source-over';
    lightContext.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
    lightContext.fillStyle = `rgb(${Math.round(ambient.r * ambientLevel)},${Math.round(ambient.g * ambientLevel)},${Math.round(ambient.b * ambientLevel)})`;
    lightContext.fillRect(0, 0, targetCanvas.width, targetCanvas.height);

    lightContext.globalCompositeOperation = 'lighter';
    for (const light of objects || []) {
      if (!light || light.nodeType !== 'light_point' || light.visible === false || light.lightEnabled === false) continue;
      const pos = getGlobalPos(light);
      if (!pos) continue;
      const x = (pos.x - cameraX) * zoom;
      const y = (pos.y - cameraY) * zoom;
      const radius = Math.max(1, (Number(light.lightRadius) || 180) * zoom);
      if (x + radius < 0 || y + radius < 0 || x - radius > targetCanvas.width || y - radius > targetCanvas.height) continue;

      const color = parseColor(light.lightColor, '#fff0c2');
      const intensity = clamp(light.lightIntensity, 0, 1.5, 0.9);
      if (intensity <= 0) continue;

      singleLightContext.setTransform(1, 0, 0, 1, 0, 0);
      singleLightContext.globalAlpha = 1;
      singleLightContext.globalCompositeOperation = 'source-over';
      singleLightContext.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
      const gradient = singleLightContext.createRadialGradient(x, y, 0, x, y, radius);
      const alpha = Math.min(1, intensity * 0.78);
      gradient.addColorStop(0, `rgba(${color.r},${color.g},${color.b},${alpha})`);
      gradient.addColorStop(0.28, `rgba(${color.r},${color.g},${color.b},${alpha * 0.62})`);
      gradient.addColorStop(0.68, `rgba(${color.r},${color.g},${color.b},${alpha * 0.18})`);
      gradient.addColorStop(1, `rgba(${color.r},${color.g},${color.b},0)`);
      singleLightContext.fillStyle = gradient;
      singleLightContext.fillRect(x - radius, y - radius, radius * 2, radius * 2);

      if (settings.shadowsEnabled) {
        for (const object of objects || []) {
          if (!isShadowCaster(object)) continue;
          eraseProjectedShadow(singleLightContext, object, getGlobalPos, x, y, cameraX, cameraY, zoom, radius, targetCanvas.width, targetCanvas.height);
        }
      }
      lightContext.drawImage(singleLightCanvas, 0, 0);
    }

    targetContext.save();
    targetContext.setTransform(1, 0, 0, 1, 0, 0);
    targetContext.globalAlpha = 1;
    targetContext.globalCompositeOperation = 'multiply';
    targetContext.drawImage(lightCanvas, 0, 0);
    targetContext.restore();
    return true;
  }

  window.PlumeLighting = Object.freeze({
    defaultMaterial,
    normalizeMaterial,
    defaultSettings,
    normalizeSettings,
    defaultPointLight,
    normalizePointLight,
    applyMaterial,
    renderLightPass,
    parseColor
  });
})();
