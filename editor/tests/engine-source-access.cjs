const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { create, ALLOWED_FILES } = require('../js/engine-source-access.js');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'plumecore-ai-engine-'));
try {
  for (const relative of Object.keys(ALLOWED_FILES)) {
    const target = path.join(root, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, relative === 'js/lighting-system.js' ? 'function shade(){\n  return 1;\n}\n' : '// fixture\n', 'utf8');
  }
  const access = create({ fs, path, vm, rootPath: root });
  const catalog = access.catalog();
  assert.equal(catalog.length, Object.keys(ALLOWED_FILES).length);
  assert.ok(catalog.every(item => item.exists && item.editable));

  const read = access.read(['js/lighting-system.js']);
  assert.match(read[0].content, /function shade/);
  assert.throws(() => access.read(['../package.json']), /不允許存取/);
  assert.throws(() => access.read(['package.json']), /不允許存取/);

  const patch = [{
    type: 'edit_engine_file', path: 'js/lighting-system.js',
    replacements: [{ find: 'function shade(){\n  return 1;\n}', replace: 'function shade(){\n  return 2;\n}' }]
  }];
  const preview = access.preview(patch);
  assert.equal(preview.count, 1);
  assert.equal(preview.files[0].syntaxChecked, true);
  assert.throws(() => access.preview([{ ...patch[0], path: '../../package.json' }]), /不允許存取/);
  assert.throws(() => access.preview([{ ...patch[0], replacements: [{ find: 'function shade(){\n  return 9;\n}', replace: 'return 2;' }] }]), /錨點應只出現一次/);
  assert.throws(() => access.preview([{ ...patch[0], replacements: [{ find: 'function shade(){\n  return 1;\n}', replace: 'function shade( {\n  return 1;\n}' }] }]), /語法檢查失敗/);

  const applied = access.apply(patch);
  assert.equal(applied.files[0], 'js/lighting-system.js');
  assert.match(fs.readFileSync(path.join(root, 'js/lighting-system.js'), 'utf8'), /return 2/);
  assert.ok(fs.existsSync(path.join(root, applied.backupPath, 'js/lighting-system.js')));
  const undone = access.undo();
  assert.deepEqual(undone.restored, ['js/lighting-system.js']);
  assert.match(fs.readFileSync(path.join(root, 'js/lighting-system.js'), 'utf8'), /return 1/);
  assert.throws(() => access.undo(), /沒有可復原/);
  console.log('PlumeCoreAI engine source allowlist, exact-anchor patch, syntax check, backup and undo tests passed');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
