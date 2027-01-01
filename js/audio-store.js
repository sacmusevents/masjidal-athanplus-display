/*
 * Masjidal / AthanPlus Prayer Times & Athan Display — https://github.com/sacmusevents/masjidal-athanplus-display
 * audio-store.js — small IndexedDB wrapper. Holds the downloaded copy of the
 * chosen Athan recordings (keys 'athan' and 'athan-fajr') so it plays even when offline.
 * Data is stored as ArrayBuffer + MIME type (more widely supported than
 * storing Blob objects on older Safari / TV browsers).
 */
(function (root) {
  'use strict';
  var DB_NAME = 'athan-db', STORE = 'audio', VERSION = 1;
  var dbP = null;
  var memory = {}; // fallback when IndexedDB is unavailable (private mode etc.)
  var available = typeof indexedDB !== 'undefined';

  function open() {
    if (!available) return Promise.reject(new Error('IndexedDB not available'));
    if (dbP) return dbP;
    dbP = new Promise(function (resolve, reject) {
      var req;
      try { req = indexedDB.open(DB_NAME, VERSION); } catch (e) { reject(e); return; }
      req.onupgradeneeded = function () {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('IndexedDB open failed')); };
      req.onblocked = function () { reject(new Error('IndexedDB blocked by another tab')); };
    });
    dbP.catch(function () { dbP = null; available = false; });
    return dbP;
  }

  function tx(mode, fn) {
    return open().then(function (db) {
      return new Promise(function (resolve, reject) {
        var t = db.transaction(STORE, mode), store = t.objectStore(STORE), out;
        var r = fn(store);
        if (r) r.onsuccess = function () { out = r.result; };
        t.oncomplete = function () { resolve(out); };
        t.onerror = t.onabort = function () { reject(t.error || new Error('IndexedDB transaction failed')); };
      });
    });
  }

  root.AthanStore = {
    clear: function () {
      memory = {};
      if (!available) return Promise.resolve();
      return tx('readwrite', function (store) { return store.clear(); });
    },
    persistent: function () { return available; },
    /** store a record (e.g. the cached Athan MP3: {src, type, data: ArrayBuffer, savedAt}) */
    put: function (key, rec) {
      return tx('readwrite', function (s) { return s.put(rec, key); }).then(function () { return rec; },
        function () { memory[key] = rec; return rec; });
    },
    get: function (key) {
      return tx('readonly', function (s) { return s.get(key); }).then(function (r) { return r || memory[key] || null; },
        function () { return memory[key] || null; });
    },
    remove: function (key) {
      delete memory[key];
      return tx('readwrite', function (s) { return s.delete(key); }).catch(function () {});
    },
    /** ask the browser not to evict our data under storage pressure (best effort) */
    requestPersistence: function () {
      if (navigator.storage && navigator.storage.persist) {
        return navigator.storage.persist().catch(function () { return false; });
      }
      return Promise.resolve(false);
    }
  };
})(this);
