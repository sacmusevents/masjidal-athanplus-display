/*
 * Masjidal / AthanPlus Prayer Times & Athan Display — https://github.com/sacmusevents/masjidal-athanplus-display
 * audio-engine.js — Athan player + scheduler.
 *
 * Created ONCE per page load and never recreated. It owns a single <audio>
 * element; after the one-time unlock gesture that element stays authorised
 * for the life of the page. Schedule refreshes only call setEvents() with a
 * new plain list of {key, at, prayer, label}; they never touch the element,
 * the unlock state or the settings.
 *
 * Duplicate protection: every event key ("YYYY-MM-DD|prayer") is recorded in
 * localStorage the moment it fires, so refreshes, recalculations and page
 * reloads can never play the same Athan twice.
 */
(function (root) {
  'use strict';
  var LS_FIRED = 'athan.fired.v1';
  var LS_BEAT = 'athan.alive.v1';   // last moment any copy of this page in this browser was running
  var PROBE_EVERY_MS = 30 * 60000;

  var el = null;
  var opts = null;
  var events = [];
  var fired = {};
  var unlocked = false;
  var playingKey = null;
  var lastError = '';
  var startedAt = 0;
  var beatAtStart = 0;
  var lastTickReal = 0;
  var lastProbe = 0;
  var silentUrl = null;
  var tickTimer = null;

  /* ---------- helpers ---------- */
  function now() { return opts.clock(); }
  function status(kind, msg, slot) {
    if (kind === 'error') lastError = msg;
    if (kind === 'ok') lastError = '';
    try { opts.onStatus(kind, msg, slot); } catch (e) { /* ui errors must not break engine */ }
  }
  function loadFired() {
    try { fired = JSON.parse(localStorage.getItem(LS_FIRED) || '{}') || {}; } catch (e) { fired = {}; }
  }
  function saveFired() {
    // prune entries older than 3 days
    var cutoff = Date.now() - 3 * 86400000;
    Object.keys(fired).forEach(function (k) { if (fired[k].t < cutoff) delete fired[k]; });
    try { localStorage.setItem(LS_FIRED, JSON.stringify(fired)); } catch (e) { /* memory only */ }
  }
  function readBeat() { try { return +localStorage.getItem(LS_BEAT) || 0; } catch (e) { return 0; } }
  function hms(ms) { return ms ? opts.fmtTime(ms) : 'before the Adhan'; }
  function mark(key, st, detail) {
    fired[key] = { status: st, t: Date.now(), detail: detail || '' };
    if (st === 'missed') fired[key].proof = 1; // older versions marked "missed" without proof
    saveFired();
    try { opts.onFired(key, fired[key]); } catch (e) { /* ignore */ }
  }

  /** a tiny silent WAV built in memory (no network) used for unlocking/probing */
  function makeSilentWav() {
    var rate = 8000, n = 2000, buf = new ArrayBuffer(44 + n), v = new DataView(buf), i;
    function str(o, s) { for (var j = 0; j < s.length; j++) v.setUint8(o + j, s.charCodeAt(j)); }
    str(0, 'RIFF'); v.setUint32(4, 36 + n, true); str(8, 'WAVE'); str(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
    str(36, 'data'); v.setUint32(40, n, true);
    for (i = 0; i < n; i++) v.setUint8(44 + i, 128);
    return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  }

  /** a soft two-tone "ding-dong" chime (played twice), synthesised in memory: no file, works offline */
  function makeChimeWav() {
    var rate = 22050, secs = 3.2, n = Math.floor(rate * secs), buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), i;
    function str(o, s) { for (var j = 0; j < s.length; j++) v.setUint8(o + j, s.charCodeAt(j)); }
    str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, n * 2, true);
    // [start s, frequency Hz]: ding (A5) dong (E5), twice
    var notes = [[0, 880], [0.55, 659.25], [1.6, 880], [2.15, 659.25]];
    for (i = 0; i < n; i++) {
      var t = i / rate, x = 0;
      for (var k = 0; k < notes.length; k++) {
        var dt = t - notes[k][0];
        if (dt < 0) continue;
        var env = Math.exp(-dt * 3.2) * Math.min(1, dt * 200);   // quick attack, bell-like decay
        var f = notes[k][1];
        x += env * (Math.sin(2 * Math.PI * f * dt) + 0.35 * Math.sin(2 * Math.PI * f * 2.01 * dt) + 0.12 * Math.sin(2 * Math.PI * f * 3.02 * dt));
      }
      v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x * 0.33)) * 32767, true);
    }
    return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  }
  var chimeUrl = null;

  function describe(err) {
    var name = err && err.name;
    if (name === 'NotAllowedError') return 'the browser blocked audio until you tap the page';
    if (name === 'NotSupportedError') return 'this browser cannot play that audio format';
    if (name === 'AbortError') return 'playback was interrupted';
    return (err && err.message) || String(err);
  }

  /** play the silent clip on the shared element; concurrent callers share one attempt */
  var silentP = null;
  function playSilent() {
    if (playingKey) return Promise.resolve(true); // already playing an Athan: clearly allowed
    if (silentP) return silentP;
    el.muted = false;
    el.src = silentUrl;
    var p = el.play();
    if (!p || !p.then) return Promise.resolve(true); // very old browsers: no promise, assume ok
    silentP = p.then(function () { silentP = null; return true; }, function (err) {
      silentP = null;
      // AbortError = something else (e.g. a Test or an Athan) took over the element: not a block
      if (err && err.name === 'AbortError') return true;
      throw err;
    });
    return silentP;
  }

  /*
   * The chosen Athan recordings are downloaded once and kept in IndexedDB so they still play
   * when the network is down. opts.athan(prayer) -> {url, name}. There are two slots: 'athan'
   * (every prayer) and 'athan-fajr' (Fajr, only when it has its own recording). Choosing
   * another recording replaces that slot's stored copy. If caching is impossible, the file
   * is streamed from its URL.
   */
  var slots = {}, athanMode = '';
  function slotKey(prayer) {
    return prayer === 'fajr' && opts.athan('fajr').url !== opts.athan().url ? 'athan-fajr' : 'athan';
  }
  function athanSource(prayer) {
    var key = slotKey(prayer), rec0 = opts.athan(prayer), src = rec0.url;
    var sl = slots[key] || (slots[key] = { url: null, p: null, src: '' });
    var tag = key === 'athan-fajr' ? 'fajr' : 'main';
    if (sl.src !== src) {                   // a different recording was chosen
      if (sl.url) { try { URL.revokeObjectURL(sl.url); } catch (e) { /* ignore */ } }
      sl.url = null; sl.p = null; sl.src = src;
    }
    if (sl.url) return Promise.resolve(sl.url);
    if (sl.p) return sl.p;
    sl.p = opts.store.get(key).then(function (rec) {
      if (rec && rec.src === src && rec.data && rec.data.byteLength > 1000) return rec;
      return fetch(src, { cache: 'no-cache' }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.arrayBuffer();
      }).then(function (buf) {
        var fresh = { src: src, type: 'audio/mpeg', data: buf, savedAt: Date.now() };
        return opts.store.put(key, fresh).then(function () { return fresh; }, function () { return fresh; });
      });
    }).then(function (rec) {
      if (sl.src !== src) return athanSource(prayer); // changed again while downloading
      sl.url = URL.createObjectURL(new Blob([rec.data], { type: rec.type }));
      athanMode = 'cached';
      status('info', rec0.name + ' ready (saved in this browser)', tag);
      return sl.url;
    }, function (err) {
      if (sl.src === src) sl.p = null;  // try caching again next time
      athanMode = 'stream';
      status('info', rec0.name + ' will stream from ' + src + ' (could not save a copy: ' + ((err && err.message) || err) + ')', tag);
      return src;
    });
    return sl.p;
  }

  /* ---------- playback ---------- */
  function play(prayer, label, eventKey) {
    return athanSource(prayer).then(function (url) {
      el.pause();
      el.src = url;
      el.currentTime = 0;
      el.volume = Math.max(0, Math.min(1, opts.getSettings().volume));
      el.muted = false;
      playingKey = eventKey || ('test|' + prayer);
      var p = el.play();
      return (p && p.then ? p : Promise.resolve()).then(function () {
        unlocked = true;
        status('playing', label + ' Athan playing (' + opts.athan(prayer).name + ')');
      });
    }).catch(function (err) {
      playingKey = null;
      if (err && err.name === 'NotAllowedError') unlocked = false;
      var msg = 'Athan for ' + label + ' could not play: ' + describe(err);
      status('error', msg);
      throw new Error(msg);
    });
  }

  function fire(ev) {
    loadFired();                        // another tab may have played it already
    if (fired[ev.key]) return;
    var s = opts.getSettings();
    if (!s.master) { mark(ev.key, 'skipped', 'automatic playback off'); return; }
    if (s.silent) { mark(ev.key, 'skipped', 'silent mode'); return; }
    if (!s.enabled[ev.prayer]) { mark(ev.key, 'skipped', ev.label + ' disabled'); return; }
    mark(ev.key, 'playing');           // recorded BEFORE playing: no double-fire
    play(ev.prayer, ev.label, ev.key).then(function () {
      mark(ev.key, 'played');
    }, function (err) {
      mark(ev.key, 'failed', err.message);
    });
  }

  /* ---------- scheduler ---------- */
  function tick() {
    var real = Date.now();
    var gap = lastTickReal ? real - lastTickReal : 0;
    lastTickReal = real;
    var t = now();
    var lateMs = opts.lateMinutes * 60000;
    var beat = readBeat();              // read before this tick writes its own

    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      if (fired[ev.key] || t < ev.at) continue;
      var late = t - ev.at;
      if (late <= lateMs) {
        fire(ev);
        break; // at most one Athan per tick
      }
      // Too late to play. Events already past when this page opened are ignored (a
      // reload or a late start is not a miss). "Missed" needs proof that the time came
      // while this page was open but not running: no copy of the page in this browser
      // left a heartbeat after the Adhan time (device asleep, tab frozen).
      if (ev.at < startedAt) continue;
      if (beat > ev.at) {
        mark(ev.key, 'skipped', 'this copy of the page was paused; another copy was running at ' + hms(beat));
      } else {
        mark(ev.key, 'missed', 'the page was paused from ' + hms(beat) + ' until ' + hms(t) +
          ' (device asleep or browser paused the tab), ' + Math.round(late / 60000) + ' min after the Adhan');
      }
    }
    try { localStorage.setItem(LS_BEAT, String(t)); } catch (e) { /* ignore */ }

    if (gap > 5000 && opts.onWake) opts.onWake(gap);

    if (unlocked && !playingKey && real - lastProbe > PROBE_EVERY_MS) {
      lastProbe = real;
      playSilent().then(function () {
        if (lastError && /blocked/.test(lastError)) status('ok', 'Audio available');
      }, function (err) {
        if (err && err.name !== 'NotAllowedError') return;
        unlocked = false;
        status('error', 'Scheduled Athan is at risk: ' + describe(err) + '. Tap anywhere on the page or “Allow audio” to allow sound again.');
      });
    }
  }

  root.AthanEngine = {
    /**
     * opts: { clock(), getSettings() -> {master, silent, enabled:{}, volume}, athan(prayer) -> {url, name}, store,
     *         onStatus(kind,msg,slot), onFired(key,rec), onWake(gapMs), lateMinutes, fmtTime(ms) }
     */
    init: function (o) {
      if (el) return; // never re-create
      opts = o;
      if (o.storageSuffix) { LS_FIRED += o.storageSuffix; LS_BEAT += o.storageSuffix; }
      el = document.createElement('audio');
      el.setAttribute('preload', 'auto');
      el.setAttribute('playsinline', '');
      el.style.display = 'none';
      document.body.appendChild(el);
      silentUrl = makeSilentWav();
      loadFired();
      startedAt = now();
      beatAtStart = readBeat();
      el.addEventListener('ended', function () {
        if (playingKey) status('idle', 'Athan finished');
        playingKey = null;
      });
      el.addEventListener('error', function () {
        if (!playingKey) return;
        var code = el.error ? el.error.code : 0;
        var msg = code === 4 ? 'file format not supported by this browser' : 'media error ' + code;
        status('error', 'Athan could not play: ' + msg);
        if (fired[playingKey]) mark(playingKey, 'failed', msg);
        playingKey = null;
      });
      document.addEventListener('visibilitychange', function () { if (!document.hidden) tick(); });
      window.addEventListener('storage', function (e) { if (e.key === LS_FIRED) loadFired(); });
      tickTimer = setInterval(tick, 1000);
    },

    /** Try to start audio without a gesture (allowed by some browsers/settings). */
    probe: function () {
      return playSilent().then(function () { unlocked = true; lastProbe = Date.now(); return true; },
        function () { unlocked = false; return false; });
    },

    /** Call synchronously from a click/tap handler. */
    unlock: function () {
      return playSilent().then(function () {
        unlocked = true; lastProbe = Date.now();
        status('ok', 'Athan audio enabled');
        return true;
      }, function (err) {
        unlocked = false;
        status('error', 'Audio could not be enabled: ' + describe(err));
        return false;
      });
    },

    /** Replace upcoming events (from a schedule refresh). Keys already fired stay fired. */
    setEvents: function (list) {
      events = list.slice().sort(function (a, b) { return a.at - b.at; });
      tick();
    },

    /** After the user re-enables audio: replay an Athan that failed within the late window. */
    retryRecentFailed: function () {
      var t = now(), lateMs = opts.lateMinutes * 60000;
      for (var i = events.length - 1; i >= 0; i--) {
        var ev = events[i], f = fired[ev.key];
        if (f && f.status === 'failed' && t >= ev.at && t - ev.at <= lateMs) {
          delete fired[ev.key];
          saveFired();               // persist, since fire() re-reads storage
          fire(ev);
          return true;
        }
      }
      return false;
    },

    /** prayer: optional ('fajr' tests the Fajr recording) */
    testPlay: function (label, prayer) { return play(prayer || 'test', label || 'Test', null); },
    /** Short chime (iqamah / sunrise reminder) on the same unlocked element.
        Never interrupts an Athan. Resolves true if it played. */
    chime: function () {
      if (playingKey) return Promise.resolve(false);
      if (!chimeUrl) chimeUrl = makeChimeWav();
      el.pause();
      el.src = chimeUrl;
      el.currentTime = 0;
      el.volume = Math.max(0, Math.min(1, opts.getSettings().volume));
      el.muted = false;
      var p = el.play();
      if (!p || !p.then) return Promise.resolve(true);
      return p.then(function () { unlocked = true; return true; }, function (err) {
        if (err && err.name === 'NotAllowedError') {
          unlocked = false;
          status('error', 'Reminder chime could not play: ' + describe(err) + '. Tap anywhere on the page or “Allow audio” to allow sound again.');
        }
        return false;
      });
    },
    stop: function () { el.pause(); playingKey = null; status('idle', 'Stopped'); },
    setVolume: function (v) { el.volume = Math.max(0, Math.min(1, v)); },
    athanMode: function () { return athanMode; },
    firedStatus: function (key) { return fired[key] || null; },
    /** when a copy of this page last ran before this one started (0 = never) */
    lastSeenBefore: function () { return beatAtStart; },
    isUnlocked: function () { return unlocked; },
    isPlaying: function () { return !!playingKey; },
    lastError: function () { return lastError; },
    /** download + keep the recordings now (every prayer, then Fajr if it has its own) */
    preload: function () {
      return athanSource('test').then(function () {
        if (slotKey('fajr') === 'athan') { opts.store.remove('athan-fajr'); return null; }
        return athanSource('fajr');
      });
    }
  };
})(this);
