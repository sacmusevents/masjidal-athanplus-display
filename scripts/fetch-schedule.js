#!/usr/bin/env node
/*
 * Masjidal / AthanPlus Prayer Times & Athan Display — https://github.com/sacmusevents/masjidal-athanplus-display
 * fetch-schedule.js — run by .github/workflows/update-schedule.yml (or locally).
 * Pulls this masjid's timetable from the public Masjidal API (no credentials
 * needed) plus the Jumu'ah list from the AthanPlus widget, and writes
 * data/schedule.json as an offline / outage fallback for the page.
 *
 * Usage: node scripts/fetch-schedule.js
 * Requires Node 18+ (built-in fetch). No npm dependencies.
 */
'use strict';
var fs = require('fs');
var path = require('path');
var core = require('../js/core.js');
var cfg = require('../js/config.js');



function monthRanges(todayYmd, before, after) {
  var y = +todayYmd.slice(0, 4), m = +todayYmd.slice(5, 7);
  var out = [];
  for (var k = -before; k <= after; k++) {
    var mm = m + k, yy = y;
    while (mm < 1) { mm += 12; yy--; }
    while (mm > 12) { mm -= 12; yy++; }
    var from = yy + '-' + core.pad(mm) + '-01';
    var to = yy + '-' + core.pad(mm) + '-' + core.pad(core.daysInMonth(yy, mm));
    out.push([from, to]);
  }
  return out;
}

async function getJson(url) {
  var res = await fetch(url, { headers: { 'Accept': 'application/json' } });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + url);
  return res.json();
}

async function update(m) {
  const primary = m.id === cfg.MASJID_ID;
  const OUT = path.join(__dirname, '..', 'data', primary ? 'schedule.json' : 'schedules/' + m.id + '.json');
  const zone = m.tz || cfg.TIMEZONE;
  var today = core.zonedParts(Date.now(), zone).ymd;
  var days = {};
  const previous = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {days:{}};
  const widgetMonths = [];
  var ranges = monthRanges(today, primary ? 1 : 0, primary ? 2 : 1); // previous month … two months ahead
  for (var i = 0; i < ranges.length; i++) {
    var url = cfg.API_RANGE + '?masjid_id=' + encodeURIComponent(m.id) +
      '&from_date=' + ranges[i][0] + '&to_date=' + ranges[i][1];
    var got;
    try {
      got = core.normalizeRange(await getJson(url));
      if (ranges[i][0] <= today && today <= ranges[i][1] && !core.validDay(got[today]))
        throw new Error('Missing today');
    } catch (err) {

      const [from, to] = ranges[i];
      console.warn(from, err.message, 'Trying monthly widget');
      got = await require('./widget-month').fetchMonth(m.id, from, previous.days);
      widgetMonths.push(from.slice(0,7));
    }
    Object.keys(got).forEach(function (d) { if (core.validDay(got[d])) days[d] = got[d]; });
  }
  if (!days[today]) throw new Error('No valid schedule returned for today (' + today + ')');

  var jumuahWidget = [];
  try {
    var res = await fetch(cfg.WIDGET_MONTHLY + '?theme=0&masjid_id=' + encodeURIComponent(m.id));
    if (res.ok) jumuahWidget = core.parseJumuahWidget(await res.text());
  } catch (e) {
    console.warn('Jumuah widget fetch failed (kept API values only):', e.message);
  }

  var sorted = {};
  Object.keys(days).sort().forEach(function (d) { sorted[d] = days[d]; });
  var payload = {
    masjid_id: m.id,
    timezone: zone,
    source: widgetMonths.length ? 'AthanPlus widget fallback: ' + widgetMonths.join(', ') : 'masjidal.com/api/v1/time/range + timing.athanplus.com monthly widget',
    jumuah_widget: jumuahWidget,
    days: sorted
  };

  // A daily heartbeat distinguishes a verified, unchanged widget from an outage.
  if (widgetMonths.length) payload.widget_checked_on = today;
  // Only bump generated_at when the data actually changed, so the workflow
  // does not create an empty commit every day.
  var prev = null;
  try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (e) { /* first run */ }
  var prevCore = prev ? JSON.stringify(Object.assign({}, prev, { generated_at: undefined })) : '';
  var nextCore = JSON.stringify(Object.assign({}, payload, { generated_at: undefined }));
  if (prevCore === nextCore) {
    console.log('Schedule unchanged (' + Object.keys(sorted).length + ' days).');
    return;
  }
  payload = Object.assign({ generated_at: new Date().toISOString() }, payload);
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(payload, null, 1) + '\n');
  console.log('Wrote ' + OUT + ': ' + Object.keys(sorted).length + ' days, Jumuah ' + JSON.stringify(jumuahWidget));
}

async function main() {
  for (const m of require('../data/masjids.json')) {
    if (!/^[A-Za-z0-9_-]{3,32}$/.test(m.id)) throw new Error('Invalid ID');
    await update(m);
  }
}

main().catch(function (e) { console.error(e); process.exit(1); });
