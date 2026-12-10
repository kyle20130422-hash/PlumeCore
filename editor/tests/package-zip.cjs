const fs = require('fs');
const vm = require('vm');
const path = require('path');
const core = fs.readFileSync(path.join(__dirname, '..', 'js', 'core.js'), 'utf8');
const start = core.indexOf('    function crc32(buffer) {');
const end = core.indexOf('    function collectAppFiles(root, fs, path) {');
if (start < 0 || end < 0 || end <= start) throw new Error('找不到 ZIP 封裝函式。');
const context = { Buffer, Date, Math, require, console };
vm.createContext(context);
vm.runInContext(core.slice(start, end) + '\nglobalThis.buildTestZip = buildZip;', context);
const entries = [
  { name: 'package.json', data: Buffer.from('{"main":"index.html"}', 'utf8') },
  { name: '中文/場景.json', data: Buffer.from('{"objects":[]}', 'utf8') },
  { name: 'js/core.js', data: Buffer.from('console.log("PlumeCore");', 'utf8') }
];
const zip = context.buildTestZip(entries);
const out = path.join(require('os').tmpdir(), `plumecore-package-test-${process.pid}.exe`);
const fakeExe = Buffer.concat([Buffer.from('MZ_PLUMECORE_FAKE_EXECUTABLE_HEADER'), zip]);
fs.writeFileSync(out, fakeExe);
const readCtx = { Buffer, require, window: {} };
vm.createContext(readCtx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'app-archive.js'), 'utf8'), readCtx);
const extracted = readCtx.window.PlumeArchive.readZipEntry(fakeExe, '中文/場景.json');
if (!extracted || extracted.toString('utf8') !== '{\"objects\":[]}') throw new Error('EXE 尾端 ZIP 讀取器無法正確擷取 UTF-8 檔案。');
const fromFile = readCtx.window.PlumeArchive.readFromExecutable(out, 'package.json');
if (!fromFile || fromFile.toString('utf8') !== '{\"main\":\"index.html\"}') throw new Error('無法從 EXE 檔案擷取 package.json。');
const zipPath = out + '.zip'; fs.writeFileSync(zipPath, zip);
const zipTool = require('child_process').spawnSync('python', ['-c', `import zipfile; z=zipfile.ZipFile(r\"${zipPath}\"); assert z.testzip() is None`], { encoding: 'utf8' });
if (zipTool.status !== 0) throw new Error('ZIP 完整性驗證失敗：' + zipTool.stderr);
fs.unlinkSync(out); fs.unlinkSync(zipPath);
console.log(`PASS: EXE 尾端 ZIP 封裝、資料擷取及完整性驗證（${zip.length} bytes）。`);
