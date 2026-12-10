#!/usr/bin/env node
/*
 * stats4u.js — the one place that reads the display's usage analytic.
 *
 * Every real page load records a single hit at "<root>/?s4c=<masjid id>" against the public Stats4U
 * counter (9700514213): index.html fires it once per session (the watchdog reloads only the inner
 * app, so it stays one hit per session), and js/app.js fires it again when a visitor switches masjid.
 * Stats4U keeps the short query on the root path and totals identical URLs, so its JSON export lists
 * one pages[] row per masjid as { url: ".../?s4c=<id>", hits: <n> }.
 *
 * Both readers use this module so they share the exact same source:
 *   - scripts/usage.js            — ranks masjids by hits (who uses the service, and which masjid most)
 *   - scripts/backfill-masjids.js — adds newly-seen masjids to data/masjids.json
 *
 * No secrets: the counter's live page and export are public. Node 18+ (global fetch), no deps.
 */
'use strict';

const COUNTER = '9700514213';
const LIVE = 'https://www.stats4u.net/live/' + COUNTER;
const UA = 'masjidal-athanplus-display-stats';
const ID_RE = /^[A-Za-z0-9_-]{3,32}$/;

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

/** scrape a fresh, signed export link from the counter's live page, then fetch the export.
    Returns { pages, from, to } — from/to are the export's date range (may be undefined). */
async function collectedPages() {
  const html = await text(LIVE);
  const m = html.match(/action=export[^"'<>]*format=json[^"'<>]*/);
  if (!m) throw new Error('could not find a JSON export link on the Stats4U live page');
  const q = m[0].replace(/&amp;/g, '&');
  const data = await json(LIVE + '?' + q);
  return { pages: Array.isArray(data.pages) ? data.pages : [], from: data.from, to: data.to };
}

/** true for a local/dev host, so test hits never count toward usage or reach the backfill */
function isDevUrl(url) {
  try { const h = new URL(url).hostname;
    return h === 'localhost' || h === '0.0.0.0' || h === '[::1]' || h === '::1' ||
      /^127\./.test(h) || /\.local$/.test(h);
  } catch (e) { return false; }
}

/** one production s4c=<id> query -> its decoded id, or null (dev hosts and bad ids excluded) */
function idOf(url) {
  if (!url || isDevUrl(url)) return null;
  const mm = /[?&]s4c=([A-Za-z0-9%._-]+)/.exec(url);
  if (!mm) return null;
  let id; try { id = decodeURIComponent(mm[1]); } catch (e) { id = mm[1]; }
  id = id.trim();
  return ID_RE.test(id) ? id : null;
}

/** every distinct masjid id seen in an s4c=<id> query in pages[] (order preserved) */
function collectedIds(pages) {
  const ids = [];
  pages.forEach((p) => { const id = idOf(p.url); if (id && ids.indexOf(id) < 0) ids.push(id); });
  return ids;
}

/** masjid id -> total hits, summed across every s4c=<id> page row, highest first */
function hitsById(pages) {
  const totals = new Map();
  pages.forEach((p) => {
    const id = idOf(p.url);
    if (!id) return;
    totals.set(id, (totals.get(id) || 0) + (Number(p.hits) || 0));
  });
  return [...totals.entries()].map(([id, hits]) => ({ id, hits })).sort((a, b) => b.hits - a.hits);
}

module.exports = { COUNTER, LIVE, UA, ID_RE, text, json, collectedPages, collectedIds, hitsById };
