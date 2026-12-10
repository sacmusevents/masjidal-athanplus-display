#!/usr/bin/env node
/*
 * backfill-masjids.js — add masjids that visitors entered by ID to data/masjids.json.
 *
 * How IDs arrive: the in-app "Choose masjid" sheet (js/app.js) loads "<root>/?s4c=<id>" in a hidden
 * iframe when a typed Masjidal ID checks out. index.html carries the public Stats4U counter
 * (9700514213) and, in that mode, only runs the counter. Stats4U keeps the (short) query string on the
 * root path, so the page view is recorded as /?s4c=<id> and shows up in that counter's JSON export
 * under pages[]. Only the raw id travels; this script works out the time zone from the masjid's state.
 *
 * This script (run daily by .github/workflows/backfill-masjids.yml):
 *   1. scrapes a fresh export link + token from the counter's public live page,
 *   2. reads pages[] and pulls the s4c=<id> values,
 *   3. drops IDs already on the list,
 *   4. confirms each remaining ID returns times from Masjidal (public API),
 *   5. reads the masjid's name + address from the AthanPlus monthly widget,
 *   6. derives a US time zone from the address state (America/Los_Angeles if unknown),
 *   7. appends it to data/masjids.json (tz only when it isn't the Pacific default).
 *
 * No secrets: every endpoint is public. Node 18+ (global fetch), no dependencies.
 *   node scripts/backfill-masjids.js            # live
 *   node scripts/backfill-masjids.js --dry-run  # don't write the file
 */
'use strict';
const fs = require('fs');
const path = require('path');

const COUNTER = '9700514213';                                   // the display's Stats4U counter
const LIVE = 'https://www.stats4u.net/live/' + COUNTER;
const RANGE = 'https://masjidal.com/api/v1/time/range';
const WIDGET = 'https://timing.athanplus.com/masjid/widgets/monthly';
const DEFAULT_TZ = 'America/Los_Angeles';
const FILE = path.join(__dirname, '..', 'data', 'masjids.json');
const ID_RE = /^[A-Za-z0-9_-]{3,32}$/;
const UA = 'masjidal-athanplus-display-backfill';
const dryRun = process.argv.includes('--dry-run');

// US state/territory -> IANA time zone. Multi-zone states use their most populous zone; rare
// exceptions (FL/TX/KY/TN/IN panhandles, etc.) can be hand-corrected in data/masjids.json.
const STATE_TZ = {
  AL: 'America/Chicago', AK: 'America/Anchorage', AZ: 'America/Phoenix', AR: 'America/Chicago',
  CA: 'America/Los_Angeles', CO: 'America/Denver', CT: 'America/New_York', DE: 'America/New_York',
  DC: 'America/New_York', FL: 'America/New_York', GA: 'America/New_York', HI: 'Pacific/Honolulu',
  ID: 'America/Boise', IL: 'America/Chicago', IN: 'America/Indiana/Indianapolis', IA: 'America/Chicago',
  KS: 'America/Chicago', KY: 'America/New_York', LA: 'America/Chicago', ME: 'America/New_York',
  MD: 'America/New_York', MA: 'America/New_York', MI: 'America/Detroit', MN: 'America/Chicago',
  MS: 'America/Chicago', MO: 'America/Chicago', MT: 'America/Denver', NE: 'America/Chicago',
  NV: 'America/Los_Angeles', NH: 'America/New_York', NJ: 'America/New_York', NM: 'America/Denver',
  NY: 'America/New_York', NC: 'America/New_York', ND: 'America/Chicago', OH: 'America/New_York',
  OK: 'America/Chicago', OR: 'America/Los_Angeles', PA: 'America/New_York', RI: 'America/New_York',
  SC: 'America/New_York', SD: 'America/Chicago', TN: 'America/Chicago', TX: 'America/Chicago',
  UT: 'America/Denver', VT: 'America/New_York', VA: 'America/New_York', WA: 'America/Los_Angeles',
  WV: 'America/New_York', WI: 'America/Chicago', WY: 'America/Denver', PR: 'America/Puerto_Rico'
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** fetch with a few retries: Stats4U occasionally answers 503/429 under load. Retry those
    (and network errors) with backoff; fail fast on a real 4xx. */
async function fetchRetry(url, opts, tries = 4) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, opts);
      if (r.ok) return r;
      if (r.status < 500 && r.status !== 429) throw new Error('HTTP ' + r.status + ' for ' + url);
      last = new Error('HTTP ' + r.status + ' for ' + url);
    } catch (e) { last = e; }
    if (i < tries - 1) { console.log(`retry ${i + 1}/${tries - 1} (${last.message})`); await sleep(1000 * 2 ** i); }
  }
  throw last;
}
async function text(url) {
  const r = await fetchRetry(url, { headers: { 'User-Agent': UA } });
  return r.text();
}
async function json(url) {
  const r = await fetchRetry(url, { headers: { 'User-Agent': UA, 'Accept': 'application/json' } });
  return r.json();
}

