/* PlumeCore2D v11.4：獨立於世界座標的 UI 組件、版面預覽與執行期互動 */
(function (global) {
  'use strict';

  const TYPES = new Set([
    'ui_canvas', 'ui_panel', 'ui_scroll_view', 'ui_text', 'ui_button', 'ui_timer',
    'ui_health_bar', 'ui_random_number', 'ui_progress_bar', 'ui_checkbox', 'ui_slider',
    'ui_virtual_joystick', 'ui_touch_button'
  ]);
  let lastLayout = [];
  let editorRootId = null;
  let editorSelectedId = null;
  let editorDrag = null;
  let sliderPointer = null;
  let scrollPointer = null;
  let suppressSliderClick = null;
  const activeControlPointers = new Map();
  const scrollOffsets = new WeakMap();
  const heartImageCache = new Map();

  const clamp = (value, min, max, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  };
  function wrapCanvasText(ctx, value, maxWidth, enabled = true) {
    const paragraphs = String(value ?? '').replace(/\r\n?/g, '\n').split('\n');
    const width = Math.max(1, Number(maxWidth) || 1);
    const lines = [];
    for (const paragraph of paragraphs) {
      if (!enabled || !paragraph || typeof ctx.measureText !== 'function') {
        lines.push(paragraph);
        continue;
      }
      let line = '';
      for (const character of Array.from(paragraph)) {
        const candidate = line + character;
        if (line && ctx.measureText(candidate).width > width) {
          lines.push(line);
          line = character;
        } else line = candidate;
      }
      lines.push(line);
    }
    return lines;
  }

  const isUIObject = obj => !!obj && TYPES.has(obj.nodeType);
  const isUIElement = obj => isUIObject(obj) && obj.nodeType !== 'ui_canvas';
  const findById = (objects, id) => objects.find(o => String(o.id) === String(id));
  const childrenOf = (objects, id) => objects.filter(o => String(o.parentId) === String(id) && isUIObject(o) && o.visible !== false);

  function getDefaults(type) {
    const defaults = {
      ui_canvas: { width: 520, height: 340, designWidth: 520, designHeight: 340, visible: true, inputEnabled: true, color: '#000000' },
      ui_panel: { x: 12, y: 12, width: 180, height: 100, backgroundColor: '#202a36', borderColor: '#63788a', borderWidth: 1, radius: 6, opacity: 0.92, anchor: 'top-left', zIndex: 0 },
      ui_scroll_view: { x: 24, y: 24, width: 190, height: 140, backgroundColor: '#202a36', borderColor: '#63788a', borderWidth: 1, radius: 6, opacity: 0.96, anchor: 'top-left', scrollMode: 'both', contentWidth: 0, contentHeight: 0, scrollbarThickness: 9, scrollbarColor: '#a8c2d3', scrollbarTrackColor: '#2c3b46', zIndex: 1 },
      ui_text: { x: 20, y: 20, width: 240, height: 60, text: '文字標籤', fontSize: 18, color: '#ffffff', wrapText: true, align: 'left', anchor: 'top-left', opacity: 1, zIndex: 10 },
      ui_button: { x: 20, y: 60, width: 140, height: 38, text: '按鈕', fontSize: 15, backgroundColor: '#176b9d', hoverColor: '#2187bd', textColor: '#ffffff', borderColor: '#5aa6cf', borderWidth: 1, radius: 5, opacity: 1, anchor: 'top-left', enabled: true, action: 'emit_event', eventName: 'UIButtonClicked', targetName: '', actionValue: 1, embeddedCommands: '[]', zIndex: 20 },
      ui_timer: { x: 20, y: 105, width: 160, height: 30, label: '時間', mode: 'countdown', duration: 60, running: true, startOnPlay: true, fontSize: 18, color: '#ffffff', anchor: 'top-left', zIndex: 10 },
      ui_health_bar: { x: 20, y: 145, width: 190, height: 22, label: 'HP', targetName: 'Player', value: 100, maxValue: 100, displayMode: 'bar', heartCount: 10, heartSize: 22, heartGap: 3, heartFullImage: '', heartEmptyImage: '', heartFullColor: '#ef476f', heartEmptyColor: '#303945', heartOutlineColor: '#8995a5', showText: true, fillColor: '#39c46a', backgroundColor: '#3b444b', borderColor: '#aab5bd', borderWidth: 1, radius: 3, anchor: 'top-left', zIndex: 10 },
      ui_random_number: { x: 20, y: 180, width: 150, height: 30, label: '隨機', min: 1, max: 100, value: 0, rollOnStart: true, autoRoll: false, rollInterval: 1, fontSize: 18, color: '#ffd36a', anchor: 'top-left', zIndex: 10 },
      ui_progress_bar: { x: 20, y: 220, width: 190, height: 18, label: '', value: 35, maxValue: 100, showText: true, fillColor: '#42a5f5', backgroundColor: '#303942', borderColor: '#8b9aa5', borderWidth: 1, radius: 3, anchor: 'top-left', zIndex: 10 },
      ui_checkbox: { x: 20, y: 255, width: 190, height: 28, label: '勾選項目', checked: false, boxSize: 18, fontSize: 15, color: '#ffffff', accentColor: '#39a7e8', anchor: 'top-left', zIndex: 20, eventName: 'UICheckboxChanged' },
      ui_slider: { x: 20, y: 290, width: 190, height: 24, label: '數值', min: 0, max: 100, value: 50, step: 1, trackColor: '#3b454d', fillColor: '#42a5f5', thumbColor: '#ffffff', showValue: true, anchor: 'top-left', zIndex: 20, eventName: 'UISliderChanged' },
      ui_virtual_joystick: { x: 24, y: 24, width: 112, height: 112, anchor: 'bottom-left', opacity: 0.76, deadZone: 0.18, keyLeft: 'A', keyRight: 'D', keyUp: 'W', keyDown: 'S', backgroundColor: '#162b39', borderColor: '#9ac9df', borderWidth: 2, knobColor: '#56b6dc', mobileOnly: false, desktopPreview: true, eventName: 'UIJoystick', zIndex: 100 },
      ui_touch_button: { x: 28, y: 28, width: 76, height: 76, text: 'A', key: 'Space', fontSize: 24, anchor: 'bottom-right', opacity: 0.82, backgroundColor: '#176b9d', pressedColor: '#2c9eac', textColor: '#ffffff', borderColor: '#9ac9df', borderWidth: 2, radius: 38, mobileOnly: false, desktopPreview: true, enabled: true, eventName: 'TouchButton', zIndex: 110 }
    };
    return defaults[type] ? { ...defaults[type] } : {};
  }

  function resolveRect(obj, parentRect) {
    const width = clamp(obj.width, 1, 10000, 100);
    const height = clamp(obj.height, 1, 10000, 30);
    const x = Number(obj.x) || 0;
    const y = Number(obj.y) || 0;
    const anchor = obj.anchor || 'top-left';
    let left = parentRect.x + x;
    let top = parentRect.y + y;
    if (anchor === 'top-right' || anchor === 'right' || anchor === 'bottom-right') left = parentRect.x + parentRect.width - width - x;
    if (anchor === 'bottom-left' || anchor === 'bottom-right' || anchor === 'bottom') top = parentRect.y + parentRect.height - height - y;
    if (anchor === 'center') { left = parentRect.x + (parentRect.width - width) / 2 + x; top = parentRect.y + (parentRect.height - height) / 2 + y; }
    if (anchor === 'top-center') left = parentRect.x + (parentRect.width - width) / 2 + x;
    if (anchor === 'bottom-center') { left = parentRect.x + (parentRect.width - width) / 2 + x; top = parentRect.y + parentRect.height - height - y; }
    if (anchor === 'center-left') top = parentRect.y + (parentRect.height - height) / 2 + y;
    if (anchor === 'center-right') { left = parentRect.x + parentRect.width - width - x; top = parentRect.y + (parentRect.height - height) / 2 + y; }
    return { x: left, y: top, width, height };
  }

  // 保持 UI 設計畫布的原始長寬比，使用等比例 contain，而不是 X/Y 各自縮放。
  // 畫面多出的區域會置中留白，避免 16:9、16:10、4:3 螢幕讓 UI 元件被拉寬或壓扁。
  function computeViewport(canvasWidth, canvasHeight, designWidth, designHeight) {
    const cw = Math.max(1, Number(canvasWidth) || 1);
    const ch = Math.max(1, Number(canvasHeight) || 1);
    const dw = Math.max(1, Number(designWidth) || 1);
    const dh = Math.max(1, Number(designHeight) || 1);
    const scale = Math.min(cw / dw, ch / dh);
    const width = dw * scale;
    const height = dh * scale;
    return { scale, offsetX: (cw - width) / 2, offsetY: (ch - height) / 2, width, height, designWidth: dw, designHeight: dh };
  }
  function toDesignPoint(px, py, viewport) {
    const scale = Math.max(0.000001, Number(viewport?.scale) || 1);
    return { x: (px - (Number(viewport?.offsetX) || 0)) / scale, y: (py - (Number(viewport?.offsetY) || 0)) / scale };
  }

  function roundRect(ctx, x, y, w, h, r) {
    const radius = Math.max(0, Math.min(Number(r) || 0, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function healthValue(obj, objects) {
    let target = obj.targetId ? findById(objects, obj.targetId) : null;
    if (!target && obj.targetName) target = objects.find(o => !isUIObject(o) && o.name === obj.targetName);
    if (target) {
      const life = objects.find(o => o.nodeType === 'life' && String(o.parentId) === String(target.id));
      if (life) return { value: clamp(life.currentHP, 0, 1e9, 0), max: Math.max(1, Number(life.maxHP) || 1) };
    }
    return { value: clamp(obj.value, 0, 1e9, 0), max: Math.max(1, Number(obj.maxValue) || 100) };
  }

  function getHeartImage(source) {
    const key = String(source || '');
    if (!key || typeof global.Image !== 'function') return null;
    let entry = heartImageCache.get(key);
    if (!entry) {
      const image = new global.Image();
      entry = { image, ready: false, failed: false };
      image.onload = () => { entry.ready = true; global.renderScene?.(); };
      image.onerror = () => { entry.failed = true; };
      image.src = key;
      heartImageCache.set(key, entry);
    }
    return entry.ready && !entry.failed ? entry.image : null;
  }

  function drawHeartShape(ctx, x, y, size, color, outline) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size, size);
    ctx.beginPath();
    ctx.moveTo(0.5, 0.9);
    ctx.bezierCurveTo(0.42, 0.82, 0.06, 0.59, 0.06, 0.29);
    ctx.bezierCurveTo(0.06, 0.04, 0.38, 0.01, 0.5, 0.22);
    ctx.bezierCurveTo(0.62, 0.01, 0.94, 0.04, 0.94, 0.29);
    ctx.bezierCurveTo(0.94, 0.59, 0.58, 0.82, 0.5, 0.9);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    if (outline) { ctx.lineWidth = 0.045; ctx.strokeStyle = outline; ctx.stroke(); }
    ctx.restore();
  }

  function drawHeartImage(ctx, source, x, y, size) {
    const image = getHeartImage(source);
    if (!image) return false;
    const iw = Number(image.naturalWidth || image.width) || 1;
    const ih = Number(image.naturalHeight || image.height) || 1;
    const scale = Math.min(size / iw, size / ih);
    const width = iw * scale, height = ih * scale;
    try { ctx.drawImage(image, x + (size - width) / 2, y + (size - height) / 2, width, height); return true; }
    catch (_) { return false; }
  }

  function drawHearts(ctx, obj, rect, stat) {
    const x = rect.x, y = rect.y, w = rect.width, h = rect.height;
    const count = clamp(Math.round(Number(obj.heartCount) || 10), 1, 30, 10);
    const gap = clamp(obj.heartGap, 0, 24, 3);
    const preferred = clamp(obj.heartSize, 4, 100, 22);
    let layout = { rows: 1, columns: count, size: 0 };
    for (let rows = 1; rows <= count; rows++) {
      const columns = Math.ceil(count / rows);
      const size = Math.min(preferred, (w - gap * (columns - 1)) / columns, (h - gap * (rows - 1)) / rows);
      if (size > layout.size) layout = { rows, columns, size };
    }
    const size = Math.max(1, layout.size);
    const gridWidth = layout.columns * size + Math.max(0, layout.columns - 1) * gap;
    const gridHeight = layout.rows * size + Math.max(0, layout.rows - 1) * gap;
    const startX = x + (w - gridWidth) / 2;
    const startY = y + (h - gridHeight) / 2;
    const hpPerHeart = Math.max(0.000001, stat.max / count);
    for (let i = 0; i < count; i++) {
      const col = i % layout.columns, row = Math.floor(i / layout.columns);
      const hx = startX + col * (size + gap), hy = startY + row * (size + gap);
      const fraction = clamp(stat.value / hpPerHeart - i, 0, 1, 0);
      if (!drawHeartImage(ctx, obj.heartEmptyImage, hx, hy, size)) {
        drawHeartShape(ctx, hx, hy, size, obj.heartEmptyColor || '#303945', obj.heartOutlineColor || '#8995a5');
      }
      if (fraction > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(hx, hy, size * fraction, size);
        ctx.clip();
        if (!drawHeartImage(ctx, obj.heartFullImage, hx, hy, size)) {
          drawHeartShape(ctx, hx, hy, size, obj.heartFullColor || '#ef476f', obj.heartOutlineColor || '#ff9aaa');
        }
        ctx.restore();
      }
    }
  }

  function formatTime(seconds, mode) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const minutes = Math.floor(total / 60);
    const secs = total % 60;
    return mode === 'seconds' ? String(total) : `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function emitEvent(name, source, extra = {}) {
    const eventName = String(name || 'UIEvent');
    const detail = { name: eventName, sourceId: source?.id ?? null, sourceName: source?.name ?? '', time: Date.now(), ...extra };
    global.PlumeUIEvents = global.PlumeUIEvents || { last: null, history: [] };
    global.PlumeUIEvents.last = detail;
    global.PlumeUIEvents.history.push(detail);
    if (global.PlumeUIEvents.history.length > 100) global.PlumeUIEvents.history.shift();
    try { global.dispatchEvent(new CustomEvent('plume-ui-event', { detail })); } catch (_) {}
  }

  function tick(objects, delta, isPlaying) {
    if (!isPlaying) return;
    const dt = clamp(delta, 0, 0.1, 0);
    for (const obj of objects) {
      if (!isUIObject(obj) || obj.nodeType === 'ui_canvas' || obj.nodeType === 'ui_panel') continue;
      if (obj.nodeType === 'ui_timer') {
        if (obj._timerRemaining == null || obj._timerElapsed == null) resetTimer(obj);
        if (obj.running !== false) {
          if ((obj.mode || 'countdown') === 'stopwatch') obj._timerElapsed += dt;
          else obj._timerRemaining = Math.max(0, obj._timerRemaining - dt);
          if ((obj.mode || 'countdown') === 'countdown' && obj._timerRemaining <= 0 && !obj._timerDone) {
            obj._timerDone = true; obj.running = false; emitEvent(obj.eventName || 'UITimerFinished', obj);
          }
        }
      }
      if (obj.nodeType === 'ui_random_number') {
        if (!obj._uiRandomReady) {
          if (obj.rollOnStart !== false) rollRandom(obj);
          obj._uiRandomReady = true;
        }
        if (obj.autoRoll && Number(obj.rollInterval) > 0) {
          obj._randomElapsed = (obj._randomElapsed || 0) + dt;
          if (obj._randomElapsed >= Number(obj.rollInterval)) { obj._randomElapsed %= Number(obj.rollInterval); rollRandom(obj); }
        }
      }
    }
  }

  function resetTimer(obj) {
    const duration = clamp(obj.duration, 0, 86400, 60);
    obj._timerRemaining = duration;
    obj._timerElapsed = 0;
    obj._timerDone = false;
  }
  function rollRandom(obj) {
    const min = Math.ceil(clamp(obj.min, -1e9, 1e9, 0));
    const max = Math.floor(clamp(obj.max, min, 1e9, 100));
    obj._randomValue = Math.floor(Math.random() * (max - min + 1)) + min;
    return obj._randomValue;
  }
  function resetForPlay(objects) {
    for (const obj of objects) {
      if (obj.nodeType === 'ui_timer') { resetTimer(obj); obj.running = obj.startOnPlay !== false; }
      if (obj.nodeType === 'ui_random_number') { obj._uiRandomReady = false; obj._randomElapsed = 0; if (obj.rollOnStart !== false) { rollRandom(obj); obj._uiRandomReady = true; } }
    }
  }

  function getScrollOffset(obj) {
    let offset = scrollOffsets.get(obj);
    if (!offset) { offset = { x: 0, y: 0 }; scrollOffsets.set(obj, offset); }
    return offset;
  }

  function computeScrollMetrics(obj, rect, children) {
    const mode = ['vertical', 'horizontal', 'both'].includes(obj.scrollMode) ? obj.scrollMode : 'both';
    const canScrollX = mode === 'horizontal' || mode === 'both';
    const canScrollY = mode === 'vertical' || mode === 'both';
    let contentWidth = Math.max(rect.width, clamp(obj.contentWidth, 0, 100000, 0));
    let contentHeight = Math.max(rect.height, clamp(obj.contentHeight, 0, 100000, 0));
    (children || []).forEach(child => {
      contentWidth = Math.max(contentWidth, (Number(child.x) || 0) + clamp(child.width, 1, 10000, 100));
      contentHeight = Math.max(contentHeight, (Number(child.y) || 0) + clamp(child.height, 1, 10000, 30));
    });
    const thickness = clamp(obj.scrollbarThickness, 4, 24, 9);
    let showX = canScrollX && contentWidth > rect.width + 0.5;
    let showY = canScrollY && contentHeight > rect.height + 0.5;
    for (let i = 0; i < 3; i++) {
      const availableWidth = Math.max(1, rect.width - (showY ? thickness : 0));
      const availableHeight = Math.max(1, rect.height - (showX ? thickness : 0));
      const nextX = canScrollX && contentWidth > availableWidth + 0.5;
      const nextY = canScrollY && contentHeight > availableHeight + 0.5;
      if (nextX === showX && nextY === showY) break;
      showX = nextX; showY = nextY;
    }
    const viewWidth = Math.max(1, rect.width - (showY ? thickness : 0));
    const viewHeight = Math.max(1, rect.height - (showX ? thickness : 0));
    const maxScrollX = Math.max(0, contentWidth - viewWidth);
    const maxScrollY = Math.max(0, contentHeight - viewHeight);
    const offset = getScrollOffset(obj);
    offset.x = clamp(offset.x, 0, maxScrollX, 0);
    offset.y = clamp(offset.y, 0, maxScrollY, 0);
    const horizontal = showX ? (() => {
      const track = { x: rect.x, y: rect.y + viewHeight, width: viewWidth, height: thickness };
      const thumbWidth = Math.min(track.width, Math.max(18, track.width * viewWidth / contentWidth));
      const travel = Math.max(0, track.width - thumbWidth);
      return {
        track,
        thumb: { x: track.x + (maxScrollX ? offset.x / maxScrollX * travel : 0), y: track.y, width: thumbWidth, height: track.height },
        maxScroll: maxScrollX, trackStart: track.x, trackLength: track.width, thumbLength: thumbWidth
      };
    })() : null;
    const vertical = showY ? (() => {
      const track = { x: rect.x + viewWidth, y: rect.y, width: thickness, height: viewHeight };
      const thumbHeight = Math.min(track.height, Math.max(18, track.height * viewHeight / contentHeight));
      const travel = Math.max(0, track.height - thumbHeight);
      return {
        track,
        thumb: { x: track.x, y: track.y + (maxScrollY ? offset.y / maxScrollY * travel : 0), width: track.width, height: thumbHeight },
        maxScroll: maxScrollY, trackStart: track.y, trackLength: track.height, thumbLength: thumbHeight
      };
    })() : null;
    return {
      contentWidth, contentHeight, viewWidth, viewHeight, maxScrollX, maxScrollY,
      canScrollX, canScrollY, horizontal, vertical, offsetX: offset.x, offsetY: offset.y,
      viewportRect: { x: rect.x, y: rect.y, width: viewWidth, height: viewHeight }
    };
  }

  function drawScrollbars(ctx, obj, metrics) {
    if (!metrics || (!metrics.horizontal && !metrics.vertical)) return;
    ctx.save();
    ctx.globalAlpha *= clamp(obj.opacity, 0, 1, 1);
    ctx.fillStyle = obj.scrollbarTrackColor || '#2c3b46';
    for (const bar of [metrics.horizontal, metrics.vertical]) {
      if (!bar) continue;
      roundRect(ctx, bar.track.x, bar.track.y, bar.track.width, bar.track.height, bar.track.height / 2);
      ctx.fill();
      ctx.fillStyle = obj.scrollbarColor || '#a8c2d3';
      roundRect(ctx, bar.thumb.x, bar.thumb.y, bar.thumb.width, bar.thumb.height, Math.min(bar.thumb.width, bar.thumb.height) / 2);
      ctx.fill();
      ctx.fillStyle = obj.scrollbarTrackColor || '#2c3b46';
    }
    ctx.restore();
  }

  function drawElement(ctx, obj, rect, objects, editMode) {
    const alpha = clamp(obj.opacity, 0, 1, 1);
    ctx.save(); ctx.globalAlpha *= alpha;
    const { x, y, width: w, height: h } = rect;
    if (obj.nodeType === 'ui_panel' || obj.nodeType === 'ui_scroll_view') {
      roundRect(ctx, x, y, w, h, obj.radius);
      ctx.fillStyle = obj.backgroundColor || '#202a36'; ctx.fill();
      if (Number(obj.borderWidth) > 0) { ctx.lineWidth = Number(obj.borderWidth); ctx.strokeStyle = obj.borderColor || '#63788a'; ctx.stroke(); }
    } else if (obj.nodeType === 'ui_text') {
      const fontSize = clamp(obj.fontSize, 6, 160, 18);
      ctx.fillStyle = obj.color || '#fff'; ctx.font = fontSize + 'px ' + (obj.fontFamily || 'sans-serif');
      ctx.textAlign = obj.align || 'left'; ctx.textBaseline = 'top';
      const tx = obj.align === 'center' ? x + w / 2 : obj.align === 'right' ? x + w : x;
      const lines = wrapCanvasText(ctx, obj.text || '', w, obj.wrapText !== false);
      const lineHeight = fontSize * 1.25;
      const maxLines = Math.max(1, Math.floor(h / lineHeight));
      const visibleLines = lines.slice(0, maxLines);
      const blockHeight = visibleLines.length * lineHeight;
      const startY = y + Math.max(0, (h - blockHeight) / 2);
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      visibleLines.forEach((line, index) => ctx.fillText(line, tx, startY + index * lineHeight, w));
      ctx.restore();
    } else if (obj.nodeType === 'ui_button') {
      const fill = obj._uiHover ? (obj.hoverColor || '#2187bd') : (obj.backgroundColor || '#176b9d');
      roundRect(ctx, x, y, w, h, obj.radius); ctx.fillStyle = fill; ctx.fill();
      if (Number(obj.borderWidth) > 0) { ctx.lineWidth = Number(obj.borderWidth); ctx.strokeStyle = obj.borderColor || '#5aa6cf'; ctx.stroke(); }
      ctx.fillStyle = obj.textColor || '#fff'; ctx.font = `600 ${clamp(obj.fontSize, 7, 100, 15)}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(obj.text || '按鈕', x + w / 2, y + h / 2, w - 12);
    } else if (obj.nodeType === 'ui_timer') {
      const value = (obj.mode || 'countdown') === 'stopwatch' ? (obj._timerElapsed || 0) : (obj._timerRemaining ?? obj.duration ?? 60);
      const text = `${obj.label ? obj.label + ' ' : ''}${formatTime(value, obj.timeFormat)}`;
      ctx.fillStyle = obj.color || '#fff'; ctx.font = `${clamp(obj.fontSize, 7, 100, 18)}px sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(text, x, y + h / 2, w);
    } else if (obj.nodeType === 'ui_health_bar' || obj.nodeType === 'ui_progress_bar') {
      const stat = obj.nodeType === 'ui_health_bar' ? healthValue(obj, objects) : { value: clamp(obj.value, 0, 1e9, 0), max: Math.max(1, Number(obj.maxValue) || 100) };
      if (obj.nodeType === 'ui_health_bar' && obj.displayMode === 'hearts') {
        drawHearts(ctx, obj, rect, stat);
      } else {
        const ratio = clamp(stat.value / stat.max, 0, 1, 0);
        roundRect(ctx, x, y, w, h, obj.radius); ctx.fillStyle = obj.backgroundColor || '#303942'; ctx.fill();
        const inset = Math.max(1, Number(obj.borderWidth) || 1); const innerW = Math.max(0, (w - inset * 2) * ratio);
        if (innerW > 0) { roundRect(ctx, x + inset, y + inset, innerW, Math.max(1, h - inset * 2), Math.max(0, Number(obj.radius) - 1)); ctx.fillStyle = obj.fillColor || '#39c46a'; ctx.fill(); }
        if (Number(obj.borderWidth) > 0) { ctx.lineWidth = Number(obj.borderWidth); ctx.strokeStyle = obj.borderColor || '#8b9aa5'; ctx.stroke(); }
        if (obj.showText) { ctx.fillStyle = obj.textColor || '#fff'; ctx.font = Math.min(13, h * 0.65) + 'px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const prefix = obj.label ? obj.label + ' ' : ''; ctx.fillText(prefix + Math.ceil(stat.value) + '/' + Math.ceil(stat.max), x + w / 2, y + h / 2, w - 6); }
      }
    } else if (obj.nodeType === 'ui_random_number') {
      const value = obj._randomValue ?? obj.value ?? 0;
      ctx.fillStyle = obj.color || '#ffd36a'; ctx.font = `${clamp(obj.fontSize, 7, 100, 18)}px sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(`${obj.label ? obj.label + ' ' : ''}${value}`, x, y + h / 2, w);
    } else if (obj.nodeType === 'ui_checkbox') {
      const size = clamp(obj.boxSize, 10, Math.min(40, h), 18);
      const by = y + (h - size) / 2;
      ctx.lineWidth = 1.5; ctx.strokeStyle = obj.accentColor || '#42a5f5';
      roundRect(ctx, x, by, size, size, 3); ctx.stroke();
      if (obj.checked) { ctx.fillStyle = obj.accentColor || '#42a5f5'; roundRect(ctx, x + 1, by + 1, size - 2, size - 2, 2); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + size * .22, by + size * .52); ctx.lineTo(x + size * .43, by + size * .73); ctx.lineTo(x + size * .8, by + size * .27); ctx.stroke(); }
      ctx.fillStyle = obj.color || '#fff'; ctx.font = `${clamp(obj.fontSize, 7, 80, 15)}px sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(obj.label || '', x + size + 8, y + h / 2, Math.max(0, w - size - 8));
    } else if (obj.nodeType === 'ui_virtual_joystick') {
      const radius = Math.min(w, h) * 0.46, cx = x + w / 2, cy = y + h / 2;
      ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fillStyle = obj.backgroundColor || '#162b39'; ctx.fill();
      ctx.lineWidth = Math.max(1, Number(obj.borderWidth) || 2); ctx.strokeStyle = obj.borderColor || '#9ac9df'; ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, radius * 0.56, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(210,235,246,.24)'; ctx.lineWidth = 1; ctx.stroke();
      const nx = clamp(obj._stickX, -1, 1, 0), ny = clamp(obj._stickY, -1, 1, 0);
      const knobRadius = radius * 0.4, knobLimit = radius * 0.48;
      const length = Math.hypot(nx, ny) || 1, factor = Math.min(1, 1 / length);
      ctx.beginPath(); ctx.arc(cx + nx * knobLimit * factor, cy + ny * knobLimit * factor, knobRadius, 0, Math.PI * 2);
      ctx.fillStyle = obj.knobColor || '#56b6dc'; ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.stroke();
    } else if (obj.nodeType === 'ui_touch_button') {
      const pressed = Number(obj._touchPressCount) > 0;
      roundRect(ctx, x, y, w, h, obj.radius ?? Math.min(w, h) / 2);
      ctx.fillStyle = pressed ? (obj.pressedColor || '#2c9eac') : (obj.backgroundColor || '#176b9d'); ctx.fill();
      ctx.lineWidth = Math.max(0, Number(obj.borderWidth) || 0);
      if (ctx.lineWidth > 0) { ctx.strokeStyle = obj.borderColor || '#9ac9df'; ctx.stroke(); }
      ctx.fillStyle = obj.textColor || '#ffffff'; ctx.font = `700 ${clamp(obj.fontSize, 8, 100, 24)}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(obj.text || 'A', x + w / 2, y + h / 2, w - 10);
    } else if (obj.nodeType === 'ui_slider') {
      const min = Number(obj.min) || 0, max = Math.max(min + 0.0001, Number(obj.max) || 100);
      const value = clamp(obj.value, min, max, min), ratio = (value - min) / (max - min);
      const trackY = y + h * .68, trackH = Math.max(4, Math.min(8, h * .24)), thumbX = x + ratio * w;
      roundRect(ctx, x, trackY - trackH / 2, w, trackH, trackH / 2); ctx.fillStyle = obj.trackColor || '#3b454d'; ctx.fill();
      roundRect(ctx, x, trackY - trackH / 2, Math.max(trackH, w * ratio), trackH, trackH / 2); ctx.fillStyle = obj.fillColor || '#42a5f5'; ctx.fill();
      ctx.beginPath(); ctx.arc(thumbX, trackY, Math.max(5, trackH * .9), 0, Math.PI * 2); ctx.fillStyle = obj.thumbColor || '#fff'; ctx.fill();
      if (obj.label || obj.showValue) { ctx.fillStyle = obj.textColor || '#fff'; ctx.font = `${clamp(obj.fontSize, 7, 40, 12)}px sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(`${obj.label ? obj.label + ' ' : ''}${obj.showValue === false ? '' : value}`, x, y, w); }
    }
    if (editMode) {
      ctx.globalAlpha = 1; ctx.lineWidth = 1; ctx.setLineDash([4, 3]); ctx.strokeStyle = obj.nodeType === 'ui_canvas' ? '#55a7d8' : '#3b9bd2'; ctx.strokeRect(x, y, w, h); ctx.setLineDash([]);
    }
    ctx.restore();
  }

  function render(ctx, canvas, objects, options = {}) {
    if (!ctx || !canvas) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!options.preserveLayout) lastLayout = [];
    const roots = objects.filter(o => o.nodeType === 'ui_canvas' && o.visible !== false &&
      (options.rootId == null || String(o.id) === String(options.rootId)) &&
      (o.roomId == null || !global.RoomSystem || global.RoomSystem.visible(o)));
    if (!roots.length) return;
    for (const root of roots) {
      const designW = clamp(root.designWidth || root.width, 1, 10000, 520);
      const designH = clamp(root.designHeight || root.height, 1, 10000, 340);
      const viewport = computeViewport(canvas.width, canvas.height, designW, designH);
      ctx.save(); ctx.translate(viewport.offsetX, viewport.offsetY); ctx.scale(viewport.scale, viewport.scale);
      const baseRect = { x: 0, y: 0, width: designW, height: designH };
      function visit(parent, parentRect, clipRects = []) {
        const list = childrenOf(objects, parent.id).sort((a,b) => (Number(a.zIndex)||0) - (Number(b.zIndex)||0));
        for (const obj of list) {
          const isTouchControl = obj.nodeType === 'ui_virtual_joystick' || obj.nodeType === 'ui_touch_button';
          if (isTouchControl && !options.editMode && obj.mobileOnly === true && obj.desktopPreview === false && options.mobileControls !== true && !isTouchDevice()) continue;
          const rect = resolveRect(obj, parentRect);
          const scrollData = obj.nodeType === 'ui_scroll_view'
            ? computeScrollMetrics(obj, rect, childrenOf(objects, obj.id))
            : null;
          drawElement(ctx, obj, rect, objects, !!options.editMode);
          const record = {
            id: obj.id, nodeType: obj.nodeType, rect,
            screenRect: { x: viewport.offsetX + rect.x * viewport.scale, y: viewport.offsetY + rect.y * viewport.scale, width: rect.width * viewport.scale, height: rect.height * viewport.scale },
            rootId: root.id, designWidth: designW, designHeight: designH, viewport,
            inputEnabled: root.inputEnabled !== false,
            clipRects: clipRects.map(item => ({ ...item }))
          };
          if (scrollData) record.scrollbars = scrollData;
          if (['ui_button','ui_checkbox','ui_slider','ui_virtual_joystick','ui_touch_button','ui_scroll_view'].includes(obj.nodeType)) record.interactive = true;
          lastLayout.push(record);
          if (obj.nodeType === 'ui_panel') {
            visit(obj, rect, clipRects);
          } else if (obj.nodeType === 'ui_scroll_view' && scrollData) {
            const clip = scrollData.viewportRect;
            ctx.save();
            ctx.beginPath();
            roundRect(ctx, clip.x, clip.y, clip.width, clip.height, Math.max(0, Number(obj.radius) || 0));
            ctx.clip();
            const contentRect = {
              x: rect.x - scrollData.offsetX,
              y: rect.y - scrollData.offsetY,
              width: scrollData.contentWidth,
              height: scrollData.contentHeight
            };
            visit(obj, contentRect, clipRects.concat([clip]));
            ctx.restore();
            drawScrollbars(ctx, obj, scrollData);
          }
        }
      }
      if (options.editMode) drawElement(ctx, root, baseRect, objects, true);
      visit(root, baseRect);
      ctx.restore();
    }
  }

  function pointInRect(point, rect) {
    return !!rect && point.x >= rect.x && point.x <= rect.x + rect.width &&
      point.y >= rect.y && point.y <= rect.y + rect.height;
  }
  function pointInRecord(point, record) {
    return pointInRect(point, record.rect) &&
      !(record.clipRects || []).some(clip => !pointInRect(point, clip));
  }

  function applySliderValue(slider, px, rect) {
    const min = Number(slider.min) || 0;
    const max = Math.max(min + 0.0001, Number(slider.max) || 100);
    const ratio = clamp((px - rect.x) / Math.max(1, rect.width), 0, 1, 0);
    const step = Math.max(0.000001, Number(slider.step) || 1);
    const raw = min + ratio * (max - min);
    const nextValue = clamp(Math.round((raw - min) / step) * step + min, min, max, min);
    if (Number(slider.value) === nextValue) return false;
    slider.value = nextValue;
    emitEvent(slider.eventName || 'UISliderChanged', slider, { value: slider.value, min, max });
    return true;
  }

  function handleClick(event, canvas, objects) {
    const rect = canvas.getBoundingClientRect();
    const sx = canvas.width / Math.max(1, rect.width), sy = canvas.height / Math.max(1, rect.height);
    const px = (event.clientX - rect.left) * sx, py = (event.clientY - rect.top) * sy;
    const hit = [...lastLayout].reverse().find(item => {
      if (!item.interactive || !item.inputEnabled) return false;
      const point = toDesignPoint(px, py, item.viewport || computeViewport(canvas.width, canvas.height, item.designWidth, item.designHeight));
      return pointInRecord(point, item);
    });
    if (!hit) return false;
    const button = findById(objects, hit.id);
    if (!button || button.enabled === false) return true;
    if (button.nodeType === 'ui_virtual_joystick' || button.nodeType === 'ui_touch_button' || button.nodeType === 'ui_scroll_view') return true;
    const localX = toDesignPoint(px, py, hit.viewport || computeViewport(canvas.width, canvas.height, hit.designWidth, hit.designHeight)).x;
    if (button.nodeType === 'ui_checkbox') {
      button.checked = !button.checked;
      emitEvent(button.eventName || 'UICheckboxChanged', button, { checked: button.checked });
    } else if (button.nodeType === 'ui_slider') {
      const suppress = suppressSliderClick && suppressSliderClick.until >= Date.now() && String(suppressSliderClick.id) === String(button.id);
      suppressSliderClick = null;
      if (!suppress) applySliderValue(button, localX, hit.rect);
    } else if (button.action === 'run_embedded_commands') {
      const execution = global.PlumeEmbeddedCommands?.run?.(button.embeddedCommands || '[]', { sourceId: button.id }) ||
        Promise.resolve({ ok: false, error: '內嵌指令執行器尚未載入。', completed: 0 });
      Promise.resolve(execution).then(result => {
        if (result.ok) global.log?.('按鈕「' + (button.name || button.text || 'UI 按鈕') + '」已執行 ' + result.completed + ' 條內嵌指令。', 'sys');
        else global.log?.('按鈕「' + (button.name || button.text || 'UI 按鈕') + '」內嵌指令失敗：' + result.error, 'error');
        emitEvent(button.eventName || 'UIButtonClicked', button, { action: 'run_embedded_commands', success: !!result.ok, completed: result.completed || 0, failedStep: result.failed_step || 0 });
      }).catch(error => {
        global.log?.('UI 內嵌指令失敗：' + error.message, 'error');
        emitEvent(button.eventName || 'UIButtonClicked', button, { action: 'run_embedded_commands', success: false, error: error.message });
      });
    } else {
      const target = button.targetName ? objects.find(o => o.name === button.targetName) : null;
      if (button.action === 'toggle_visibility' && target) target.visible = !target.visible;
      else if (button.action === 'show' && target) target.visible = true;
      else if (button.action === 'hide' && target) target.visible = false;
      else if (button.action === 'roll_random') {
        const randomNode = objects.find(o => o.nodeType === 'ui_random_number' && (!button.targetName || o.name === button.targetName));
        if (randomNode) rollRandom(randomNode);
      } else if (['start_timer','stop_timer','reset_timer'].includes(button.action)) {
        const timer = objects.find(o => o.nodeType === 'ui_timer' && (!button.targetName || o.name === button.targetName));
        if (timer) { if (button.action === 'reset_timer') resetTimer(timer); timer.running = button.action !== 'stop_timer'; }
      } else if (['set_value','increase_value','decrease_value'].includes(button.action) && target) {
        const step = Number(button.actionValue) || 1;
        const life = objects.find(o => o.nodeType === 'life' && String(o.parentId) === String(target.id));
        const numericTarget = life && !('value' in target) ? life : target;
        const valueKey = 'currentHP' in numericTarget && !('value' in numericTarget) ? 'currentHP' : 'value';
        const current = Number(numericTarget[valueKey]) || 0;
        const next = button.action === 'set_value' ? step : current + (button.action === 'increase_value' ? step : -step);
        const min = Number(numericTarget.min ?? 0);
        const max = Number(numericTarget.maxValue ?? numericTarget.max ?? numericTarget.maxHP ?? 100);
        numericTarget[valueKey] = clamp(next, min, max, 0);
      }
      emitEvent(button.eventName || 'UIButtonClicked', button, { action: button.action || 'emit_event', targetName: button.targetName || '' });
    }
    if (typeof global.markProjectDirty === 'function' && !global.__plumeIsPlaying?.()) global.markProjectDirty();
    return true;
  }

  function getPointerHit(event, canvas) {
    if (!event || !canvas) return null;
    const bounds = canvas.getBoundingClientRect();
    const px = (event.clientX - bounds.left) * canvas.width / Math.max(1, bounds.width);
    const py = (event.clientY - bounds.top) * canvas.height / Math.max(1, bounds.height);
    const hit = [...lastLayout].reverse().find(item => {
      if (!item.interactive || !item.inputEnabled || item.nodeType !== 'ui_slider') return false;
      const point = toDesignPoint(px, py, item.viewport || computeViewport(canvas.width, canvas.height, item.designWidth, item.designHeight));
      return point.x >= item.rect.x && point.x <= item.rect.x + item.rect.width && point.y >= item.rect.y && point.y <= item.rect.y + item.rect.height;
    });
    if (!hit) return null;
    const point = toDesignPoint(px, py, hit.viewport || computeViewport(canvas.width, canvas.height, hit.designWidth, hit.designHeight));
    return { hit, localX: point.x };
  }

  function isTouchDevice() {
    try {
      return !!(global.matchMedia?.('(pointer: coarse)')?.matches ||
        Number(global.navigator?.maxTouchPoints) > 0 || ('ontouchstart' in global));
    } catch (_) { return false; }
  }

  function pointerKey(event) { return event?.pointerId == null ? 'mouse' : String(event.pointerId); }

  function eventDesignPoint(event, canvas, record) {
    const bounds = canvas.getBoundingClientRect();
    const px = (event.clientX - bounds.left) * canvas.width / Math.max(1, bounds.width);
    const py = (event.clientY - bounds.top) * canvas.height / Math.max(1, bounds.height);
    return toDesignPoint(px, py, record.viewport || computeViewport(canvas.width, canvas.height, record.designWidth, record.designHeight));
  }

  function findMobileControlHit(event, canvas) {
    if (!event || !canvas) return null;
    const bounds = canvas.getBoundingClientRect();
    const px = (event.clientX - bounds.left) * canvas.width / Math.max(1, bounds.width);
    const py = (event.clientY - bounds.top) * canvas.height / Math.max(1, bounds.height);
    return [...lastLayout].reverse().find(record => {
      if (!record.interactive || !record.inputEnabled ||
          !['ui_virtual_joystick', 'ui_touch_button'].includes(record.nodeType)) return false;
      const point = toDesignPoint(px, py, record.viewport || computeViewport(canvas.width, canvas.height, record.designWidth, record.designHeight));
      return point.x >= record.rect.x && point.x <= record.rect.x + record.rect.width &&
        point.y >= record.rect.y && point.y <= record.rect.y + record.rect.height;
    }) || null;
  }

  function findScrollBarHit(event, canvas) {
    if (!event || !canvas) return null;
    const bounds = canvas.getBoundingClientRect();
    const px = (event.clientX - bounds.left) * canvas.width / Math.max(1, bounds.width);
    const py = (event.clientY - bounds.top) * canvas.height / Math.max(1, bounds.height);
    for (const record of [...lastLayout].reverse()) {
      if (record.nodeType !== 'ui_scroll_view' || !record.inputEnabled) continue;
      const point = toDesignPoint(px, py, record.viewport || computeViewport(canvas.width, canvas.height, record.designWidth, record.designHeight));
      if ((record.clipRects || []).some(clip => !pointInRect(point, clip))) continue;
      for (const axis of ['vertical', 'horizontal']) {
        const bar = record.scrollbars?.[axis];
        if (bar && pointInRect(point, bar.track)) return { record, point, axis, bar };
      }
    }
    return null;
  }

  function findTouchScrollView(event, canvas) {
    if (!event || !canvas) return null;
    const bounds = canvas.getBoundingClientRect();
    const px = (event.clientX - bounds.left) * canvas.width / Math.max(1, bounds.width);
    const py = (event.clientY - bounds.top) * canvas.height / Math.max(1, bounds.height);
    const interactiveChild = [...lastLayout].reverse().find(record => {
      if (!record.interactive || record.nodeType === 'ui_scroll_view' || !record.inputEnabled) return false;
      const point = toDesignPoint(px, py, record.viewport || computeViewport(canvas.width, canvas.height, record.designWidth, record.designHeight));
      return pointInRecord(point, record);
    });
    if (interactiveChild) return null;
    for (const record of [...lastLayout].reverse()) {
      if (record.nodeType !== 'ui_scroll_view' || !record.inputEnabled || !record.scrollbars) continue;
      const point = toDesignPoint(px, py, record.viewport || computeViewport(canvas.width, canvas.height, record.designWidth, record.designHeight));
      if (!pointInRecord(point, record) || !pointInRect(point, record.scrollbars.viewportRect)) continue;
      if (record.scrollbars.maxScrollX > 0 || record.scrollbars.maxScrollY > 0) return { record, point };
    }
    return null;
  }

  function updateScrollPointer(event, canvas) {
    if (!scrollPointer || !event || !canvas) return false;
    const point = eventDesignPoint(event, canvas, scrollPointer.record);
    const offset = getScrollOffset(scrollPointer.object);
    if (scrollPointer.mode === 'content') {
      const dx = point.x - scrollPointer.startX;
      const dy = point.y - scrollPointer.startY;
      offset.x = clamp(scrollPointer.offsetX - (scrollPointer.canScrollX ? dx : 0), 0, scrollPointer.maxScrollX, 0);
      offset.y = clamp(scrollPointer.offsetY - (scrollPointer.canScrollY ? dy : 0), 0, scrollPointer.maxScrollY, 0);
      return true;
    }
    const coordinate = scrollPointer.axis === 'vertical' ? point.y : point.x;
    const travel = Math.max(1, scrollPointer.trackLength - scrollPointer.thumbLength);
    const position = clamp(coordinate - scrollPointer.trackStart - scrollPointer.grabOffset, 0, travel, 0);
    const value = travel > 0 ? position / travel * scrollPointer.maxScroll : 0;
    if (scrollPointer.axis === 'vertical') offset.y = value;
    else offset.x = value;
    return true;
  }

  function beginScrollPointer(event, canvas, objects) {
    const hit = findScrollBarHit(event, canvas);
    if (hit) {
      const object = findById(objects || [], hit.record.id);
      if (!object) return false;
      const position = hit.axis === 'vertical' ? hit.point.y : hit.point.x;
      const thumbStart = hit.axis === 'vertical' ? hit.bar.thumb.y : hit.bar.thumb.x;
      const onThumb = position >= thumbStart && position <= thumbStart + hit.bar.thumbLength;
      scrollPointer = {
        id: pointerKey(event), object, mode: 'bar', axis: hit.axis,
        record: hit.record, maxScroll: hit.bar.maxScroll,
        trackStart: hit.bar.trackStart, trackLength: hit.bar.trackLength,
        thumbLength: hit.bar.thumbLength,
        grabOffset: onThumb ? position - thumbStart : hit.bar.thumbLength / 2
      };
      if (!onThumb) updateScrollPointer(event, canvas);
      event.preventDefault?.();
      return true;
    }
    if (event?.pointerType !== 'touch') return false;
    const touchHit = findTouchScrollView(event, canvas);
    if (!touchHit) return false;
    const object = findById(objects || [], touchHit.record.id);
    if (!object) return false;
    const offset = getScrollOffset(object);
    scrollPointer = {
      id: pointerKey(event), object, mode: 'content', record: touchHit.record,
      startX: touchHit.point.x, startY: touchHit.point.y,
      offsetX: offset.x, offsetY: offset.y,
      maxScrollX: touchHit.record.scrollbars.maxScrollX,
      maxScrollY: touchHit.record.scrollbars.maxScrollY,
      canScrollX: touchHit.record.scrollbars.canScrollX,
      canScrollY: touchHit.record.scrollbars.canScrollY
    };
    event.preventDefault?.();
    return true;
  }

  function setControlKey(key, pressed, source) {
    if (!key) return;
    global.PlumeInput?.setVirtualKey?.(key, !!pressed, source);
  }

  function updateJoystickControl(pointer, event, canvas) {
    const point = eventDesignPoint(event, canvas, pointer.record);
    const rect = pointer.record.rect;
    const cx = rect.x + rect.width / 2, cy = rect.y + rect.height / 2;
    const nx = (point.x - cx) / Math.max(1, rect.width * 0.43);
    const ny = (point.y - cy) / Math.max(1, rect.height * 0.43);
    let dx = nx, dy = ny;
    const distance = Math.hypot(dx, dy);
    if (distance > 1) { dx /= distance; dy /= distance; }
    pointer.object._stickX = dx;
    pointer.object._stickY = dy;
    const deadZone = clamp(pointer.object.deadZone, 0, 0.9, 0.18);
    const activeX = Math.abs(dx) >= deadZone, activeY = Math.abs(dy) >= deadZone;
    setControlKey(pointer.object.keyLeft || 'A', activeX && dx < 0, pointer.source);
    setControlKey(pointer.object.keyRight || 'D', activeX && dx > 0, pointer.source);
    setControlKey(pointer.object.keyUp || 'W', activeY && dy < 0, pointer.source);
    setControlKey(pointer.object.keyDown || 'S', activeY && dy > 0, pointer.source);
    emitEvent(pointer.object.eventName || 'UIJoystickMoved', pointer.object, { x: dx, y: dy, magnitude: Math.min(1, Math.hypot(dx, dy)) });
    return true;
  }

  function releaseMobileControl(pointer) {
    const object = pointer.object;
    if (pointer.record.nodeType === 'ui_touch_button') {
      setControlKey(object.key || 'Space', false, pointer.source);
      object._touchPressCount = Math.max(0, Number(object._touchPressCount) - 1);
      emitEvent((object.eventName || 'TouchButton') + 'Up', object, { key: object.key || 'Space', pressed: false });
    } else {
      [object.keyLeft || 'A', object.keyRight || 'D', object.keyUp || 'W', object.keyDown || 'S']
        .forEach(key => setControlKey(key, false, pointer.source));
      object._stickX = 0; object._stickY = 0;
      emitEvent((object.eventName || 'UIJoystick') + 'End', object, { x: 0, y: 0 });
    }
  }

  function clearTouchInput() {
    for (const pointer of activeControlPointers.values()) releaseMobileControl(pointer);
    activeControlPointers.clear();
    scrollPointer = null;
    if (sliderPointer?.moved) suppressSliderClick = { id: sliderPointer.id, until: Date.now() + 500 };
    sliderPointer = null;
    global.PlumeInput?.clearVirtualInputs?.();
  }

  function handlePointerDown(event, canvas, objects) {
    if (event?.button != null && event.button !== 0) return false;
    if (beginScrollPointer(event, canvas, objects)) return true;
    const controlHit = findMobileControlHit(event, canvas);
    if (controlHit) {
      const object = findById(objects || [], controlHit.id);
      if (!object || object.enabled === false) return true;
      const id = pointerKey(event);
      const pointer = { id, record: controlHit, object, source: 'ui:' + String(object.id) + ':' + id };
      activeControlPointers.set(id, pointer);
      if (controlHit.nodeType === 'ui_touch_button') {
        object._touchPressCount = Math.max(0, Number(object._touchPressCount) || 0) + 1;
        setControlKey(object.key || 'Space', true, pointer.source);
        emitEvent((object.eventName || 'TouchButton') + 'Down', object, { key: object.key || 'Space', pressed: true });
      } else updateJoystickControl(pointer, event, canvas);
      event.preventDefault?.();
      return true;
    }
    const result = getPointerHit(event, canvas);
    if (!result) return false;
    sliderPointer = { id: pointerKey(event), objectId: result.hit.id, moved: false, canvas };
    suppressSliderClick = null;
    event.preventDefault?.();
    return true;
  }

  function handlePointerMove(event, canvas, objects) {
    const id = pointerKey(event);
    if (scrollPointer && String(scrollPointer.id) === id) return updateScrollPointer(event, canvas);
    const control = activeControlPointers.get(id);
    if (control) return updateJoystickControl(control, event, canvas);
    if (!sliderPointer || String(sliderPointer.id) !== id) return false;
    const item = lastLayout.find(record => String(record.id) === String(sliderPointer.objectId));
    const slider = findById(objects || [], sliderPointer.objectId);
    if (!item || !slider || slider.nodeType !== 'ui_slider') { sliderPointer = null; return false; }
    const point = eventDesignPoint(event, canvas, item);
    const changed = applySliderValue(slider, point.x, item.rect);
    sliderPointer.moved = true;
    if (changed && typeof global.markProjectDirty === 'function' && !global.__plumeIsPlaying?.()) global.markProjectDirty();
    return changed;
  }

  function handlePointerUp(event) {
    const id = pointerKey(event);
    if (scrollPointer && String(scrollPointer.id) === id) { scrollPointer = null; return true; }
    const control = activeControlPointers.get(id);
    if (control) {
      releaseMobileControl(control);
      activeControlPointers.delete(id);
      return true;
    }
    if (sliderPointer && String(sliderPointer.id) === id) {
      if (sliderPointer.moved) suppressSliderClick = { id: sliderPointer.objectId, until: Date.now() + 500 };
      sliderPointer = null;
      return true;
    }
    return false;
  }

  function handleWheel(event, canvas, objects) {
    if (!event || !canvas) return false;
    const bounds = canvas.getBoundingClientRect();
    const px = (event.clientX - bounds.left) * canvas.width / Math.max(1, bounds.width);
    const py = (event.clientY - bounds.top) * canvas.height / Math.max(1, bounds.height);
    const record = [...lastLayout].reverse().find(item => {
      if (item.nodeType !== 'ui_scroll_view' || !item.inputEnabled || !item.scrollbars) return false;
      const point = toDesignPoint(px, py, item.viewport || computeViewport(canvas.width, canvas.height, item.designWidth, item.designHeight));
      return pointInRecord(point, item);
    });
    if (!record) return false;
    const view = findById(objects || [], record.id);
    if (!view) return false;
    const metrics = record.scrollbars;
    let dx = Number(event.deltaX) || 0;
    let dy = Number(event.deltaY) || 0;
    if (event.shiftKey && metrics.canScrollX) { dx += dy; dy = 0; }
    else if (!metrics.canScrollY && metrics.canScrollX && !dx) { dx = dy; dy = 0; }
    if (metrics.maxScrollX <= 0) dx = 0;
    if (metrics.maxScrollY <= 0) dy = 0;
    if (!dx && !dy) return false;
    const offset = getScrollOffset(view);
    offset.x = clamp(offset.x + dx, 0, metrics.maxScrollX, 0);
    offset.y = clamp(offset.y + dy, 0, metrics.maxScrollY, 0);
    return true;
  }

  function handlePointerCancel(event) { return handlePointerUp(event); }

  function getEditorFields(type) {
    const common = [['zIndex','顯示層級','number']];
    const schemas = {
      ui_canvas: [['designWidth','設計寬度','number'],['designHeight','設計高度','number'],['inputEnabled','接收 UI 點擊','checkbox'],['visible','顯示 UI','checkbox']],
      ui_scroll_view: [['x','X','number'],['y','Y','number'],['width','寬度','number'],['height','高度','number'],['scrollMode','捲動方向','select',['vertical','horizontal','both','none']],['contentWidth','內容寬度（0＝自動）','number'],['contentHeight','內容高度（0＝自動）','number'],['scrollbarThickness','捲軸厚度','number'],['scrollbarColor','滑塊顏色','color'],['scrollbarTrackColor','軌道顏色','color'],['backgroundColor','背景色','color'],['borderColor','邊框色','color'],['borderWidth','邊框寬度','number'],['radius','圓角','number'],['opacity','不透明度','number'],['anchor','錨點','select',['top-left','top-center','top-right','center-left','center','center-right','bottom-left','bottom-center','bottom-right']],['visible','顯示','checkbox']],
      ui_panel: [['x','X','number'],['y','Y','number'],['width','寬度','number'],['height','高度','number'],['backgroundColor','背景色','color'],['borderColor','邊框色','color'],['borderWidth','邊框寬度','number'],['radius','圓角','number'],['opacity','不透明度','number'],['anchor','錨點','select',['top-left','top-center','top-right','center-left','center','center-right','bottom-left','bottom-center','bottom-right']],['visible','顯示','checkbox']],
      ui_text: [['x','X','number'],['y','Y','number'],['width','寬度','number'],['height','高度','number'],['text','文字','textarea'],['fontSize','字體大小','number'],['fontFamily','字體','text'],['color','文字顏色','color'],['wrapText','自動換行','checkbox'],['align','對齊','select',['left','center','right']],['opacity','不透明度','number'],['anchor','錨點','select',['top-left','top-center','top-right','center','bottom-left','bottom-center','bottom-right']],['visible','顯示','checkbox']],
      ui_button: [['x','X','number'],['y','Y','number'],['width','寬度','number'],['height','高度','number'],['text','按鈕文字','text'],['fontSize','字體大小','number'],['backgroundColor','按鈕色','color'],['hoverColor','滑鼠懸停色','color'],['textColor','文字色','color'],['borderColor','邊框色','color'],['borderWidth','邊框寬度','number'],['radius','圓角','number'],['opacity','不透明度','number'],['action','點擊動作','select',['emit_event','toggle_visibility','show','hide','roll_random','start_timer','stop_timer','reset_timer','set_value','increase_value','decrease_value','run_embedded_commands']],['embeddedCommands','內嵌指令（JSON 陣列）','textarea'],['eventName','事件名稱','text'],['targetName','目標物件名稱','text'],['actionValue','動作數值','number'],['enabled','啟用','checkbox'],['anchor','錨點','select',['top-left','top-center','top-right','center','bottom-left','bottom-center','bottom-right']],['visible','顯示','checkbox']],
      ui_timer: [['x','X','number'],['y','Y','number'],['width','寬度','number'],['height','高度','number'],['label','標籤','text'],['mode','模式','select',['countdown','stopwatch']],['duration','秒數','number'],['running','執行中','checkbox'],['startOnPlay','開始遊戲時啟動','checkbox'],['eventName','結束事件','text'],['timeFormat','時間格式','select',['clock','seconds']],['fontSize','字體大小','number'],['color','顏色','color'],['visible','顯示','checkbox']],
      ui_health_bar: [['x','X','number'],['y','Y','number'],['width','寬度','number'],['height','高度','number'],['targetName','目標物件名稱','text'],['value','手動數值','number'],['maxValue','最大值','number'],['displayMode','顯示方式','select',['bar','hearts']],['heartCount','心心數量','number'],['heartSize','心心大小','number'],['heartGap','心心間距','number'],['heartFullImage','滿血心心圖片','image'],['heartEmptyImage','失去血量心心圖片','image'],['showText','顯示數值','checkbox'],['fillColor','血條顏色','color'],['backgroundColor','背景色','color'],['borderColor','邊框色','color'],['borderWidth','邊框寬度','number'],['radius','圓角','number'],['visible','顯示','checkbox']],
      ui_random_number: [['x','X','number'],['y','Y','number'],['width','寬度','number'],['height','高度','number'],['label','標籤','text'],['min','最小值','number'],['max','最大值','number'],['rollOnStart','開始時抽取','checkbox'],['autoRoll','自動重抽','checkbox'],['rollInterval','重抽間隔','number'],['fontSize','字體大小','number'],['color','顏色','color'],['visible','顯示','checkbox']],
      ui_progress_bar: [['x','X','number'],['y','Y','number'],['width','寬度','number'],['height','高度','number'],['label','標籤','text'],['value','目前數值','number'],['maxValue','最大值','number'],['showText','顯示數值','checkbox'],['fillColor','填充色','color'],['backgroundColor','背景色','color'],['borderColor','邊框色','color'],['borderWidth','邊框寬度','number'],['radius','圓角','number'],['visible','顯示','checkbox']],
      ui_checkbox: [['x','X','number'],['y','Y','number'],['width','寬度','number'],['height','高度','number'],['label','文字','text'],['checked','預設勾選','checkbox'],['boxSize','勾選框大小','number'],['fontSize','字體大小','number'],['color','文字顏色','color'],['accentColor','勾選顏色','color'],['eventName','事件名稱','text'],['visible','顯示','checkbox']],
      ui_slider: [['x','X','number'],['y','Y','number'],['width','寬度','number'],['height','高度','number'],['label','標籤','text'],['min','最小值','number'],['max','最大值','number'],['value','目前數值','number'],['step','每次變化','number'],['showValue','顯示數值','checkbox'],['trackColor','軌道顏色','color'],['fillColor','填充顏色','color'],['thumbColor','滑塊顏色','color'],['eventName','事件名稱','text'],['visible','顯示','checkbox']],
      ui_virtual_joystick: [['x','X','number'],['y','Y','number'],['width','寬度','number'],['height','高度','number'],['deadZone','死區比例','number'],['keyLeft','左移按鍵','text'],['keyRight','右移按鍵','text'],['keyUp','上移按鍵','text'],['keyDown','下移按鍵','text'],['backgroundColor','底盤顏色','color'],['borderColor','邊框顏色','color'],['borderWidth','邊框寬度','number'],['knobColor','搖桿顏色','color'],['opacity','不透明度','number'],['eventName','事件名稱前綴','text'],['anchor','錨點','select',['top-left','top-right','bottom-left','bottom-right','center']],['mobileOnly','僅觸控裝置顯示（桌面隱藏）','checkbox'],['visible','顯示','checkbox']],
      ui_touch_button: [['x','X','number'],['y','Y','number'],['width','寬度','number'],['height','高度','number'],['text','按鈕文字','text'],['key','輸出按鍵','text'],['fontSize','字體大小','number'],['backgroundColor','按鈕顏色','color'],['pressedColor','按下顏色','color'],['textColor','文字顏色','color'],['borderColor','邊框顏色','color'],['borderWidth','邊框寬度','number'],['radius','圓角','number'],['opacity','不透明度','number'],['anchor','錨點','select',['top-left','top-right','bottom-left','bottom-right','center']],['mobileOnly','僅觸控裝置顯示（桌面隱藏）','checkbox'],['enabled','啟用','checkbox'],['eventName','事件名稱前綴','text'],['visible','顯示','checkbox']]
    };
    return schemas[type] ? [...schemas[type], ...(type === 'ui_canvas' ? [] : common)] : [];
  }

  function fieldNumberRules(key) {
    if (['opacity','deadZone'].includes(key)) return { min:0, max:1, step:0.01 };
    if (key === 'heartCount') return { min:1, max:30, step:1 };
    if (key === 'heartSize') return { min:4, max:100, step:1 };
    if (key === 'heartGap') return { min:0, max:24, step:1 };
    if (['contentWidth','contentHeight'].includes(key)) return { min:0, max:100000, step:1 };
    if (key === 'scrollbarThickness') return { min:4, max:24, step:1 };
    if (['designWidth','designHeight','width','height','fontSize','boxSize'].includes(key)) return { min:1, max:10000, step:1 };
    if (['borderWidth','radius'].includes(key)) return { min:0, max:500, step:0.5 };
    if (['zIndex'].includes(key)) return { step:1 };
    return { step:'any' };
  }
  function renderInspector(obj) {
    const hosts = ['uiDynamicInspectorFields', 'uiEditorInspectorFields']
      .map(id => document.getElementById(id)).filter(Boolean);
    if (!hosts.length) return;
    hosts.forEach(host => host.replaceChildren());
    if (!obj || !isUIObject(obj)) return;
    const fields = getEditorFields(obj.nodeType);
    if (!fields.length) return;
    for (const host of hosts) {
      const heading = document.createElement('div');
      heading.className = 'ui-inspector-heading';
      heading.textContent = `UI 屬性 · ${obj.name || obj.nodeType}`;
      host.appendChild(heading);
      const grid = document.createElement('div'); grid.className = 'ui-inspector-grid';
      for (const field of fields) {
        const [key,label,type,options] = field;
        const row = document.createElement('label'); row.className = `ui-inspector-field${type==='checkbox'?' checkbox':''}`;
        const caption = document.createElement('span'); caption.textContent = label;
        let input;
        if (type === 'image') {
          const wrap = document.createElement('div');
          wrap.className = 'ui-image-field';
          const preview = document.createElement('img');
          preview.alt = label;
          preview.hidden = !obj[key];
          preview.style.cssText = 'display:block;max-width:112px;max-height:64px;object-fit:contain;margin:4px 0;border-radius:4px;';
          if (obj[key]) preview.src = obj[key];
          input = document.createElement('input');
          input.type = 'file';
          input.accept = 'image/png,image/jpeg,image/webp,image/gif';
          input.addEventListener('change', () => {
            const file = input.files && input.files[0];
            if (!file) return;
            if (!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type)) { global.alert?.('圖片格式請使用 PNG、JPG、WebP 或 GIF。'); input.value = ''; return; }
            if (file.size > 2 * 1024 * 1024) { global.alert?.('每張心心圖片上限為 2 MB。'); input.value = ''; return; }
            const Reader = global.FileReader;
            if (typeof Reader !== 'function') { global.alert?.('目前瀏覽器無法讀取圖片檔。'); return; }
            const reader = new Reader();
            reader.onload = () => {
              const data = String(reader.result || '');
              if (!/^data:image\/(png|jpeg|webp|gif);base64,/i.test(data)) { global.alert?.('圖片資料格式無效。'); return; }
              obj[key] = data;
              preview.src = data; preview.hidden = false;
              global.markProjectDirty?.(); global.renderScene?.();
            };
            reader.onerror = () => global.alert?.('圖片讀取失敗，請重新選擇。');
            reader.readAsDataURL(file);
          });
          const clear = document.createElement('button');
          clear.type = 'button'; clear.textContent = '清除圖片';
          clear.addEventListener('click', () => { obj[key] = ''; preview.removeAttribute('src'); preview.hidden = true; input.value = ''; global.markProjectDirty?.(); global.renderScene?.(); });
          wrap.append(preview, input, clear);
          row.append(caption, wrap); grid.appendChild(row);
          continue;
        }
        if (type === 'select') {
          input = document.createElement('select');
          (options || []).forEach(value => { const option=document.createElement('option'); option.value=value; option.textContent=({emit_event:'觸發事件',toggle_visibility:'切換顯示',show:'顯示目標',hide:'隱藏目標',roll_random:'重新抽取隨機數字',start_timer:'啟動計時器',stop_timer:'停止計時器',reset_timer:'重設計時器',set_value:'設定數值',increase_value:'增加數值',decrease_value:'減少數值',run_embedded_commands:'執行內嵌指令',bar:'長條血量',hearts:'心心制'})[value] || value; input.appendChild(option); });
        } else if (type === 'textarea') {
          input = document.createElement('textarea'); input.rows = key === 'embeddedCommands' ? 10 : 3;
          input.style.minHeight = '64px'; input.style.resize = 'vertical'; input.style.width = '100%';
        } else {
          input = document.createElement('input'); input.type = type === 'text' ? 'text' : type;
        }
        input.dataset.uiProperty = key;
        if (type === 'checkbox') input.checked = !!obj[key];
        else if (type === 'select') input.value = obj[key] == null || obj[key] === '' ? String((options || [])[0] || '') : String(obj[key]);
        else input.value = obj[key] == null ? '' : String(obj[key]);
        if (type === 'number') Object.assign(input, fieldNumberRules(key));
        const commit = () => {
          let value;
          if (type === 'checkbox') value = !!input.checked;
          else if (type === 'number') {
            if (input.value.trim() === '') return;
            value = Number(input.value); if (!Number.isFinite(value)) return;
            if (key === 'opacity' || key === 'deadZone') value = clamp(value,0,1,1);
            if (key === 'heartCount') value = clamp(Math.round(value),1,30,10);
            if (key === 'heartSize') value = clamp(value,4,100,22);
            if (key === 'heartGap') value = clamp(value,0,24,3);
            if (['contentWidth','contentHeight'].includes(key)) value = clamp(value,0,100000,0);
            if (key === 'scrollbarThickness') value = clamp(value,4,24,9);
            if (['designWidth','designHeight','width','height','fontSize','boxSize'].includes(key)) value = Math.max(1,value);
            if (['borderWidth','radius'].includes(key)) value = Math.max(0,value);
          } else value = input.value;
          obj[key] = value;
          if (key === 'mobileOnly') obj.desktopPreview = !value;
          if (key === 'min' && Number(obj.max) < value) obj.max = value;
          if (key === 'max' && Number(obj.min) > value) obj.min = value;
          global.markProjectDirty?.();
          global.renderScene?.();
          if (document.getElementById('uiEditorModal')?.classList.contains('open')) renderEditor();
        };
        input.addEventListener(type === 'checkbox' || type === 'select' || type === 'color' ? 'change' : 'input', commit);
        if (type === 'checkbox') row.append(input,caption);
        else row.append(caption,input);
        grid.appendChild(row);
      }
      host.appendChild(grid);
      const note=document.createElement('div');
      note.className='ui-inspector-note';
      note.textContent='位置使用 UI 畫布座標。按鈕可選擇「執行內嵌指令」，在 JSON 陣列中依序建立房間、物件、組件或 Tilemap；以 save_as 與 $名稱 串接新物件 ID。';
      host.appendChild(note);
    }
  }

  function openEditor(rootId) {
    const objects = global.__plumeDebug?.getObjects?.() || [];
    const requested = findById(objects, rootId);
    let root = requested;
    if (!root || root.nodeType !== 'ui_canvas') root = objects.find(o => o.nodeType === 'ui_canvas');
    if (!root) {
      root = global.createNewObject?.(null, 'ui_canvas', 'UI 畫布', 0, 0, 520, 340, '#000000');
      if (!root) return;
    }
    editorRootId = root.id; editorSelectedId = requested && isUIElement(requested) ? requested.id : null;
    const modal = document.getElementById('uiEditorModal');
    if (!modal) return;
    modal.classList.add('open'); modal.setAttribute('aria-hidden','false');
    renderEditor({ refreshInspector: true });
  }
  function closeEditor() {
    document.getElementById('uiEditorModal')?.classList.remove('open');
    document.getElementById('uiEditorModal')?.setAttribute('aria-hidden','true');
    editorDrag = null;
    global.renderScene?.();
  }
  function editorObjects() { return global.__plumeDebug?.getObjects?.() || []; }
  function addEditorElement(type) {
    const root = findById(editorObjects(), editorRootId); if (!root) return;
    const defaults = getDefaults(type);
    const label = ({ui_panel:'UI 面板',ui_scroll_view:'UI 捲動區域',ui_text:'UI 文字',ui_button:'UI 按鈕',ui_health_bar:'UI 血條',ui_random_number:'UI 隨機數字',ui_progress_bar:'UI 進度條',ui_checkbox:'UI 勾選框',ui_slider:'UI 滑桿',ui_virtual_joystick:'手機虛擬搖桿',ui_touch_button:'手機觸控按鈕'})[type] || type;
    const obj = global.createNewObject?.(root.id,type,label,defaults.x||0,defaults.y||0,defaults.width||120,defaults.height||30,'#ffffff');
    if (obj) { Object.assign(obj, defaults); editorSelectedId = obj.id; global.selectGameObject?.(obj.id); renderInspector(obj); global.markProjectDirty?.(); renderEditor(); }
  }
  function renderEditor(options = {}) {
    const canvas = document.getElementById('uiDesignCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const objects = editorObjects();
    render(ctx, canvas, objects, { editMode: true, rootId: editorRootId });
    const list = document.getElementById('uiDesignElementList');
    if (list) {
      list.innerHTML = '';
      const root = findById(objects, editorRootId);
      const descendants = root ? collectDescendants(objects, root.id) : [];
      descendants.forEach(obj => {
        const button = document.createElement('button'); button.type='button'; button.className=`detail-shape-item${String(obj.id)===String(editorSelectedId)?' active':''}`;
        button.textContent = `${obj.name} · ${obj.nodeType.replace('ui_','')}`;
        button.onclick = () => { editorSelectedId = obj.id; global.selectGameObject?.(obj.id); renderInspector(obj); renderEditor(); };
        list.appendChild(button);
      });
    }
    const selected = findById(objects, editorSelectedId);
    const info = document.getElementById('uiDesignSelectedInfo');
    if (info) info.textContent = selected ? `${selected.name}（${Math.round(selected.width||0)}×${Math.round(selected.height||0)}） · X ${Math.round(selected.x||0)} / Y ${Math.round(selected.y||0)}` : '尚未選取 UI 元件';
    if (options.refreshInspector) renderInspector(selected);
  }
  function collectDescendants(objects, parentId) {
    const result=[];
    for (const child of objects.filter(o => String(o.parentId)===String(parentId) && isUIElement(o))) { result.push(child); if (child.nodeType==='ui_panel' || child.nodeType==='ui_scroll_view') result.push(...collectDescendants(objects,child.id)); }
    return result;
  }
  function canvasPoint(event, canvas) {
    const rect=canvas.getBoundingClientRect();
    return {x:(event.clientX-rect.left)*canvas.width/Math.max(1,rect.width),y:(event.clientY-rect.top)*canvas.height/Math.max(1,rect.height)};
  }
  function editorDown(event) {
    const canvas=document.getElementById('uiDesignCanvas'); if(!canvas)return;
    if (event?.button != null && event.button !== 0) return;
    const p=canvasPoint(event,canvas);
    const hit=[...lastLayout].reverse().find(item=>{const r=item.screenRect||item.rect;return p.x>=r.x&&p.x<=r.x+r.width&&p.y>=r.y&&p.y<=r.y+r.height;});
    if (!hit) {
      editorSelectedId=null; editorDrag=null;
      global.selectGameObject?.(null);
      renderInspector(null); renderEditor();
      event.preventDefault?.();
      return;
    }
    const obj=findById(editorObjects(),hit.id); if(!obj)return;
    editorSelectedId=obj.id;
    global.selectGameObject?.(obj.id);
    renderInspector(obj);
    const scale=editorDragScale(canvas,obj);
    const pointerId=event.pointerId == null ? 'mouse' : String(event.pointerId);
    editorDrag={id:obj.id,pointerId,start:p,origin:{x:Number(obj.x)||0,y:Number(obj.y)||0},scale};
    try { if (event.pointerId != null) canvas.setPointerCapture?.(event.pointerId); } catch (_) {}
    event.preventDefault?.();
    renderEditor();
  }
  function editorDragScale(canvas, obj) { const root=findRoot(obj,editorObjects()); return computeViewport(canvas.width,canvas.height,root?.designWidth||520,root?.designHeight||340); }
  function findRoot(obj,objects){let cur=obj,seen=new Set();while(cur&&cur.parentId!=null&&!seen.has(String(cur.id))){seen.add(String(cur.id));cur=findById(objects,cur.parentId);}return cur&&cur.nodeType==='ui_canvas'?cur:null;}
  function syncInspectorPosition(obj) {
    for (const id of ['uiDynamicInspectorFields','uiEditorInspectorFields']) {
      const host=document.getElementById(id);
      const inputs=host?.querySelectorAll?.('[data-ui-property="x"],[data-ui-property="y"]') || [];
      inputs.forEach(input => { const key=input.dataset.uiProperty; input.value=String(Number(obj[key])||0); });
    }
  }
  function editorMove(event) {
    if(!editorDrag)return;
    const pointerId=event.pointerId == null ? 'mouse' : String(event.pointerId);
    if (editorDrag.pointerId !== pointerId) return;
    const canvas=document.getElementById('uiDesignCanvas'); const obj=findById(editorObjects(),editorDrag.id);if(!canvas||!obj)return;
    const p=canvasPoint(event,canvas); const scale=Math.max(0.000001,editorDrag.scale.scale);
    obj.x=editorDrag.origin.x+(p.x-editorDrag.start.x)/scale; obj.y=editorDrag.origin.y+(p.y-editorDrag.start.y)/scale;
    syncInspectorPosition(obj);
    global.markProjectDirty?.(); renderEditor();
    event.preventDefault?.();
  }
  function editorUp(event) {
    if (!editorDrag) return;
    const pointerId=event?.pointerId == null ? 'mouse' : String(event.pointerId);
    if (editorDrag.pointerId !== pointerId) return;
    try {
      const canvas=document.getElementById('uiDesignCanvas');
      if (event?.pointerId != null && canvas?.hasPointerCapture?.(event.pointerId)) canvas.releasePointerCapture?.(event.pointerId);
    } catch (_) {}
    editorDrag=null;
  }
  function bindEditor() {
    const canvas=document.getElementById('uiDesignCanvas'); if(!canvas||canvas.dataset.bound)return;
    canvas.dataset.bound='1';
    canvas.addEventListener('pointerdown',editorDown);
    canvas.addEventListener('pointermove',editorMove);
    window.addEventListener('pointerup',editorUp);
    window.addEventListener('pointercancel',editorUp);
  }

  function focusSelectedInInspector() { if(editorSelectedId!=null) global.selectGameObject?.(editorSelectedId); closeEditor(); }

  global.PlumeUISystem = Object.freeze({
    types: [...TYPES], isUIObject, isUIElement, getDefaults, getEditorFields,
    tick, render, handleClick, handleWheel, handlePointerDown, handlePointerMove, handlePointerUp, handlePointerCancel, clearTouchInput, resetForPlay, rollRandom, resetTimer, computeViewport,
    openEditor, closeEditor, addEditorElement, renderEditor, renderInspector, focusSelectedInInspector, bindEditor
  });
  if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', bindEditor);
})(window);
