# AGENTS.md: guide for AI assistants and coding agents (Masjidal / AthanPlus prayer display)

This file is for AI agents (Claude, ChatGPT, Copilot, Cursor, Codex, Gemini and others) that are helping a person
with this project, or with the general problem *"show my masjid's prayer times and play the Athan automatically on
a screen"*. Human contributors are welcome to read it too.

## 1. What this project is

It is a **static web page**: plain HTML, CSS and ES5-style JavaScript, with no build step and no dependencies.
- **What it shows:** a masjid's **own** Adhan and Iqamah times from the public **Masjidal / AthanPlus** API, a big clock, a countdown, today's table, Jumu'ah times and a monthly timetable.
- **What it plays:** the Athan, automatically at each Adhan time.
- **Where it runs:** on GitHub Pages or any static host, for weeks unattended on a TV or tablet.

Hosted instance: `https://sacmusevents.github.io/masjidal-athanplus-display/`

## 2. Most users do NOT need code changes

If a person asks for a prayer-time or Athan screen for their masjid, first check whether the masjid uses
**Masjidal / AthanPlus**. If it does, give them a link. Nothing needs to be forked, installed or deployed.

```
https://sacmusevents.github.io/masjidal-athanplus-display/?masjid=<MasjidalID>&tz=<IANA zone>&name=<URL-encoded name>
```

How to get the values:

1. **Find the Masjidal ID.** It is the `masjid_id=` value in any AthanPlus or Masjidal URL for that masjid.
   - Widget links look like `https://timing.athanplus.com/masjid/widgets/monthly?masjid_id=XXXXXXXX`.
   - Masjid websites often embed this widget in an `<iframe>`, so look in the page source for `masjid_id=`.
   - IDs are 3–32 characters of `[A-Za-z0-9_-]`.
2. **Check the ID** with `GET https://masjidal.com/api/v1/time?masjid_id=<ID>`.
   - It returns `{"status":"success","data":{...}}` for a real masjid.
   - It returns `{"status":"error","message":["No masjid with masjid_id = X exists"]}` otherwise.
   - Never guess an ID. If you cannot find it, ask the user for the masjid's AthanPlus or Masjidal link.
3. **Find the time zone** of the masjid's city as an IANA name, such as `America/New_York` or `Europe/London`. The API does not return it.
4. **Give the user the link, plus these one-time device steps:**
   - Tap the page once (or **Allow audio** at the bottom, shown only while sound is blocked) on browsers that block sound; Brave and browsers set to allow autoplay need nothing. There is no pop-up.
   - Tap **Keep these settings** on the banner, so the choice is remembered on that device.
   - Optional `title=` adds a heading. After any change in the settings the address bar holds a bookmarkable link.
   - Leave the page open, in the foreground, with the device plugged in. Browsers cannot play audio from closed or sleeping pages.

If the masjid **does not** use Masjidal, this project will not work without a new data adapter (see §6). Say so
plainly. Do not invent times and do not switch to calculated times without telling the user.

### Iqamah reminders (cues)

