(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const params = new URLSearchParams(location.search);
  const projectId = params.get('project') || `video-${Date.now().toString(36)}`;
  const SCALE = 52;
  const state = {
    name: params.get('name') || '我的影片專案',
    clips: [],
    tracks: [],
    selectedClipId: null,
    db: null,
    urls: new Map(),
    saving: false,
    playing: false,
    imageTimer: 0,
    saveTimer: 0,
    drag: null,
    suppressClick: false
  };

  function makeId() {
    return globalThis.crypto?.randomUUID?.() || `clip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,9)}`;
  }
  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  }
  function notify(message, error = false) {
    const node = $('#toast');
    node.textContent = message;
    node.className = `toast show${error ? ' error' : ''}`;
    clearTimeout(notify.timer);
    notify.timer = setTimeout(() => { node.className = 'toast'; }, 3200);
  }
  function formatTime(seconds) {
    const value = Math.max(0, Number(seconds) || 0);
    const minutes = Math.floor(value / 60);
    const rest = value - minutes * 60;
    return `${String(minutes).padStart(2,'0')}:${rest.toFixed(1).padStart(4,'0')}`;
  }
  function clipDuration(clip) {
    return Math.max(0, Number(clip.outPoint) - Number(clip.inPoint));
  }
  function clipEndOnTimeline(clip) {
    return Math.max(0, Number(clip.startTime) || 0) + clipDuration(clip);
  }
  function totalDuration() {
    return state.clips.reduce((maximum, clip) => Math.max(maximum, clipEndOnTimeline(clip)), 0);
  }
  function selectedClip() {
    return state.clips.find(clip => clip.id === state.selectedClipId) || null;
  }
  function durationLabel(clip) {
    return formatTime(clipDuration(clip));
  }
  function kindLabel(kind) {
    return kind === 'video' ? '影片' : kind === 'audio' ? '音訊' : '圖片';
  }
  function kindIcon(kind) {
    return kind === 'video' ? 'VID' : kind === 'audio' ? 'AUD' : 'IMG';
  }
  function trackTypeForKind(kind) {
    return kind === 'audio' ? 'audio' : kind === 'image' ? 'image' : 'video';
  }
  function trackTypeLabel(type) {
    return type === 'audio' ? '音訊軌' : type === 'image' ? '覆疊軌' : '影片軌';
  }
  function makeDefaultTracks() {
    return [
      { id: makeId(), name: '影片軌道 1', type: 'video' },
      { id: makeId(), name: '覆疊軌道 1', type: 'image' },
      { id: makeId(), name: '音訊軌道 1', type: 'audio' }
    ];
  }
  function findTrackForKind(kind) {
    const type = trackTypeForKind(kind);
    let track = state.tracks.find(item => item.type === type);
    if (!track) track = addTrack(type, false);
    return track;
  }
  function addTrack(type, shouldRender = true) {
    if (!['video','image','audio'].includes(type)) return null;
    const count = state.tracks.filter(track => track.type === type).length + 1;
    const track = { id: makeId(), name: `${trackTypeLabel(type)} ${count}`, type };
    state.tracks.push(track);
    if (shouldRender) {
      renderTimeline();
      scheduleSave();
      notify(`已新增${track.name}。`);
    }
    return track;
  }
  function trackEnd(trackId) {
    return state.clips
      .filter(clip => clip.trackId === trackId)
      .reduce((maximum, clip) => Math.max(maximum, clipEndOnTimeline(clip)), 0);
  }

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('PlumeCoreVideoProjects', 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('projects')) request.result.createObjectStore('projects');
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('無法開啟影片專案資料庫。'));
    });
  }
  function storeRequest(mode, action, value) {
    return new Promise((resolve, reject) => {
      const tx = state.db.transaction('projects', mode);
      const store = tx.objectStore('projects');
      const request = action === 'get' ? store.get(projectId) : store.put(value, projectId);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('影片專案資料讀寫失敗。'));
      tx.onabort = () => reject(tx.error || new Error('影片專案資料交易已中止。'));
    });
  }
  async function touchHubProjectIndex() {
    try {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('PlumeCoreHubWeb', 1);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains('settings')) request.result.createObjectStore('settings');
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      await new Promise((resolve, reject) => {
        const tx = db.transaction('settings', 'readwrite');
        const store = tx.objectStore('settings');
        const request = store.get('projects-index-v1');
        request.onsuccess = () => {
          const projects = Array.isArray(request.result) ? request.result : [];
          const project = projects.find(item => item.id === projectId);
          if (project) {
            project.updatedAt = new Date().toISOString();
            project.projectType = 'video';
            project.engineVersion = 'video-0.2.0';
            store.put(projects, 'projects-index-v1');
          }
        };
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
      db.close();
    } catch (error) {
      console.warn('Hub 專案索引時間未能更新。', error);
    }
  }
  function makeUrl(clip) {
    if (!state.urls.has(clip.id)) state.urls.set(clip.id, URL.createObjectURL(clip.blob));
    return state.urls.get(clip.id);
  }
  function revokeUrl(clipId) {
    const url = state.urls.get(clipId);
    if (url) URL.revokeObjectURL(url);
    state.urls.delete(clipId);
  }
  function revokeAllUrls() {
    for (const url of state.urls.values()) URL.revokeObjectURL(url);
    state.urls.clear();
  }

  async function probeDuration(file, kind) {
    if (kind === 'image') return 5;
    const url = URL.createObjectURL(file);
    const element = document.createElement(kind === 'audio' ? 'audio' : 'video');
    element.preload = 'metadata';
    return new Promise(resolve => {
      let settled = false;
      const finish = value => {
        if (settled) return;
        settled = true;
        URL.revokeObjectURL(url);
        element.removeAttribute('src');
        resolve(Number.isFinite(value) && value > 0 ? value : 0);
      };
      element.onloadedmetadata = () => finish(element.duration);
      element.onerror = () => finish(0);
      element.src = url;
      element.load();
      setTimeout(() => finish(0), 12000);
    });
  }
  function inferKind(file) {
    if (file.type.startsWith('video/')) return 'video';
    if (file.type.startsWith('audio/')) return 'audio';
    if (file.type.startsWith('image/')) return 'image';
    return null;
  }
  async function importFiles(fileList) {
    const files = [...(fileList || [])];
    if (!files.length) return;
    pausePlayback();
    let added = 0;
    for (const file of files) {
      const kind = inferKind(file);
      if (!kind) continue;
      const duration = await probeDuration(file, kind);
      if (!duration) {
        notify(`無法讀取「${file.name}」的媒體長度，已略過。`, true);
        continue;
      }
      const track = findTrackForKind(kind);
      const clip = {
        id: makeId(),
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        kind,
        duration,
        inPoint: 0,
        outPoint: duration,
        startTime: trackEnd(track.id),
        trackId: track.id,
        volume: 100,
        blob: file
      };
      state.clips.push(clip);
      added++;
    }
    if (added) {
      state.selectedClipId = state.clips[state.clips.length - 1].id;
      render();
      await saveProject();
      notify(`已加入 ${added} 個素材至對應軌道。`);
    } else {
      notify('沒有可匯入的影片、音訊或圖片檔。', true);
    }
  }

  function render() {
    renderTimeline();
    renderMediaList();
    renderProperties();
    renderPreview();
    $('#clipCount').textContent = `${state.clips.length} 個片段 · ${state.tracks.length} 條軌道`;
    $('#mediaCount').textContent = String(state.clips.length);
    $('#timelineDuration').textContent = `總長 ${formatTime(totalDuration())}`;
  }
  function renderTimeline() {
    const timeline = $('#timelineTrack');
    const ruler = $('#timelineRuler');
    const tracksNode = $('#timelineTracks');
    if (!state.tracks.length) state.tracks = makeDefaultTracks();
    const end = Math.max(20, totalDuration() + 5);
    const width = Math.ceil(end * SCALE);
    const ticks = [];
    for (let second = 0; second <= end; second += 5) {
      ticks.push(`<span class="ruler-tick" style="left:${second * SCALE}px">${formatTime(second)}</span>`);
    }
    ruler.innerHTML = `<div class="track-label ruler-label">軌道</div><div class="ruler-lane" style="width:${width}px">${ticks.join('')}</div>`;
    tracksNode.innerHTML = state.tracks.map(track => {
      const clips = state.clips.filter(clip => clip.trackId === track.id).sort((a,b) => a.startTime - b.startTime);
      const clipHtml = clips.map(clip => {
        const selected = clip.id === state.selectedClipId ? ' selected' : '';
        const left = Math.max(0, Number(clip.startTime) || 0) * SCALE;
        const clipWidth = Math.max(58, clipDuration(clip) * SCALE);
        return `<button class="clip-card ${clip.kind}${selected}" type="button" data-clip-id="${escapeHtml(clip.id)}" style="left:${left}px;width:${clipWidth}px" title="${escapeHtml(clip.name)}">
          <span class="clip-top"><span class="clip-name">${escapeHtml(clip.name)}</span><span class="clip-kind">${kindLabel(clip.kind)}</span></span>
          <span class="clip-bottom"><span>${formatTime(clip.startTime)}</span><span>${durationLabel(clip)}</span></span>
        </button>`;
      }).join('');
      const empty = clips.length ? '' : '<span class="lane-empty">拖曳片段到此軌道</span>';
      return `<div class="timeline-track-row">
        <div class="track-label"><b>${escapeHtml(track.name)}</b><small>${trackTypeLabel(track.type)}</small></div>
        <div class="track-lane" data-track-id="${escapeHtml(track.id)}" data-track-type="${escapeHtml(track.type)}" style="width:${width}px">
          <div class="lane-grid" style="--grid-size:${SCALE * 5}px"></div>${empty}${clipHtml}
        </div>
      </div>`;
    }).join('');
    tracksNode.querySelectorAll('[data-clip-id]').forEach(button => {
      button.addEventListener('click', () => {
        if (state.suppressClick) return;
        selectClip(button.dataset.clipId);
      });
      button.addEventListener('pointerdown', beginClipDrag);
    });
    timeline.dataset.width = String(width);
  }
  function beginClipDrag(event) {
    if (event.button !== 0) return;
    const card = event.currentTarget;
    const clip = state.clips.find(item => item.id === card.dataset.clipId);
    if (!clip) return;
    const rect = card.getBoundingClientRect();
    state.drag = {
      clipId: clip.id,
      card,
      startX: event.clientX,
      startY: event.clientY,
      grabOffset: (event.clientX - rect.left) / SCALE,
      moved: false
    };
    card.setPointerCapture?.(event.pointerId);
  }
  function moveClipDrag(event) {
    const drag = state.drag;
    if (!drag) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx,dy) < 5) return;
    drag.moved = true;
    drag.card.classList.add('dragging');
    drag.card.style.transform = `translate(${dx}px,${dy}px)`;
  }
  function finishClipDrag(event) {
    const drag = state.drag;
    if (!drag) return;
    state.drag = null;
    drag.card.classList.remove('dragging');
    drag.card.style.transform = '';
    if (!drag.moved) return;
    state.suppressClick = true;
    setTimeout(() => { state.suppressClick = false; }, 0);
    const clip = state.clips.find(item => item.id === drag.clipId);
    const target = document.elementFromPoint(event.clientX,event.clientY)?.closest('.track-lane');
    if (!clip || !target) { renderTimeline(); return; }
    const trackId = target.dataset.trackId;
    const track = state.tracks.find(item => item.id === trackId);
    if (!track || track.type !== trackTypeForKind(clip.kind)) {
      renderTimeline();
      notify('此素材類型不能放在這條軌道。', true);
      return;
    }
    const laneRect = target.getBoundingClientRect();
    const nextStart = Math.max(0, Math.round(((event.clientX - laneRect.left) / SCALE - drag.grabOffset) * 10) / 10);
    clip.trackId = track.id;
    clip.startTime = nextStart;
    state.selectedClipId = clip.id;
    render();
    scheduleSave();
  }
  function renderMediaList() {
    const list = $('#mediaList');
    if (!state.clips.length) {
      list.innerHTML = '<div class="empty-list">尚無素材</div>';
      return;
    }
    list.innerHTML = state.clips.map(clip => {
      const track = state.tracks.find(item => item.id === clip.trackId);
      return `<button class="media-item${clip.id === state.selectedClipId ? ' selected' : ''}" type="button" data-media-id="${escapeHtml(clip.id)}">
        <span class="media-icon">${kindIcon(clip.kind)}</span><span class="media-copy"><b>${escapeHtml(clip.name)}</b><small>${kindLabel(clip.kind)} · ${escapeHtml(track?.name || '未指派軌道')}</small></span>
      </button>`;
    }).join('');
    list.querySelectorAll('[data-media-id]').forEach(button => button.addEventListener('click', () => selectClip(button.dataset.mediaId)));
  }
  function renderProperties() {
    const clip = selectedClip();
    $('#clipProperties').hidden = Boolean(clip);
    $('#clipPropertiesForm').hidden = !clip;
    if (!clip) return;
    $('#selectedClipName').textContent = clip.name;
    $('#clipPosition').value = Math.max(0, Number(clip.startTime) || 0).toFixed(2);
    $('#clipStart').value = clip.inPoint.toFixed(2);
    $('#clipEnd').value = clip.outPoint.toFixed(2);
    $('#clipStart').max = Math.max(0, clip.duration - 0.1).toFixed(2);
    $('#clipEnd').max = clip.duration.toFixed(2);
    $('#trimSummary').textContent = `時間軸：${formatTime(clip.startTime)} · 保留：${durationLabel(clip)} / 原始：${formatTime(clip.duration)}`;
    $('#moveLeftButton').disabled = clip.startTime <= 0;
    $('#audioVolumeField').hidden = clip.kind !== 'audio';
    $('#clipVolume').value = Number.isFinite(clip.volume) ? clip.volume : 100;
    $('#clipVolumeValue').textContent = `${$('#clipVolume').value}%`;
  }
  function renderPreview() {
    const clip = selectedClip();
    const video = $('#previewVideo'), audio = $('#previewAudio'), image = $('#previewImage'), empty = $('#previewEmpty');
    video.pause(); audio.pause();
    video.hidden = true; audio.hidden = true; image.hidden = true; empty.hidden = Boolean(clip);
    if (!clip) {
      video.removeAttribute('src'); audio.removeAttribute('src'); image.removeAttribute('src');
      $('#timeReadout').textContent = `00:00.0 / ${formatTime(totalDuration())}`;
      return;
    }
    const url = makeUrl(clip);
    if (clip.kind === 'video') {
      video.hidden = false;
      if (video.src !== url) video.src = url;
      video.onloadedmetadata = () => { video.currentTime = clip.inPoint; };
      if (video.readyState >= 1) video.onloadedmetadata();
      else video.load();
    } else if (clip.kind === 'audio') {
      audio.hidden = false;
      audio.volume = Math.max(0,Math.min(100,Number(clip.volume ?? 100))) / 100;
      if (audio.src !== url) audio.src = url;
      audio.onloadedmetadata = () => { audio.currentTime = clip.inPoint; };
      if (audio.readyState >= 1) audio.onloadedmetadata();
      else audio.load();
    } else {
      image.hidden = false;
      image.src = url;
    }
    $('#timeReadout').textContent = `${formatTime(clip.startTime)} + ${formatTime(clip.inPoint)} / ${formatTime(totalDuration())}`;
  }
  function selectClip(clipId) {
    if (!state.clips.some(clip => clip.id === clipId)) return;
    pausePlayback();
    state.selectedClipId = clipId;
    render();
  }
  function pausePlayback() {
    state.playing = false;
    clearTimeout(state.imageTimer);
    $('#previewVideo').pause();
    $('#previewAudio').pause();
    $('#playButton').textContent = '播放';
  }
  function playCurrent() {
    const clip = selectedClip();
    if (!clip) { notify('請先匯入並選取一個片段。', true); return; }
    if (clip.kind === 'image') {
      state.playing = true;
      $('#playButton').textContent = '暫停';
      state.imageTimer = setTimeout(() => pausePlayback(), Math.max(0.1,clipDuration(clip))*1000);
      return;
    }
    const element = clip.kind === 'audio' ? $('#previewAudio') : $('#previewVideo');
    if (clip.kind === 'audio') element.volume = Math.max(0,Math.min(100,Number(clip.volume ?? 100))) / 100;
    if (element.readyState >= 1) element.currentTime = clip.inPoint;
    state.playing = true;
    $('#playButton').textContent = '暫停';
    element.play().catch(error => {
      pausePlayback();
      notify(`媒體播放失敗：${error.message || '瀏覽器拒絕播放'}`, true);
    });
  }
  function advanceClip(direction, autoplay = false) {
    const ordered = [...state.clips].sort((a,b) => a.startTime - b.startTime);
    const currentIndex = ordered.findIndex(clip => clip.id === state.selectedClipId);
    const next = ordered[currentIndex + direction];
    pausePlayback();
    if (!next) return;
    state.selectedClipId = next.id;
    render();
    if (autoplay) playCurrent();
  }
  function onMediaTimeUpdate(event) {
    const clip = selectedClip();
    if (!clip || !state.playing || clip.kind === 'image') return;
    const media = event.currentTarget;
    const current = Number(media.currentTime) || 0;
    $('#timeReadout').textContent = `${formatTime(clip.startTime + current - clip.inPoint)} / ${formatTime(totalDuration())}`;
    if (current >= clip.outPoint - 0.04) pausePlayback();
  }
  function applyTrim() {
    const clip = selectedClip();
    if (!clip) return;
    const start = Number($('#clipStart').value);
    const end = Number($('#clipEnd').value);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end > clip.duration + 0.001 || end <= start) {
      notify('裁切範圍無效。結束時間必須大於起始時間，且不可超過素材長度。', true);
      renderProperties();
      return;
    }
    pausePlayback();
    clip.inPoint = start;
    clip.outPoint = end;
    render();
    scheduleSave();
  }
  function applyPosition() {
    const clip = selectedClip();
    const start = Number($('#clipPosition').value);
    if (!clip) return;
    if (!Number.isFinite(start) || start < 0 || start > 86400) {
      notify('時間軸位置必須介於 0 至 86400 秒。', true);
      renderProperties();
      return;
    }
    clip.startTime = Math.round(start * 10) / 10;
    render();
    scheduleSave();
  }
  function applyVolume() {
    const clip = selectedClip();
    if (!clip || clip.kind !== 'audio') return;
    clip.volume = Math.max(0,Math.min(100,Number($('#clipVolume').value) || 0));
    $('#clipVolumeValue').textContent = `${clip.volume}%`;
    $('#previewAudio').volume = clip.volume / 100;
    scheduleSave();
  }
  function moveSelected(offset) {
    const clip = selectedClip();
    if (!clip) return;
    clip.startTime = Math.max(0,Math.round((clip.startTime + offset) * 10) / 10);
    render();
    scheduleSave();
  }
  function removeSelected() {
    const clip = selectedClip();
    if (!clip) return;
    pausePlayback();
    revokeUrl(clip.id);
    const index = state.clips.indexOf(clip);
    state.clips.splice(index, 1);
    state.selectedClipId = [...state.clips].sort((a,b) => a.startTime - b.startTime)[0]?.id || null;
    render();
    scheduleSave();
  }
  function scheduleSave() {
    clearTimeout(state.saveTimer);
    $('#saveState').textContent = '待儲存…';
    state.saveTimer = setTimeout(() => saveProject().catch(error => notify(error.message, true)), 350);
  }
  async function saveProject() {
    if (!state.db) return;
    state.saving = true;
    $('#saveState').textContent = '儲存中…';
    const record = {
      id: projectId,
      name: state.name,
      schemaVersion: 2,
      updatedAt: new Date().toISOString(),
      tracks: state.tracks.map(track => ({ ...track })),
      clips: state.clips.map(clip => ({ ...clip }))
    };
    try {
      await storeRequest('readwrite', 'put', record);
      await touchHubProjectIndex();
      $('#saveState').textContent = '已儲存至本機';
    } catch (error) {
      $('#saveState').textContent = '儲存失敗';
      notify(`儲存失敗：${error.message || error}`, true);
      throw error;
    } finally {
      state.saving = false;
    }
  }
  function migrateProject(record) {
    state.tracks = Array.isArray(record?.tracks) && record.tracks.length
      ? record.tracks.map(track => ({ id:String(track.id || makeId()), name:String(track.name || trackTypeLabel(track.type)), type:['video','image','audio'].includes(track.type) ? track.type : 'video' }))
      : makeDefaultTracks();
    state.clips = Array.isArray(record?.clips) ? record.clips : [];
    const nextStarts = new Map();
    for (const clip of state.clips) {
      clip.id = String(clip.id || makeId());
      clip.kind = ['video','image','audio'].includes(clip.kind) ? clip.kind : 'video';
      clip.inPoint = Number.isFinite(clip.inPoint) ? clip.inPoint : 0;
      clip.duration = Number.isFinite(clip.duration) && clip.duration > 0 ? clip.duration : 5;
      clip.outPoint = Number.isFinite(clip.outPoint) && clip.outPoint > clip.inPoint ? Math.min(clip.outPoint,clip.duration) : clip.duration;
      clip.volume = Number.isFinite(clip.volume) ? Math.max(0,Math.min(100,clip.volume)) : 100;
      let track = state.tracks.find(item => item.id === clip.trackId && item.type === trackTypeForKind(clip.kind));
      if (!track) track = findTrackForKind(clip.kind);
      clip.trackId = track.id;
      if (!Number.isFinite(clip.startTime)) {
        clip.startTime = nextStarts.get(track.id) || 0;
      }
      clip.startTime = Math.max(0,clip.startTime);
      nextStarts.set(track.id,Math.max(nextStarts.get(track.id) || 0,clipEndOnTimeline(clip)));
    }
  }
  async function loadProject() {
    state.db = await openDatabase();
    const record = await storeRequest('readonly', 'get');
    state.name = record?.name || state.name;
    migrateProject(record || {});
    $('#projectName').textContent = state.name;
    document.title = `${state.name} · PlumeCore Video`;
    state.selectedClipId = state.clips[0]?.id || null;
    render();
    if (!record || record.schemaVersion !== 2) await saveProject();
  }

  $('#mediaInput').addEventListener('change', event => {
    importFiles(event.target.files).catch(error => notify(error.message, true));
    event.target.value = '';
  });
  $('#timelineImportButton').addEventListener('click', () => $('#mediaInput').click());
  $('#addVideoTrack').addEventListener('click', () => addTrack('video'));
  $('#addImageTrack').addEventListener('click', () => addTrack('image'));
  $('#addAudioTrack').addEventListener('click', () => addTrack('audio'));
  $('#saveButton').addEventListener('click', () => saveProject().then(() => notify('影片專案已儲存至本機。')).catch(() => {}));
  $('#playButton').addEventListener('click', () => state.playing ? pausePlayback() : playCurrent());
  $('#previousButton').addEventListener('click', () => advanceClip(-1));
  $('#nextButton').addEventListener('click', () => advanceClip(1));
  $('#clipPosition').addEventListener('change', applyPosition);
  $('#clipStart').addEventListener('change', applyTrim);
  $('#clipEnd').addEventListener('change', applyTrim);
  $('#clipVolume').addEventListener('input', applyVolume);
  $('#moveLeftButton').addEventListener('click', () => moveSelected(-1));
  $('#moveRightButton').addEventListener('click', () => moveSelected(1));
  $('#removeClipButton').addEventListener('click', removeSelected);
  $('#previewVideo').addEventListener('timeupdate', onMediaTimeUpdate);
  $('#previewAudio').addEventListener('timeupdate', onMediaTimeUpdate);
  $('#previewVideo').addEventListener('ended', () => { if (state.playing) pausePlayback(); });
  $('#previewAudio').addEventListener('ended', () => { if (state.playing) pausePlayback(); });
  window.addEventListener('pointermove',moveClipDrag);
  window.addEventListener('pointerup',finishClipDrag);
  window.addEventListener('pointercancel',finishClipDrag);

  if (typeof BroadcastChannel === 'function') {
    const channel = new BroadcastChannel('PlumeCoreHubProjects');
    channel.onmessage = event => {
      if (event.data?.type === 'rename-project' && event.data.projectId === projectId) {
        state.name = String(event.data.name || state.name);
        $('#projectName').textContent = state.name;
        document.title = `${state.name} · PlumeCore Video`;
        scheduleSave();
      }
    };
    window.addEventListener('beforeunload', () => channel.close(), { once: true });
  }
  window.addEventListener('beforeunload', () => {
    clearTimeout(state.saveTimer);
    clearTimeout(state.imageTimer);
    revokeAllUrls();
  });
  loadProject().catch(error => notify(`影片工作區啟動失敗：${error.message || error}`, true));
})();
