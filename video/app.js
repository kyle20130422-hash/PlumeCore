(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const params = new URLSearchParams(location.search);
  const projectId = params.get('project') || `video-${Date.now().toString(36)}`;
  const state = { name: params.get('name') || '我的影片專案', clips: [], selectedClipId: null, db: null, urls: new Map(), saving: false, playing: false, imageTimer: 0, imageStartedAt: 0, saveTimer: 0 };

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
    notify.timer = setTimeout(() => { node.className = 'toast'; }, 3000);
  }
  function formatTime(seconds) {
    const value = Math.max(0, Number(seconds) || 0);
    const minutes = Math.floor(value / 60);
    const rest = value - minutes * 60;
    return `${String(minutes).padStart(2,'0')}:${rest.toFixed(1).padStart(4,'0')}`;
  }
  function totalDuration() {
    return state.clips.reduce((sum, clip) => sum + Math.max(0, clip.outPoint - clip.inPoint), 0);
  }
  function selectedClip() {
    return state.clips.find(clip => clip.id === state.selectedClipId) || null;
  }
  function durationLabel(clip) {
    return formatTime(Math.max(0, clip.outPoint - clip.inPoint));
  }
  function kindLabel(kind) {
    return kind === 'video' ? '影片' : kind === 'audio' ? '音訊' : '圖片';
  }
  function kindIcon(kind) {
    return kind === 'video' ? 'VID' : kind === 'audio' ? 'AUD' : 'IMG';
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
      state.clips.push({
        id: makeId(),
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        kind,
        duration,
        inPoint: 0,
        outPoint: duration,
        blob: file
      });
      added++;
    }
    if (added) {
      state.selectedClipId = state.clips[state.clips.length - 1].id;
      render();
      await saveProject();
      notify(`已加入 ${added} 個素材。`);
    } else {
      notify('沒有可匯入的影片、音訊或圖片檔。', true);
    }
  }
  function render() {
    renderTimeline();
    renderMediaList();
    renderProperties();
    renderPreview();
    $('#clipCount').textContent = `${state.clips.length} 個片段`;
    $('#mediaCount').textContent = String(state.clips.length);
    $('#timelineDuration').textContent = `總長 ${formatTime(totalDuration())}`;
  }
  function renderTimeline() {
    const track = $('#timelineTrack');
    if (!state.clips.length) {
      track.innerHTML = '<div class="timeline-empty">匯入素材後，片段會出現在這裡。使用片段右側的箭頭調整順序。</div>';
      return;
    }
    track.innerHTML = state.clips.map((clip, index) => {
      const selected = clip.id === state.selectedClipId ? ' selected' : '';
      const span = Math.max(0.1, clip.outPoint - clip.inPoint);
      return `<button class="clip-card ${clip.kind}${selected}" type="button" data-clip-id="${escapeHtml(clip.id)}" style="--clip-duration:${Math.min(10,span)}">
        <span class="clip-top"><span class="clip-name">${escapeHtml(clip.name)}</span><span class="clip-kind">${kindLabel(clip.kind)}</span></span>
        <span class="clip-bottom"><span class="clip-index">#${String(index + 1).padStart(2,'0')}</span><span>${durationLabel(clip)}</span></span>
      </button>`;
    }).join('');
    track.querySelectorAll('[data-clip-id]').forEach(button => button.addEventListener('click', () => selectClip(button.dataset.clipId)));
  }
  function renderMediaList() {
    const list = $('#mediaList');
    if (!state.clips.length) {
      list.innerHTML = '<div class="empty-list">尚無素材</div>';
      return;
    }
    list.innerHTML = state.clips.map(clip => `<button class="media-item${clip.id === state.selectedClipId ? ' selected' : ''}" type="button" data-media-id="${escapeHtml(clip.id)}">
      <span class="media-icon">${kindIcon(clip.kind)}</span><span class="media-copy"><b>${escapeHtml(clip.name)}</b><small>${kindLabel(clip.kind)} · ${durationLabel(clip)}</small></span>
    </button>`).join('');
    list.querySelectorAll('[data-media-id]').forEach(button => button.addEventListener('click', () => selectClip(button.dataset.mediaId)));
  }
  function renderProperties() {
    const clip = selectedClip();
    $('#clipProperties').hidden = Boolean(clip);
    $('#clipPropertiesForm').hidden = !clip;
    if (!clip) return;
    $('#selectedClipName').textContent = clip.name;
    $('#clipStart').value = clip.inPoint.toFixed(2);
    $('#clipEnd').value = clip.outPoint.toFixed(2);
    $('#clipStart').max = Math.max(0, clip.duration - 0.1).toFixed(2);
    $('#clipEnd').max = clip.duration.toFixed(2);
    $('#trimSummary').textContent = `保留長度：${durationLabel(clip)} / 原始長度：${formatTime(clip.duration)}`;
    $('#moveLeftButton').disabled = state.clips.indexOf(clip) === 0;
    $('#moveRightButton').disabled = state.clips.indexOf(clip) === state.clips.length - 1;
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
      if (audio.src !== url) audio.src = url;
      audio.onloadedmetadata = () => { audio.currentTime = clip.inPoint; };
      if (audio.readyState >= 1) audio.onloadedmetadata();
      else audio.load();
    } else {
      image.hidden = false;
      image.src = url;
    }
    $('#timeReadout').textContent = `${formatTime(clip.inPoint)} / ${formatTime(clip.outPoint)}`;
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
      state.imageStartedAt = Date.now();
      $('#playButton').textContent = '暫停';
      const remaining = Math.max(0.1, clip.outPoint - clip.inPoint);
      state.imageTimer = setTimeout(() => advanceClip(1, true), remaining * 1000);
      return;
    }
    const element = clip.kind === 'audio' ? $('#previewAudio') : $('#previewVideo');
    const start = clip.inPoint;
    if (element.readyState >= 1) element.currentTime = start;
    state.playing = true;
    $('#playButton').textContent = '暫停';
    element.play().catch(error => {
      pausePlayback();
      notify(`媒體播放失敗：${error.message || '瀏覽器拒絕播放'}`, true);
    });
  }
  function advanceClip(direction, autoplay = false) {
    const currentIndex = state.clips.findIndex(clip => clip.id === state.selectedClipId);
    const nextIndex = currentIndex + direction;
    pausePlayback();
    if (nextIndex < 0 || nextIndex >= state.clips.length) return;
    state.selectedClipId = state.clips[nextIndex].id;
    render();
    if (autoplay) playCurrent();
  }
  function onMediaTimeUpdate(event) {
    const clip = selectedClip();
    if (!clip || !state.playing || clip.kind === 'image') return;
    const media = event.currentTarget;
    const current = Number(media.currentTime) || 0;
    $('#timeReadout').textContent = `${formatTime(current)} / ${formatTime(clip.outPoint)}`;
    if (current >= clip.outPoint - 0.04) advanceClip(1, true);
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
  function moveSelected(offset) {
    const clip = selectedClip();
    if (!clip) return;
    const from = state.clips.indexOf(clip);
    const to = from + offset;
    if (to < 0 || to >= state.clips.length) return;
    state.clips.splice(from, 1);
    state.clips.splice(to, 0, clip);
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
    state.selectedClipId = state.clips[Math.min(index, state.clips.length - 1)]?.id || null;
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
      updatedAt: new Date().toISOString(),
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
  async function loadProject() {
    state.db = await openDatabase();
    const record = await storeRequest('readonly', 'get');
    if (record && Array.isArray(record.clips)) {
      state.name = record.name || state.name;
      state.clips = record.clips;
    }
    $('#projectName').textContent = state.name;
    document.title = `${state.name} · PlumeCore Video`;
    for (const clip of state.clips) {
      clip.inPoint = Number.isFinite(clip.inPoint) ? clip.inPoint : 0;
      clip.outPoint = Number.isFinite(clip.outPoint) && clip.outPoint > clip.inPoint ? clip.outPoint : clip.duration;
    }
    state.selectedClipId = state.clips[0]?.id || null;
    render();
    if (!record) await saveProject();
  }

  $('#mediaInput').addEventListener('change', event => {
    importFiles(event.target.files).catch(error => notify(error.message, true));
    event.target.value = '';
  });
  $('#timelineImportButton').addEventListener('click', () => $('#mediaInput').click());
  $('#saveButton').addEventListener('click', () => saveProject().then(() => notify('影片專案已儲存至本機。')).catch(() => {}));
  $('#playButton').addEventListener('click', () => state.playing ? pausePlayback() : playCurrent());
  $('#previousButton').addEventListener('click', () => advanceClip(-1));
  $('#nextButton').addEventListener('click', () => advanceClip(1));
  $('#clipStart').addEventListener('change', applyTrim);
  $('#clipEnd').addEventListener('change', applyTrim);
  $('#moveLeftButton').addEventListener('click', () => moveSelected(-1));
  $('#moveRightButton').addEventListener('click', () => moveSelected(1));
  $('#removeClipButton').addEventListener('click', removeSelected);
  $('#previewVideo').addEventListener('timeupdate', onMediaTimeUpdate);
  $('#previewAudio').addEventListener('timeupdate', onMediaTimeUpdate);
  $('#previewVideo').addEventListener('ended', () => { if (state.playing) advanceClip(1, true); });
  $('#previewAudio').addEventListener('ended', () => { if (state.playing) advanceClip(1, true); });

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
