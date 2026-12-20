const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const zlib = require('node:zlib');
const ScriptLanguage = require('../js/script-language.js');
const TemplateSystem = require('../js/template-system.js');
const source = fs.readFileSync(path.join(__dirname, '../js/browser-platform.js'), 'utf8');
const start = source.indexOf('  function zipCrc32(bytes) {');
const end = source.indexOf('  async function exportStandaloneHtml(', start);
assert.ok(start >= 0 && end > start, 'ZIP writer source block must exist.');
const sandbox = {
  Blob, Uint8Array, ArrayBuffer, TextEncoder, DataView, Date, Math, String, Number, Error,
  CompressionStream: globalThis.CompressionStream, Response: globalThis.Response,
  safeFileName: value => String(value || 'PlumeCore-Game').trim().replace(/[\\\\/:*?\"<>|]+/g, '_').replace(/[. ]+$/g, '') || 'PlumeCore-Game'
};
vm.createContext(sandbox);
vm.runInContext(source.slice(start, end) + '\n globalThis.__buildBrowserZip = buildBrowserZip; globalThis.__nestBrowserZipEntries = nestBrowserZipEntries;', sandbox);
(async () => {
  const entries = [
    { name: 'index.html', data: '<!doctype html><html><head><link rel="stylesheet" href="css/editor.css"></head><body><script src="js/core.js"></script></body></html>' },
    { name: 'data/project-data.js', data: 'window.__PC_BROWSER_GAME_DATA__={"objects":[{"name":"玩家","x":12,"y":24}]};' },
    { name: 'js/core.js', data: '/* Repeated source text to ensure DEFLATE is measurably smaller. */\n' + 'const PlumeCoreRuntime = "same runtime";\n'.repeat(120) },
    { name: '中文/場景.json', data: '{"objects":[{"name":"玩家"}]}' }
  ];
  const nested = sandbox.__nestBrowserZipEntries(entries, '示範遊戲');
  assert.equal(nested[0].name, '示範遊戲/', 'ZIP must begin with a single project folder.');
  assert.ok(nested.slice(1).every(entry => entry.name.startsWith('示範遊戲/')), 'Every file must be placed inside the project folder.');
  const blob = await sandbox.__buildBrowserZip(nested);
  const file = path.join(os.tmpdir(), 'plumecore-browser-zip-test-' + process.pid + '.zip');
  fs.writeFileSync(file, Buffer.from(await blob.arrayBuffer()));
  const python = [
    'import sys, zipfile',
    'with zipfile.ZipFile(sys.argv[1]) as z:',
    '  assert z.testzip() is None',
    '  names = z.namelist()',
    '  root = "示範遊戲/"',
    '  assert root in names',
    '  assert all(name.startswith(root) for name in names), names',
    '  required = {root+"index.html", root+"data/project-data.js", root+"js/core.js", root+"中文/場景.json"}',
    '  assert required <= set(names)',
    '  info = z.getinfo(root+"js/core.js")',
    '  assert info.compress_type == zipfile.ZIP_DEFLATED',
    '  assert info.compress_size < info.file_size',
    '  assert z.read(root+"中文/場景.json").decode("utf-8") == \'{"objects":[{"name":"玩家"}]}\'',
    '  assert z.read(root+"index.html").startswith(b"<!doctype html>")'
  ].join('\n');
  const verify = spawnSync('python', ['-c', python, file], { encoding: 'utf8' });
  fs.unlinkSync(file);
  assert.equal(verify.status, 0, 'Browser ZIP folder/DEFLATE/CRC/UTF-8 check failed: ' + verify.stderr);
  const imageBytes = Buffer.from('89504e470d0a1a0a10325476', 'hex');
  const originalScript = 'function start() {\n  log("ready");\n}';
  const originalHook = 'log("begin");';
  const templateProject = {
    name: '可攜範本測試',
    scriptLanguage: 'javascript',
    objects: [{
      id: 'player',
      name: '玩家',
      scriptLanguage: 'javascript',
      scriptText: originalScript,
      scriptLifecycle: { onStart: originalHook },
      srcData: 'assets/images/image-a.png'
    }]
  };
  const templateManifest = TemplateSystem.createManifest(
    templateProject,
    {
      name: '可攜範本測試',
      author: 'Test',
      description: 'ZIP import language declaration',
      scriptingLanguage: 'javascript'
    },
    { languageApi: ScriptLanguage, engineVersion: '12.6.23' }
  );
  templateProject.templateManifest = templateManifest;
  assert.deepEqual(templateManifest.scripting, { language: 'javascript' });

  const portableAssetIndex = {
    format: 'PlumeCorePortableAssets',
    version: 1,
    assetCount: 1,
    totalBytes: imageBytes.length,
    assets: [{
      id: 'image-a',
      ids: ['image-a'],
      name: 'image-a.png',
      names: ['image-a.png'],
      type: 'image',
      mime: 'image/png',
      size: imageBytes.length,
      hash: 'test',
      path: 'assets/images/image-a.png'
    }]
  };
  const templateEntries = [
    { name: 'manifest.json', data: JSON.stringify(templateManifest) },
    { name: 'project.json', data: JSON.stringify(templateProject) },
    { name: 'assets/manifest.json', data: JSON.stringify(portableAssetIndex) },
    { name: 'assets/images/image-a.png', data: imageBytes }
  ];
  const templateBlob = await sandbox.__buildBrowserZip(
    sandbox.__nestBrowserZipEntries(templateEntries, '可攜範本測試')
  );
  const importerOptions = {
    languageApi: ScriptLanguage,
    engineVersion: '12.6.23',
    inflateRaw: bytes => zlib.inflateRawSync(Buffer.from(bytes))
  };
  const imported = await TemplateSystem.importArchive(
    new Uint8Array(await templateBlob.arrayBuffer()),
    importerOptions
  );
  assert.equal(imported.language, 'javascript');
  assert.equal(imported.project.scriptLanguage, 'javascript');
  assert.equal(imported.project.objects[0].scriptLanguage, 'javascript');
  assert.equal(imported.project.objects[0].scriptText, originalScript);
  assert.equal(imported.project.objects[0].scriptLifecycle.onStart, originalHook);
  assert.equal(imported.convertedScripts, 0, 'Template import must never rewrite scripts.');
  assert.equal(imported.restoredAssetCount, 1);
  assert.equal(imported.project.objects[0].srcData, 'data:image/png;base64,' + imageBytes.toString('base64'));
  assert.equal(imported.project.templateManifest.scripting.language, 'javascript');

  const mismatchedProject = {
    ...templateProject,
    scriptLanguage: 'python',
    objects: templateProject.objects.map(node => ({ ...node, scriptLanguage: 'python', srcData: '' }))
  };
  const mismatchEntries = [
    { name: 'manifest.json', data: JSON.stringify(templateManifest) },
    { name: 'project.json', data: JSON.stringify(mismatchedProject) }
  ];
  const mismatchBlob = await sandbox.__buildBrowserZip(
    sandbox.__nestBrowserZipEntries(mismatchEntries, '語言不一致範本')
  );
  await assert.rejects(
    async () => TemplateSystem.importArchive(new Uint8Array(await mismatchBlob.arrayBuffer()), importerOptions),
    /Manifest 宣告不一致/
  );

  const unsafeZip = await sandbox.__buildBrowserZip([{ name: 'template/../escape.txt', data: 'not allowed' }]);
  const unsafeZipBytes = new Uint8Array(await unsafeZip.arrayBuffer());
  await assert.rejects(
    () => TemplateSystem.readZipArchive(unsafeZipBytes, {
      inflateRaw: bytes => zlib.inflateRawSync(Buffer.from(bytes))
    }),
    /不安全的檔案路徑/
  );
  console.log('PASS: Template ZIP import restores assets, preserves scripts verbatim, validates declared language, and rejects unsafe paths.');
  console.log('PASS: Browser ZIP uses DEFLATE and keeps every game file inside one project folder.');
})().catch(error => { console.error(error); process.exitCode = 1; });
