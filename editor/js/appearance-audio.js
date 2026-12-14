/* PlumeCore appearance-attached audio source helper. */
(function (global) {
  'use strict';

  const MAX_FILE_BYTES = 20 * 1024 * 1024;
  const MIME_BY_EXTENSION = Object.freeze({
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    m4a: 'audio/mp4',
    aac: 'audio/aac',
    flac: 'audio/flac',
    opus: 'audio/ogg'
  });
  const ACCEPT = 'audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.opus';

  function extensionOf(file) {
    return String(file?.name || '').split('.').pop().toLowerCase();
  }

  function isAudioFile(file) {
    if (!file) return false;
    return String(file.type || '').toLowerCase().startsWith('audio/')
      || Object.prototype.hasOwnProperty.call(MIME_BY_EXTENSION, extensionOf(file));
  }

  function normalizeDataUrl(dataUrl, file) {
    let value = String(dataUrl || '');
    if (!value.startsWith('data:')) throw new Error('音訊檔案讀取結果無效。');
    const match = value.match(/^data:([^;,]+)/i);
    const currentMime = String(match?.[1] || '').toLowerCase();
    if (currentMime.startsWith('audio/')) return value;
    const inferredMime = MIME_BY_EXTENSION[extensionOf(file)]
      || (String(file?.type || '').toLowerCase().startsWith('audio/') ? String(file.type).toLowerCase() : '');
    if (!inferredMime || !['application/octet-stream', 'binary/octet-stream', ''].includes(currentMime)) {
      throw new Error('檔案不是支援的音訊格式。');
    }
    return value.replace(/^data:[^;,]*/i, 'data:' + inferredMime);
  }

  function validateFile(file) {
    if (!isAudioFile(file)) throw new Error('請選擇 MP3、WAV、OGG、M4A、AAC、FLAC 或 OPUS 音訊檔案。');
    if (Number(file.size) > MAX_FILE_BYTES) throw new Error('單一音效檔案不可超過 20 MB。');
    return file;
  }

  function readFile(file) {
    validateFile(file);
    if (typeof global.FileReader !== 'function') return Promise.reject(new Error('目前環境無法讀取音訊檔案。'));
    return new Promise((resolve, reject) => {
      const reader = new global.FileReader();
      reader.onload = () => {
        try { resolve(normalizeDataUrl(reader.result, file)); }
        catch (error) { reject(error); }
      };
      reader.onerror = () => reject(new Error('無法讀取音訊檔案。'));
      reader.readAsDataURL(file);
    });
  }

  function attach(appearance, file, dataUrl) {
    if (!appearance || appearance.nodeType !== 'appearance') throw new Error('音效必須附加在外觀組件上。');
    validateFile(file);
    const normalized = normalizeDataUrl(dataUrl, file);
    // Deliberately touch only audio fields. Visual source/type and its preview stay unchanged.
    appearance.audioData = normalized;
    appearance.audioName = String(file.name || 'audio');
    if (!Number.isFinite(Number(appearance.audioVolume))) appearance.audioVolume = 1;
    if (typeof appearance.audioAutoplay !== 'boolean') appearance.audioAutoplay = false;
    if (typeof appearance.audioLoop !== 'boolean') appearance.audioLoop = false;
    return appearance;
  }

  function normalize(appearance) {
    const object = appearance && typeof appearance === 'object' ? appearance : {};
    object.audioData = typeof object.audioData === 'string' ? object.audioData : '';
    object.audioName = typeof object.audioName === 'string' ? object.audioName : '';
    object.audioAutoplay = object.audioAutoplay === true;
    object.audioLoop = object.audioLoop === true;
    const volume = Number(object.audioVolume);
    object.audioVolume = Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 1;
    return object;
  }

  global.PlumeAppearanceAudio = Object.freeze({
    MAX_FILE_BYTES,
    ACCEPT,
    isAudioFile,
    validateFile,
    normalizeDataUrl,
    readFile,
    attach,
    normalize
  });
})(window);
