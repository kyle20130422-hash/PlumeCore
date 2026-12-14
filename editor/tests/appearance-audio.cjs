const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(__dirname + '/../js/appearance-audio.js', 'utf8');
new vm.Script(source, { filename: 'appearance-audio.js' });

class FakeFileReader {
  readAsDataURL(file) {
    this.result = file.result || 'data:application/octet-stream;base64,QUJD';
    this.onload?.();
  }
}
const context = { FileReader: FakeFileReader, Promise, Object, String, Number, Math, Error, RegExp };
context.window = context;
vm.createContext(context);
vm.runInContext(source, context, { filename: 'appearance-audio.js' });
const audio = context.PlumeAppearanceAudio;

(async () => {
  assert.ok(audio, 'Appearance audio helper must be installed.');
  assert.equal(audio.MAX_FILE_BYTES, 20 * 1024 * 1024);
  assert.equal(audio.isAudioFile({ name: 'footstep.mp3', type: '' }), true);
  assert.equal(audio.isAudioFile({ name: 'movie.mp4', type: 'video/mp4' }), false);
  assert.throws(() => audio.validateFile({ name: 'movie.mp4', type: 'video/mp4', size: 4 }), /音訊檔案/);
  assert.throws(() => audio.validateFile({ name: 'large.wav', type: 'audio/wav', size: audio.MAX_FILE_BYTES + 1 }), /20 MB/);

  const file = { name: 'click.wav', type: '', size: 4 };
  const data = await audio.readFile(file);
  assert.equal(data, 'data:audio/wav;base64,QUJD', 'An octet-stream upload must infer MIME from the audio filename.');

  const appearance = {
    id: 'appearance-1', nodeType: 'appearance',
    srcData: 'data:image/png;base64,IMAGE', srcType: 'image',
    _imgEl: { marker: 'unchanged-preview-cache' },
    appCode: '[W1]'
  };
  audio.attach(appearance, file, data);
  assert.equal(appearance.audioData, data);
  assert.equal(appearance.audioName, 'click.wav');
  assert.equal(appearance.audioAutoplay, false);
  assert.equal(appearance.audioLoop, false);
  assert.equal(appearance.audioVolume, 1);
  assert.equal(appearance.srcData, 'data:image/png;base64,IMAGE', 'Attaching audio must not replace the visual source.');
  assert.equal(appearance.srcType, 'image', 'Attaching audio must not change visual media type.');
  assert.equal(appearance._imgEl.marker, 'unchanged-preview-cache', 'Attaching audio must not invalidate image rendering.');
  assert.equal(appearance.appCode, '[W1]');

  appearance.audioAutoplay = true;
  appearance.audioLoop = true;
  appearance.audioVolume = 0.4;
  audio.normalize(appearance);
  assert.equal(appearance.audioAutoplay, true);
  assert.equal(appearance.audioLoop, true);
  assert.equal(appearance.audioVolume, 0.4);
  appearance.audioVolume = 3;
  audio.normalize(appearance);
  assert.equal(appearance.audioVolume, 1, 'Volume must be clamped to the 0–1 range.');

  assert.throws(() => audio.attach({ nodeType: 'audio' }, file, data), /外觀組件/);
  assert.throws(() => audio.normalizeDataUrl('data:image/png;base64,AA==', file), /不是支援的音訊/);
  console.log('PASS: Appearance audio file validation, MIME fallback, isolated persistence, visual-source preservation and control normalization.');
})().catch(error => { console.error(error); process.exitCode = 1; });
