/* PlumeCore Browser Storage — IndexedDB-backed project autosave. */
(() => {
  'use strict';
  const DB_NAME = 'PlumeCoreBrowser';
  const DB_VERSION = 1;
  const STORE_NAME = 'projects';
  let databasePromise;

  function openDatabase() {
    if (!('indexedDB' in window)) return Promise.reject(new Error('此瀏覽器不支援 IndexedDB。'));
    if (!databasePromise) {
      databasePromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error('無法開啟 PlumeCore 資料庫。'));
        request.onblocked = () => reject(new Error('PlumeCore 資料庫正在被其他分頁更新，請關閉重複的編輯器分頁。'));
      });
    }
    return databasePromise;
  }

  async function requestStore(mode, operation) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, mode);
      const store = transaction.objectStore(STORE_NAME);
      let request;
      try { request = operation(store); }
      catch (error) { reject(error); return; }
      transaction.oncomplete = () => resolve(request ? request.result : undefined);
      transaction.onerror = () => reject(transaction.error || new Error('PlumeCore 儲存作業失敗。'));
      transaction.onabort = () => reject(transaction.error || new Error('PlumeCore 儲存作業已取消。'));
    });
  }

  window.PlumeCoreBrowserStore = Object.freeze({
    get: key => requestStore('readonly', store => store.get(String(key))),
    set: (key, value) => requestStore('readwrite', store => store.put(String(value), String(key))),
    remove: key => requestStore('readwrite', store => store.delete(String(key)))
  });
})();
