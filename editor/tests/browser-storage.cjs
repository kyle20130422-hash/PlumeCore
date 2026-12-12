const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(__dirname + '/../js/browser-storage.js', 'utf8');
const values = new Map();
const databases = [];
let openCalls = 0;
let failFirstOpen = true;

function makeDatabase() {
  const db = {
    objectStoreNames: { contains: () => true },
    close() { this.closed = true; },
    transaction() {
      const tx = {};
      const store = {
        get(key) {
          const request = { result: values.has(String(key)) ? values.get(String(key)) : undefined };
          setImmediate(() => tx.oncomplete?.());
          return request;
        },
        put(value, key) {
          values.set(String(key), value);
          const request = { result: key };
          setImmediate(() => tx.oncomplete?.());
          return request;
        },
        delete(key) {
          values.delete(String(key));
          const request = { result: undefined };
          setImmediate(() => tx.oncomplete?.());
          return request;
        }
      };
      tx.objectStore = () => store;
      return tx;
    }
  };
  databases.push(db);
  return db;
}

const indexedDB = {
  open() {
    openCalls++;
    const request = {};
    queueMicrotask(() => {
      if (failFirstOpen) {
        failFirstOpen = false;
        request.error = new Error('temporary open failure');
        request.onerror?.({ target: request });
        return;
      }
      request.result = makeDatabase();
      request.onsuccess?.({ target: request });
    });
    return request;
  }
};

const context = { indexedDB, queueMicrotask, setImmediate, Promise, Error, String, Object };
context.window = context;
vm.createContext(context);
vm.runInContext(source, context, { filename: 'browser-storage.js' });

(async () => {
  await assert.rejects(context.PlumeCoreBrowserStore.get('project-a'), /temporary open failure/);
  await context.PlumeCoreBrowserStore.set('project-a', '{"objects":[]}');
  assert.equal(await context.PlumeCoreBrowserStore.get('project-a'), '{"objects":[]}');
  assert.equal(openCalls, 2, 'A failed IndexedDB open should be retried instead of caching a rejected promise.');

  const firstDatabase = databases[0];
  firstDatabase.onversionchange();
  assert.equal(firstDatabase.closed, true, 'A stale database connection must be closed after versionchange.');

  await context.PlumeCoreBrowserStore.set('project-b', '{"objects":[1]}');
  assert.equal(await context.PlumeCoreBrowserStore.get('project-b'), '{"objects":[1]}');
  assert.equal(openCalls, 3, 'Storage should open a fresh connection after versionchange.');
  console.log('PASS: IndexedDB retry after transient open failure, normal project read/write and version-change reconnection.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