`dayCues()` in `app.js` builds reminders from the masjid's own Iqamah and Jumu'ah times, plus Duha (Friday: Jumu'ah replaces Dhuhr).
Duha is `duhaTime(day)`: the masjid's published sunrise + `settings.duhaMinutes` (10–30, default 15). It is an offset the user chooses, not a calculated prayer time.

### Hero "Next:" line

`moments()` lists yesterday..tomorrow in time order (Adhan, Iqamah, Sunrise, Duha, Jumu'ah shifts; Friday's Dhuhr Iqamah is replaced by the shifts), cached until `rebuildEvents()`.
`heroPlan(n)` picks the next one for the line (*Next: Asr at …*, *Next: Iqamah at …*) and the row under it: that prayer's Adhan + Iqamah;
Sunrise + Duha (with the no-prayer note) while either is next; on Fridays the shifts until the last one starts, with Asr and its Iqamah joining in time order once the 2nd has started.
`cueTick()` runs every second from the clock: the last `cueLen(id)` minutes (`settings.cueMinutes` for all, or `settings.cueEach[id]` when `settings.cueMode === 'custom'`; default 1; it may start before the Adhan) shows the full-screen `#cue` countdown, at zero it calls
`AthanEngine.chime()` (an in-memory WAV on the same unlocked `<audio>` element; it never interrupts an Athan) and shows the
message for 60 s. Each reminder is recorded in localStorage (`athan.cues.v1`) so it fires once, and it is skipped if the
moment passed more than a minute ago (device asleep). Per-reminder switches live in `settings.cue`.

### Screen care (dhikr display)

`dhikrTick(n, p)` runs every second from the clock; `dhikrMode()` returns '', 'manual', 'night' or 'day'.
Manual (`startDhikrManual()`, flag `athan.dhikrManual.v1`) loops until × even across reloads, ignoring quiet windows; night and
manual are see-through when `settings.dhikrSeeThrough` (toggle `#dhikrSee`, `renderDhikrLook()`; shown as a small link).
Hidden while an Athan plays or the reminder `#cue` is visible, during the first `DHIKR_START_DELAY_MIN` after load, and inside
`dhikrQuiet()`: Adhan − 15 … Adhan + 5 min, and Iqamah − (`cueLen()` + 2) … Iqamah + 10 min (Jumu'ah alike).
Night (`dhikrNightWindow()`: Isha Iqamah + 60 min … next Fajr − 30 min) loops and is see-through (`.dhikr.night`).
Day: one round of the phrases per clock-aligned slot (`settings.dhikrEvery`), started within 2 min of the slot.
× / Esc: `dismissDhikr()` — day: that round only; night: off until the night ends (`athan.dhikrNightOff.v1`, survives reloads); manual: ends manual mode.
Phrases advance on `animationend` with a 10 s clock backup. Arabic is written without full vowel marks on purpose:
many system fonts misplace them around the Allah ligature.

## 3. Hard rules for code changes

- **Never calculate prayer times.** All times must come from the masjid's published schedule. Accuracy matters more than anything else in this project.
- **No build step, no npm dependencies, no frameworks.** Use classic `<script>` tags in the order shown in `app.html`. Keep ES5-compatible syntax (`var`, `function`, no arrow functions, no `class`, no modules, no optional chaining), because older smart-TV browsers run this page.
- **No secrets in the frontend.** The Masjidal API is public and needs no key. If that ever changes, put the key only in a GitHub Actions secret used by `scripts/fetch-schedule.js`, and have the page read `data/schedule.json`.
- **Two pages:** `index.html` is a thin outer frame (sets `window.ATHAN_SHELL`, loads `app.html` + the same query string in a full-size iframe). It holds full screen and is never reloaded; the app's `location.reload()` reloads only the iframe, so full screen survives. In `app.js`, `SHELL` / `TOPWIN` / `FSDOC` route full screen, the address bar (`syncUrl`) and the tab title (`setTitle`) to the outer page. `app.html` still works on its own.
- **Other sites rely on this shell contract:** [sacmusevents/masjidal-athanplus-picker](https://github.com/sacmusevents/masjidal-athanplus-picker) (and the legacy sacramento-masjids) is its own outer frame (sets `ATHAN_SHELL`, loads `../masjidal-athanplus-display/app.html?masjid=…`). Keep `app.html`, `ATHAN_SHELL` and same-origin hosting stable, or update that repo too. It also sets `window.ATHAN_PICKER = true` (`PICKER` in `app.js`): the masjid params always stay in the URL, the "from this link" banner and the masjid form are hidden.
- **Missed needs proof:** the engine saves a heartbeat (`athan.alive.v1`) every tick. A too-late Adhan is marked `missed` only if this page started before it and no heartbeat is newer than the Adhan time; otherwise `skipped` (another copy ran). The activity log is saved in `athan.log.v1` (3 days, 300 lines).
- **Lock / edit mode:** the page drives its own lock — no native wrapper needed. Not editing = `html.locked` (the resting state): no scroll, orientation held (only honoured in full screen / an installed PWA, else a silent no-op). **Hold** the floating pencil (bottom-left; a ring fills over `LONGPRESS_MS`) to enter edit mode; the floating **Lock** button, the pencil's **×**, 5 idle minutes, or any reload returns it to locked (only the very first open — `athan.seen.v1` — starts in edit mode). While locked only `LOCK_OK` ids act (pop-up dismissals, sound, the pencil, the pop-up keep-checkboxes); any other tap peeks at the times, or — when there is nothing to peek — bounces the pencil (`nudgeEdit()`). Keep new Athan/reminder/screensaver dismiss buttons in `LOCK_OK`. The passive notices' × controls (`.banner-x`, `#audioHelpClose`, `#helpClose`) are instead hidden by CSS while `html.locked` (a single tap does nothing, so a dead × would confuse); they return in edit mode. A completed hold swallows its trailing click; keyboard/TV remotes hold with Enter/Space. `window.AthanDisplay.setLocked(on)` is kept for back-compat and just delegates to edit mode. Every settings switch, and the pop-up "keep showing" checkboxes, also require a hold to change (see `beginHold` / `flipSwitch`).
- **Android app:** the wrapper app adds `AthanDisplayApp/<version>` to its WebView user agent; `IN_APP` in `app.js` reads it and hides the Full screen button (the app is already full screen). Keep the page working the same in normal browsers.
- **Idle:** all activity tracking is in `js/idle.js` (`AthanIdle`); `app.js` only registers what happens: the button row folds after 5 min, `html.idle` after 10 min. To hide a control while idle, add `data-idle-hide` to it (one CSS rule handles them all; `.silent-on` stays visible). Closing the button row with its × sets `html.calm` (same hiding, except `data-idle-hide="idle-only"`, the dots) until `AthanIdle.nextActivity` sees a tap or key. The screensaver's start delay uses `AthanIdle.idleFor()` too.
- **Edit mode:** controls marked `data-edit` (bells via `mkBell`, `#themeBtn`, `#silentBtn`, `#timesClose`, `#timesBtn`, `#clock`, the masjid name `#masjidName`) only act while `html.edit` is set (`setEdit()`, the pencil `#moreBtn`); a capture-phase click handler swallows taps on them otherwise and pulses the pencil (`nudgeEdit()`), and `cycleClock()` checks `isEditing()` for keyboard use. Leaving edit mode sets `html.calm` (sticky until the pencil). Never put `data-edit` on a dismiss button.
- **No master Athan switch.** Athan plays per prayer only (`settings.enabled[id]`, each prayer's bell); there is no on/off master. The engine gate (`audio-engine.js`) and `settings.master` were removed; a one-time load migration turns every prayer off if a device had saved `master:false`. `settings.silent` still silences everything.
- **In-app masjid picker (`wireMasjidPicker`):** tapping `#masjidName` in edit mode opens the `#masjidSheet` "Choose masjid" dialog — a curated dropdown from `data/masjids.json` (grouped by city; `tz` defaults to `CFG.DEFAULT_TIMEZONE` when an entry omits it) plus **Another masjid…** which checks a typed Masjidal ID with `D.probeMasjid` and remembers it (`athan.masjidOther.v1`). It calls `M.save` + `renderMasjidInfo` + `D.useMasjid`, like the Settings form, which stays for editing the current masjid's name / time zone. If `data/masjids.json` fails to load, the sheet falls back to that Settings form. Cache `data/masjids.json` in `sw.js`.
- **One usage analytic (`/?s4c=<id>`), used for both the ranking and the list.** Every real load records a single hit at `<root>/?s4c=<masjid id>` on the Stats4U counter (`data-id="9700514213"`): `index.html` fires it **once per session** for the masjid on show (it resolves the id the same way `js/masjid.js` does — `?masjid=`/`?masjid_id=` link → saved localStorage → cookie → the `0Lbpzqdo` default; keep that default in sync with `config.js`), and `js/app.js`'s `pingMasjid` (in `wireMasjidPicker`, skipped when `PICKER`) fires it again when a visitor switches masjid. There is **no per-device dedup** — each session/switch is a usage event. In `?s4c=` mode `index.html` runs **only** the counter and skips booting the app; on a normal load it boots the app and fires the ping but does **not** run the counter on the outer page itself, so each session is counted exactly once, under its masjid (no bare `/` double-count). Because `index.html` loads once per session (the watchdog reloads only the inner `app.html`), watchdog refreshes never inflate the count. Ground truth: **Stats4U keeps the query string only on the root path** (strips it from `.html` sub-pages) and prefers short queries, so we send the **raw masjid id** alone (not an encoded `id|tz` token); the hit lands in the counter's JSON export under `pages[]` as `{url:".../?s4c=<id>", hits}`, one row per masjid. `scripts/stats4u.js` is the single reader of this analytic (scrapes a fresh signed export link from the counter's public live page — the `x=` token expires, never hardcode it — and exposes `collectedPages` / `collectedIds` / `hitsById`). Both consumers import it: `scripts/usage.js` ranks masjids by hits (`node scripts/usage.js`, `--json`) resolving names from `data/masjids.json`; `scripts/backfill-masjids.js` (daily `.github/workflows/backfill-masjids.yml`, which also prints the usage report to the run summary) reads the distinct ids, drops those already listed, confirms each with Masjidal, reads name/address from the AthanPlus monthly widget, derives the time zone from the address **state** (`STATE_TZ`, default `America/Los_Angeles` — hand-correct multi-zone-state edge cases), and appends to `data/masjids.json`. `scripts/check-masjids.js` (weekly `check-masjids.yml`) validates the list. All endpoints are public — no secrets. Stats4U **events/goals are NOT in the JSON export** (only `pages[]`), which is why this rides a root page URL, not `s4u.event`; the old picker repo's event-based collection (counter `5246210308`) is not machine-readable and is deprecated (`scripts/decode-entry.js` can still decode those old event codes by hand).
- **Silent mode** (`settings.silent`, the 🔔 button in the clock card's bottom-right corner (`.hero-tools`), `renderTopButtons()`): the engine marks each Athan `skipped` with reason *silent mode* and `cueTick()` skips the chime. While on, the button must read *Silent* in words, so silence is never hidden. The ◐ button next to it cycles `settings.theme`. **Auto** resolves from today's schedule via `autoDark()` (light from `adhan.sunrise` until `adhan.maghrib`, dark otherwise — never calculated), re-checked each minute and when the schedule loads (`refreshAutoTheme`), and stored in `localStorage['athan.themeNow']` so each page's pre-paint script matches without a flash; it no longer reads `prefers-color-scheme` except as a first-load fallback. Picking Auto shows the *Auto* label (`themeUi` state `note`) which only auto-dismisses — a tap on it is a no-op.
- **Settings → Advanced** (`<details id="advanced">`) holds the fine-tuning: daily refresh, zikr all-night and frequency, brightness, Duha offset, the activity log. Put new parameter-style settings there.
- **Brightness:** only through Fully Kiosk's `fully.setScreenBrightness` (`kiosk()` in `app.js`); the setting row is hidden in other browsers.
- **The only self-reload is the watchdog** (`watchdog()` in `app.js`, times in `CFG.WATCHDOG_TIMES`). Keep its guards: never while an Athan plays, never within 15 minutes of an Adhan or Iqamah, never when the page was opened after the slot began (stops reload loops), and once per slot per day. It deliberately does not check audio permission (the page assumes sound is allowed; the user taps Allow audio if their browser needs it). Slots are `CFG.WATCHDOG_TIMES` plus `CFG.WATCHDOG_BEFORE_FAJR_MINUTES` before each day's Fajr Adhan (`watchdogSlots()`); enabled iqamah reminders within 15 minutes also block it. It has three triggers (the clock tick, a separate 60 s interval, and a timer aimed at slot + 2 min) that all call `watchdog()`, so keep every trigger going through it. All other data refreshes happen in the background via `AthanData.refresh()`.
- **The audio engine is independent of data refresh.** Do not recreate the `<audio>` element. Do not reset the unlocked state. Do not clear the fired-set when data changes. New data only calls `AthanEngine.setEvents()`.
- **Each Athan plays at most once.** This is guaranteed by the fired-set in localStorage, keyed `YYYY-MM-DD|prayer`. Keep it.
- **Never disable playback silently.** Failures must surface as a visible banner.
- **Time math uses the masjid's time zone** (`CFG.TIMEZONE`) via `core.js` helpers, not the device's zone.
- **Visit counter:** one invisible Stats4U counter (`data-id="9700514213"`, `data-style="980"`), injected by `index.html` **only in `?s4c=` ping mode** (never on a normal load, never in `app.html` — watchdog reloads and a picker frame must not be counted) and never depended on by the app. Each session's single `/?s4c=<id>` hit is the visit count *and* the per-masjid tally (see the usage-analytic bullet above). Results: `https://www.stats4u.net/live/9700514213`; ranking: `node scripts/usage.js`.
- After changing any file in the app shell, bump `CACHE` in `sw.js` (for example `athan-shell-v10` → `v11`) **and** the `?v=` number on every script and stylesheet link in `app.html` (for example `?v=10` → `?v=11`), so browsers never mix old and new files after an update or a watchdog reload.

## 4. Architecture map

Scripts load in this order: `config → masjid → core → data → audio-store → audio-engine → idle → app`.

| File | Global | Responsibility |
|---|---|---|
| `js/config.js` | `ATHAN_CONFIG` | Defaults (masjid ID, name, time zone), API URLs, Athan URL, refresh timing. UMD, so it is also `require`d by the Node script. |
| `js/masjid.js` | `AthanMasjid` | Chooses the active masjid: URL params, then `localStorage['athan.masjid.v1']`, then cookie `athan_masjid`, then config. Writes it into `ATHAN_CONFIG`. |
| `js/core.js` | `AthanCore` | `parseTime`, `parseApiDate`, `normalizeRange`, `validDay`, DST-safe `zonedParts` and `zonedToEpoch`, `to12h`. UMD (shared with Node). |
| `js/data.js` | `AthanData` | Fetch → validate → cache per masjid. Source chain: live API, then snapshot (default masjid only), then localStorage. Refresh about every 45 min, with back-off of 1/2/5/10 min. Emits `onUpdate(reason)`. |
| `js/audio-store.js` | `AthanStore` | IndexedDB (`athan-db`/`audio`) holding a cached copy of the Athan MP3. |
| `js/audio-engine.js` | `AthanEngine` | One persistent `<audio>`, a silent-clip unlock, a 1-second scheduler, a 5-minute late window, the fired-set, health probes. |
| `js/idle.js` | `AthanIdle` | Activity tracking (touch, key, mouse movement): `after(ms, onIdle, onActive)` and `idleFor()`. Elements marked `data-idle-hide` fade out while `html.idle` is set. |
| `js/app.js` | (IIFE) | Rendering: clock, hero, countdown phases, today's table, Jumu'ah, monthly table, settings, banners and chips. |
| `scripts/fetch-schedule.js` | Node CLI | Builds `data/schedule.json` for the default masjid (used by the GitHub Action). |

Normalized day shape (`AthanCore.normalizeRange`), keyed by `YYYY-MM-DD`:

```js
{ hijri: "19 Jumada Al-Thani 1448 AH",
  adhan:  { fajr, sunrise, dhuhr, asr, maghrib, isha },   // "HH:MM" 24h strings
  iqamah: { fajr, dhuhr, asr, maghrib, isha },
  jumuah: ["12:15", "13:30"] }
```

Masjidal API quirks:
- Times come as `"12:15 PM"` or `"1:30PM"`.
- Dates come as `"Sunday, Nov 29, 2026"`.
- `data.salah[]` and `data.iqamah[]` must be joined **by parsed date, not by array index**.
- The API returns at most 2 Jumu'ah times; the AthanPlus widget may list more.

## 5. How to verify a change

```bash
for f in js/*.js sw.js scripts/*.js; do node --check "$f" || echo "FAIL $f"; done
python3 -m http.server 8765        # open http://localhost:8765/
```

- **Fake the clock** with `?now=YYYY-MM-DDTHH:MM:SS`, in the masjid's local time. Test mode uses separate storage and shows a banner.
  - About 10 seconds before an Adhan, the Athan should play exactly once and the row should show "✓ played".
  - A reload must not replay it.
- **Check the three countdown phases:**
  - more than 30 minutes before an Adhan: quiet
  - 30 minutes or less before: large and orange
  - 30 minutes or less after: large and green, counting to the Iqamah
- **Try another masjid** with `?masjid=<other ID>&tz=<zone>`, and check that an invalid ID is rejected in **Settings → Masjid**.
- **Check accuracy.** Compare a few days against the masjid's AthanPlus monthly widget. All times must match exactly.
- **Check layout** at 390px (phone), 1024px (tablet) and 1920px (TV) widths.

## 6. Extending

- **Another data provider** (a different mosque-timetable service, a Google Sheet, a CSV):
  - Write an adapter that produces the normalized day shape above.
  - Plug it into `data.js` next to the Masjidal fetch.
  - Keep validation (`AthanCore.validDay`) and the cache and fallback chain.
- **A different Athan recording:** add the MP3 to `assets/athan/` and an entry to `CFG.ATHAN_RECORDINGS` (`ATHAN_DEFAULT` = default id). The chosen one is `settings.athan`; Fajr uses `settings.athanFajr` (from `CFG.FAJR_RECORDINGS`, `FAJR_DEFAULT`; `'same'` = `settings.athan`). `currentRecording(prayer)` resolves both; the engine reads it through `opts.athan(prayer)`, keeps one IndexedDB copy per slot (`athan`, `athan-fajr`) and re-downloads when it changes. Strip tags and cover art from new MP3s without re-encoding (`ffmpeg -i in.mp3 -map 0:a -map_metadata -1 -c:a copy -id3v2_version 0 -write_id3v1 0 -write_xing 0 out.mp3`).
- **Settings:** add a key to `SCHEMA` in `app.js` (default + validator); bind it with `bindSwitch` / `bindSelect`, or `buildList` for per-prayer maps. Do not hand-write load/save code.
- **Translations / RTL:** the UI strings are in `app.html` and `app.js`. There is no i18n framework, so keep it simple.

## 7. Tone when helping end users

Users are often masjid volunteers, not developers. Prefer "here is your link" over "fork and deploy".
Be explicit about the browser limitations: the page must stay open, the device awake, and audio needs one tap per load.
Do not promise behaviour the platform cannot deliver, such as background audio on a locked iPhone.
