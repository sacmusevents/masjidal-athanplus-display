/*
 * Masjidal / AthanPlus Prayer Times & Athan Display — https://github.com/sacmusevents/masjidal-athanplus-display
 * app.js — UI glue. Wires AthanData (schedule) and AthanEngine (audio) together
 * without coupling them: schedule updates are turned into a plain event list
 * and handed to the engine with setEvents().
 */
(function () {
  'use strict';
  var C = window.AthanCore, CFG = window.ATHAN_CONFIG, D = window.AthanData,
      E = window.AthanEngine, S = window.AthanStore, M = window.AthanMasjid;
  function tz() { return CFG.TIMEZONE; } // active masjid's zone (can change at runtime)
  var LABEL = { fajr: 'Fajr', sunrise: 'Sunrise', dhuhr: 'Dhuhr', asr: 'Asr', maghrib: 'Maghrib', isha: 'Isha' };
  var LS_SETTINGS = 'athan.settings.v1';

  function $(id) { return document.getElementById(id); }

  /* The outer frame (index.html), when the app runs inside it. It holds full screen and is
     never reloaded, so full screen survives the watchdog and "Reload" (which reload
     only this app). Full screen, the address bar and the tab title go through it. */
  var SHELL = (function () {
    try { if (window.parent !== window && window.parent.ATHAN_SHELL && window.parent.document) return window.parent; } catch (e) { /* other origin */ }
    return null;
  })();
  var TOPWIN = SHELL || window, FSDOC = TOPWIN.document;
  // an outer page that chooses the masjid itself (e.g. the Sacramento picker) sets ATHAN_PICKER:
  // the masjid always stays in the URL, there is no "from this link" banner and no masjid form here
  // the Android app adds "AthanDisplayApp/<version>" to its user agent; it is already full screen
  var IN_APP = /\bAthanDisplayApp\//.test(navigator.userAgent || '');
  if (IN_APP) document.documentElement.classList.add('in-app');
  var PICKER = (function () { try { return !!(SHELL && SHELL.ATHAN_PICKER); } catch (e) { return false; } })();
  function setTitle(t) { document.title = t; if (SHELL) SHELL.document.title = t; }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  /* ---------- clock (with ?now=YYYY-MM-DDTHH:MM[:SS] masjid-time override for testing) ---------- */
  var offset = 0;
  (function () {
    var m = /[?&]now=([^&]+)/.exec(location.search);
    if (!m) return;
    var v = decodeURIComponent(m[1]).match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
    if (!v) return;
    offset = C.zonedToEpoch(v[1], v[2] + ':' + v[3], tz()) + (+(v[4] || 0)) * 1000 - Date.now();
  })();
  function now() { return Date.now() + offset; }
  function masjidNow() { return C.zonedParts(now(), tz()); }

  /* ---------- settings (localStorage; survive reloads and browser restarts) ----------
     One schema: each key has its default and a validator. Objects are maps whose every
     entry uses the validator. Anything missing or invalid in storage falls back to the default. */
  function isBool(v) { return typeof v === 'boolean'; }
  function inRange(lo, hi) { return function (v) { return typeof v === 'number' && v >= lo && v <= hi; }; }
  function oneOf(list) { return function (v) { return list.indexOf(v) >= 0; }; }
  function perPrayer(v, ids) { var o = {}; ids.forEach(function (k) { o[k] = v; }); return o; }
  var CUE_IDS = ['fajr', 'duha', 'dhuhr', 'asr', 'maghrib', 'isha', 'jumuah1', 'jumuah2', 'jumuah3'];
  var RECORDINGS = CFG.ATHAN_RECORDINGS || [];
  var FAJR_RECORDINGS = CFG.FAJR_RECORDINGS || [];
  var tvDevice = new URLSearchParams(location.search).get('tv') === '1' || /smart[- ]?tv|hbbtv|googletv|google tv|android tv|androidtv|tizen.+tv|web0s|webos.+tv|netcast|viera|bravia|\baft[a-z0-9]+\b|fire tv|crkey|roku|\bTV\b/i.test(navigator.userAgent);
  var layouts = ['classic','distance','xl'], palettes = Array.from($('palettePick').options, function (o) { return o.value; });
  var viewParams = new URLSearchParams(location.search);
  var makkah = viewParams.get('makkah') === '1';
  var SCHEMA = {
    layout: [tvDevice ? 'distance' : 'classic', oneOf(layouts)],
    palette: [tvDevice ? 'stone' : 'original', oneOf(palettes)],
    enabled:   [perPrayer(true, C.PRAYERS), isBool], // Athan per prayer (there is no master switch: turn each off with its bell)
    athan:     [CFG.ATHAN_DEFAULT, oneOf(RECORDINGS.map(function (r) { return r.id; }))],
    athanFajr: [CFG.FAJR_DEFAULT || 'same', oneOf(['same'].concat(FAJR_RECORDINGS.map(function (r) { return r.id; })))], // 'same' = the recording above
    volume:    [0.8, inRange(0, 1)],
    wakeLock:  [true, isBool],                       // always on (no setting): the screen stays awake while the page is visible
    watchdog:  [true, isBool],
    // iqamah reminder (countdown + chime) per prayer, Duha and each Jumu'ah
    cue:       [{ fajr: true, duha: false, dhuhr: true, asr: true, maghrib: true, isha: true, jumuah1: false, jumuah2: false, jumuah3: false }, isBool],
    cueMode:   ['all', oneOf(['all', 'custom'])],    // one countdown length for all, or one per reminder
    cueMinutes:[1, inRange(1, 60)],
    cueEach:   [perPrayer(1, CUE_IDS), inRange(1, 120)],
    duhaMinutes: [15, oneOf([10, 15, 20, 25, 30])],
    iqChange:  [true, isBool],
    forbidWarn: [false, isBool],                       // see-through warning from sunrise until Duha, with a countdown                        // Fajr / Isha Iqamah different from the day before: orange + "changed"  // Duha = the masjid's sunrise + this many minutes
    // screen care (dhikr display against burn-in)
    dhikr:     [true, isBool],
    dhikrNight:[true, isBool],
    dhikrEvery:[CFG.DHIKR_EVERY_MIN || 30, oneOf([15, 30, 60])],
    dhikrSeeThrough: [true, isBool],                 // night and manual display: see-through
    brightness:[80, oneOf([0, 40, 60, 80, 100])],
    clockMode: [0, oneOf([0, 1, 2, 3])],
    theme:     ['auto', oneOf(['auto', 'light', 'dark'])], // auto = light from the masjid's sunrise until Maghrib, dark at night
    silent:    [false, isBool],                      // silent mode: no Athan, no chimes (shown at the top while on)             // tap the clock: 0 big + seconds, 1 big, 2 small, 3 small + seconds    // Fully Kiosk Browser only; 0 = leave as the device sets it
    cueDefaults: [2, oneOf([2])]                     // version of the reminder defaults (2: Sunrise/Jumu'ah off)
  };
  function readSettings(saved) {
    var out = {};
    Object.keys(SCHEMA).forEach(function (k) {
      var def = SCHEMA[k][0], ok = SCHEMA[k][1], got = saved ? saved[k] : undefined;
      if (def && typeof def === 'object') {
        out[k] = {};
        Object.keys(def).forEach(function (id) { out[k][id] = got && ok(got[id]) ? got[id] : def[id]; });
      } else out[k] = ok(got) ? got : def;
    });
    return out;
  }
  var settings;
  (function () {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(LS_SETTINGS) || 'null'); } catch (e) { saved = null; }
    settings = readSettings(saved);
    // Migrate the active layout's old preference once. Layout changes now preserve emphasis.
    if (distance() && (!saved || saved.distanceClock !== undefined || saved.clockMode === undefined)) {
      settings.clockMode = saved && SCHEMA.clockMode[1](saved.distanceClock) ? saved.distanceClock : 1;
    }
    settings.wakeLock = true; // no longer a setting: always keep the screen awake
    if (saved && saved.master === false) { // the master switch is gone: carry an "all off" choice onto each prayer
      C.PRAYERS.forEach(function (p) { settings.enabled[p] = false; });
      saveSettings();
    }
    if (saved && saved.cue && saved.cueDefaults !== 2) { // saved under the old defaults: Sunrise and Jumu'ah now start off
      settings.cue.jumuah1 = settings.cue.jumuah2 = settings.cue.jumuah3 = false;
      saveSettings();
    }
  })();
  function layout() { var q = viewParams.get('layout'); return layouts.indexOf(q) >= 0 ? q : settings.layout; }
  function palette() { if (makkah && viewParams.get('overlay') !== 'fade') return 'original'; var q = viewParams.get('palette'); if (q === 'redwood') return 'sage'; return palettes.indexOf(q) >= 0 ? q : settings.palette; }
  function distance() { return layout() !== 'classic'; }
  function viewChanged(key, value) {
    settings[key] = value;
    viewParams.delete(key);
    [window].concat(SHELL ? [SHELL] : []).forEach(function (w) {
      var url = new URL(w.location.href); url.searchParams.delete(key);
      w.history.replaceState(w.history.state, '', url.href);
    });
    saveSettings(); applyTheme(); applyClockMode(); renderTopButtons(); renderClock();
  }
  function saveSettings() { try { localStorage.setItem(LS_SETTINGS, JSON.stringify(settings)); } catch (e) { /* ignore */ } }
  /** the recording for a prayer: Fajr uses settings.athanFajr unless it is 'same' */
  function currentRecording(prayer) {
    var i;
    if (prayer === 'fajr' && settings.athanFajr !== 'same') {
      for (i = 0; i < FAJR_RECORDINGS.length; i++) if (FAJR_RECORDINGS[i].id === settings.athanFajr) return FAJR_RECORDINGS[i];
    }
    for (i = 0; i < RECORDINGS.length; i++) if (RECORDINGS[i].id === settings.athan) return RECORDINGS[i];
    return RECORDINGS[0];
  }

  /* ---------- activity log ----------
     Saved in this browser (last 3 days, at most LOG_MAX lines), so it survives reloads and
     shows what happened around a missed Athan. */
  var LOG_KEY = 'athan.log.v1' + (offset ? '.test' : ''), LOG_MAX = 300, logLines = null;
  function fmtTime(ms) {
    var p = C.zonedParts(ms, tz());
    return C.to12h(C.pad(p.h) + ':' + C.pad(p.mi)).replace(' ', ':' + C.pad(p.s) + ' ');
  }
  function logRow(r) {
    var p = C.zonedParts(r.t, tz());
    return el('li', r.e ? 'err' : '', C.pad(p.m) + '/' + C.pad(p.d) + ' ' + C.to12h(C.pad(p.h) + ':' + C.pad(p.mi)) + ' — ' + r.s);
  }
  function loadLog() {
    try { logLines = JSON.parse(localStorage.getItem(LOG_KEY) || '[]') || []; } catch (e) { logLines = []; }
    var cutoff = now() - 3 * 86400000;
    logLines = logLines.filter(function (r) { return r && r.t >= cutoff && typeof r.s === 'string'; }).slice(-LOG_MAX);
    var ol = $('log');
    for (var i = 0; i < logLines.length; i++) ol.insertBefore(logRow(logLines[i]), ol.firstChild);
  }
  function log(msg, isErr) {
    if (!logLines) loadLog();
    var r = { t: now(), s: String(msg), e: isErr ? 1 : 0 }, ol = $('log');
    logLines.push(r);
    ol.insertBefore(logRow(r), ol.firstChild);
    while (logLines.length > LOG_MAX) { logLines.shift(); ol.removeChild(ol.lastChild); }
    try { localStorage.setItem(LOG_KEY, JSON.stringify(logLines)); } catch (e) { /* full: keep it on screen only */ }
  }
  window.addEventListener('error', function (e) { log('Script error: ' + (e.message || e), true); });

  /* ---------- banners ---------- */
  /* Every banner has a × button. A dismissed banner stays hidden until its message
     changes (a new, different problem shows again) or the page reloads. */
  var dismissed = {};
  function setBanner(id, kind, text, btnText, onBtn) {
    var box = $('banners'), b = document.getElementById('banner-' + id);
    if (!text) delete dismissed[id];
    if (!text || dismissed[id] === text) { if (b) box.removeChild(b); return; }
    if (b && b.getAttribute('data-text') === text) return; // unchanged: keep focus and buttons as they are
    if (!b) { b = el('div'); b.id = 'banner-' + id; box.appendChild(b); }
    b.className = 'banner ' + kind;
    b.setAttribute('data-text', text);
    b.innerHTML = '';
    b.appendChild(el('span', 'banner-text', text));
    var acts = el('span', 'banner-acts');
    if (btnText) {
      var btn = el('button', 'btn btn-primary btn-sm', btnText);
      btn.type = 'button';
      btn.setAttribute('data-unlock', '');
      btn.addEventListener('click', onBtn);
      acts.appendChild(btn);
    }
    var x = el('button', 'banner-x', '×');
    x.type = 'button';
    x.title = 'Dismiss';
    x.setAttribute('aria-label', 'Dismiss this message');
    x.setAttribute('data-unlock', ''); // closing a message must not count as "enable audio"
    x.addEventListener('click', function () {
      dismissed[id] = text;
      if (b.parentNode) b.parentNode.removeChild(b);
    });
    acts.appendChild(x);
    b.appendChild(acts);
  }

  /* ---------- schedule -> events ---------- */
  function dayEvents(ymd) {
    var day = D.getDay(ymd), out = [];
    if (!day) return out;
    C.PRAYERS.forEach(function (p) {
      if (!day.adhan[p]) return;
      out.push({ key: ymd + '|' + p, prayer: p, label: LABEL[p], date: ymd,
        at: C.zonedToEpoch(ymd, day.adhan[p], tz()),
        iqamahAt: day.iqamah[p] ? C.zonedToEpoch(ymd, day.iqamah[p], tz()) : null,
        adhan: day.adhan[p], iqamah: day.iqamah[p] });
    });
    return out;
  }
  var upcoming = []; // yesterday..+2 days, for countdown & scheduler
  var cues = [];     // iqamah / sunrise / Jumu'ah reminders, yesterday..tomorrow

  var CUE_LABEL = { fajr: 'Fajr iqamah', duha: 'Duha', dhuhr: 'Dhuhr iqamah', asr: 'Asr iqamah', maghrib: 'Maghrib iqamah',
    isha: 'Isha iqamah', jumuah1: 'Jumu\'ah 1', jumuah2: 'Jumu\'ah 2', jumuah3: 'Jumu\'ah 3' };
  /** "06:58" + 15 -> "07:13" */
  function addMin(hhmm, m) {
    var x = parseInt(hhmm.slice(0, 2), 10) * 60 + parseInt(hhmm.slice(3, 5), 10) + m;
    return C.pad(Math.floor(x / 60) % 24) + ':' + C.pad(x % 60);
  }
  /** Duha begins settings.duhaMinutes after the masjid's own published sunrise (not a calculated time) */
  function duhaTime(day) { return day && day.adhan.sunrise ? addMin(day.adhan.sunrise, settings.duhaMinutes) : ''; }

  /** the day-before Iqamah when Fajr's or Isha's on ymd differs from it (masjids move these often), else '' */
  function iqamahChangedFrom(ymd, p) {
    if (!settings.iqChange || (p !== 'fajr' && p !== 'isha')) return '';
    var d = D.getDay(ymd), y = D.getDay(C.addDays(ymd, -1));
    return d && y && d.iqamah[p] && y.iqamah[p] && d.iqamah[p] !== y.iqamah[p] ? y.iqamah[p] : '';
  }
  /** orange time + a small "changed" tag; the tooltip says what it was the day before */
  function markChanged(node, was) {
    node.classList.add('iq-changed');
    node.title = 'Changed: the day before it was ' + C.to12h(was);
    node.appendChild(el('span', 'chg', 'changed'));
  }

  /** reminders for one day; times are the masjid's own (iqamah, Jumu'ah; Duha = sunrise + offset) */
  function dayCues(ymd) {
    var day = D.getDay(ymd), out = [];
    if (!day) return out;
    var fri = C.weekday(ymd) === 5, jt = fri ? jumuahTimes(day) : [];
    function add(id, hhmm, title, before, msg, info) {
      if (!hhmm) return;
      out.push({ id: id, key: 'cue|' + ymd + '|' + id, at: C.zonedToEpoch(ymd, hhmm, tz()), title: title, before: before,
        msg: msg, info: info });
    }
    var SILENT = '\uD83D\uDCF5'; // 📵 under the Iqamah name: phones off
    var du = duhaTime(day);
    if (du) add('duha', du, 'Duha time', 'Duha in', '', 'Sunrise ' + C.to12h(day.adhan.sunrise) + '  ·  Duha ' + C.to12h(du));
    C.PRAYERS.forEach(function (p) {
      if (p === 'dhuhr' && jt.length) return; // on Friday Jumu'ah replaces the Dhuhr iqamah
      add(p, day.iqamah[p], LABEL[p] + ' Iqamah', LABEL[p] + ' iqamah in', SILENT,
        LABEL[p] + '  ·  Adhan ' + C.to12h(day.adhan[p]) + '  ·  Iqamah ' + C.to12h(day.iqamah[p]));
    });
    jt.forEach(function (x, i) {
      var n = jt.length > 1 ? ' ' + (i + 1) : '';
      add('jumuah' + (i + 1), x, 'Jumu\'ah' + n, 'Jumu\'ah' + n + ' in', SILENT, 'Jumu\'ah' + n + '  ·  ' + C.to12h(x));
    });
    return out;
  }
  function rebuildEvents() {
    momentsCache = null;
    var t = D.todayYmd(), list = [];
    for (var k = -1; k <= 2; k++) list = list.concat(dayEvents(C.addDays(t, k)));
    upcoming = list;
    var cl = [];
    for (var j = -1; j <= 1; j++) cl = cl.concat(dayCues(C.addDays(t, j)));
    cues = cl.sort(function (a, b) { return a.at - b.at; });
    E.setEvents(list.map(function (e) { return { key: e.key, prayer: e.prayer, label: e.label, at: e.at }; }));
  }

  /* ---------- rendering ---------- */
  var renderedYmd = '';

  /* API gives Jumu'ah 1-2 per day; the masjid widget may list more (e.g. Jumu'ah 3).
     Extra widget times are added only when the widget's first entries agree with the
     API for that day, so a stale widget list can never add wrong times. */
  function jumuahTimes(day) {
    var api = (day && day.jumuah ? day.jumuah.slice() : []), w = D.jumuahWidget();
    if (!api.length) return w;
    for (var i = 0; i < api.length; i++) if (w[i] !== api[i]) return api;
    return api.concat(w.slice(api.length));
  }

  /** "18:03" -> <tag>6:03<small>PM</small></tag> (small AM/PM, like the AthanPlus app) */
  function timeCell(tag, cls, hhmm) {
    var c = el(tag, cls), t = hhmm ? C.to12h(hhmm) : '';
    var m = /^(.*\S)\s*(AM|PM)$/.exec(t);
    if (!t) c.textContent = hhmm === '' ? '' : '—';
    else if (m) { c.appendChild(document.createTextNode(m[1])); c.appendChild(el('small', '', m[2])); }
    else c.textContent = t;
    return c;
  }

  /* ---------- edit mode ----------
     The page is a display first. Controls marked data-edit (bells, theme, silent, the clock's
     size tap, the prayer-times × and list icon) only act while html.edit is set; the pencil
     under the cards turns it on and opens the page buttons, its × turns it off. Leaving edit
     mode sets html.calm: those controls stay hidden until the pencil is
     held again. Dismiss buttons (Athan, reminders, screensaver, warnings) always work. */
  function isEditing() { return document.documentElement.classList.contains('edit'); }
  function isLocked() { return document.documentElement.classList.contains('locked'); } // the resting state when not editing
  function lockKey() { return 'athan.locked.v1' + (offset ? '.test' : ''); }
  function chooseLock(locked) {
    try {
      if (locked) sessionStorage.setItem(lockKey(), '1');
      else sessionStorage.removeItem(lockKey());
    } catch (e) {}
    setEdit(!locked);
  }
  function setEdit(on, quiet) {
    var d = document.documentElement, b = $('moreBtn');
    d.classList.toggle('edit', on);
    d.classList.toggle('calm', !on);
    d.classList.toggle('locked', !on);               // not editing = locked: no scroll, orientation held
    $('actions').classList.toggle('open', on);
    b.setAttribute('aria-expanded', String(on));
    b.setAttribute('aria-label', on ? 'Exit edit mode' : 'Hold to unlock'); b.title = on ? 'Exit edit mode' : 'Hold to unlock';
    $('moreLbl').textContent = on ? 'Exit edit mode' : 'Hold to unlock';
    b.classList.add('show-lbl');
    if (!on) { closePanel('btnSettings', 'settings'); closePanel('btnMonthly', 'monthly'); } // locking closes panels so none is left inert
    if (on) { peekTimes(false); unlockOrientation(); } else { window.scrollTo(0, 0); lockOrientation(); }
    if (!quiet) log(on ? 'Edit mode on' : 'Screen locked');
  }
  /* Peek: with the prayer times hidden and outside edit mode, a tap on the clock card slides the
     prayer-times card up as a sheet over the page for PEEK_MS. A bar along its top runs down so it
     reads as temporary; any tap or the timer closes it. Edit mode's list icon still restores it for good. */
  var PEEK_MS = 45000, peekTimer = null;
  function peekTimes(on) {
    var d = document.documentElement, bar = $('peekBar');
    clearTimeout(peekTimer);
    d.classList.toggle('peek', on);
    if (!on) return;
    bar.style.transition = 'none'; bar.style.width = '100%'; void bar.offsetWidth;
    bar.style.transition = 'width ' + PEEK_MS + 'ms linear'; bar.style.width = '0%';
    peekTimer = setTimeout(function () { peekTimes(false); }, PEEK_MS);
  }

  /** any tap outside edit mode: the pencil bounces and reads "Edit mode" for a few seconds */
  var nudgeTimer = null;
  function nudgeEdit() {
    if (isEditing()) return;
    var b = $('moreBtn'); b.classList.remove('nudge'); void b.offsetWidth; b.classList.add('nudge', 'show-lbl');
    clearTimeout(nudgeTimer);
    nudgeTimer = setTimeout(function () { b.classList.remove('nudge'); }, 3000);
  }
  function editOnly(node) { // the nearest data-edit element around a tap target, or null
    for (var n = node; n && n.nodeType === 1; n = n.parentNode) if (n.hasAttribute('data-edit')) return n;
    return null;
  }

  // Only unlocking and locked overlay switches require a hold.
  var LONGPRESS_MS = 1000;
  var holdTimer = null, holdCell = null, holdFill = null, holdDone = false, holdX = 0, holdY = 0;
  function beginHold(cell, ring, onComplete) {
    endHold();
    holdDone = false; holdCell = cell;
    cell.classList.add('holding'); cell.style.setProperty('--hold-ms', LONGPRESS_MS + 'ms');
    if (!ring) { holdFill = document.createElement('span'); holdFill.className = 'hold-fill'; cell.appendChild(holdFill); void holdFill.offsetWidth; }
    holdTimer = setTimeout(function () { holdDone = true; endHold(); swallowNextClick(); onComplete(); }, LONGPRESS_MS);
  }
  function endHold() {
    clearTimeout(holdTimer);
    if (holdCell) holdCell.classList.remove('holding');
    if (holdFill && holdFill.parentNode) holdFill.parentNode.removeChild(holdFill);
    holdFill = null; holdCell = null;
  }
  var swallow = false;
  function swallowNextClick() { swallow = true; } // cleared by the click it eats, or by the next pointerup/keyup

  /* ---------- orientation ----------
     While locked, hold the orientation to the one in use. This is only honoured in full screen / an
     installed PWA; elsewhere it degrades silently (the page just reflows, like wake lock does nothing).
     The "Press here to rotate" acknowledgement (#btnRotate) needs on-device tilt detection and is not
     wired yet — the screen.orientation 'change' event only fires when the lock was NOT honoured. */
  function orientApi() {
    try { return (TOPWIN && TOPWIN.screen && TOPWIN.screen.orientation) || (window.screen && screen.orientation) || null; }
    catch (e) { try { return screen.orientation || null; } catch (e2) { return null; } }
  }
  function lockOrientation() {
    var o = orientApi(); if (!o || !o.lock) return;
    try { var p = o.lock(o.type); if (p && p.catch) p.catch(function () {}); } catch (e) { /* not allowed outside full screen / PWA */ }
  }
  function unlockOrientation() {
    var o = orientApi(); hideRotate();
    try { if (o && o.unlock) o.unlock(); } catch (e) { /* ignore */ }
  }
  function hideRotate() { var b = $('btnRotate'); if (b) b.hidden = true; }

  function holdOverlay(row, input) {
    var why = input.getAttribute('data-why');
    beginHold(row, false, function () {
      if (isLocked() && input.getClientRects().length && why === input.getAttribute('data-why')) disableFeature(why);
    });
  }
  function setSwitchOff(id, key, label) {
    settings[key] = false; var sw = $(id); if (sw) sw.checked = false; saveSettings(); log(label + ' off');
  }
  function disableFeature(why) {
    if (why === 'dhikr-day') { setSwitchOff('dhikrSwitch', 'dhikr', 'Screensaver'); dismissDhikr(); }
    else if (why === 'dhikr-night') { setSwitchOff('dhikrNightSwitch', 'dhikrNight', 'Screensaver all night'); dismissDhikr(); }
    else if (why === 'forbid') { setSwitchOff('forbidSwitch', 'forbidWarn', 'Prohibited-time warning'); forbidClosed = $('forbid').getAttribute('data-key') || ''; $('forbid').hidden = true; renderClock(); }
  }
  function renderDhikrWhy() {
    var why = $('dhikrWhy'), keep = $('dhikrKeep'), txt = $('dhikrWhyText'), lbl = $('dhikrKeepLbl');
    if (!why) return;
    if (dh.mode === 'day') { why.hidden = false; keep.setAttribute('data-why', 'dhikr-day'); keep.checked = true; txt.textContent = 'Shown between prayers to protect the screen.'; lbl.textContent = 'Show between prayers'; }
    else if (dh.mode === 'night') { why.hidden = false; keep.setAttribute('data-why', 'dhikr-night'); keep.checked = true; txt.textContent = 'Shown through the night to protect the screen.'; lbl.textContent = 'Show all night'; }
    else { why.hidden = true; } // manual: the user started it; the × ends it
  }

  var gregText = '';
  function hijriDayNum(day) { var m = day && /^(\d{1,2})\s/.exec(day.hijri || ''); return m ? +m[1] : 0; }
  /** true on the 12th of a Hijri month (tomorrow is the 13th): suggest the White Days fast.
      Uses tomorrow's own Hijri date when the schedule has it. Never in Dhul Hijjah, where the
      13th is a day of Tashreeq and fasting it is not allowed. */
  function whiteDaysTomorrow(t) {
    var today = D.getDay(t), tom = D.getDay(C.addDays(t, 1));
    var hit = tom && hijriDayNum(tom) ? hijriDayNum(tom) === 13 : hijriDayNum(today) === 12;
    var month = (tom && tom.hijri) || (today && today.hijri) || '';
    return hit && !/hij/i.test(month);
  }

  function renderToday() {
    var t = D.todayYmd(), day = D.getDay(t);
    renderedYmd = t;
    var p = C.ymdToUTC(t), dt = new Date(p);
    gregText = dt.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
    // under the clock: "Mon 30, Nov" (3-letter weekday, day number, comma, 3-letter month)
    $('clockDate').textContent = dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }) + ' ' +
      dt.getUTCDate() + ', ' + dt.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
    $('hijriDate').textContent = day && day.hijri ? day.hijri : '—';
    $('masjidName').textContent = M.active().name || ''; // the masjid's name, after the Hijri date
    $('whiteDays').hidden = !whiteDaysTomorrow(t);

    var body = $('timesBody');
    body.innerHTML = '';
    var flagged = false;
    ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'].forEach(function (k) {
      var tr = el('tr', k === 'sunrise' ? 'sunrise' : '');
      tr.id = 'row-' + k;
      tr.appendChild(el('td', 'pn', LABEL[k]));
      tr.appendChild(timeCell('td', 'ad', day ? day.adhan[k] : null));
      var ab = el('td', 'bcol');
      if (k !== 'sunrise') ab.appendChild(mkBell('adhan', k));
      tr.appendChild(ab);
      // Sunrise row: the Iqamah column holds Duha (sunrise + offset), and its bell is the Duha reminder
      var iq = timeCell('td', 'iq', k === 'sunrise' ? (day ? duhaTime(day) : null) : (day ? day.iqamah[k] : null));
      var wasIq = k === 'sunrise' ? '' : iqamahChangedFrom(t, k);
      if (wasIq) markChanged(iq, wasIq);
      if (k === 'sunrise' && day && duhaTime(day) && iq.firstChild) iq.insertBefore(el('small', 'duha-l', 'Duha '), iq.firstChild);
      if (day && k !== 'sunrise' && k !== 'fajr' && day.iqamah[k] && day.adhan[k] && day.iqamah[k] < day.adhan[k]) {
        iq.appendChild(el('span', 'flag', ' *')); flagged = true;
      }
      tr.appendChild(iq);
      var ib = el('td', 'bcol');
      ib.appendChild(mkBell('cue', k === 'sunrise' ? 'duha' : k));
      tr.appendChild(ib);
      var st = el('td', 'st-col');
      if (k !== 'sunrise') st.appendChild(el('span', 'st', ''));
      tr.appendChild(st);
      body.appendChild(tr);
    });
    var note = $('iqamahNote');
    note.hidden = !flagged;
    note.textContent = flagged ? '* This iqamah is earlier than its adhan in the masjid\'s schedule. The masjid has probably not updated it yet. Shown exactly as published.' : '';

    var jt = jumuahTimes(day), jr = $('jumuahRow');
    jr.innerHTML = '';
    var isFri = C.weekday(t) === 5;
    jr.className = 'jumuah' + (isFri ? ' friday' : '');
    jr.hidden = !jt.length;
    if (jt.length) {
      jr.appendChild(el('div', 'jl', isFri ? 'Jumu\'ah today' : 'Jumu\'ah'));
      var pills = el('div', 'jpills');
      jt.forEach(function (x, i) {
        var pill = timeCell('div', 'jt', x);
        pill.appendChild(el('span', 'jn', 'Jumu\'ah' + (jt.length > 1 ? ' ' + (i + 1) : '')));
        if (i < 3) pill.appendChild(mkBell('cue', 'jumuah' + (i + 1)));
        pills.appendChild(pill);
      });
      jr.appendChild(pills);
    }
    renderStatuses();
    refreshAutoTheme(); // today's sunrise / Maghrib may have just arrived
  }

  function renderStatuses() {
    var t = D.todayYmd(), n = now();
    var next = featured(n).ev;
    C.PRAYERS.forEach(function (p) {
      var row = $('row-' + p);
      if (!row) return;
      var key = t + '|' + p, f = E.firedStatus(key), span = row.querySelector('.st');
      var ev = null;
      for (var i = 0; i < upcoming.length; i++) if (upcoming[i].key === key) ev = upcoming[i];
      row.className = (next && next.key === key ? ' is-next' : (ev && ev.at <= n ? ' is-past' : ''));
      if (!span) return;
      var txt = '', cls = 'st';
      // "missed" from an older version (or an old tab still running it) had no proof: show nothing
      if (f && f.status === 'missed' && !f.proof) f = null;
      // only problems are shown: a played (or playing) Athan needs no mark
      if (f && (f.status === 'missed' || f.status === 'failed')) {
        txt = f.status;
        cls += ' ' + f.status;
        span.title = f.detail || '';
      } else { span.title = ''; }
      span.textContent = txt;
      span.className = cls;
    });
    renderBells();
  }

  /* Bells are switches. Next to an Adhan time: that prayer's Athan. Next to an Iqamah,
     Duha or Jumu'ah time: the countdown + chime reminder for it. Sunrise itself has none. */
  function mkBell(kind, id) {
    var b = el('button', 'bell');
    b.setAttribute('data-edit', '');                 // a tap only counts in edit mode
    b.type = 'button';
    b.setAttribute('data-kind', kind);
    b.setAttribute('data-id', id);
    b.addEventListener('click', function () { if (kind === 'adhan') toggleBell(id); else toggleCue(id); });
    return b;
  }
  function renderBells() {
    var bells = document.querySelectorAll('.bell[data-kind]');
    for (var i = 0; i < bells.length; i++) {
      var b = bells[i], id = b.getAttribute('data-id'), adhan = b.getAttribute('data-kind') === 'adhan';
      var on = adhan ? !!settings.enabled[id] : !!settings.cue[id];
      b.innerHTML = on ? BELL_ON : BELL_OFF;
      b.className = 'bell' + (on ? ' on' : '');
      b.setAttribute('aria-pressed', String(on));
      if (adhan) b.title = LABEL[id] + ' Athan ' + (on ? 'on (tap to turn off)' : 'off (tap to turn on)');
      else b.title = CUE_LABEL[id] + ' reminder (countdown and chime) ' + (on ? 'on (tap to turn off)' : 'off (tap to turn on)');
      b.setAttribute('aria-label', b.title);
    }
  }
  /** set one on/off flag (Athan per prayer, or a reminder) from a bell or a settings switch */
  var FLAG_TEXT = { enabled: function (id) { return LABEL[id] + ' Athan'; }, cue: function (id) { return CUE_LABEL[id] + ' reminder'; } };
  function setFlag(map, id, on) {
    settings[map][id] = on;
    saveSettings();
    var sw = $('sw-' + map + '-' + id); if (sw) sw.checked = on;
    renderStatuses();
    log(FLAG_TEXT[map](id) + ' ' + (on ? 'enabled' : 'disabled'));
  }
  function toggleCue(id) { setFlag('cue', id, !settings.cue[id]); }

  var BELL_ON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22zm7-6V11a7 7 0 0 0-5.5-6.84V3.5a1.5 1.5 0 0 0-3 0v.66A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2z" fill="currentColor"/></svg>';
  var BELL_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22zm7-6V11a7 7 0 0 0-5.5-6.84V3.5a1.5 1.5 0 0 0-3 0v.66A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3 3l18 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

  /** tap on a prayer's bell: turn that prayer's Athan on/off (same setting as in Settings) */
  function toggleBell(p) {
    setFlag('enabled', p, !settings.enabled[p]);
  }

  function nextEvent(n) {
    for (var i = 0; i < upcoming.length; i++) if (upcoming[i].at > n) return upcoming[i];
    return null;
  }
  function currentEvent(n) { // the prayer whose adhan passed and iqamah has not
    for (var i = upcoming.length - 1; i >= 0; i--) {
      var e = upcoming[i];
      if (e.at <= n) return (e.iqamahAt && e.iqamahAt > n) ? e : null;
    }
    return null;
  }

  /* ---------- the hero's "Next:" line and the row under it ----------
     moments(): yesterday..tomorrow in time order: each Adhan and Iqamah, Sunrise, Duha and, on
     Fridays, each Jumu'ah shift (Jumu'ah replaces the Dhuhr Iqamah). Cached until the schedule,
     the date or the Duha offset changes (rebuildEvents clears it). */
  var momentsCache = null, momentsKey = '';
  function ordinal(i) { return ['1st', '2nd', '3rd'][i] || (i + 1) + 'th'; }
  function moments() {
    var t = D.todayYmd(), key = t + '|' + settings.duhaMinutes;
    if (momentsCache && momentsKey === key) return momentsCache;
    var out = [];
    [C.addDays(t, -1), t, C.addDays(t, 1)].forEach(function (ymd) {
      var d = D.getDay(ymd);
      if (!d) return;
      var jt = C.weekday(ymd) === 5 ? jumuahTimes(d) : [];
      function push(hhmm, m) { if (hhmm) { m.at = C.zonedToEpoch(ymd, hhmm, tz()); m.time = hhmm; m.ymd = ymd; out.push(m); } }
      push(d.adhan.sunrise, { kind: 'sunrise', name: 'Sunrise' });
      push(duhaTime(d), { kind: 'duha', name: 'Duha' });
      C.PRAYERS.forEach(function (p) {
        push(d.adhan[p], { kind: 'adhan', prayer: p, name: LABEL[p] });
        if (!(p === 'dhuhr' && jt.length)) push(d.iqamah[p], { kind: 'iqamah', prayer: p, name: 'Iqamah' });
      });
      jt.forEach(function (x, i) { push(x, { kind: 'jumuah', idx: i, name: jt.length > 1 ? ordinal(i) : 'Jumu\'ah' }); });
    });
    momentsCache = out.sort(function (a, b) { return a.at - b.at; }); momentsKey = key;
    return momentsCache;
  }
  /** "Dhuhr at 11:55 AM", "Iqamah at 1:30 PM", "Sunrise at 7:05 AM", "2nd Jumu'ah at 1:30 PM" */
  function momentText(m) {
    return (m.kind === 'jumuah' && m.name !== 'Jumu\'ah' ? m.name + ' Jumu\'ah' : m.name) + ' at ' + C.to12h(m.time);
  }
  /** what the hero shows: the next moment, the row of times under it, and an optional note.
      Row: that prayer's Adhan + Iqamah; Sunrise + Duha while either is next; on Fridays the
      Jumu'ah shifts until the last one starts (Asr joins in time order once the 2nd has started). */
  function heroPlan(n) {
    var ms = moments(), nx = null, i;
    for (i = 0; i < ms.length; i++) if (ms[i].at > n) { nx = ms[i]; break; }
    if (!nx) return null;
    function find(kind, prayer) {
      for (var j = 0; j < ms.length; j++) if (ms[j].ymd === nx.ymd && ms[j].kind === kind && (!prayer || ms[j].prayer === prayer)) return ms[j];
      return null;
    }
    var plan = { next: nx, items: [], note: '' };
    if (nx.kind === 'sunrise' || nx.kind === 'duha') {
      plan.items = [find('sunrise'), find('duha')].filter(Boolean);
      if (settings.forbidWarn) plan.note = 'No prayer from sunrise until Duha time';
      return plan;
    }
    var sh = ms.filter(function (m) { return m.kind === 'jumuah' && m.ymd === nx.ymd; });
    if (sh.length && nx.prayer !== 'fajr' && n < sh[sh.length - 1].at) {
      if (sh.length < 3 || n < sh[1].at) { plan.items = sh; return plan; }
      var asrA = find('adhan', 'asr'), asrI = find('iqamah', 'asr'), c = sh.slice(1);
      if (asrA) c.push(asrA);
      if (asrA && asrI && n >= asrA.at) c.push(asrI);
      // a shift that has started stays listed until a later item on the list begins
      var all = c.slice();
      c = c.filter(function (s) {
        if (s.kind !== 'jumuah') return true;
        for (var k = 0; k < all.length; k++) if (all[k].at > s.at && all[k].at <= n) return false;
        return true;
      });
      // Asr and its Iqamah leave together once that Iqamah has passed
      if (asrI && n >= asrI.at) c = c.filter(function (m) { return m.prayer !== 'asr'; });
      plan.items = c.sort(function (a, b) { return a.at - b.at; });
      return plan;
    }
    plan.items = [find('adhan', nx.prayer), find('iqamah', nx.prayer)].filter(Boolean);
    return plan;
  }
  function renderHero(n) {
    var plan = heroPlan(n), line = $('nextLine'), row = $('nextRow'), note = $('nextNote');
    line.innerHTML = ''; row.innerHTML = '';
    if (!plan) {
      line.textContent = (D.meta().source === 'none' && !D.meta().lastError) ? 'Loading…' : 'No schedule';
      row.textContent = '—'; note.hidden = true;
      return;
    }
    if (distance() || clockMode() >= 2) {
      var nx = plan.next, name = nx.prayer ? LABEL[nx.prayer] : nx.name;
      if (nx.kind === 'jumuah' && nx.name !== "Jumu'ah") name += " Jumu’ah";
      var action = nx.kind === 'adhan' ? 'Adhan' : nx.kind === 'iqamah' ? 'Iqamah' : 'Next';
      var prefix = nx.ymd !== D.todayYmd() ? 'Tomorrow · ' : '';
      line.appendChild(el('span','k',prefix + action + ' at ' + C.to12h(nx.time)));
      var eventName = el('span','event-name',name);
      line.appendChild(eventName);
      // Keep long Friday shift labels inside the card and portrait column.
      var limit = $('clock').closest('.hero').clientWidth * (distance() && matchMedia('(max-aspect-ratio:11/10)').matches ? (clockMode() >= 2 ? .61 : .46) : .88);
      if (eventName.scrollWidth > limit && limit > 0) {
        eventName.style.fontSize = (limit / eventName.scrollWidth) + 'em';
      }
    } else {
      line.appendChild(el('span', 'k', 'Next: '));
      line.appendChild(document.createTextNode(momentText(plan.next)));
    }
    plan.items.forEach(function (m) {
      var it = el('span', 'it');                 // a small box: label on top, time below
      it.appendChild(el('span', 'lbl', m.name));
      it.appendChild(el('strong', '', C.to12h(m.time)));
      var was = m.kind === 'iqamah' ? iqamahChangedFrom(m.ymd, m.prayer) : '';
      if (was) markChanged(it, was);
      row.appendChild(it);
    });
    note.hidden = !plan.note; note.textContent = plan.note;
  }

  /* Prohibited prayer time: from the masjid's sunrise until Duha (sunrise + settings.duhaMinutes),
     a see-through warm overlay says so and counts down to its end. × closes it for that window.
     Other prohibited times (before Dhuhr, after Asr) are in BACKLOG.md. */
  var forbidClosed = '';
  function forbidWindow(n) {
    var ms = moments();
    for (var i = 0; i < ms.length; i++) {
      if (ms[i].kind !== 'sunrise' || ms[i].at > n) continue;
      var end = C.zonedToEpoch(ms[i].ymd, duhaTime(D.getDay(ms[i].ymd)), tz());
      if (n < end) return { key: ms[i].ymd, end: end };
    }
    return null;
  }
  function forbidTick(n) {
    var w = settings.forbidWarn ? forbidWindow(n) : null, box = $('forbid');
    var show = !!w && forbidClosed !== w.key;
    if (box.hidden === show) box.hidden = !show;
    if (!show) return;
    var s = Math.max(0, Math.ceil((w.end - n) / 1000));
    $('forbidLeft').textContent = Math.floor(s / 60) + ':' + C.pad(s % 60);
    box.setAttribute('data-key', w.key);
  }

  /* The countdown sits on the progress bar like a tooltip: centred over the part still to go,
     moving as the bar fills (kept inside the bar's ends). In the 30-minute windows it is
     larger, coloured and pinned to the right end. */
  function placeCountdown(cd, bar, pinned) {
    var wrap = cd.parentNode, track = bar.parentNode;
    wrap.className = 'progress-wrap' + (pinned ? ' big' : '');
    if (pinned || !cd.innerHTML) { cd.style.left = ''; return; }
    var w = track.clientWidth, lw = cd.offsetWidth, pct = parseFloat(bar.style.width) || 0;
    var x = (pct + (100 - pct) / 2) / 100 * w;
    x = Math.max(lw / 2, Math.min(w - lw / 2, x));
    cd.style.left = x.toFixed(1) + 'px';
  }

  var WINDOW = 30 * 60000; // ±30 minutes around an Adhan gets the prominent countdown

  /** which prayer the hero shows: one whose Adhan was ≤30 min ago ('now'), else the next one */
  function featured(n) {
    for (var i = upcoming.length - 1; i >= 0; i--) {
      var e = upcoming[i];
      if (e.at <= n) { if (n - e.at <= WINDOW) return { ev: e, phase: 'now' }; break; }
    }
    var nx = nextEvent(n);
    if (!nx) return { ev: null, phase: '' };
    return { ev: nx, phase: nx.at - n <= WINDOW ? 'soon' : 'later' };
  }

  /** 9045000 ms -> "2h 30m"; seconds only in the last 5 minutes ("4m 59s", "45s").
      Each number is wrapped in <b> when html is true. */
  function fmtDur(ms, html) {
    var s = Math.max(0, Math.floor(ms / 1000)), withSec = s < 300, parts = [];
    var tm = withSec ? Math.floor(s / 60) : Math.ceil(s / 60); // 13m 58s left reads "14m"
    var h = Math.floor(tm / 60), m = tm % 60, x = s % 60;
    if (h) parts.push([h, 'h']);
    if (m || (!h && !withSec)) parts.push([m, 'm']);
    if (withSec) parts.push([x, 's']);
    return parts.map(function (p) { return html ? '<b>' + p[0] + '</b>' + p[1] : p[0] + p[1]; }).join(' ');
  }

  var lastMinute = -1;
  /* Dark mode: the "theme" setting (auto follows the device). Also applied to the outer page
     (the display's index.html or a picker) so its background and bar match. A small script in
     each page's <head> applies it before the first paint. */
  var LS_THEME_NOW = 'athan.themeNow'; // last resolved look, read by each page's pre-paint script
  function systemDark() { return !!window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches; }
  /* Auto = light from the masjid's own published sunrise until its Maghrib Adhan, dark the rest of
     the day (times come from the schedule, never calculated). Falls back to the last resolved look,
     then the device setting, only when today's times aren't loaded yet. */
  function autoDark() {
    var day = D.getDay(D.todayYmd());
    if (!day || !day.adhan || !day.adhan.sunrise || !day.adhan.maghrib) {
      var saved = null; try { saved = localStorage.getItem(LS_THEME_NOW); } catch (e) { }
      return saved ? saved === 'dark' : systemDark();
    }
    var p = C.zonedParts(now(), tz()), cur = C.pad(p.h) + ':' + C.pad(p.mi);
    return !(cur >= day.adhan.sunrise && cur < day.adhan.maghrib);
  }

  function isDarkNow() {
    if (palette() !== 'original') return $('palettePick').options[palettes.indexOf(palette())].hasAttribute('data-dark');
    return settings.theme === 'dark' || (settings.theme === 'auto' && autoDark());
  }
  function applyTheme() {
    var dark = isDarkNow();
    if (palette() === "original") try { localStorage.setItem(LS_THEME_NOW, dark ? 'dark' : 'light'); } catch (e) { /* memory only */ }
    [document].concat(SHELL ? [SHELL.document] : []).forEach(function (d) {
      try {
        d.documentElement.classList.toggle('dark', dark);
        d.documentElement.classList.toggle('distance', distance());
        d.documentElement.classList.toggle('xl', layout() === 'xl');
        var key = palette();
        palettes.slice(1).forEach(function (k) { d.documentElement.classList.toggle(k, key === k); });
        d.documentElement.classList.toggle('curated', ['original','stone','sage'].indexOf(key) < 0);
        var bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
        var m = d.querySelector('meta[name="theme-color"]');
        if (m && bg) m.setAttribute('content', bg);
        if (d !== document) d.documentElement.style.backgroundColor = bg;
      } catch (e) { /* ignore */ }
    });
  }
  /* Auto follows the clock, so re-resolve when the look would change (minute tick, new schedule). */
  function refreshAutoTheme() {
    if (palette() !== 'original' || settings.theme !== 'auto') return;
    var was = document.documentElement.classList.contains('dark');
    if (autoDark() !== was) { applyTheme(); renderTopButtons(); }
  }

  /* Tapping the clock cycles four looks (saved): big with seconds, big, small, small with
     seconds. "Small" shrinks the clock and enlarges the next-prayer details beside it. */
  var CLOCK_MODES = ['Clock first with seconds', 'Clock first', 'Prayer first', 'Prayer first with seconds'];
  function clockMode() { return settings.clockMode; }
  function clockSecs() { return clockMode() === 0 || clockMode() === 3; }
  function applyClockMode() {
    $('clock').title = CLOCK_MODES[clockMode()] + ' · Tap to change emphasis or seconds';
    document.documentElement.classList.toggle('clock-small', clockMode() >= 2);
    document.documentElement.classList.toggle('no-secs', !clockSecs());
  }
  var THEME_ICON = { light: '\u2600\uFE0E', dark: '\u263E\uFE0E' }; // ☀ ☾ (text style, not emoji)
  var BELL_MONO = '<svg viewBox="0 0 24 24" aria-hidden="true" width="1.1em" height="1.1em" style="vertical-align:-.18em"><path d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22zm7-6V11a7 7 0 0 0-5.5-6.84V3.5a1.5 1.5 0 0 0-3 0v.66A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2z" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>';
  /* Theme button, one step per tap and only the shown icon ever acts:
     idle  : ☀ / ☾ (the next look)  -> tap switches to it, then 'offer'
     offer : "A" for 5 s            -> tap chooses Auto, then 'note'
     note  : "Auto" for 5 s         -> a confirmation label only; a tap does nothing, it clears itself
     Each state falls back to idle by itself. */
  var themeUi = 'idle', themeTimer = null;
  function setThemeUi(state, ms) {
    themeUi = state; clearTimeout(themeTimer);
    themeTimer = ms ? setTimeout(function () { themeUi = 'idle'; renderTopButtons(); }, ms) : null;
  }
  function renderTopButtons() {
    var pick = $('palettePick'), button = $('paletteBtn');
    pick.value = palette();
    var label = pick.options[pick.selectedIndex].text + ' · ' + $('layoutPick').options[layouts.indexOf(layout())].text;
    if ($('viewLabel').textContent !== label) $('viewLabel').textContent = label;
    button.title = 'Palette: ' + pick.options[pick.selectedIndex].text + '. Switch to ' +
      pick.options[(pick.selectedIndex + 1) % pick.options.length].text;
    button.setAttribute('aria-label', button.title);
    var t = $('themeBtn'), s = $('silentBtn'), dark = isDarkNow();
    // the icon is the next action (☀ while dark, ☾ while light). Right after a switch it offers
    // "A" (Auto) for a few seconds; choosing it shows "Auto" briefly, like Silent does.
    var AUTO_DESC = 'Auto: light from sunrise until Maghrib, dark at night';
    if (themeUi === 'note') { t.textContent = 'Auto'; t.className = 'icon-chip theme-chip'; t.title = 'Appearance: ' + AUTO_DESC; }
    else if (themeUi === 'offer') { t.textContent = 'A'; t.className = 'icon-chip'; t.title = AUTO_DESC; }
    else { t.textContent = dark ? THEME_ICON.light : THEME_ICON.dark; t.className = 'icon-chip'; t.title = dark ? 'Switch to light' : 'Switch to dark'; }
    t.setAttribute('aria-label', t.title);
    // silent mode is never hidden: while on, the button says so in words
    if (settings.silent) s.textContent = '\uD83D\uDD15 Silent'; else s.innerHTML = BELL_MONO; // quiet outline bell until silent is on
    s.className = 'icon-chip' + (settings.silent ? ' silent-on' : '');
    s.setAttribute('aria-pressed', String(settings.silent));
    s.title = settings.silent ? 'Silent mode is on: no Athan and no chimes. Tap to turn sound back on.' : 'Sound on. Tap for silent mode (no Athan, no chimes).';
    s.setAttribute('aria-label', s.title);
  }
  function cycleClock() {
    if (!isEditing()) { nudgeEdit(); return; }
    // big + seconds → small + seconds → big → small (saved values keep their meaning)
    var order = [0, 3, 1, 2];
    settings.clockMode = order[(order.indexOf(clockMode()) + 1) % order.length]; saveSettings();
    applyClockMode(); renderClock();
    log('Clock: ' + CLOCK_MODES[clockMode()]);
  }

  function renderClock() {
    var n = now(), p = C.zonedParts(n, tz());
    var h12 = p.h % 12 === 0 ? 12 : p.h % 12;
    var ct = $('clockTime');
    ct.innerHTML = '';
    ct.appendChild(document.createTextNode(h12 + ':' + C.pad(p.mi)));
    var suffix = el('span', 'clock-suffix');
    if (clockSecs()) suffix.appendChild(el('span', 'clock-seconds', C.pad(p.s)));
    suffix.appendChild(el('small', '', p.h >= 12 ? 'PM' : 'AM'));
    ct.appendChild(suffix);
    $('clock').setAttribute('aria-label', ct.firstChild.nodeValue + (clockSecs() ? ':' + C.pad(p.s) : '') + ' ' + suffix.lastChild.textContent + '. ' + $('clock').title);

    // date rollover (masjid time zone) — re-render and refresh, no page reload
    if (p.ymd !== renderedYmd) {
      log('New day: ' + p.ymd);
      rebuildEvents();
      renderToday();
      D.refresh('date-change');
      if (!$('monthly').hidden) renderMonth(true);
    }

    // countdown + progress bar follow the same "next moment" as the Next: line (Adhan, Iqamah,
    // Jumu'ah, Sunrise or Duha), from the moment before it. Within 30 minutes: orange before an
    // Adhan, green before an Iqamah or Jumu'ah; otherwise plain with "remaining".
    renderHero(n);
    var cd = $('countdown'), bar = $('progressBar'), ms = moments(), nx = null, from = 0, phase = '';
    for (var i = 0; i < ms.length; i++) if (ms[i].at > n) { nx = ms[i]; from = i ? ms[i - 1].at : 0; break; }
    if (nx) {
      var left = nx.at - n, near = left <= WINDOW;
      phase = !near ? '' : nx.kind === 'adhan' ? 'soon' : (nx.kind === 'iqamah' || nx.kind === 'jumuah') ? 'now' : '';
      cd.innerHTML = fmtDur(left, true) + (phase === 'now' ? ' to ' + (nx.kind === 'jumuah' ? 'Jumu\'ah' : 'iqamah') :
        phase === 'soon' ? '' : ' <span class="rem">remaining</span>');
    } else cd.textContent = '';
    cd.className = 'countdown' + (phase ? ' ' + phase : '');
    bar.style.width = (nx && from && nx.at > from ? Math.min(100, Math.max(0, (n - from) / (nx.at - from) * 100)) : 0).toFixed(2) + '%';
    bar.parentNode.className = 'progress' + (phase ? ' ' + phase : '');
    if (distance()) {
      cd.innerHTML = nx ? fmtDur(left, true) : '';
      cd.style.left = '';
      cd.parentNode.className = 'progress-wrap';
      var highlighted = nx && nx.ymd === D.todayYmd() && (nx.prayer || (nx.kind === 'duha' || nx.kind === 'sunrise' ? 'sunrise' : ''));
      Array.prototype.forEach.call($('timesBody').rows, function (tr) {
        if (highlighted && tr.id === 'row-' + highlighted) tr.setAttribute('data-upcoming', '');
        else tr.removeAttribute('data-upcoming');
      });
    } else placeCountdown(cd, bar, !!phase);
    $('nextSub').innerHTML = ''; // the countdown above says it

    $('btnStopNow').hidden = !E.isPlaying();
    cueTick(n);
    forbidTick(n);
    if (!makkah) dhikrTick(n, p);
    if (makkah && window.updateMakkah) {
      var name = nx && (nx.prayer ? LABEL[nx.prayer] : nx.name);
      if (nx && nx.kind === 'jumuah' && nx.name !== "Jumu'ah") name += ' Jumu’ah';
      window.updateMakkah(ct.firstChild.nodeValue + ' ' + suffix.lastChild.textContent,
        [$('clockDate').textContent, $('hijriDate').textContent].filter(Boolean).join(' · '),
        nx ? (nx.ymd !== D.todayYmd() ? 'Tomorrow' : 'Next') +
          (nx.kind === 'adhan' ? ' Adhan' : nx.kind === 'iqamah' ? ' Iqamah' : '') : '',
        nx ? name : 'Schedule unavailable', nx ? C.to12h(nx.time) : '',
        nx ? fmtDur(left, false) + ' remaining' : '', bar.style.width);
    }

    if (p.mi !== lastMinute) {
      lastMinute = p.mi; renderStatuses(); renderDataStatus(); watchdog(n, p);
      refreshAutoTheme(); // Auto flips at sunrise / Maghrib without a reload
      if (settings.wakeLock && !wakeLock && !document.hidden) applyWakeLock(); // re-acquire if the OS released it
    }
  }

  /* ---------- iqamah reminder: last-minute full-screen countdown, then a chime ----------
     Each reminder fires once (recorded in localStorage, so a reload never repeats it).
     If the device was asleep and the moment passed more than a minute ago, it is skipped. */
  var LS_CUES = 'athan.cues.v1' + (offset ? '.test' : ''), cueDone = {}, cueHidden = {}, testCue = null;
  try { cueDone = JSON.parse(localStorage.getItem(LS_CUES) || '{}') || {}; } catch (e) { cueDone = {}; }
  function saveCues() {
    var cut = Date.now() - 3 * 86400000;
    Object.keys(cueDone).forEach(function (k) { if (cueDone[k] < cut) delete cueDone[k]; });
    try { localStorage.setItem(LS_CUES, JSON.stringify(cueDone)); } catch (e) { /* memory only */ }
  }
  /** countdown length in minutes for one reminder */
  function cueLen(id) {
    return settings.cueMode === 'custom' && settings.cueEach[id] ? settings.cueEach[id] : settings.cueMinutes;
  }
  function cueTick(n) {
    var list = testCue ? [testCue] : cues, show = null;
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (!c.test && !settings.cue[c.id]) continue;
      var d = c.at - n, from = c.at - cueLen(c.id) * 60000; // the full length, even if that is before the Adhan
      if (n < from && d > 0) continue;
      if (d > 0) { if (!show) show = { c: c, phase: 'count', secs: Math.ceil(d / 1000) }; continue; }
      if (!cueDone[c.key]) {
        cueDone[c.key] = Date.now();
        if (!c.test) saveCues();
        if (-d < 60000) {
          if (!settings.silent) try { if (E.chime) E.chime(); } catch (e) { /* the visual reminder still shows */ }
          if (!c.test) log(c.title + ' reminder' + (c.msg ? ': ' + c.msg : ''));
        }
      }
      if (-d < 60000 && !show) show = { c: c, phase: 'done' };   // message stays up for one minute
    }
    if (testCue && n - testCue.at > 60000) testCue = null;
    var box = $('cue');
    if (!show || cueHidden[show.c.key]) { if (!box.hidden) box.hidden = true; return; }
    var long = show.phase === 'count' && show.secs >= 60;
    box.hidden = false;
    box.className = 'cue ' + show.phase + (long ? ' long' : '');
    box.setAttribute('data-key', show.c.key);
    $('cueLabel').textContent = show.phase === 'count' ? show.c.before : show.c.title;
    if (show.phase !== 'count') $('cueNum').textContent = '';
    else if (long) { // "14m 59s" (small units); a whole minute reads "15m"
      var m = Math.floor(show.secs / 60), x = show.secs % 60;
      $('cueNum').innerHTML = m + '<small>m</small>' + (x ? ' ' + x + '<small>s</small>' : '');
    } else $('cueNum').textContent = String(show.secs);
    $('cueMsg').textContent = show.phase === 'count' ? (long ? '' : 'seconds') : show.c.msg;
    // quiet context line at the top: place name, time, prayer times, date
    var p = C.zonedParts(n, tz()), h12 = p.h % 12 === 0 ? 12 : p.h % 12;
    $('cueTop1').textContent = [currentTitle(), h12 + ':' + C.pad(p.mi) + ' ' + (p.h >= 12 ? 'PM' : 'AM')].filter(Boolean).join('  ·  ');
    $('cueTop2').textContent = [show.c.info, gregText, $('hijriDate').textContent !== '—' ? $('hijriDate').textContent : '']
      .filter(Boolean).join('  ·  ');
  }
  function testReminder() {
    testCue = { test: true, id: 'test', key: 'cue|test|' + Date.now(), at: now() + 10000,
      title: 'Test Iqamah', before: 'Test iqamah in', msg: '\uD83D\uDCF5', info: 'Test reminder' };
    renderClock();
  }

  /* ---------- screen care: dhikr display against burn-in ----------
     Full screen, slowly moving colours, one phrase at a time.
     Daytime: every settings.dhikrEvery minutes (clock-aligned) it plays ONE round of the
     phrases, then closes. Night (Isha iqamah + X .. Fajr - Y): loops. Manual (the "Dhikr
     screen" button): loops until dismissed, even across reloads. Night and manual are
     see-through by default (toggle at the bottom of the screen). Automatic modes never
     run in the first minutes after load or near a prayer (dhikrQuiet); no mode covers an
     Athan or a reminder. Always dismissible with ×: by day that skips this round, at night
     it stays off for the rest of the night, manual ends manual mode. */
  // plain spelling: full vowel marks around the Allah ligature render misplaced in many TV/system fonts
  var DHIKR = [
    { ar: 'سبحان الله', tr: 'Subhan Allah' },
    { ar: 'الحمد لله', tr: 'Alhamdulillah' },
    { ar: 'لا إله إلا الله', tr: 'La ilaha illa Allah' },
    { ar: 'الله أكبر', tr: 'Allahu Akbar' },
    { ar: 'لا حول ولا قوة إلا بالله', tr: 'La hawla wa la quwwata illa billah' }
  ];
  var LS_DHIKR_OFF = 'athan.dhikrNightOff.v1' + (offset ? '.test' : ''), LS_DHIKR_MANUAL = 'athan.dhikrManual.v1' + (offset ? '.test' : '');
  var dh = { shown: false, mode: '', key: '', idx: -1, count: 0, phraseAt: 0, done: {}, nightOffUntil: 0, manual: false };
  try {
    dh.nightOffUntil = +localStorage.getItem(LS_DHIKR_OFF) || 0;
    dh.manual = localStorage.getItem(LS_DHIKR_MANUAL) === '1';
  } catch (e) { /* ignore */ }
  function setManual(on) {
    dh.manual = on;
    try { if (on) localStorage.setItem(LS_DHIKR_MANUAL, '1'); else localStorage.removeItem(LS_DHIKR_MANUAL); } catch (e) { /* ignore */ }
  }
  function startDhikrManual() { setManual(true); hideDhikr(); log('Screensaver on (until dismissed)'); renderClock(); }

  /** quiet around prayers: Adhan -15 .. Adhan +5, and Iqamah - (countdown + 2) .. Iqamah +10 (Jumu'ah alike) */
  function dhikrQuiet(n) {
    var M = 60000, bA = (CFG.DHIKR_QUIET_BEFORE_ADHAN_MIN || 15) * M, aA = (CFG.DHIKR_QUIET_AFTER_ADHAN_MIN || 5) * M,
        aI = (CFG.DHIKR_QUIET_AFTER_IQAMAH_MIN || 10) * M;
    for (var i = 0; i < upcoming.length; i++) {
      var e = upcoming[i];
      if (n >= e.at - bA && n <= e.at + aA) return true;
      if (e.iqamahAt && n >= e.iqamahAt - (cueLen(e.prayer) + 2) * M && n <= e.iqamahAt + aI) return true;
    }
    for (var j = 0; j < cues.length; j++) {
      var c = cues[j];
      if (/^jumuah/.test(c.id) && n >= c.at - (cueLen(c.id) + 2) * M - bA && n <= c.at + aI) return true;
    }
    return false;
  }
  /** the night window that contains n, or null */
  function dhikrNightWindow(n, p) {
    for (var k = -1; k <= 0; k++) {
      var ymd = C.addDays(p.ymd, k), day = D.getDay(ymd), next = D.getDay(C.addDays(ymd, 1));
      if (!day || !next || !next.adhan.fajr) continue;
      var isha = day.iqamah.isha || day.adhan.isha;
      if (!isha) continue;
      var from = C.zonedToEpoch(ymd, isha, tz()) + (CFG.DHIKR_NIGHT_AFTER_ISHA_MIN || 60) * 60000;
      var to = C.zonedToEpoch(C.addDays(ymd, 1), next.adhan.fajr, tz()) - (CFG.DHIKR_NIGHT_BEFORE_FAJR_MIN || 30) * 60000;
      if (n >= from && n < to) return { from: from, to: to };
    }
    return null;
  }
  /** '' (hidden), 'manual', 'night' or 'day' */
  function dhikrMode(n, p) {
    if ($('lab').open || E.isPlaying() || !$('cue').hidden) return '';               // the Athan and reminders come first
    if (dh.manual) return 'manual';
    // not in the first minutes after the page opens or after any touch, click or key press
    // (a round already on screen keeps going, so its own links do not close it)
    if (!dh.shown && AthanIdle.idleFor() < (CFG.DHIKR_START_DELAY_MIN || 5) * 60000) return ''; // not right after a load or a touch
    if (!settings.dhikr || dhikrQuiet(n)) return '';
    var w = settings.dhikrNight ? dhikrNightWindow(n, p) : null;
    if (w) return n >= dh.nightOffUntil ? 'night' : '';
    var mins = p.h * 60 + p.mi, slot = mins - mins % settings.dhikrEvery;
    if (mins - slot >= 2) return '';                                // a round starts within 2 min of its slot
    var key = p.ymd + '|' + slot;
    if (dh.done[key]) return '';
    dh.key = key;
    return 'day';
  }
  function dhikrPhrase() {
    var stage = $('dhikrStage');
    dh.idx = (dh.idx + 1) % DHIKR.length;
    dh.count++;
    dh.phraseAt = Date.now();
    var d = DHIKR[dh.idx], ph = el('div', 'dhikr-phrase' + (d.ar.length > 11 ? ' long' : ''));
    var ar = el('div', 'dhikr-ar', d.ar); ar.setAttribute('lang', 'ar'); ar.setAttribute('dir', 'rtl');
    ph.appendChild(ar);
    ph.appendChild(el('div', 'dhikr-tr', d.tr));
    // a different spot each time, so text never sits on the same pixels
    ph.style.marginLeft = Math.round((Math.random() * 2 - 1) * (d.ar.length > 11 ? 3 : 8)) + 'vw';
    ph.style.marginTop = Math.round((Math.random() * 2 - 1) * 10) + 'vh';
    ph.addEventListener('animationend', function (e) { if (e.target === ph && dh.shown) nextPhrase(); });
    stage.innerHTML = '';
    stage.appendChild(ph);
  }
  /** after a phrase: by day one round only; night and manual keep looping */
  function nextPhrase() {
    if (dh.mode === 'day' && dh.count >= DHIKR.length) { dh.done[dh.key] = true; hideDhikr(); return; }
    dhikrPhrase();
  }
  /** see-through (night and manual, unless turned off) and the toggle's label */
  function renderDhikrLook() {
    var looping = dh.mode === 'night' || dh.mode === 'manual', see = looping && settings.dhikrSeeThrough;
    $('dhikr').className = 'dhikr' + (see ? ' see' : '');
    $('dhikrSee').hidden = !looping;
    $('dhikrSee').textContent = settings.dhikrSeeThrough ? 'Make solid' : 'Make see-through';
    $('dhikrSee').setAttribute('aria-pressed', String(settings.dhikrSeeThrough));
  }
  function hideDhikr() { dh.shown = false; dh.mode = ''; $('dhikr').hidden = true; $('dhikrStage').innerHTML = ''; }
  /** "2h 34m 5s" (hours only when there are any) */
  function fmtHMS(ms) {
    var s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return (h ? h + 'h ' : '') + (h || m ? m + 'm ' : '') + (s % 60) + 's';
  }
  function dhikrTick(n, p) {
    var mode = dhikrMode(n, p), box = $('dhikr');
    if (mode && !dh.shown) {
      dh.shown = true; dh.mode = mode; dh.count = 0; box.hidden = false; dhikrPhrase();
    } else if (!mode && dh.shown) {
      hideDhikr();
    } else if (mode && dh.shown) dh.mode = mode;
    if (!dh.shown) return;
    renderDhikrLook();
    renderDhikrWhy();
    // backup for browsers that never fire animationend (9 s animation): move on from the clock
    if (Date.now() - dh.phraseAt > 10000) nextPhrase();
    var h12 = p.h % 12 === 0 ? 12 : p.h % 12, nx = nextEvent(n);
    $('dhikrFoot1').textContent = [currentTitle(), h12 + ':' + C.pad(p.mi) + ' ' + (p.h >= 12 ? 'PM' : 'AM'),
      nx ? 'Next: ' + nx.label + ' ' + C.to12h(nx.adhan) + '  ·  in ' + fmtHMS(nx.at - n) : ''].filter(Boolean).join('  ·  ');
  }
  /** ×: by day skip this round; at night stay off until the night ends; manual: end manual mode */
  function dismissDhikr() {
    if (dh.mode === 'manual') {
      setManual(false);
      log('Screensaver off');
    } else if (dh.mode === 'night') {
      var w = dhikrNightWindow(now(), masjidNow());
      dh.nightOffUntil = w ? w.to : 0;
      try { localStorage.setItem(LS_DHIKR_OFF, String(dh.nightOffUntil)); } catch (e) { /* ignore */ }
      log('Screensaver dismissed for tonight');
    } else if (dh.mode === 'day') {
      dh.done[dh.key] = true;
    }
    hideDhikr();
  }

  /* ---------- watchdog: a full page reload twice a day at fixed, prayer-free times ----------
     Clears any slow memory leak or stuck browser state on screens that run for weeks.
     Times are masjid-local (CFG.WATCHDOG_TIMES). It never reloads while an Athan plays, within
     15 minutes of any Adhan or Iqamah, when the page was opened after the slot began (it is already
     fresh, and this also stops reload loops). Audio permission is not checked: the page assumes the
     browser allows sound, and allowing it after a reload is up to the user (Allow audio / any tap). */
  var bootAt = now(); // masjid clock (honours ?now= in test mode)
  var LS_WATCHDOG = 'athan.watchdog.v1' + (offset ? '.test' : '');
  /** reload slots for a date: fixed times plus N minutes before that day's Fajr Adhan */
  function watchdogSlots(ymd) {
    var out = [];
    (CFG.WATCHDOG_TIMES || []).forEach(function (t) { out.push({ id: t, label: C.to12h(t), at: C.zonedToEpoch(ymd, t, tz()) }); });
    var before = CFG.WATCHDOG_BEFORE_FAJR_MINUTES, day = D.getDay(ymd);
    if (before && day && day.adhan.fajr) {
      out.push({ id: 'fajr-' + before, label: before + ' min before Fajr', at: C.zonedToEpoch(ymd, day.adhan.fajr, tz()) - before * 60000 });
    }
    return out;
  }
  function watchdog(n, p, via) {
    if (!settings.watchdog) return;
    if (!n) { n = now(); p = C.zonedParts(n, tz()); }
    var slot = null;
    watchdogSlots(p.ymd).forEach(function (s) { if (n >= s.at && n < s.at + 20 * 60000) slot = s; });
    if (!slot) return;
    var key = p.ymd + '|' + slot.id, done = '';
    try { done = localStorage.getItem(LS_WATCHDOG) || ''; } catch (e) { return; }
    if (done === key || bootAt >= slot.at) return;
    var reason = '';
    if (E.isPlaying()) reason = 'Athan is playing';
    for (var i = 0; i < upcoming.length && !reason; i++) {
      var e = upcoming[i];
      if (Math.abs(e.at - n) < 15 * 60000 || (e.iqamahAt && Math.abs(e.iqamahAt - n) < 15 * 60000)) reason = e.label + ' is within 15 minutes';
    }
    for (var j = 0; j < cues.length && !reason; j++) {
      if (settings.cue[cues[j].id] && Math.abs(cues[j].at - n) < (Math.max(15, cueLen(cues[j].id) + 5)) * 60000) reason = cues[j].title + ' reminder is within 15 minutes';
    }
    try { localStorage.setItem(LS_WATCHDOG, key); } catch (e) { return; }
    var what = 'Scheduled page refresh (' + slot.label + ')' + (via ? ' (' + via + ')' : '');
    if (reason) { note(what + ' skipped: ' + reason); return; }
    note(what);
    doReload();
  }
  function note(msg) { try { log(msg); } catch (e) { /* a broken UI must not stop the watchdog */ } }

  /** reload, and if the browser ignores it, try again in other ways */
  var reloading = false;
  function doReload() {
    if (reloading) return;
    reloading = true;
    setTimeout(function () { location.reload(); }, 500);
    setTimeout(function () { location.replace(location.href); }, 30000);
    setTimeout(function () { location.href = location.href; }, 90000);
  }

  /* Backups, so a missed check still reloads. All go through watchdog(), so the same
     guards apply and the once-per-slot record stops a second reload.
     1. its own once-a-minute check, independent of the clock/render loop;
     2. a timer aimed at 2 minutes after each slot. */
  function startWatchdogBackups() {
    setInterval(function () { try { watchdog(0, null, 'backup check'); } catch (e) { /* keep going */ } }, 60000);
    (function arm() {
      var n = now(), p = C.zonedParts(n, tz()), best = 0;
      for (var d = 0; d <= 1; d++) {
        watchdogSlots(C.addDays(p.ymd, d)).forEach(function (s) {
          var at = s.at + 2 * 60000;
          if (at > n && (!best || at < best)) best = at;
        });
      }
      if (!best) return;
      setTimeout(function () {
        try { watchdog(0, null, 'backup timer'); } catch (e) { /* keep going */ }
        setTimeout(arm, 60000); // aim at the next slot
      }, best - n);
    })();
  }

  /* ---------- address bar mirrors the current choices, so the page can be bookmarked ---------- */
  var OWN_PARAMS = /^(masjid|masjid_id|tz|name|title)=/;
  function pageUrl(full) {
    var a = M.active(), q = [];
    var isDefault = a.id === CFG.DEFAULT_MASJID_ID && a.tz === CFG.DEFAULT_TIMEZONE && a.name === CFG.DEFAULT_MASJID_NAME;
    // inside a picker the masjid always stays in the URL, so reloads keep showing it even when
    // this browser has another masjid saved
    if (!isDefault || full || PICKER) {
      q.push('masjid=' + encodeURIComponent(a.id), 'tz=' + encodeURIComponent(a.tz));
      if (a.name && a.name !== 'Masjid ' + a.id) q.push('name=' + encodeURIComponent(a.name));
    }
    if (currentTitle()) q.push('title=' + encodeURIComponent(currentTitle()));
    return q;
  }
  function syncUrl() {
    if (!window.history || !history.replaceState) return;
    var keep = location.search.replace(/^\?/, '').split('&').filter(function (kv) { return kv && !OWN_PARAMS.test(kv); });
    var q = pageUrl(false).concat(keep);
    var qs = q.length ? '?' + q.join('&') : '';
    history.replaceState(history.state, '', location.pathname + qs + location.hash);           // kept for inner reloads
    if (SHELL) SHELL.history.replaceState(SHELL.history.state, '', SHELL.location.pathname + qs + SHELL.location.hash);
    var link = TOPWIN.location.origin + TOPWIN.location.pathname + '?' + pageUrl(true).join('&');
    $('mLink').title = link; $('mLink').href = link;
  }

  function fmtAgo(ms) {
    if (!ms) return 'never';
    var m = Math.round((Date.now() - ms) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    var h = Math.round(m / 60);
    return h < 48 ? h + ' h ago' : Math.round(h / 24) + ' days ago';
  }

  var firstRefreshDone = false;
  function renderDataStatus() {
    var m = D.meta(), chip = $('dataChip'), today = D.getDay(D.todayYmd());
    // Offline is normal: masjids publish their timetable far ahead and it is saved here. So just a
    // quiet icon in the clock card's corner; after 3 days it adds how many days.
    var offline = firstRefreshDone && (m.source === 'cache' || m.source === 'snapshot');
    var mark = $('offlineMark'), daysOff = m.lastLiveOk ? Math.floor((Date.now() - m.lastLiveOk) / 86400000) : 0;
    mark.hidden = !offline;
    $('offlineDays').textContent = offline && daysOff >= (CFG.STALE_HOURS || 72) / 24 ? daysOff + ' days' : '';
    mark.title = 'Offline · showing the saved timetable' + (m.lastLiveOk ? ' (last updated ' + fmtAgo(m.lastLiveOk) + ')' : '');
    chip.textContent = m.source === 'none' && firstRefreshDone ? 'No schedule loaded' : '';
    chip.className = 'chip err';
    chip.hidden = !chip.textContent;
    $('footUpdated').textContent = m.source === 'widget' ? 'AthanPlus timetable checked ' + m.widgetChecked : 'Last live update: ' + fmtAgo(m.lastLiveOk) + (m.lastError ? ' · last error: ' + m.lastError : '');

    if (!today) {
      setBanner('data', 'err', 'Waiting for today\'s prayer times…', 'Retry now', function () { D.refresh('manual'); });
    } else {
      setBanner('data', '', '');
    }
  }

  /* ---------- monthly timetable ---------- */
  var monthY, monthM, monthRequest = 0;
  function renderMonth(resetToCurrent) {
    var p = masjidNow();
    if (resetToCurrent || !monthY) { monthY = p.y; monthM = p.m; }
    var y = monthY, m = monthM;
    $('monthTitle').textContent = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
    var request = ++monthRequest;
    $('monthBody').textContent = '';
    $('monthSrc').textContent = 'Loading…';
    D.getMonth(y, m).then(function (res) {
      if (request !== monthRequest || y !== monthY || m !== monthM) return; // user navigated meanwhile
      var body = $('monthBody'), today = D.todayYmd();
      body.innerHTML = '';
      var keys = Object.keys(res.days).sort();
      keys.forEach(function (d) {
        var day = res.days[d], wd = C.weekday(d);
        var tr = el('tr', (d === today ? 'today ' : '') + (wd === 5 ? 'fri' : ''));
        var label = new Date(C.ymdToUTC(d)).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', timeZone: 'UTC' });
        tr.appendChild(el('td', 'd', label));
        tr.appendChild(el('td', '', day.hijri ? day.hijri.replace(/ \d{4} AH$/, '') : ''));
        ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'].forEach(function (k) {
          tr.appendChild(el('td', '', C.to12h(day.adhan[k], false)));
          if (k !== 'sunrise') tr.appendChild(el('td', 'iq', C.to12h(day.iqamah[k], false)));
        });
        body.appendChild(tr);
      });
      if (!keys.length) {
        var tr = el('tr'), td = el('td', '', 'No timetable is available for this month.');
        td.colSpan = 13; tr.appendChild(td); body.appendChild(tr);
        $('monthSrc').textContent = '';
        return;
      }
      var jt = jumuahTimes(D.getDay(today));
      $('monthSrc').textContent = (res.source === 'live' ? 'Live from Masjidal' : D.meta().source === 'widget' ? 'AthanPlus timetable' : 'Offline: showing saved days only') +
        (jt.length ? ' · Jumu\'ah: ' + jt.map(function (x) { return C.to12h(x); }).join(', ') : '');
    }).catch(function (err) {
      if (request !== monthRequest) return;
      $('monthBody').textContent = '';
      $('monthSrc').textContent = 'Could not load this timetable. Close and reopen it to retry.';
      log('Timetable: ' + err.message, true);
    });
  }

  /* ---------- settings panel: shared binders ---------- */
  function bindSwitch(id, key, label, after) {
    var sw = $(id); sw.checked = settings[key];
    sw.addEventListener('change', function () {
      settings[key] = sw.checked; saveSettings();
      if (label) log(label + ' ' + (sw.checked ? 'on' : 'off'));
      if (after) after();
    });
  }
  function bindSelect(id, key, after) {
    var sel = $(id); sel.value = String(settings[key]);
    sel.addEventListener('change', function () {
      settings[key] = typeof SCHEMA[key][0] === 'number' ? +sel.value : sel.value; saveSettings();
      if (after) after();
    });
  }
  /** a row per id: a switch for an on/off map ('enabled' / 'cue'), or a minutes box ('cueEach') */
  function buildList(boxId, map, ids, labels) {
    var box = $(boxId);
    ids.forEach(function (k) {
      var row = el('label', 'switch-row'), input = document.createElement('input');
      row.appendChild(el('strong', '', labels[k]));
      input.id = 'sw-' + map + '-' + k;
      if (map === 'cueEach') {
        input.type = 'number'; input.min = '1'; input.max = '120'; input.step = '1'; input.inputMode = 'numeric';
        input.value = String(settings.cueEach[k]);
        input.setAttribute('aria-label', labels[k] + ' countdown in minutes');
        input.addEventListener('change', function () {
          var v = Math.round(+input.value);
          if (!SCHEMA.cueEach[1](v)) v = settings.cueEach[k];
          input.value = String(v); settings.cueEach[k] = v; saveSettings();
          log(labels[k] + ' countdown: ' + v + ' min');
        });
        var wrap = el('span', 'each-input'); wrap.appendChild(input); wrap.appendChild(el('small', '', 'min'));
        var toggle = $('sw-cue-' + k).parentNode;
        var line = el('div', 'cue-line');
        toggle.parentNode.replaceChild(line, toggle);
        line.appendChild(toggle);
        line.appendChild(wrap);
        return;
      } else {
        input.type = 'checkbox'; input.className = 'switch'; input.checked = settings[map][k];
        input.setAttribute('aria-label', FLAG_TEXT[map](k));
        input.addEventListener('change', function () { setFlag(map, k, input.checked); });
        row.appendChild(input);
      }
      box.appendChild(row);
    });
  }

  function wireReset() {
    var button = $('resetDisplay'), dialog = $('resetDialog'), status = $('resetStatus');
    function clearKeys(storage) {
      for (var i = storage.length - 1; i >= 0; i--) {
        var key = storage.key(i);
        if (key && key.indexOf('athan.') === 0) storage.removeItem(key);
      }
    }
    function clearDownloads() {
      if (!window.caches) return Promise.resolve();
      var base = new URL('./', location.href).href;
      return caches.keys().then(function (names) {
        return Promise.all(names.filter(function (name) { return /^athan-shell-v[0-9]+$/.test(name); }).map(function (name) {
          return caches.open(name).then(function (cache) {
            return cache.keys().then(function (requests) {
              // Keep the static application files so an offline restart can still open.
              return Promise.all(requests.filter(function (req) {
                return req.url.indexOf(base) === 0 && /^(data\/|assets\/athan\/)/.test(req.url.slice(base.length));
              }).map(function (req) { return cache.delete(req); }));
            });
          });
        }));
      });
    }
    function reset() {
      if (dialog.open) dialog.close();
      button.disabled = true;
      status.hidden = false;
      status.textContent = 'Resetting display…';
      Promise.resolve().then(function () {
        return Promise.all([S.clear(), clearDownloads()]);
      }).then(function () {
        M.resetToDefault();
        clearKeys(localStorage);
        clearKeys(sessionStorage);
        // Drop shared-link settings and test parameters from both the shell and app.
        TOPWIN.location.replace(new URL('./', location.href).href);
      }).catch(function () {
        button.disabled = false;
        status.textContent = 'Reset incomplete. Close other display tabs, check browser storage access and try again.';
      });
    }
    button.addEventListener('click', function () {
      if (dialog.showModal) dialog.showModal();
      else if (window.confirm($('resetInfo').textContent)) reset();
    });
    $('resetCancel').addEventListener('click', function () { dialog.close(); });
    $('resetConfirm').addEventListener('click', reset);
  }

  // Some TV browsers move a virtual cursor instead of sending arrow keys.
  function wireTvScroll() {
    if (!tvDevice && !/Silk\//i.test(navigator.userAgent)) return;
    var controls = $('tvScroll'), timer, edge = 0;
    function allowed() {
      return isEditing() && !$('lab').open && !document.hidden && !$('resetDialog').open &&
        ['masjidSheet','cue','dhikr','forbid','btnAudio'].every(function (id) { return $(id).hidden; });
    }
    function update() {
      var max = document.documentElement.scrollHeight - innerHeight;
      controls.hidden = max <= 2;
      $('tvUp').disabled = scrollY <= 1;
      $('tvDown').disabled = scrollY >= max - 1;
    }
    function move(dir, fraction) {
      if (allowed()) window.scrollBy({top: Math.round(innerHeight * dir * fraction), behavior:'smooth'});
    }
    $('tvUp').onclick = function () { move(-1, .68); };
    $('tvDown').onclick = function () { move(1, .68); };
    function keys(e) {
      if (!allowed() || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey ||
          e.target.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
      var dir = {ArrowUp:-1,ArrowDown:1,PageUp:-1,PageDown:1}[e.key];
      if (!dir) return;
      e.preventDefault();
      window.scrollBy(0, Math.round(innerHeight * dir * (e.key.indexOf('Page') === 0 ? .75 : .15)));
    }
    document.addEventListener('keydown', keys);
    if (SHELL) {
      SHELL.document.addEventListener('keydown', keys);
      window.addEventListener('pagehide', function () { SHELL.document.removeEventListener('keydown', keys); });
    }
    function cancel() { clearTimeout(timer); edge = 0; }
    document.addEventListener('mousemove', function (e) {
      var band = Math.max(14, innerHeight * .035);
      var dir = e.clientY < band ? -1 : e.clientY > innerHeight - band ? 1 : 0;
      if (!dir || !allowed() || e.buttons || e.target.closest('button,input,select,a')) return cancel();
      if (edge === dir) return;
      cancel(); edge = dir;
      // A stationary cursor should never carry the page away indefinitely.
      timer = setTimeout(function () { move(dir, .48); cancel(); }, 360);
    });
    document.addEventListener('mouseleave', cancel);
    document.addEventListener('pointerdown', cancel, true);
    window.addEventListener('blur', cancel);
    window.addEventListener('scroll', update, {passive:true});
    window.addEventListener('resize', update);
    if (window.ResizeObserver) new ResizeObserver(update).observe(document.body);
    else document.addEventListener('click', function () { setTimeout(update, 300); });
    update();
  }

  function wireSettings() {
    var nav = $('prefNav'), sections = Array.from($('settings').querySelectorAll('.pref-group'));
    function chooseSection(index) {
      sections.forEach(function (section, i) {
        section.hidden = i !== index;
        nav.children[i].setAttribute('aria-pressed', String(i === index));
      });
      window.scrollTo(0, 0);
    }
    sections.forEach(function (section, index) {
      var b = el('button', 'pref-tab', section.querySelector('h3').textContent);
      b.id = 'nav-' + section.id;
      b.type = 'button';
      b.setAttribute('aria-controls', section.id);
      b.setAttribute('aria-pressed', String(!section.hidden));
      b.onclick = function () { chooseSection(index); };
      b.onkeydown = function (e) {
        var cols = getComputedStyle(nav).gridTemplateColumns.split(' ').length;
        var step = {ArrowDown:cols, ArrowUp:-cols, ArrowLeft:-1, ArrowRight:1}[e.key];
        if (!step) return;
        e.preventDefault();
        if (cols === 1 && e.key === 'ArrowRight') {
          var first = section.querySelector('select, input, button, summary');
          if (first) first.focus();
          return;
        }
        var next = (index + step + sections.length) % sections.length;
        chooseSection(next);
        nav.children[next].focus({preventScroll:true});
      };
      nav.appendChild(b);
    });
    $('layoutPick').value = layout();
    $('palettePick').value = palette();
    $('layoutPick').onchange = function () { viewChanged('layout', this.value); };
    $('palettePick').onchange = function () { viewChanged('palette', this.value); };
    wireReset();
    var vol = $('volume'); vol.value = Math.round(settings.volume * 100); $('volOut').textContent = vol.value + '%';
    vol.addEventListener('input', function () {
      settings.volume = vol.value / 100; $('volOut').textContent = vol.value + '%'; E.setVolume(settings.volume);
    });
    vol.addEventListener('change', saveSettings);
    $('watchdogInfo').textContent = CFG.WATCHDOG_TIMES.map(function (t) { return C.to12h(t); }).join(', ') +
      (CFG.WATCHDOG_BEFORE_FAJR_MINUTES ? ' and ' + CFG.WATCHDOG_BEFORE_FAJR_MINUTES + ' min before Fajr' : '');
    bindSwitch('watchdogSwitch', 'watchdog', 'Daily page refresh');
    $('btnStop').addEventListener('click', function () { E.stop(); });
    $('btnStopNow').addEventListener('click', function () { E.stop(); $('btnStopNow').hidden = true; log('Athan stopped'); });

    // Athan: recording, per-prayer switches, test
    function addOptions(sel, list) {
      list.forEach(function (r) { var o = document.createElement('option'); o.value = r.id; o.textContent = r.name; sel.appendChild(o); });
    }
    addOptions($('athanPick'), RECORDINGS);
    addOptions($('athanFajrPick'), [{ id: 'same', name: 'Same as the other prayers' }].concat(FAJR_RECORDINGS));
    bindSelect('athanPick', 'athan', function () {
      $('athanState').textContent = ''; $('athanFajrState').textContent = '';
      log('Athan recording: ' + currentRecording().name);
      E.preload();                             // download and keep the new recording now
    });
    bindSelect('athanFajrPick', 'athanFajr', function () {
      $('athanFajrState').textContent = '';
      log('Fajr Athan recording: ' + currentRecording('fajr').name);
      E.preload();
    });
    $('btnTest').setAttribute('data-unlock', '');
    $('btnTest').addEventListener('click', function () {
      // a tap is a user gesture: this also unlocks audio if needed
      E.testPlay('Test').then(function () { updateAudioButton(); }, function () {});
    });
    $('btnTestFajr').setAttribute('data-unlock', '');
    $('btnTestFajr').addEventListener('click', function () {
      E.testPlay('Test Fajr', 'fajr').then(function () { updateAudioButton(); }, function () {});
    });

    // Iqamah reminders: switches, countdown length (one for all, or per reminder), test
    buildList('cueSwitches', 'cue', CUE_IDS, CUE_LABEL);
    buildList('cueSwitches', 'cueEach', CUE_IDS, CUE_LABEL);
    var cm = $('cueMinutes'), each = $('cueSwitches');
    cm.value = settings.cueMode === 'custom' ? 'custom' : String(settings.cueMinutes);
    if (cm.value === '') { // a saved value not in the list
      var o = document.createElement('option'); o.value = String(settings.cueMinutes); o.textContent = settings.cueMinutes + ' minutes';
      cm.insertBefore(o, cm.lastElementChild); cm.value = o.value;
    }
    each.classList.toggle('custom', settings.cueMode === 'custom');
    cm.addEventListener('change', function () {
      if (cm.value === 'custom') { settings.cueMode = 'custom'; log('Reminder countdown: custom for each prayer'); }
      else { settings.cueMode = 'all'; settings.cueMinutes = +cm.value || 1; log('Reminder countdown length: ' + settings.cueMinutes + ' min for all'); }
      each.classList.toggle('custom', settings.cueMode === 'custom');
      saveSettings();
    });
    $('btnTestCue').setAttribute('data-unlock', '');
    $('btnTestCue').addEventListener('click', function () { if (!E.isUnlocked()) doUnlock(); testReminder(); });
    $('cueClose').addEventListener('click', function () {
      var k = $('cue').getAttribute('data-key'); if (k) cueHidden[k] = true; $('cue').hidden = true;
    });

    // Screen care
    bindSwitch('dhikrSwitch', 'dhikr', 'Screensaver');
    bindSwitch('dhikrNightSwitch', 'dhikrNight', 'Screensaver all night');
    bindSelect('dhikrEvery', 'dhikrEvery');
    bindSwitch('forbidSwitch', 'forbidWarn', 'Prohibited-time warning', function () { forbidClosed = ''; renderClock(); });
    $('forbidClose').addEventListener('click', function () {
      forbidClosed = $('forbid').getAttribute('data-key') || ''; $('forbid').hidden = true; log('Prohibited-time warning closed');
    });
    bindSwitch('iqChangeSwitch', 'iqChange', 'Mark Fajr and Isha Iqamah changes', function () { renderToday(); renderBells(); renderStatuses(); renderClock(); });
    bindSelect('duhaPick', 'duhaMinutes', function () { rebuildEvents(); renderToday(); renderBells(); renderClock(); log('Duha: ' + settings.duhaMinutes + ' min after sunrise'); });
    // top-bar buttons: light/dark (Auto → Light → Dark) and silent mode
    $('paletteBtn').addEventListener('click', function () {
      if (!isEditing()) return;
      viewChanged('palette', palettes[(palettes.indexOf(palette()) + 1) % palettes.length]);
    });
    $('themeBtn').addEventListener('click', function () {
      // "Auto" is only a confirmation label: a tap on it does nothing; it clears itself (see setThemeUi).
      if (themeUi === 'note') return;
      if (themeUi === 'offer') { settings.theme = 'auto'; setThemeUi('note', 5000); }
      else { settings.theme = isDarkNow() ? 'light' : 'dark'; setThemeUi('offer', 5000); }
      saveSettings(); applyTheme(); renderTopButtons(); log('Appearance: ' + settings.theme);
    });
    $('silentBtn').addEventListener('click', function () {
      settings.silent = !settings.silent; saveSettings();
      if (settings.silent && E.isPlaying()) { E.stop(); $('btnStopNow').hidden = true; }
      renderTopButtons(); log('Silent mode ' + (settings.silent ? 'on: no Athan and no chimes' : 'off'));
    });
    renderTopButtons();
    applyTheme(); // Auto now follows the masjid's sunrise / Maghrib, re-checked each minute, not the device
    applyClockMode();
    function cycleLayout() {
      if (!isEditing()) return;
      var next = layouts[(layouts.indexOf(layout()) + 1) % layouts.length];
      $('layoutPick').value = next;
      viewChanged('layout', next);
    }
    // Delegate to the permanent containers. The clock rebuilds their children every second.
    $('nextBox').addEventListener('click', cycleLayout);
    $('progressWrap').addEventListener('click', cycleLayout);
    $('progressWrap').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      if (!e.repeat) cycleLayout();
    });
    $('clock').addEventListener('click', cycleClock);
    $('clock').addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cycleClock(); } });
    if (kiosk()) {
      $('brightRow').hidden = false;
      bindSelect('brightness', 'brightness', function () {
        log('Screen brightness ' + (settings.brightness ? settings.brightness + '%' : 'left to the device'));
        applyBrightness();
      });
      applyBrightness();
      setInterval(applyBrightness, 5 * 60000);
    }
    $('btnDhikrNow').addEventListener('click', startDhikrManual);
    $('btnDhikr').addEventListener('click', startDhikrManual);
    $('dhikrClose').addEventListener('click', dismissDhikr);
    $('dhikrSee').addEventListener('click', function () {
      settings.dhikrSeeThrough = !settings.dhikrSeeThrough; saveSettings(); renderDhikrLook();
    });
    // Esc closes whichever full-screen message is up (TV remotes: Back often sends Escape)
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' && e.key !== 'Esc') return;
      if (!$('cue').hidden) $('cueClose').click();
      else if (dh.shown) dismissDhikr();
    }, true);
  }

  /* ---------- masjid selection ---------- */
  var LS_TITLE = 'athan.title.v1';
  var urlTitle = (function () { // ?title= shows a title for this visit (like ?masjid=)
    var m = /[?&]title=([^&]*)/.exec(location.search);
    if (!m) return null;
    try { return decodeURIComponent(m[1].replace(/\+/g, ' ')).replace(/[<>]/g, '').trim().slice(0, 80); } catch (e) { return null; }
  })();
  function savedTitle() { try { return localStorage.getItem(LS_TITLE) || ''; } catch (e) { return ''; } }
  // in a picker page (Sacramento masjids) only an explicit ?title= shows a heading: its own bar names the masjid
  function currentTitle() { return urlTitle !== null ? urlTitle : PICKER ? '' : savedTitle(); }
  function saveTitle(v) { try { if (v) localStorage.setItem(LS_TITLE, v); else localStorage.removeItem(LS_TITLE); } catch (e) { /* ignore */ } urlTitle = null; }
  function renderTitle() {
    var t = currentTitle();
    $('pageTitle').textContent = t;
    $('pageTitle').hidden = !t;
    $('titleInput').value = t;
  }
  function wireTitle() {
    $('titleInput').addEventListener('change', function () {
      var v = $('titleInput').value.replace(/[<>]/g, '').trim().slice(0, 80);
      saveTitle(v);
      renderTitle();
      syncUrl();
    });
  }

  function renderMasjidInfo() {
    var a = M.active();
    setTitle(a.name + ' · Masjidal / AthanPlus Prayer Times & Athan');
    $('footId').textContent = a.id;
    $('curMasjid').textContent = a.name + ' (' + a.id + ', ' + a.tz + ')';
    $('curMasjidSrc').textContent = { link: '(from this link, not saved)', saved: '(your saved choice)', 'default': '(default)' }[M.source()] || '';
    $('mId').value = a.id; $('mName').value = a.name; $('mTz').value = a.tz;
    if (PICKER) { $('masjidForm').hidden = true; $('masjidHelp').textContent = 'Use “Change masjid” at the top to switch.'; }
    syncUrl();
    if (!PICKER && (M.source() === 'link' || (urlTitle !== null && urlTitle !== savedTitle()))) {
      setBanner('masjid', 'warn', 'Showing ' + (M.source() === 'link' ? a.name : 'this title') + ' from this link (not saved on this device).', 'Keep these settings', function () {
        M.save(a);
        if (urlTitle !== null) saveTitle(urlTitle);
        renderTitle();
        log('Masjid saved: ' + a.name + ' (' + a.id + ')');
        renderMasjidInfo();
      });
    } else {
      setBanner('masjid', '', '');
    }
  }

  var openMasjidSheet = null; // set by wireMasjidPicker(); the masjid name taps it in edit mode

  function wireMasjidForm() {
    var list = $('tzList'), zones = [];
    try { zones = Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : []; } catch (e) { zones = []; }
    zones.forEach(function (z) { var o = document.createElement('option'); o.value = z; list.appendChild(o); });
    var msg = $('mMsg');
    function say(text, cls) { msg.textContent = text; msg.className = 'fine ' + (cls || ''); }

    // typing a different ID suggests this device's zone (the default masjid keeps its own)
    $('mId').addEventListener('change', function () {
      var id = $('mId').value.trim();
      if (id === CFG.DEFAULT_MASJID_ID) { $('mTz').value = CFG.DEFAULT_TIMEZONE; if (!$('mName').value || /^Masjid /.test($('mName').value)) $('mName').value = CFG.DEFAULT_MASJID_NAME; }
      else if (id !== M.active().id) { $('mTz').value = M.deviceTz() || $('mTz').value; if ($('mName').value === M.active().name) $('mName').value = ''; }
    });

    function switchTo(rec) {
      M.save(rec);
      renderMasjidInfo();
      log('Masjid changed to ' + M.active().name + ' (' + M.active().id + ')');
      if (!$('monthly').hidden) renderMonth(true);
      return D.useMasjid();
    }

    $('masjidForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var id = $('mId').value.trim(), zone = $('mTz').value.trim(), name = $('mName').value.trim();
      if (!M.validId(id)) { say('That does not look like a Masjidal ID (letters and digits, e.g. ' + CFG.DEFAULT_MASJID_ID + ').', 'err'); return; }
      if (!M.validTz(zone)) { say('Unknown time zone "' + zone + '". Use a name like America/New_York or Europe/London.', 'err'); return; }
      say('Checking ' + id + ' with Masjidal…');
      $('mSave').disabled = true;
      D.probeMasjid(id).then(function (info) {
        var theirDate = info.date, ourDate = C.zonedParts(Date.now(), zone).ymd;
        return switchTo({ id: id, tz: zone, name: name }).then(function () {
          if (theirDate && theirDate !== ourDate) {
            say('Switched. Note: Masjidal says today is ' + theirDate + ' for this masjid, but in ' + zone + ' it is ' + ourDate + '. If times look shifted, check the time zone.', 'err');
          } else {
            say('Switched to ' + M.active().name + '. Saved in this browser.', 'ok');
          }
        });
      }, function (err) {
        say('Could not use "' + id + '": ' + err.message + '. Nothing was changed.', 'err');
      }).then(function () { $('mSave').disabled = false; });
    });

    // edit-mode: tapping the masjid name opens the Choose-masjid sheet
    $('masjidName').addEventListener('click', function () {
      if (!isEditing()) return; // locked/calm taps are handled by the lock layer (bounce the pencil)
      if (openMasjidSheet) openMasjidSheet();
    });

    $('mReset').addEventListener('click', function () {
      M.resetToDefault();
      renderMasjidInfo();
      log('Masjid reset to default (' + CFG.DEFAULT_MASJID_NAME + ')');
      if (!$('monthly').hidden) renderMonth(true);
      D.useMasjid();
      say('Back to the default masjid.', 'ok');
    });
  }

  /* ---------- in-app masjid picker (the "Choose masjid" sheet) ----------
     A curated list (data/masjids.json) in a dropdown, grouped by city, plus an "Another masjid…"
     path that checks a typed Masjidal ID. Opened by tapping the masjid name in edit mode. The
     Settings > Masjid form stays for editing the name / time zone of the current masjid. */
  function wireMasjidPicker() {
    var MLIST = [], LS_OTHER = 'athan.masjidOther.v1', OTHER = '__other';
    // Usage ping: when a visitor switches masjid we record a hit at "<root>/?s4c=<id>" in a hidden
    // iframe. index.html fires the same hit once per session for the masjid on show, so this adds the
    // switch to the same per-masjid tally (scripts/usage.js) and surfaces a newly-typed id to the
    // daily backfill (scripts/backfill-masjids.js) right away. Stats4U keeps the short query only on
    // the root path, so just the raw Masjidal id travels; the backfill derives the time zone.
    function pingMasjid(id) {
      if (PICKER) return; // the (deprecated) picker wrapper does its own collection
      try {
        var root = location.pathname.replace(/[^/]*$/, ''); // strip "app.html" → the site/project root
        var ifr = document.createElement('iframe');
        ifr.setAttribute('aria-hidden', 'true'); ifr.tabIndex = -1;
        ifr.style.cssText = 'position:absolute;left:-9999px;top:-9999px;width:1px;height:1px;border:0';
        ifr.src = root + '?s4c=' + encodeURIComponent(id);
        ifr.onload = function () { setTimeout(function () { if (ifr.parentNode) ifr.parentNode.removeChild(ifr); }, 4000); };
        document.body.appendChild(ifr);
      } catch (e) { /* analytics must never block the switch */ }
    }
    function other() { try { return JSON.parse(localStorage.getItem(LS_OTHER) || 'null'); } catch (e) { return null; } }
    function inList(id) { for (var i = 0; i < MLIST.length; i++) if (MLIST[i].id === id) return MLIST[i]; return null; }
    function describe(m) { return m ? [m.address, m.city, m.zip].filter(Boolean).join(', ') : ''; }
    function say(msg) { var e = $('sheetErr'); e.textContent = msg || ''; e.hidden = !msg; }
    function tzOf(m) { return (m && M.validTz(m.tz)) ? m.tz : CFG.DEFAULT_TIMEZONE; }

    function fill() {
      var sel = $('sheetSelect'), groups = {}, cities = [];
      sel.innerHTML = '';
      MLIST.slice().sort(function (a, b) { return a.name.localeCompare(b.name); }).forEach(function (m) {
        var c = m.city || 'Other'; if (!groups[c]) { groups[c] = []; cities.push(c); } groups[c].push(m);
      });
      cities.sort(function (a, b) { return a === 'Other' ? 1 : b === 'Other' ? -1 : a.localeCompare(b); });
      cities.forEach(function (c) {
        var g = document.createElement('optgroup'); g.label = c;
        groups[c].forEach(function (m) { var o = document.createElement('option'); o.value = m.id; o.textContent = m.name; g.appendChild(o); });
        sel.appendChild(g);
      });
      // a masjid reached by ID that isn't on the list (the current one, or one entered before)
      var active = M.active(), entered = [];
      if (active && !inList(active.id)) entered.push(active);
      var o = other(); if (o && o.id && !inList(o.id) && (!active || o.id !== active.id)) entered.push(o);
      if (entered.length) {
        var eg = document.createElement('optgroup'); eg.label = 'Entered by ID';
        entered.forEach(function (m) { var op = document.createElement('option'); op.value = m.id; op.textContent = m.name || ('Masjid ' + m.id); eg.appendChild(op); });
        sel.appendChild(eg);
      }
      var more = document.createElement('option'); more.value = OTHER; more.textContent = 'Another masjid…'; sel.appendChild(more);
      if (active && (inList(active.id) || entered.length)) sel.value = active.id; // start on the current masjid
    }
    function showOther(on) { $('sheetOther').hidden = !on; if (on) setTimeout(function () { try { $('sheetOtherId').focus(); } catch (e) {} }, 0); }
    function refreshWhere() { $('sheetWhere').textContent = describe(inList($('sheetSelect').value)); }

    function pickerSwitch(rec) {
      M.save(rec); renderMasjidInfo();
      pingMasjid(M.active().id); // count this masjid under the usage tally (scripts/usage.js)
      log('Masjid changed to ' + M.active().name + ' (' + M.active().id + ')');
      if (!$('monthly').hidden) renderMonth(true);
      return D.useMasjid();
    }

    function openSheet() {
      if (!MLIST.length) { // list unavailable: fall back to the Settings masjid form
        if ($('settings').hidden) $('btnSettings').click();
        $('nav-prefMasjid').click();
        var f = $('masjidForm'); (f.hidden ? $('curMasjid') : $('mId')).scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      fill(); showOther($('sheetSelect').value === OTHER); refreshWhere(); say('');
      $('masjidSheet').hidden = false;
      setTimeout(function () { try { $('sheetSelect').focus(); } catch (e) {} }, 0);
    }
    function closeSheet() { $('masjidSheet').hidden = true; }

    function useOther() {
      var id = $('sheetOtherId').value.replace(/\s+/g, '');
      if (!M.validId(id)) { say('That does not look like a Masjidal ID (letters and digits, e.g. ' + CFG.DEFAULT_MASJID_ID + ').'); return; }
      var go = $('sheetGo'); go.disabled = true; say('Checking ' + id + ' with Masjidal…');
      D.probeMasjid(id).then(function () {
        var rec = { id: id, tz: M.deviceTz() || CFG.DEFAULT_TIMEZONE, name: 'Masjid ' + id };
        try { localStorage.setItem(LS_OTHER, JSON.stringify(rec)); } catch (e) { /* this visit only */ }
        return pickerSwitch(rec).then(function () { go.disabled = false; closeSheet(); });
      }, function (err) { go.disabled = false; say('Could not use "' + id + '": ' + ((err && err.message) || 'not found') + '.'); });
    }

    $('sheetSelect').addEventListener('change', function () {
      say('');
      if (this.value === OTHER) { showOther(true); $('sheetWhere').textContent = ''; return; }
      showOther(false); refreshWhere();
    });
    $('masjidSheetForm').addEventListener('submit', function (e) {
      e.preventDefault();
      if ($('sheetSelect').value === OTHER) { useOther(); return; }
      var m = inList($('sheetSelect').value) || (M.active().id === $('sheetSelect').value ? M.active() : null) || other();
      if (!m) { say('Please choose a masjid.'); return; }
      pickerSwitch({ id: m.id, tz: tzOf(m), name: m.name }); closeSheet();
    });
    $('masjidSheetClose').addEventListener('click', closeSheet);
    $('masjidSheet').addEventListener('click', function (e) { if (e.target === $('masjidSheet')) closeSheet(); }); // tap the backdrop
    document.addEventListener('keydown', function (e) { if ((e.key === 'Escape' || e.key === 'Esc') && !$('masjidSheet').hidden) closeSheet(); });

    openMasjidSheet = openSheet; // the masjid name (edit mode) opens this
    fetch('data/masjids.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (data) { MLIST = (data || []).filter(function (m) { return m && m.id && m.name; }); })
      .catch(function () { MLIST = []; }); // no list: openSheet() falls back to the Settings form
  }

  /** close a panel opened by toggle() (no-op when it is already closed) */
  function panelState() {
    var open = !$('settings').hidden || !$('monthly').hidden;
    document.documentElement.classList.toggle('panel-open', open);
    var settingsOpen = !$('settings').hidden;
    document.documentElement.classList.toggle('settings-open', settingsOpen);
    var foot = document.querySelector('.foot');
    if (settingsOpen) $('aboutStatus').appendChild(foot);
    else if (foot.parentNode === $('aboutStatus')) $('tvScroll').after(foot);
    if (!open) window.scrollTo(0, 0);
  }
  function closePanel(btnId, panelId) {
    if ($(panelId).hidden) return;
    $(panelId).hidden = true;
    $(btnId).setAttribute('aria-expanded', 'false');
    panelState();
  }
  function toggle(btn, panel, onOpen) {
    btn.addEventListener('click', function () {
      if (!panel.hidden) { closePanel(btn.id, panel.id); return; }
      panel.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      if (onOpen) onOpen();
      panelState();
      window.scrollTo(0, 0);
    });
  }

  /* ---------- wake lock ---------- */
  var wakeLock = null;
  function applyWakeLock() {
    if (!('wakeLock' in navigator)) return;
    if (settings.wakeLock && !wakeLock && !document.hidden) {
      navigator.wakeLock.request('screen').then(function (l) {
        wakeLock = l;
        l.addEventListener('release', function () { wakeLock = null; });
      }, function (err) { log('Keep screen awake refused: ' + err.message); });
    } else if (!settings.wakeLock && wakeLock) {
      wakeLock.release(); wakeLock = null;
    }
  }

  /* ---------- screen brightness (Fully Kiosk Browser only) ----------
     A web page cannot change the screen brightness. Fully Kiosk Browser (Android) gives
     pages its own `fully` object that can, so inside Fully the chosen level is applied on
     load and every 5 minutes (Android's adaptive brightness may lower it in between).
     In any other browser this does nothing and the setting is hidden. */
  function kiosk() {
    try { if (window.fully && window.fully.setScreenBrightness) return window.fully; } catch (e) { /* ignore */ }
    try { if (TOPWIN.fully && TOPWIN.fully.setScreenBrightness) return TOPWIN.fully; } catch (e) { /* ignore */ }
    return null;
  }
  function applyBrightness() {
    var k = kiosk();
    if (!k || !settings.brightness) return;
    try { k.setScreenBrightness(Math.round(settings.brightness * 2.55)); } catch (e) { /* ignore */ }
  }

  /* ---------- audio permission ----------
     No pop-up and no warning on load. Any tap anywhere enables sound for this page load
     (browsers count it as permission). The "Allow audio" button does the same explicitly,
     plays a test chime and shows how to allow sound permanently in this browser. */
  function doUnlock() {
    return E.unlock().then(function (ok) {
      if (ok) {
        updateAudioButton();
        setBanner('audio', '', '');
        log('Athan audio enabled');
        if (E.retryRecentFailed()) log('Playing the Athan that was blocked a moment ago');
      }
      updateAudioChip();
      return ok;
    });
  }
  /** kept for callers; there is no longer a master switch to surface at the top */
  function updateAudioChip() { $('audioChip').hidden = true; }
  /** "Allow audio" shows only while this browser is blocking sound */
  function updateAudioButton() { $('btnAudio').hidden = E.isUnlocked(); }

  /** what this browser needs to play sound without a tap, as plain steps */
  function browserSteps() {
    var ua = navigator.userAgent || '', ios = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    var site = location.host || 'this site';
    if (ios) return 'iPhone and iPad have no setting for this: after each reload, tap the page once. For an unattended screen, an Android tablet or TV, a laptop or a mini-PC works better.';
    if (navigator.brave) return 'Brave: sound is allowed by default. If it was changed, open brave://settings/content/autoplay and make sure ' + site + ' is not blocked.';
    if (/Edg\//.test(ua)) return 'Microsoft Edge: click the padlock next to the address → Permissions for this site → Media autoplay → Allow. (Or edge://settings/content/mediaAutoplay → Allow.)';
    if (/OPR\/|Opera/.test(ua)) return 'Opera has no per-site setting for this, so it may need a tap after each restart. For an unattended screen, use Brave or Edge, or start a kiosk browser with --autoplay-policy=no-user-gesture-required.';
    if (/SamsungBrowser/.test(ua)) return 'Samsung Internet: tap the page once after each restart, or use Brave or Edge for an unattended screen.';
    if (/Firefox\//.test(ua)) return 'Firefox: click the padlock next to the address → Permissions → Autoplay → Allow Audio and Video.';
    if (/Safari\//.test(ua) && !/Chrome|Chromium|CriOS/.test(ua)) return 'Safari: Safari menu → Settings for ' + site + ' → Auto-Play → Allow All Auto-Play.';
    if (/Chrome|Chromium|CriOS/.test(ua)) return 'Chrome has no per-site setting for this. It usually allows sound on sites you use often, but may ask for a tap after a restart. For an unattended screen, use Brave or Edge, or start Chrome as a kiosk with --autoplay-policy=no-user-gesture-required.';
    return 'Look in this browser\'s site settings for "Autoplay" or "Media autoplay" and allow it for ' + site + '.';
  }

  /** "Allow audio": everything a page can do itself, then browser steps.
      The sound that turns audio on IS the Iqamah chime, played inside the tap. */
  function allowAudio() {
    var p = E.isPlaying() ? Promise.resolve(true) : E.chime().then(function (ok) {
      if (!ok) return doUnlock();                     // fall back to the silent unlock
      setBanner('audio', '', '');
      log('Athan audio enabled (Iqamah chime played)');
      if (E.retryRecentFailed()) log('Playing the Athan that was blocked a moment ago');
      return true;
    });
    S.requestPersistence(); // keep the downloaded Athan from being evicted
    if (settings.wakeLock) applyWakeLock();
    $('audioSteps').textContent = browserSteps();
    $('audioHelp').hidden = false;
    $('audioResult').textContent = 'Checking…';
    p.then(function (ok) {
      if (ok) {
        $('audioResult').textContent = '✓ Sound is on.';
      } else {
        $('audioResult').textContent = '✗ This browser still blocks sound. Follow the steps below, then reload.';
      }
      updateAudioButton();
      $('audioHelp').scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  /* ---------- boot ---------- */
  function boot() {
    $('lateMin').textContent = CFG.LATE_PLAY_MINUTES;
    if (!C.tzSupported(tz())) {
      setBanner('tz', 'warn', 'This browser cannot convert time zones; times assume this device is set to the masjid\'s time zone (' + tz() + ').');
    }
    if (offset) setBanner('debug', 'warn', 'Test mode: clock overridden with ?now= parameter (uses separate test storage).');

    E.init({
      clock: now,
      storageSuffix: offset ? '.test' : '',
      store: S,
      lateMinutes: CFG.LATE_PLAY_MINUTES,
      fmtTime: fmtTime,
      athan: currentRecording,
      getSettings: function () { return settings; },
      onStatus: function (kind, msg, slot) {
        if (kind === 'error') {
          log(msg, true);
          setBanner('audio', 'err', msg, 'Allow audio', allowAudio);
          updateAudioButton();
        } else if (kind === 'playing') {
          log(msg);
          $('btnStopNow').hidden = false;
          setBanner('audio', '', '');
        } else if (kind === 'ok') {
          setBanner('audio', '', '');
        } else if (kind === 'info') {
          $(slot === 'fajr' ? 'athanFajrState' : 'athanState').textContent = '· ' + msg;
        }
        updateAudioChip();
      },
      onFired: function (key, rec) {
        if (rec.status === 'missed' && rec.proof) log(LABEL[key.split('|')[1]] + ' Athan missed: ' + rec.detail, true);
        if (rec.status === 'skipped') log(LABEL[key.split('|')[1]] + ' Athan not played: ' + rec.detail);
        renderStatuses();
      },
      onWake: function (gap) {
        log('Resumed after ' + Math.round(gap / 1000) + ' s pause (sleep or background)');
        D.refresh('wake');
      }
    });
    (function () {
      var last = E.lastSeenBefore(), gap = last ? now() - last : 0;
      log('Page opened' + (last && gap < 86400000 ? ' (previous page last ran at ' + fmtTime(last) + ', ' + Math.round(gap / 1000) + ' s before)' : ''));
    })();

    wireSettings();
    wireTvScroll();
    wireMasjidForm();
    wireMasjidPicker();
    renderMasjidInfo();
    wireTitle();
    renderTitle();
    S.requestPersistence();
    E.preload(); // download + keep the Athan recording now, not at prayer time

    D.onUpdate(function (reason) {
      // The schedule changed: rebuild events and re-render. The audio engine and its
      // permission are untouched; already-played prayers stay recorded.
      if (reason !== 'masjid-change' && reason !== 'page-only') firstRefreshDone = true;
      rebuildEvents();
      renderToday();
      renderClock(); // hero shows the next prayer immediately, not on the next tick
      renderDataStatus();
      if (!$('monthly').hidden) renderMonth(false);
      var m = D.meta();
      if (reason === 'page-only') return;
      if (reason === 'masjid-change') return; // cache shown; the live result logs next
      if (reason !== 'init' || m.source !== 'live') log(m.source === 'widget' ? 'Schedule refreshed from AthanPlus' : 'Schedule ' + (m.source === 'live' ? 'refreshed (live)' : 'refresh failed: ' + m.lastError + ' (using ' + m.source + ')'), m.source !== 'live' && m.source !== 'widget');
    });

    var pageOnly = !!(history.state && history.state.pageOnly);
    if (pageOnly) {
      var state = Object.assign({}, history.state);
      delete state.pageOnly;
      history.replaceState(state, '', location.href);
    }
    D.init({ clock: now, pageOnly: pageOnly, storageSuffix: offset ? '.test' : '' });
    rebuildEvents();
    renderToday();
    renderClock();
    renderDataStatus();

    // clock aligned to the second boundary
    (function loop() {
      renderClock();
      setTimeout(loop, 1000 - (Date.now() % 1000) + 5);
    })();

    var lastVis = 0;
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      applyWakeLock();
      if (Date.now() - lastVis > 60000) { lastVis = Date.now(); D.refresh('visible'); }
      renderClock();
    });
    window.addEventListener('online', function () { log('Connection restored'); D.refresh('online'); });
    window.addEventListener('offline', function () { log('Connection lost; keeping saved schedule', true); });

    // one panel at a time: Settings and the Timetable never show together, and any other page
    // button closes Settings
    toggle($('btnSettings'), $('settings'), function () { closePanel('btnMonthly', 'monthly'); });
    toggle($('btnMonthly'), $('monthly'), function () {
      closePanel('btnSettings', 'settings');
      renderMonth(true);
    });
    $('monthPrev').addEventListener('click', function () { if (--monthM < 1) { monthM = 12; monthY--; } renderMonth(false); });
    $('monthNext').addEventListener('click', function () { if (++monthM > 12) { monthM = 1; monthY++; } renderMonth(false); });
    // One tap schedules a page-only reload. A second tap switches to data only.
    var refreshButton = $('btnRefresh'), refreshLabel = $('refreshLabel');
    var pendingReload = null;
    function resetRefresh() {
      clearTimeout(pendingReload);
      pendingReload = null;
      refreshLabel.textContent = 'Refresh';
    }
    function cancelPending() {
      if (pendingReload !== null) resetRefresh();
    }
    refreshButton.onclick = function () {
      if (refreshButton.hasAttribute('aria-busy')) return;
      if (pendingReload !== null) {
        resetRefresh();
        refreshButton.setAttribute('aria-busy', 'true');
        D.refresh('manual').then(function () {
          refreshButton.removeAttribute('aria-busy');
        });
        return;
      }
      refreshLabel.textContent = 'Reload data only';
      pendingReload = setTimeout(function () {
        pendingReload = null;
        history.replaceState(Object.assign({}, history.state, {pageOnly:true}), '', location.href);
        location.reload();
      }, 2000);
    };
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') cancelPending();
      if (e.target === refreshButton && e.repeat && e.key === 'Enter') e.preventDefault();
    });
    document.addEventListener('click', function (e) {
      if (!refreshButton.contains(e.target)) cancelPending();
    }, true);
    var interruptReload = new MutationObserver(function () {
      if (!$('cue').hidden || !$('forbid').hidden || !$('btnStopNow').hidden) cancelPending();
    });
    ['cue','forbid','btnStopNow'].forEach(function (key) {
      interruptReload.observe($(key), {attributes:true,attributeFilter:['hidden']});
    });
    /* Full screen survives reloads (the watchdog's or a manual one) in this tab.
       Browsers only allow entering full screen from a tap or key press, so after a reload
       the full-screen layout is applied at once, entry is attempted (some kiosk setups allow
       it), and otherwise the first tap or key press anywhere restores real full screen. */
    var FS_KEY = 'athan.fullscreen.v1', leaving = false, fsRestorePending = false;
    function isFs() { return !!(FSDOC.fullscreenElement || FSDOC.webkitFullscreenElement); }
    function enterFs() {
      var d = FSDOC.documentElement, rq = d.requestFullscreen || d.webkitRequestFullscreen;
      if (!rq) return Promise.reject(new Error('unsupported'));
      try { var r = rq.call(d); return r && r.then ? r : Promise.resolve(); } catch (e) { return Promise.reject(e); }
    }
    function rememberFs(on) { try { if (on) sessionStorage.setItem(FS_KEY, '1'); else sessionStorage.removeItem(FS_KEY); } catch (e) { /* ignore */ } }
    window.addEventListener('pagehide', function () { leaving = true; });
    window.addEventListener('beforeunload', function () { leaving = true; });
    $('btnFullscreen').addEventListener('click', function () {
      fsRestorePending = false;
      if (isFs()) (FSDOC.exitFullscreen || FSDOC.webkitExitFullscreen).call(FSDOC);
      else enterFs().catch(function () {});
    });
    /** the browser's own full screen (F11, View → Enter Full Screen, kiosk) fires no event for the page */
    function browserFs() {
      try { if (TOPWIN.matchMedia && TOPWIN.matchMedia('(display-mode: fullscreen)').matches) return true; } catch (e) { /* old browser */ }
      // window exactly screen-sized (not just larger: a zoomed-out page is larger too)
      return Math.abs(window.innerHeight - screen.height) <= 2 && Math.abs(window.innerWidth - screen.width) <= 2;
    }
    /* The prayer-times card can be hidden with its ×; the list icon in the clock card brings it
       back. The choice lasts for this tab, reloads included. */
    var TIMES_KEY = 'athan.timesOff.v1';
    function setTimesOff(on) {
      document.documentElement.classList.toggle('times-off', on);
      var tb = $('timesBtn'), lbl = on ? 'Show the prayer times' : 'Hide the prayer times';
      tb.setAttribute('aria-pressed', String(!on)); tb.title = lbl; tb.setAttribute('aria-label', lbl);
      try { if (on) sessionStorage.setItem(TIMES_KEY, '1'); else sessionStorage.removeItem(TIMES_KEY); } catch (e) { /* ignore */ }
    }
    try { if (sessionStorage.getItem(TIMES_KEY) === '1') setTimesOff(true); } catch (e) { /* ignore */ }
    $('timesClose').addEventListener('click', function () { setTimesOff(true); log('Prayer times card hidden'); });
    // corner button: hide or show the prayer times (same as the card's ×)
    $('timesBtn').addEventListener('click', function () {
      var off = !document.documentElement.classList.contains('times-off');
      setTimesOff(off); log(off ? 'Prayer times card hidden' : 'Prayer times card shown again');
    });
    /** one place that applies the full-screen look (page button, browser F11/kiosk, or restoring after a reload) */
    function applyFsLook() {
      var on = IN_APP || isFs() || fsRestorePending || browserFs();
      document.documentElement.classList.toggle('is-fullscreen', on);
      $('fsHint').hidden = !(fsRestorePending && !isFs());
      $('btnFullscreen').textContent = isFs() ? 'Exit full screen' : 'Full screen';
    }
    function onFs() {
      var fs = isFs();
      if (!leaving) rememberFs(fs); // leaving full screen because of a reload does not count
      if (fs) fsRestorePending = false;
      applyFsLook();
    }
    FSDOC.addEventListener('fullscreenchange', onFs);
    window.addEventListener('resize', applyFsLook);
    FSDOC.addEventListener('webkitfullscreenchange', onFs);
    var wasFs = false;
    try { wasFs = sessionStorage.getItem(FS_KEY) === '1'; } catch (e) { wasFs = false; }
    if (wasFs && !isFs()) {     // inside the outer frame full screen normally survives, so nothing to restore
      fsRestorePending = true;
      enterFs().catch(function () {
        var restore = function (e) {
          document.removeEventListener('pointerup', restore, true);
          document.removeEventListener('keydown', restore, true);
          if (!fsRestorePending) return;
          if (e.type === 'keydown' && (e.key === 'Escape' || e.key === 'Esc')) { // Esc: user wants out
            fsRestorePending = false; rememberFs(false); onFs(); return;
          }
          if (e.target && e.target.id === 'btnFullscreen') return; // that button handles it
          enterFs().then(function () { log('Full screen restored'); }, function () {});
        };
        // pointerup (not pointerdown): on touch screens only the finger lift counts as a gesture
        document.addEventListener('pointerup', restore, true);
        document.addEventListener('keydown', restore, true);
      });
    }
    applyFsLook();
    if (IN_APP || !(FSDOC.documentElement.requestFullscreen || FSDOC.documentElement.webkitRequestFullscreen)) $('btnFullscreen').hidden = true;

    // in edit mode the pencil's click exits; while locked a plain tap only nudges (a hold unlocks, wired below)
    $('moreBtn').addEventListener('click', function () { if (isEditing()) chooseLock(true); else nudgeEdit(); });
    // a tap on the sound layer enables sound (the page-wide tap handler does the unlocking); if sound
    // already works, the layer just goes away
    $('btnAudio').addEventListener('click', function () { if (E.isUnlocked()) updateAudioButton(); });
    // TV remotes: OK on the sound layer counts as the tap that enables sound
    $('btnAudio').addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('btnAudio').click(); } });
    // Remember an explicit lock through refreshes, without locking unrelated tabs.
    var locked = false;
    try { locked = sessionStorage.getItem(lockKey()) === '1'; } catch (e) {}
    setEdit(!locked, true);
    /* Locked is now the page's own resting state (not editing). While locked only pop-up dismissals
       act (Athan, reminders, screensaver, prohibited-time warning), the pencil (held to unlock) and the
       pop-up "keep showing" checkboxes; a tap still enables sound; any other tap peeks at the times. */
    var LOCK_OK = ['btnStopNow', 'cueClose', 'dhikrClose', 'dhikrSee', 'forbidClose', 'btnAudio',
      'moreBtn', 'btnRotate', 'dhikrKeep', 'forbidKeep'];
    // back-compat: a kiosk wrapper may still call this, but the page now drives its own lock
    window.AthanDisplay = { setLocked: function (on) { setEdit(!on); } };
    // swallow the one click a just-completed hold would otherwise fire (registered FIRST so it beats
    // the locked-peek handler and any switch/pencil click handler on the same node)
    document.addEventListener('click', function (e) { if (swallow) { swallow = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    document.addEventListener('click', function (e) {
      if (!isLocked() || makkah) return;
      for (var n = e.target; n && n.nodeType === 1; n = n.parentNode) {
        if (LOCK_OK.indexOf(n.id) >= 0 || (n.classList && n.classList.contains('why-keep'))) return; // (label text taps too)
      }
      e.preventDefault(); e.stopPropagation(); // the page-wide sound unlock (same node) still runs
      var d = document.documentElement;
      if (d.classList.contains('times-off')) peekTimes(!d.classList.contains('peek')); // times already showing: nothing to peek at
      else nudgeEdit(); // a blocked tap (e.g. a notice's ×) bounces the pencil: hold it to edit, then act
    }, true);
    // locked: no page scrolling (CSS sets overflow: hidden too); only an open, taller-than-screen peek sheet scrolls
    function lockScroll(e) {
      if (!isLocked() || makkah) return;
      for (var n = e.target; n && n.nodeType === 1; n = n.parentNode) {
        if (n.classList && n.classList.contains('today') && document.documentElement.classList.contains('peek') && n.scrollHeight > n.clientHeight) return;
      }
      if (e.cancelable) e.preventDefault();
    }
    document.addEventListener('touchmove', lockScroll, { passive: false });
    document.addEventListener('wheel', lockScroll, { passive: false });
    // outside edit mode: a tap on a data-edit control does nothing (capture: before its own handler),
    // and any tap anywhere points at the pencil so people know where editing starts
    document.addEventListener('click', function (e) {
      if (isEditing() || isLocked()) return;
      for (var n = e.target; n && n.nodeType === 1; n = n.parentNode) {
        if (n.id === 'moreBtn' || n.id === 'dhikr' || n.id === 'cue' || n.id === 'forbid' || n.id === 'btnStopNow' || n.id === 'btnAudio') return; // pop-ups above the page handle their own taps
      }
      // a peek is open: any tap closes it, and does nothing else
      if (document.documentElement.classList.contains('peek')) { peekTimes(false); e.preventDefault(); e.stopPropagation(); return; }
      // prayer times hidden: a tap on the clock card peeks at them instead
      if (document.documentElement.classList.contains('times-off')) {
        for (var h = e.target; h && h.nodeType === 1; h = h.parentNode) {
          if (h.classList && h.classList.contains('hero')) { peekTimes(true); e.preventDefault(); e.stopPropagation(); return; }
        }
      }
      nudgeEdit();
      if (editOnly(e.target)) { e.preventDefault(); e.stopPropagation(); }
    }, true);
    // Fade idle controls without changing the lock.
    AthanIdle.after(10 * 60000,
      function () { document.documentElement.classList.add('idle'); },
      function () { document.documentElement.classList.remove('idle'); });
    // the help note can be closed for good on this device
    var LS_HELP = 'athan.helpHidden.v1';
    try { if (localStorage.getItem(LS_HELP) === '1') $('help').hidden = true; } catch (e) { /* ignore */ }
    $('helpClose').addEventListener('click', function () {
      $('help').hidden = true; try { localStorage.setItem(LS_HELP, '1'); } catch (e) { /* ignore */ }
    });
    $('audioHelpClose').addEventListener('click', function () { $('audioHelp').hidden = true; });
    $('audioChip').addEventListener('click', function () { $('btnSettings').click(); });
    // any tap anywhere re-enables audio while it is blocked (a TV remote "OK" on any button works),
    // and replays an Athan that was blocked within the last few minutes
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (t && t.hasAttribute && t.hasAttribute('data-unlock')) return; // that button unlocks itself
      if (!E.isUnlocked()) doUnlock();
    }, true);

    /* ---------- hold-to-act wiring ---------- */
    // (the click-swallow handler is registered earlier, before the locked-peek handler)
    // Native checkbox clicks handle settings and unlocked overlays.
    document.addEventListener('change', function (e) {
      var input = e.target;
      if (!isLocked() && input.matches('.why-keep input.switch')) {
        input.checked = true; // ready for the next time this feature is enabled
        disableFeature(input.getAttribute('data-why'));
      }
    });
    document.addEventListener('click', function (e) {
      if (isLocked() && e.target.closest('.why-keep')) { e.preventDefault(); e.stopPropagation(); }
    }, true);
    document.addEventListener('pointerdown', function (e) {
      if (!isLocked()) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      var row = e.target.closest ? e.target.closest('.why-keep') : null;
      if (!row) return;
      var input = row.querySelector('input.switch'); if (!input || input.disabled) return;
      holdX = e.clientX; holdY = e.clientY;
      holdOverlay(row, input);
    });
    // the pencil: hold it (the button fills) to enter edit mode / unlock; a quick tap only nudges
    $('moreBtn').addEventListener('pointerdown', function (e) {
      if (isEditing()) return;                 // in edit mode the pencil's click exits instead
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      holdX = e.clientX; holdY = e.clientY;
      beginHold($('moreBtn'), true, function () { chooseLock(false); });
    });
    // cancel a hold on release, a drag, or a system cancel; clear the swallow once a completed hold's click is past
    document.addEventListener('pointerup', function () { if (holdDone) setTimeout(function () { swallow = false; }, 0); else endHold(); }, true);
    document.addEventListener('pointercancel', function () { endHold(); }, true);
    document.addEventListener('pointermove', function (e) {
      if (holdCell && (Math.abs(e.clientX - holdX) > 12 || Math.abs(e.clientY - holdY) > 12)) endHold();
    }, true);
    document.addEventListener('contextmenu', function (e) { if (holdCell) e.preventDefault(); });

    // keyboard / TV remote: Enter or Space holds (for remotes without a pointer)
    document.addEventListener('keydown', function (e) {
      if (e.repeat || (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar')) return;
      var t = e.target;
      if (t && t.id === 'moreBtn') { if (isEditing()) return; e.preventDefault(); beginHold($('moreBtn'), true, function () { chooseLock(false); }); return; }
      if (!isLocked()) {
        if (e.key === 'Enter' && t.matches('input.switch')) { e.preventDefault(); t.click(); }
        return;
      }
      var row = t && t.closest ? t.closest('.why-keep') : null;
      if (row && row.querySelector('input.switch')) {
        var input = row.querySelector('input.switch'); if (input.disabled) return;
        e.preventDefault(); holdOverlay(row, input);
      }
    });
    document.addEventListener('keyup', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
      if (holdDone) setTimeout(function () { swallow = false; }, 0); else endHold();
    });

    // the floating Lock button (edit mode only): lock, exactly like leaving edit mode
    $('btnLock').addEventListener('click', function () { chooseLock(true); });
    // the orientation lock is only honoured in full screen / an installed PWA: (re)apply it on entering full screen.
    // (The "Press here to rotate" button needs on-device tilt detection and is not wired yet — see btnRotate.)
    FSDOC.addEventListener('fullscreenchange', function () { if (isLocked() && !isEditing()) lockOrientation(); });

    window.initExperiments(TOPWIN, function (params) {
      viewParams = params;
      makkah = params.get('makkah') === '1';
      document.documentElement.classList.toggle('makkah', makkah);
      closePanel('btnMonthly', 'monthly');
      closePanel('btnSettings', 'settings');
      if (makkah && dh.shown) hideDhikr();
      $('layoutPick').value = layout();
      $('palettePick').value = palette();
      applyTheme(); applyClockMode(); renderTopButtons(); renderClock();
    });
    applyWakeLock();
    startWatchdogBackups();
    // some browsers (or sites allowed to autoplay) need no tap at all
    E.probe().then(function (ok) {
      log(ok ? 'Audio permitted by browser without a tap' : 'This browser allows sound after the first tap on the page');
      updateAudioChip();
      updateAudioButton();
    });

    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('sw.js').catch(function () { /* optional */ });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
