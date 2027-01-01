#!/usr/bin/env node
/*
 * check-masjids.js — validate data/masjids.json and confirm every Masjidal ID still returns times.
 * The curated list behind the in-app "Choose masjid" picker. Uses Masjidal's public, unauthenticated
 * endpoint (no API key, no secrets). Exit code 1 if anything is wrong. Node 18+ (global fetch).
 *
 *   node scripts/check-masjids.js            # format + live check
 *   node scripts/check-masjids.js --offline  # format only
 */
'use strict';
const fs = require('fs');
const path = require('path');

const API = 'https://masjidal.com/api/v1/time/range';
const ID_RE = /^[A-Za-z0-9_-]{3,32}$/;
const file = path.join(__dirname, '..', 'data', 'masjids.json');
const offline = process.argv.includes('--offline');
const problems = [];

let list;
try {
  list = JSON.parse(fs.readFileSync(file, 'utf8'));
} catch (e) {
  console.error('data/masjids.json is not valid JSON: ' + e.message);
  process.exit(1);
}
if (!Array.isArray(list) || !list.length) {
  console.error('data/masjids.json must be a non-empty array');
  process.exit(1);
}

const seen = new Set();
list.forEach((m, i) => {
  const where = `entry ${i + 1}${m && m.name ? ` (${m.name})` : ''}`;
  if (!m || typeof m !== 'object') { problems.push(`${where}: not an object`); return; }
  if (!ID_RE.test(String(m.id || ''))) problems.push(`${where}: "id" must be the Masjidal ID (3-32 letters, digits, _ or -)`);
  if (!m.name || typeof m.name !== 'string') problems.push(`${where}: "name" is required`);
  ['city', 'zip', 'address', 'tz'].forEach((k) => {
    if (m[k] !== undefined && typeof m[k] !== 'string') problems.push(`${where}: "${k}" must be text`);
  });
  if (m.zip && !/^\d{5}$/.test(m.zip)) problems.push(`${where}: "zip" must be 5 digits`);
  if (m.tz && !/^[A-Za-z]+\/[A-Za-z0-9_\-+/]+$/.test(m.tz)) problems.push(`${where}: "tz" must be an IANA zone like America/Los_Angeles`);
  if (seen.has(m.id)) problems.push(`${where}: duplicate id ${m.id}`);
  seen.add(m.id);
});

function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date()); // YYYY-MM-DD
}

async function live(m) {
  const d = today();
  const url = `${API}?masjid_id=${encodeURIComponent(m.id)}&from_date=${d}&to_date=${d}`;
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'masjidal-athanplus-display-check' } });
    if (!r.ok) return `HTTP ${r.status}`;
    const j = await r.json();
    const s = j && j.data && j.data.salah && j.data.salah[0];
    if (j.status !== 'success' || !s || !s.fajr) return 'no prayer times returned';
    return '';
  } catch (e) {
    return e.message;
  }
}

(async () => {
  if (!offline) {
    for (const m of list) {
      if (!m || !ID_RE.test(String(m.id || ''))) continue;
      const err = await live(m);
      if (err) {
        try {
          await require('./widget-month').fetchMonth(m.id, today().slice(0,8) + '01');
          console.log('OK via AthanPlus monthly timetable:', m.name);
        } catch (e) {
          problems.push(m.name + ': API ' + err + ', widget ' + e.message);
        }
      }
      else console.log(`ok  ${m.id}  ${m.name}`);
    }
  }
  if (problems.length) {
    console.error('\n' + problems.map((p) => '✗ ' + p).join('\n'));
    process.exit(1);
  }
  console.log(`\n${list.length} masjid(s) OK${offline ? ' (format only)' : ''}`);
})();
