/*
 * Masjidal / AthanPlus Prayer Times & Athan Display — https://github.com/sacmusevents/masjidal-athanplus-display
 * masjid.js — decides which Masjidal masjid the page shows. Loaded right after
 * config.js and before every other module.
 *
 * Priority:  URL parameters (?masjid=ID&tz=Area/City&name=…)   — this visit only
 *            → saved choice (localStorage, with a cookie as backup)
 *            → the default masjid in config.js
 *
 * The active choice is written into ATHAN_CONFIG (MASJID_ID, TIMEZONE, MASJID_NAME)
 * so the other modules simply read the config.
 */
(function (root) {
  'use strict';
  var CFG = root.ATHAN_CONFIG;
  var LS_KEY = 'athan.masjid.v1';
  var COOKIE = 'athan_masjid';
  var ID_RE = /^[A-Za-z0-9_-]{3,32}$/;

  // keep the shipped defaults
  CFG.DEFAULT_MASJID_ID = CFG.MASJID_ID;
  CFG.DEFAULT_TIMEZONE = CFG.TIMEZONE;
  CFG.DEFAULT_MASJID_NAME = CFG.MASJID_NAME;

  function deviceTz() {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; }
  }
  function validTz(tz) {
    if (!tz) return false;
    try { new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(0); return true; } catch (e) { return false; }
  }
  function clean(rec) {
    if (!rec || !ID_RE.test(String(rec.id || ''))) return null;
    var id = String(rec.id);
    var isDefault = id === CFG.DEFAULT_MASJID_ID;
    var tz = validTz(rec.tz) ? rec.tz : (isDefault ? CFG.DEFAULT_TIMEZONE : (deviceTz() || CFG.DEFAULT_TIMEZONE));
    var name = String(rec.name || '').replace(/[<>]/g, '').slice(0, 80).trim();
    if (!name) name = isDefault ? CFG.DEFAULT_MASJID_NAME : 'Masjid ' + id;
    return { id: id, tz: tz, name: name };
  }

  function readCookie() {
    var m = document.cookie.match(new RegExp('(?:^|; )' + COOKIE + '=([^;]*)'));
    if (!m) return null;
    try { return JSON.parse(decodeURIComponent(m[1])); } catch (e) { return null; }
  }
  function cookiePath() { return location.pathname.replace(/[^/]*$/, '') || '/'; }
  function writeCookie(rec) {
    var v = rec ? encodeURIComponent(JSON.stringify(rec)) : '';
    var age = rec ? 400 * 86400 : 0; // ~13 months (browser maximum)
    document.cookie = COOKIE + '=' + v + '; max-age=' + age + '; path=' + cookiePath() + '; SameSite=Lax' +
      (location.protocol === 'https:' ? '; Secure' : '');
  }
  function readSaved() {
    var rec = null;
    try { rec = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch (e) { rec = null; }
    return clean(rec) || clean(readCookie());
  }
  function readParams() {
    var q = {};
    location.search.replace(/^\?/, '').split('&').forEach(function (kv) {
      if (!kv) return;
      var i = kv.indexOf('=');
      var k = decodeURIComponent((i < 0 ? kv : kv.slice(0, i)).replace(/\+/g, ' '));
      q[k] = i < 0 ? '' : decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' '));
    });
    var id = q.masjid || q.masjid_id;
    if (!id) return null;
    return clean({ id: id, tz: q.tz, name: q.name });
  }

  var active, source;
  function apply(rec, src) {
    active = rec; source = src;
    CFG.MASJID_ID = rec.id;
    CFG.TIMEZONE = rec.tz;
    CFG.MASJID_NAME = rec.name;
    CFG.IS_DEFAULT_MASJID = rec.id === CFG.DEFAULT_MASJID_ID;
  }

  var fromParam = readParams(), saved = readSaved();
  function same(a, b) { return a && b && a.id === b.id && a.tz === b.tz && a.name === b.name; }
  var dflt = clean({ id: CFG.DEFAULT_MASJID_ID, tz: CFG.DEFAULT_TIMEZONE, name: CFG.DEFAULT_MASJID_NAME });
  // a bookmarked link that matches what is already saved (or the default) is not "from a link"
  if (fromParam && same(fromParam, saved)) apply(saved, 'saved');
  else if (fromParam && !saved && same(fromParam, dflt)) apply(dflt, 'default');
  else if (fromParam) apply(fromParam, 'link');
  else if (saved) apply(saved, 'saved');
  else apply(dflt, 'default');

  root.AthanMasjid = {
    active: function () { return active; },
    source: function () { return source; },        // 'link' | 'saved' | 'default'
    deviceTz: deviceTz,
    validTz: validTz,
    validId: function (id) { return ID_RE.test(String(id || '')); },
    clean: clean,
    /** persist + activate (callers then reload data and update the address bar) */
    save: function (rec) {
      rec = clean(rec);
      if (!rec) throw new Error('Invalid Masjidal ID');
      // "default" means the shipped masjid unchanged — including its name. A custom name on the
      // default id/tz is still a choice to remember, so it must be saved, not cleared.
      var isDefault = rec.id === CFG.DEFAULT_MASJID_ID && rec.tz === CFG.DEFAULT_TIMEZONE && rec.name === CFG.DEFAULT_MASJID_NAME;
      try {
        if (isDefault) localStorage.removeItem(LS_KEY); else localStorage.setItem(LS_KEY, JSON.stringify(rec));
      } catch (e) { /* cookie still holds it */ }
      writeCookie(isDefault ? null : rec);
      apply(rec, isDefault ? 'default' : 'saved');
      return rec;
    },
    resetToDefault: function () {
      return this.save({ id: CFG.DEFAULT_MASJID_ID, tz: CFG.DEFAULT_TIMEZONE, name: CFG.DEFAULT_MASJID_NAME });
    },
    /** link that opens this page on the given masjid */
    shareUrl: function (rec) {
      var base = location.origin + location.pathname;
      return base + '?masjid=' + encodeURIComponent(rec.id) + '&tz=' + encodeURIComponent(rec.tz) +
        (rec.name && rec.name !== 'Masjid ' + rec.id ? '&name=' + encodeURIComponent(rec.name) : '');
    }
  };
})(this);
