/*
 * Masjidal / AthanPlus Prayer Times & Athan Display — https://github.com/sacmusevents/masjidal-athanplus-display
 * sw.js — lets the page open even when the device restarts without internet.
 * Network-first for this site's own files (so updates appear immediately),
 * falling back to the cached copy when offline. The Masjidal API is NOT
 * intercepted; the page handles its own fallback for prayer data.
 */
var CACHE = 'athan-shell-v105';
var SHELL = ['./', 'index.html', 'app.html', 'css/style.css', 'js/config.js', 'js/masjid.js', 'js/core.js', 'js/data.js',
  'js/audio-store.js', 'js/audio-engine.js', 'js/idle.js', 'js/app.js', 'js/experiments.js', 'js/makkah.js', 'data/schedule.json', 'data/masjids.json', 'manifest.webmanifest', 'icon.svg'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return /^athan-shell-v[0-9]+$/.test(k) && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.headers.has('range') || req.destination === 'video') return;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(fetch(req).then(function (res) {
    if (res && res.ok) {
      var copy = res.clone();
      var key = req.url.split('?')[0];
      caches.open(CACHE).then(function (c) { c.put(key, copy); });
    }
    return res;
  }).catch(function () {
    return caches.match(req.url.split('?')[0]).then(function (r) { return r || caches.match('index.html'); });
  }));
});
