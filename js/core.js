/*
 * Masjidal / AthanPlus Prayer Times & Athan Display — https://github.com/sacmusevents/masjidal-athanplus-display
 * core.js — pure helpers shared by the browser page and the GitHub Action
 * (scripts/fetch-schedule.js). No DOM access here.
 *
 * Works as a classic <script> (exposes window.AthanCore) and as a CommonJS
 * module (module.exports) so the same parsing code runs in both places.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AthanCore = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
  // Masjidal API field names -> our keys
  var API_KEYS = { fajr: 'fajr', dhuhr: 'zuhr', asr: 'asr', maghrib: 'maghrib', isha: 'isha' };
  var MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /** "5:44AM", "12:15 PM", "13:05" -> "05:44" / "12:15" / "13:05"; anything else -> null */
  function parseTime(s) {
    if (s === null || s === undefined) return null;
    var m = String(s).match(/^\s*(\d{1,2})\s*:\s*(\d{2})\s*([AaPp])?\.?\s*[Mm]?\.?\s*$/);
    if (!m) return null;
    var h = parseInt(m[1], 10), min = parseInt(m[2], 10);
    if (min > 59) return null;
    if (m[3]) {
      if (h < 1 || h > 12) return null;
      var pm = m[3].toLowerCase() === 'p';
      if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12;
    } else if (h > 23) {
      return null;
    }
    return pad(h) + ':' + pad(min);
  }

  /** "Sunday, Nov 29, 2026" -> "2026-11-29"; also accepts "2026-11-29" */
  function parseApiDate(s) {
    if (!s) return null;
    s = String(s);
    var iso = s.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return iso[1] + '-' + iso[2] + '-' + iso[3];
    var m = s.match(/([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/);
    if (!m) return null;
    var mo = MONTHS[m[1].toLowerCase()];
    if (!mo) return null;
    return m[3] + '-' + pad(mo) + '-' + pad(parseInt(m[2], 10));
  }

  function ymdToUTC(ymd) {
    var p = ymd.split('-');
    return Date.UTC(+p[0], +p[1] - 1, +p[2]);
  }
  function utcToYmd(ms) {
    var d = new Date(ms);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }
  function addDays(ymd, n) { return utcToYmd(ymdToUTC(ymd) + n * 86400000); }
  function weekday(ymd) { return new Date(ymdToUTC(ymd)).getUTCDay(); } // 0=Sun … 5=Fri
  function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }

  /* ---------- time-zone helpers (masjid time, independent of device zone) ---------- */
  var fmtCache = {};
  function tzSupported(tz) {
    try { new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(0); return true; } catch (e) { return false; }
  }
  function getFmt(tz) {
    if (!fmtCache[tz]) {
      fmtCache[tz] = new Intl.DateTimeFormat('en-US', {
        timeZone: tz, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit'
      });
    }
    return fmtCache[tz];
  }
  /** epoch ms -> {y,m,d,h,mi,s,ymd} as wall-clock in tz */
  function zonedParts(ms, tz) {
    var out = {};
    if (tz && tzSupported(tz)) {
      var f = getFmt(tz);
      if (f.formatToParts) {
        var parts = f.formatToParts(new Date(ms));
        for (var i = 0; i < parts.length; i++) out[parts[i].type] = parts[i].value;
        out = { y: +out.year, m: +out.month, d: +out.day, h: (+out.hour) % 24, mi: +out.minute, s: +out.second };
      } else {
        // older browsers (e.g. some TV sets): parse "11/29/2026, 13:05:07"
        var x = f.format(new Date(ms)).replace(/[^\d\/:, ]/g, '').match(/(\d+)\/(\d+)\/(\d+),?\s*(\d+):(\d+):(\d+)/);
        out = { y: +x[3], m: +x[1], d: +x[2], h: (+x[4]) % 24, mi: +x[5], s: +x[6] };
      }
    } else {
      var dt = new Date(ms);
      out = { y: dt.getFullYear(), m: dt.getMonth() + 1, d: dt.getDate(), h: dt.getHours(), mi: dt.getMinutes(), s: dt.getSeconds() };
    }
    out.ymd = out.y + '-' + pad(out.m) + '-' + pad(out.d);
    return out;
  }
  /** wall-clock "YYYY-MM-DD" + "HH:MM" in tz -> epoch ms (DST-safe) */
  function zonedToEpoch(ymd, hhmm, tz) {
    var p = ymd.split('-'), t = hhmm.split(':');
    var wallUTC = Date.UTC(+p[0], +p[1] - 1, +p[2], +t[0], +t[1], 0);
    var guess = wallUTC;
    for (var i = 0; i < 3; i++) {
      var z = zonedParts(guess, tz);
      var asUTC = Date.UTC(z.y, z.m - 1, z.d, z.h, z.mi, z.s);
      var diff = wallUTC - asUTC;
      if (diff === 0) break;
      guess += diff;
    }
    return guess;
  }

  /* ---------- Masjidal response normalisation ---------- */

  /**
   * Normalise /api/v1/time/range JSON into
   * { "YYYY-MM-DD": { hijri, adhan:{fajr,sunrise,dhuhr,asr,maghrib,isha}, iqamah:{…}, jumuah:[…] } }
   * salah[] and iqamah[] are joined by parsed date, never by array index.
   */
  function normalizeRange(json) {
    if (!json || json.status !== 'success' || !json.data) {
      var msg = json && json.message && json.message.length ? json.message.join('; ') : 'unexpected response';
      throw new Error('Masjidal API: ' + msg);
    }
    var salah = json.data.salah || [], iqamah = json.data.iqamah || [];
    var days = {}, iq = {}, i, k;
    for (i = 0; i < iqamah.length; i++) {
      var di = parseApiDate(iqamah[i].date);
      if (di) iq[di] = iqamah[i];
    }
    for (i = 0; i < salah.length; i++) {
      var s = salah[i], ymd = parseApiDate(s.date);
      if (!ymd) continue;
      var q = iq[ymd] || {};
      var day = { hijri: formatHijri(s), adhan: { sunrise: parseTime(s.sunrise) }, iqamah: {}, jumuah: [] };
      for (k = 0; k < PRAYERS.length; k++) {
        var key = PRAYERS[k], api = API_KEYS[key];
        day.adhan[key] = parseTime(s[api]);
        day.iqamah[key] = parseTime(q[api]);
      }
      var j1 = parseTime(q.jummah1), j2 = parseTime(q.jummah2), j3 = parseTime(q.jummah3);
      if (j1) day.jumuah.push(j1);
      if (j2) day.jumuah.push(j2);
      if (j3) day.jumuah.push(j3);
      days[ymd] = day;
    }
    return days;
  }

  function formatHijri(s) {
    if (!s || !s.hijri_date) return '';
    var m = String(s.hijri_date).match(/(\d{1,2})\s*,\s*(\d{3,4})/);
    if (!m) return String(s.hijri_date) + (s.hijri_month ? ' ' + s.hijri_month : '');
    return m[1] + ' ' + (s.hijri_month || '') + ' ' + m[2] + ' AH';
  }

  /** a day is usable only if all five adhan times parsed */
  function validDay(day) {
    if (!day || !day.adhan) return false;
    for (var i = 0; i < PRAYERS.length; i++) if (!day.adhan[PRAYERS[i]]) return false;
    return true;
  }

  /** Extract Jumu'ah times from the AthanPlus monthly widget HTML (#jumuah table). */
  function parseJumuahWidget(html) {
    var m = String(html).match(/<table[^>]*id=["']?jumuah["']?[^>]*>([\s\S]*?)<\/table>/i);
    if (!m) return [];
    var out = [], re = /<span>\s*([^<]+?)\s*<\/span>/gi, x;
    while ((x = re.exec(m[1]))) {
      var t = parseTime(x[1]);
      if (t && out.indexOf(t) === -1) out.push(t);
    }
    return out;
  }

  /** "13:05" -> "1:05 PM" */
  function to12h(hhmm, withSuffix) {
    if (!hhmm) return '—';
    var t = hhmm.split(':'), h = +t[0], ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12; if (h === 0) h = 12;
    return h + ':' + t[1] + (withSuffix === false ? '' : ' ' + ap);
  }

  return {
    PRAYERS: PRAYERS, pad: pad, parseTime: parseTime, parseApiDate: parseApiDate,
    addDays: addDays, weekday: weekday, daysInMonth: daysInMonth, ymdToUTC: ymdToUTC,
    tzSupported: tzSupported, zonedParts: zonedParts, zonedToEpoch: zonedToEpoch,
    normalizeRange: normalizeRange, validDay: validDay, parseJumuahWidget: parseJumuahWidget,
    to12h: to12h
  };
});
