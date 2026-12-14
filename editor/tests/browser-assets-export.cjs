const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../js/browser-platform.js'), 'utf8');
const start = source.indexOf('  function zipCrc32(bytes) {');
const end = source.indexOf('  async function exportStandaloneHtml(', start);
assert.ok(start >= 0 && end > start, 'Browser export helpers must exist.');

const sandbox = {
  Blob, Uint8Array, ArrayBuffer, TextEncoder, DataView, Date, Math, String, Number, Error,
  Map, Buffer, atob: value => Buffer.from(value, 'base64').toString('binary'),
  CompressionStream: globalThis.CompressionStream, Response: globalThis.Response,
  safeFileName: value => String(value || 'PlumeCore-Game').trim() || 'PlumeCore-Game'
};
vm.createContext(sandbox);
vm.runInContext(source.slice(start, end) + '\nglobalThis.__collect = collectBrowserExportAssets; globalThis.__build = buildBrowserZip; globalThis.__nest = nestBrowserZipEntries;', sandbox);

(async () => {
  const imageBytes = Buffer.from('89504e470d0a1a0a00010203', 'hex');
  const audioBytes = Buffer.from('4944330300000000', 'hex');
  const videoBytes = Buffer.from('00000018667479706d703432', 'hex');
  const dataUrl = (mime, bytes) => 'data:' + mime + ';base64,' + bytes.toString('base64');
  const image = dataUrl('image/png', imageBytes);
  const audio = dataUrl('audio/mpeg', audioBytes);
  const video = dataUrl('video/mp4', videoBytes);
  const colorImageBytes = Buffer.from('89504e470d0a1a0a10325476', 'hex');
  const colorVideoBytes = Buffer.from('00000018667479706d703431', 'hex');
  const detailImageBytes = Buffer.from('89504e470d0a1a0aabcdef12', 'hex');
  const colorImage = dataUrl('image/png', colorImageBytes);
  const colorVideo = dataUrl('video/mp4', colorVideoBytes);
  const detailImage = dataUrl('image/png', detailImageBytes);
  const attachedAudioBytes = Buffer.from('524946460400000057415645', 'hex');
  const attachedAudio = dataUrl('audio/wav', attachedAudioBytes);
  const sourceProject = {
    name: 'Portable Assets Test',
    iconData: image,
    lowLevelCode: 'const original = ' + JSON.stringify(image) + ';',
    objects: [
      { id: 'hero', srcData: image, material: { opacity: 0.42 }, scriptText: 'const untouched = ' + JSON.stringify(image) + ';' },
      { id: 'music', srcData: audio },
      { id: 'cinematic', posterData: video },
      { id: 'color-appearance', nodeType: 'appearance', assetId: 'asset-color-image', srcData: colorImage, colorReplace: { enabled: true, sourceColor: '#80ff80', targetColor: '#ff00ff', strength: 22, targetOpacity: 35 } },
      { id: 'color-video', nodeType: 'appearance', srcType: 'video', assetId: 'asset-color-video', srcData: colorVideo, colorReplace: { enabled: true, targetOpacity: 50 } },
      { id: 'detailed-parent', detailShapes: [{ assetId: 'asset-detail-image', appearanceData: detailImage, colorReplace: { enabled: true, targetOpacity: 45 } }] },
      { id: 'appearance-audio', nodeType: 'appearance', srcType: 'image', srcData: colorImage, colorReplace: { enabled: true, sourceColor: '#80ff80', targetColor: '#ff00ff', strength: 22, targetOpacity: 100 }, audioData: attachedAudio, audioName: 'click.wav', audioAutoplay: true }
    ],
    engineSuite: {
      assets: [
        { id: 'asset-image', name: 'hero.png', type: 'image', mime: 'image/png', size: imageBytes.length, data: image },
        { id: 'asset-audio', name: 'theme.mp3', type: 'audio', mime: 'audio/mpeg', size: audioBytes.length, data: audio },
        { id: 'asset-video', name: 'intro.mp4', type: 'other', mime: 'video/mp4', size: videoBytes.length, data: video },
        { id: 'asset-color-image', name: 'recolored.png', type: 'image', mime: 'image/png', size: colorImageBytes.length, data: colorImage },
        { id: 'asset-color-video', name: 'recolored.mp4', type: 'other', mime: 'video/mp4', size: colorVideoBytes.length, data: colorVideo },
        { id: 'asset-detail-image', name: 'detail.png', type: 'image', mime: 'image/png', size: detailImageBytes.length, data: detailImage }
      ]
    }
  };
  const result = sandbox.__collect(sourceProject);
  assert.equal(result.files.length, 4, 'Identical ordinary media must be deduplicated while color-processing sources stay inline and appearance audio is externalized.');
  assert.equal(result.manifest.assetCount, 4);
  assert.equal(result.manifest.preservedInlineForColorProcessing, 3, 'Enabled color replacement must retain three unique source Data URLs.');
  assert.equal(result.project.objects[0].srcData, result.project.iconData, 'Shared ordinary image references must point to the same file.');
  assert.equal(result.project.objects[0].srcData, result.project.engineSuite.assets[0].data, 'Scene and asset database references must stay linked.');
  assert.ok(result.project.objects[1].srcData.startsWith('assets/audio/'));
  assert.ok(result.project.objects[2].posterData.startsWith('assets/videos/'));
  assert.ok(result.project.engineSuite.assets[2].data.startsWith('assets/videos/'));
  assert.equal(result.project.objects[3].srcData, colorImage, 'Color-replaced images must remain embedded for Canvas pixel processing.');
  assert.equal(result.project.objects[4].srcData, colorVideo, 'Color-replaced videos must remain embedded for Canvas pixel processing.');
  assert.equal(result.project.objects[5].detailShapes[0].appearanceData, detailImage, 'Nested detail-shape color-replacement images must remain embedded.');
  assert.ok(result.project.objects[6].audioData.startsWith('assets/audio/'), 'Appearance-attached audio must be externalized to the audio assets folder.');
  assert.equal(result.project.objects[6].audioName, 'click.wav', 'The attached audio filename must remain in project metadata.');
  assert.equal(result.project.objects[6].srcData, colorImage, 'Audio export must not rewrite the appearance image source.');
  assert.equal(result.project.objects[6].srcType, 'image', 'Audio export must not change appearance media type.');
  assert.ok(result.manifest.assets.some(item => item.names.includes('click.wav')), 'The asset manifest must keep the attached audio filename.');
  assert.equal(result.project.engineSuite.assets[3].data, colorImage, 'Asset-library copy of a color-replaced image must remain embedded.');
  assert.equal(result.project.engineSuite.assets[4].data, colorVideo, 'Asset-library copy of a color-replaced video must remain embedded.');
  assert.equal(result.project.engineSuite.assets[5].data, detailImage, 'Asset-library copy of a detail-shape image must remain embedded.');
  assert.equal(result.project.objects[3].colorReplace.targetOpacity, 35, 'Color replacement target opacity settings must be retained.');
  assert.equal(result.project.objects[4].colorReplace.targetOpacity, 50, 'Video color replacement target opacity settings must be retained.');
  assert.equal(result.project.objects[5].detailShapes[0].colorReplace.targetOpacity, 45, 'Detail-shape color replacement opacity must be retained.');
  assert.equal(result.project.objects[0].material.opacity, 0.42, 'Material opacity must remain unchanged.');
  assert.ok(result.project.lowLevelCode.includes(image) && result.project.objects[0].scriptText.includes(image), 'User-authored code strings must not be rewritten.');
  assert.deepEqual(Buffer.from(result.files.find(file => file.name === result.project.objects[0].srcData).data), imageBytes);
  assert.deepEqual(Buffer.from(result.files.find(file => file.name === result.project.objects[1].srcData).data), audioBytes);
  assert.deepEqual(Buffer.from(result.files.find(file => file.name === result.project.objects[2].posterData).data), videoBytes);

  const entries = sandbox.__nest([
    { name: 'index.html', data: '<!doctype html>' },
    { name: 'data/project-data.js', data: 'window.__PC_BROWSER_GAME_DATA__=' + JSON.stringify(result.project) + ';' },
    { name: 'assets/manifest.json', data: JSON.stringify(result.manifest) },
    ...result.files
  ], 'Portable Assets Test');
  const zip = await sandbox.__build(entries);
  assert.ok(zip.size > 0, 'ZIP archive must be generated.');
  console.log('PASS: ZIP media are externalized and deduplicated; color-replacement sources remain inline with alpha and material opacity settings preserved.');
})().catch(error => { console.error(error); process.exitCode = 1; });
