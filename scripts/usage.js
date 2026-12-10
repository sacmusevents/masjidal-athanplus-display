#!/usr/bin/env node
/*
 * usage.js — one-command usage report from the display's analytic (scripts/stats4u.js).
 *
 * Prints every masjid ranked by how many sessions have viewed it, with the grand total, so you can
 * see who uses the service the most and which masjid most. Names come from data/masjids.json; an id
 * that isn't on the list (e.g. a masjid reached only by a shared link) is marked "(not listed)".
 *
 *   node scripts/usage.js          # ranked table
 *   node scripts/usage.js --json   # machine-readable
 *
 * No secrets; the counter export is public. Node 18+ (global fetch), no deps.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { collectedPages, hitsById } = require('./stats4u.js');

const FILE = path.join(__dirname, '..', 'data', 'masjids.json');
const asJson = process.argv.includes('--json');

(async () => {
  const list = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const nameById = new Map(list.map((m) => [m.id, m.name]));
  const { pages, from, to } = await collectedPages();
  const rows = hitsById(pages).map((r) => ({
    id: r.id, hits: r.hits, name: nameById.get(r.id) || '(not listed)', listed: nameById.has(r.id)
  }));
  const total = rows.reduce((s, r) => s + r.hits, 0);
  const range = from && to ? `${from} to ${to}` : from ? `since ${from}` : '';

  if (asJson) { console.log(JSON.stringify({ total, from, to, masjids: rows }, null, 2)); return; }

  if (!rows.length) { console.log('No usage recorded yet.'); return; }
  const w = String(Math.max(...rows.map((r) => r.hits))).length;
  console.log(`Masjid usage${range ? ' (' + range + ')' : ''} — ${total} session(s) across ${rows.length} masjid(s):\n`);
  rows.forEach((r, i) => {
    console.log(`${String(i + 1).padStart(2)}. ${String(r.hits).padStart(w)}  ${r.id.padEnd(10)} ${r.name}`);
  });
})().catch((e) => { console.error(e); process.exit(1); });
