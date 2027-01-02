/*
 * Masjidal / AthanPlus Prayer Times & Athan Display — https://github.com/sacmusevents/masjidal-athanplus-display
 * data.js — schedule store. Fetches, validates, caches and refreshes the
 * masjid's timetable. It NEVER touches audio; it only notifies listeners
 * through onUpdate(fn) when the schedule or its status changes.
 *
 * Source order:  live Masjidal API  →  data/schedule.json snapshot  →  last good copy (localStorage)
 */
(function (root) {
  'use strict';
  var C = root.AthanCore, CFG = root.ATHAN_CONFIG;
  var suffix = '';         // '.test' in ?now= test mode
  var LS_DAYS, LS_META;    // per-masjid keys, set by setKeys()

  var days = {};           // ymd -> day (merged, validated)
  var jumuahWidget = [];   // from snapshot (widget lists Jumu'ah 3, API does not)
  var meta;
  function freshMeta() {
    return {
      source: 'none',      // 'live' | 'snapshot' | 'cache' | 'none'
      lastLiveOk: 0,       // epoch ms of last successful live fetch
      lastAttempt: 0,
      lastError: '',
      offlineSince: 0,
      snapshotGenerated: ''
    };
  }
  meta = freshMeta();
  var listeners = [];
  var timer = null, failures = 0, inFlight = null;
  var generation = 0;      // bumped on masjid change; late responses for the old masjid are dropped
  var monthCache = {};     // "YYYY-MM" -> {days, fetched}
  var clockFn = function () { return Date.now(); };

  function setKeys() {
    LS_DAYS = 'athan.schedule.v2.' + CFG.MASJID_ID + suffix;
    LS_META = 'athan.scheduleMeta.v2.' + CFG.MASJID_ID + suffix;
  }
  function scheduleUrl(id) {
    return id === CFG.DEFAULT_MASJID_ID ? CFG.SNAPSHOT_URL : CFG.SNAPSHOT_URL.replace(/schedule\.json$/, 'schedules/') + encodeURIComponent(id) + '.json';
  }

  function emit(reason) {
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](reason); } catch (e) { if (root.console) console.error(e); }
    }
  }

  function save() {
    try {
      // keep only a sliding window so localStorage stays small over weeks
      var today = todayYmd(), keep = {};
      Object.keys(days).forEach(function (d) {
        if (d >= C.addDays(today, -3) && d <= C.addDays(today, 70)) keep[d] = days[d];
      });
      days = keep;
      localStorage.setItem(LS_DAYS, JSON.stringify({ days: days, jumuahWidget: jumuahWidget }));
      localStorage.setItem(LS_META, JSON.stringify(meta));
    } catch (e) { /* storage full / private mode: keep in memory */ }
  }

  function loadCache() {
    try {
      var raw = JSON.parse(localStorage.getItem(LS_DAYS) || 'null');
      if (raw && raw.days) { days = raw.days; jumuahWidget = raw.jumuahWidget || []; }
      var m = JSON.parse(localStorage.getItem(LS_META) || 'null');
      if (m) { for (var k in m) if (m.hasOwnProperty(k)) meta[k] = m[k]; }
      if (Object.keys(days).length) meta.source = 'cache';
    } catch (e) { /* ignore corrupt cache */ }
  }

  function todayYmd() { return C.zonedParts(clockFn(), CFG.TIMEZONE).ymd; }

  function merge(newDays) {
    var n = 0;
    Object.keys(newDays).forEach(function (d) {
      if (C.validDay(newDays[d])) { days[d] = newDays[d]; n++; }
    });
    return n;
  }

  function fetchJson(url, timeoutMs) {
    // AbortController is missing on some very old TV browsers; fall back to a race.
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t;
    var timeout = new Promise(function (_, reject) {
      t = setTimeout(function () { if (ctrl) ctrl.abort(); reject(new Error('timeout')); }, timeoutMs || 15000);
    });
    var req = fetch(url, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
    return Promise.race([req, timeout]).then(function (v) { clearTimeout(t); return v; },
      function (e) { clearTimeout(t); throw e; });
  }

  function rangeUrl(from, to) {
    return CFG.API_RANGE + '?masjid_id=' + encodeURIComponent(CFG.MASJID_ID) +
      '&from_date=' + from + '&to_date=' + to;
  }

  function fetchLive() {
    var t = todayYmd();
    return fetchJson(rangeUrl(C.addDays(t, -CFG.FETCH_DAYS_BACK), C.addDays(t, CFG.FETCH_DAYS_AHEAD)))
      .then(function (json) {
        var got = C.normalizeRange(json);
        if (!C.validDay(got[t])) throw new Error('API returned no valid times for today');
        return got;
      });
  }

  function fetchSnapshot() {
    var gen = generation;
    var url = scheduleUrl(CFG.MASJID_ID);
    return fetchJson(url + '?t=' + Math.floor(clockFn() / 60000), 10000).catch(function (error) {
      if (url.charAt(0) !== '/') throw error;
      return fetchJson(url.slice(url.indexOf('data/')), 5000);
    }).then(function (snap) {
      if (gen !== generation || !snap || !snap.days) throw new Error('snapshot malformed');
      if (snap.masjid_id !== CFG.MASJID_ID) throw new Error('snapshot is for another masjid');
      if (Date.parse(snap.generated_at) < Date.parse(meta.snapshotGenerated)) throw new Error('Older snapshot');
      meta.widgetChecked = snap.widget_checked_on || '';
      if (snap.jumuah_widget && snap.jumuah_widget.length) jumuahWidget = snap.jumuah_widget;
      meta.snapshotGenerated = snap.generated_at || '';
      return snap.days;
    });
  }

  function scheduleNext() {
    if (timer) clearTimeout(timer);
    var mins;
    if (failures > 0) {
      mins = CFG.RETRY_MINUTES[Math.min(failures - 1, CFG.RETRY_MINUTES.length - 1)];
    } else {
      mins = CFG.REFRESH_MINUTES + (Math.random() * 10 - 5);
    }
    timer = setTimeout(function () { refresh('timer'); }, mins * 60000);
    meta.nextRefresh = Date.now() + mins * 60000;
  }

  /**
   * Refresh from the network. Never discards the last valid schedule: new data is
   * merged in only after validation. Concurrent calls share one request.
   */
  function refresh(reason) {
    if (inFlight) return inFlight;
    var gen = generation;
    meta.lastAttempt = Date.now();
    // the snapshot is fetched every time too (same origin, cheap) for Jumu'ah 3 + fallback
    var snapP = fetchSnapshot().then(function (d) { return d; }, function () { return null; });
    inFlight = fetchLive().then(function (got) {
      if (gen !== generation) return null;
      merge(got);
      meta.source = 'live';
      meta.lastLiveOk = Date.now();
      meta.lastError = '';
      meta.offlineSince = 0;
      failures = 0;
      return snapP;
    }, function (err) {
      failures++;
      meta.lastError = (err && err.message) || String(err);
      if (!meta.offlineSince) meta.offlineSince = Date.now();
      if (gen !== generation) return null;
      return snapP.then(function (snapDays) {
        var t = todayYmd(), hadToday = C.validDay(days[t]);
        if (snapDays) {
          var stamp = Date.parse(meta.snapshotGenerated);
          var newer = stamp > meta.lastLiveOk;
          var add = {};
          Object.keys(snapDays).forEach(function (d) { if (newer || !days[d]) add[d] = snapDays[d]; });
          merge(add);
          if (newer && meta.widgetChecked && C.validDay(snapDays[t]) && Math.abs(Date.now() - stamp) < 48 * 3600000) {
            meta.source = 'widget';
            failures = 0;
            return null;
          }
        }
        meta.source = hadToday ? 'cache' : (C.validDay(days[t]) ? 'snapshot' : 'none');
        return null;
      });
    }).then(function () {
      if (gen !== generation) return; // masjid changed meanwhile; a new refresh is running
      save();
      inFlight = null;
      scheduleNext();
      monthCache = {}; // monthly view re-fetches on its next render
      emit(reason || 'refresh');
    }, function (e) {
      if (gen !== generation) return;
      inFlight = null;
      scheduleNext();
      emit('error');
    });
    return inFlight;
  }

  /** Month view: live range for the whole month; falls back to whatever days we hold. */
  function getMonth(y, m) {
    var key = CFG.MASJID_ID + '|' + y + '-' + C.pad(m);
    var ym = y + '-' + C.pad(m), from = ym + '-01', to = ym + '-' + C.pad(C.daysInMonth(y, m));
    var cached = monthCache[key];
    if (cached && Date.now() - cached.fetched < 30 * 60000) return Promise.resolve(cached);
    var saved = {};
    Object.keys(days).forEach(function (d) { if (d >= from && d <= to && C.validDay(days[d])) saved[d] = days[d]; });
    if (meta.source === 'widget' && Object.keys(saved).length === C.daysInMonth(y, m)) {
      return Promise.resolve({ days: saved, fetched: 0, source: 'widget' });
    }
    return fetchJson(rangeUrl(from, to)).then(function (json) {
      var got = C.normalizeRange(json);
      if (!Object.keys(got).some(function (d) { return d >= from && d <= to && C.validDay(got[d]); })) throw new Error('Empty timetable');
      var res = { days: got, fetched: Date.now(), source: 'live' };
      monthCache[key] = res;
      return res;
    }).catch(function () {
      // A successful HTTP response can still contain an API error.
      var fallback = saved;
      return fetchSnapshot().then(function (snap) {
        Object.keys(snap).forEach(function (d) { if (d >= from && d <= to && (!fallback[d] || (Date.parse(meta.snapshotGenerated) > meta.lastLiveOk && C.validDay(snap[d])))) fallback[d] = snap[d]; });
        return { days: fallback, fetched: 0, source: 'offline' };
      }, function () { return { days: fallback, fetched: 0, source: 'offline' }; });
    });
  }

  root.AthanData = {
    init: function (opts) {
      if (opts && opts.clock) clockFn = opts.clock;
      if (opts && opts.storageSuffix) suffix = opts.storageSuffix;
      setKeys();
      loadCache();
      if (!opts || !opts.pageOnly) return refresh('init');
      // A page-only refresh never calls the upstream API. Recover a missing
      // local day from the published per-masjid snapshot when possible.
      scheduleNext();
      if (C.validDay(days[todayYmd()])) return Promise.resolve();
      var gen = generation;
      return fetchSnapshot().then(function (snapshot) {
        if (gen !== generation || !C.validDay(snapshot[todayYmd()])) return;
        var missing = {};
        Object.keys(snapshot).forEach(function (d) {
          if (!C.validDay(days[d])) missing[d] = snapshot[d];
        });
        merge(missing);
        meta.source = 'snapshot';
        save();
        emit('page-only');
      }, function () { /* Keep the existing Retry action available. */ });
    },
    /** switch to the masjid now in ATHAN_CONFIG: drop old data, load its cache, fetch live */
    useMasjid: function () {
      generation++;
      if (timer) clearTimeout(timer);
      inFlight = null; failures = 0;
      days = {}; jumuahWidget = []; monthCache = {}; meta = freshMeta();
      setKeys();
      loadCache();
      emit('masjid-change');
      return refresh('masjid-change');
    },
    /** check that an ID exists; resolves {date} = the masjid's own "today" per Masjidal */
    probeMasjid: function (id) {
      return fetchJson('https://masjidal.com/api/v1/time?masjid_id=' + encodeURIComponent(id), 15000).then(function (j) {
        if (!j || j.status !== 'success' || !j.data || !j.data.salah) {
          throw new Error(j && j.message && j.message.length ? j.message.join('; ') : 'Masjidal did not recognise this ID');
        }
        return { date: j.data.date || '' };
      }).catch(function (err) {
        return fetchJson(scheduleUrl(id), 10000).catch(function () { throw err; }).then(function (snap) {
          if (snap.masjid_id !== id || !snap.days || !C.validDay(snap.days[todayYmd()])) throw err;
          return { date: todayYmd() };
        });
      });
    },
    refresh: refresh,
    onUpdate: function (fn) { listeners.push(fn); },
    getDay: function (ymd) { return days[ymd] || null; },
    getMonth: getMonth,
    jumuahWidget: function () { return jumuahWidget.slice(); },
    meta: function () { return meta; },
    todayYmd: todayYmd
  };
})(this);