/** scrape a fresh, signed export link from the counter's live page, then fetch its pages[] */
async function collectedPages() {
  const html = await text(LIVE);
  const m = html.match(/action=export[^"'<>]*format=json[^"'<>]*/);
  if (!m) throw new Error('could not find a JSON export link on the Stats4U live page');
  const q = m[0].replace(/&amp;/g, '&');
  const data = await json(LIVE + '?' + q);
  return Array.isArray(data.pages) ? data.pages : [];
}

/** every distinct masjid id seen in an s4c=<id> query in pages[] */
function collectedIds(pages) {
  const ids = [];
  pages.forEach((p) => {
    const mm = /[?&]s4c=([A-Za-z0-9%._-]+)/.exec(p.url || '');
    if (!mm) return;
    let id; try { id = decodeURIComponent(mm[1]); } catch (e) { id = mm[1]; }
    id = id.trim();
    if (ID_RE.test(id) && ids.indexOf(id) < 0) ids.push(id);
  });
  return ids;
}

function todayPacific() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: DEFAULT_TZ }).format(new Date());
}
async function returnsTimes(id) {
  const d = todayPacific();
  const j = await json(`${RANGE}?masjid_id=${encodeURIComponent(id)}&from_date=${d}&to_date=${d}`);
  const s = j && j.data && j.data.salah && j.data.salah[0];
  return j.status === 'success' && s && !!s.fajr;
}

/** name + address/city/state/zip from the AthanPlus monthly widget (server-side only, no CORS) */
async function lookup(id) {
  const html = await text(`${WIDGET}?theme=0&masjid_id=${encodeURIComponent(id)}`);
  let name = (html.match(/class="masjidName\d*"[^>]*>\s*([^<]+)/i) || [])[1];
  if (!name) {
    const t = (html.match(/<title>([^<]*)<\/title>/i) || [])[1] || '';
    name = t.replace(/\s*Monthly Prayer Timings\s*$/i, '').trim();
  }
  const full = ((html.match(/Address\d*"[^>]*>\s*([^<]+)/i) || [])[1] || '').trim();
  let address = full, city = '', state = '', zip = '';
  const zm = full.match(/\b(\d{5})(?:-\d{4})?\b/);
  if (zm) zip = zm[1];
  const sm = full.match(/,\s*([A-Z]{2})\s+\d{5}(?:-\d{4})?\b/);
  if (sm) state = sm[1];
  const parts = full.split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length >= 3) { address = parts.slice(0, parts.length - 2).join(', '); city = parts[parts.length - 2]; }
  else if (parts.length === 2) { address = parts[0]; city = parts[1].replace(/\s*[A-Z]{2}\s*\d{5}.*$/, '').trim(); }
  return { name: (name || 'Masjid ' + id).replace(/\s+/g, ' ').trim(), address: address.trim(), city: city.trim(), state: state, zip: zip };
}

(async () => {
  const list = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const have = new Set(list.map((m) => m.id));
  const fresh = collectedIds(await collectedPages()).filter((id) => !have.has(id));
  if (!fresh.length) { console.log('No new masjid IDs collected.'); return; }
  console.log(`${fresh.length} candidate id(s): ${fresh.join(', ')}`);

  let added = 0;
  for (const id of fresh) {
    try {
      if (!(await returnsTimes(id))) { console.log(`skip ${id}: Masjidal returns no times`); continue; }
      const info = await lookup(id);
      const tz = STATE_TZ[info.state] || DEFAULT_TZ;
      if (!STATE_TZ[info.state]) console.log(`note ${id}: state "${info.state || '?'}" unknown, time zone defaulting to ${DEFAULT_TZ} (check it)`);
      const rec = { id: id, name: info.name, city: info.city, zip: info.zip, address: info.address };
      if (tz !== DEFAULT_TZ) rec.tz = tz;
      list.push(rec);
      have.add(id);
      added++;
      console.log(`added ${id}: ${rec.name} — ${info.city || '?'}, ${info.state || '?'}  tz=${tz}`);
    } catch (e) {
      console.log(`error ${id}: ${e.message}`);
    }
  }

  if (!added) { console.log('Nothing added.'); return; }
  if (dryRun) { console.log(`(dry run) would add ${added} masjid(s).`); return; }
  fs.writeFileSync(FILE, JSON.stringify(list, null, 2) + '\n');
  console.log(`${added} masjid(s) added to data/masjids.json.`);
})().catch((e) => { console.error(e); process.exit(1); });
