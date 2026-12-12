const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const source = fs.readFileSync(path.join(__dirname, '../js/browser-platform.js'), 'utf8');
const start = source.indexOf('  function zipCrc32(bytes) {');
const end = source.indexOf('  async function exportStandaloneHtml(', start);
assert.ok(start >= 0 && end > start, 'ZIP writer source block must exist.');
const sandbox = { Blob, Uint8Array, ArrayBuffer, TextEncoder, DataView, Date, Math, String, Number, Error };
vm.createContext(sandbox);
vm.runInContext(source.slice(start, end) + '\n globalThis.__buildBrowserZip = buildBrowserZip;', sandbox);
(async () => {
  const entries = [
    { name: 'index.html', data: '<!doctype html><html><script src="js/core.js"></script></html>' },
    { name: 'data/project-data.js', data: 'window.__PC_BROWSER_GAME_DATA__={"objects":[]};' },
    { name: 'js/core.js', data: 'console.log("PlumeCore");' },
    { name: '中文/場景.json', data: '{"objects":[]}' }
  ];
  const blob = await sandbox.__buildBrowserZip(entries);
  const file = path.join(os.tmpdir(), 'plumecore-browser-zip-test-' + process.pid + '.zip');
  fs.writeFileSync(file, Buffer.from(await blob.arrayBuffer()));
  const verify = spawnSync('python', ['-c',
    'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; names=set(z.namelist()); assert {"index.html","data/project-data.js","js/core.js","中文/場景.json"} <= names; assert z.read("中文/場景.json").decode("utf-8") == \'{"objects":[]}\'; assert z.read("index.html").startswith(b"<!doctype html>")',
    file
  ], { encoding: 'utf8' });
  fs.unlinkSync(file);
  assert.equal(verify.status, 0, 'Browser ZIP structure/CRC/UTF-8 check failed: ' + verify.stderr);
  console.log('PASS: Browser ZIP writer generates a valid archive with UTF-8 paths, project bootstrap and JS resources.');
})().catch(error => { console.error(error); process.exitCode = 1; });
