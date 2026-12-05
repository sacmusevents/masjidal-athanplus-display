#!/usr/bin/env node
/*
 * decode-entry.js — manual helper to decode the old picker's "e-<code>" event names.
 *
 * The current in-app picker reports a masjid by its RAW id (collect hit "<root>/?s4c=<id>"), so
 * scripts/backfill-masjids.js needs no decoding. This utility only decodes the obfuscated event
 * names the deprecated masjidal-athanplus-picker repo recorded (base32, XORed with a public KEY) —
 * handy if you want to read an id that was collected there before this repo took over.
 *
 *   node scripts/decode-entry.js e-<code> [...]     # prints each code -> masjid id
 */
'use strict';
var KEY = 'sacmus-masjid-list', B32 = 'abcdefghijklmnopqrstuvwxyz234567';

function decode(code) {
  code = String(code).trim().toLowerCase().replace(/^e-?/, '');
  if (!/^[a-z2-7]+$/.test(code)) return null;
  var bytes = [], bits = 0, val = 0;
  for (var i = 0; i < code.length; i++) {
    val = (val << 5) | B32.indexOf(code.charAt(i)); bits += 5;
    if (bits >= 8) { bytes.push((val >>> (bits - 8)) & 255); bits -= 8; }
  }
  var s = bytes.map(function (b, k) { return String.fromCharCode(b ^ KEY.charCodeAt(k % KEY.length)); }).join('');
  return /^[A-Za-z0-9_-]{3,32}$/.test(s) ? s : null;
}

if (require.main === module) {
  var args = process.argv.slice(2);
  if (!args.length) { console.error('usage: node scripts/decode-entry.js e-<code> [...]'); process.exit(1); }
  args.forEach(function (c) { console.log(c + '\t' + (decode(c) || '(not a valid code)')); });
}
module.exports = { decode: decode };
