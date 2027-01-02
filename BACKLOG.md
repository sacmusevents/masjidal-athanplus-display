# Backlog

Ideas agreed in discussion but not built yet. Newest at the top. Move an item to the README once it ships.

## Prioritize scheduled GitHub snapshots over per-device API requests

Render saved prayer times immediately. Check the schedule published by the twice-daily GitHub Actions job first on startup, periodic refresh, resume, and timetable navigation. Share the result across devices using cacheable URLs and conditional requests. Use the default snapshot or the selected masjid's file as appropriate.

- Validate masjid ID, timestamps, local date coverage, prayer times, iqamah and Jumu’ah before accepting a snapshot. Never overwrite newer valid data with older results.
- Define freshness against expected job completion and account for missed runs. Use the upstream API only for missing, invalid, stale or incomplete coverage, or an explicit data refresh. Deduplicate requests and back off on errors.
- Keep saved times and accurate source status offline. Verify that many clients with a fresh snapshot generate zero upstream requests, including monthly views with complete coverage. Test new masjids and date changes.

## Optional extensions catalog

Add an **Extensions** entry inside Settings. Keep the main display and first-run setup free of extension prompts. Let people search or browse available extensions, inspect what each one does and which permissions it needs, then add only what they want. A **My extensions** list lets them configure, disable or remove each one.

### First extension — custom notifications for Android and iOS

- Leave notifications uninstalled and off by default. Ask for system permission only when the user explicitly enables delivery on that device. Explain how to recover if permission is denied or revoked.
- Let users create multiple named notifications with independent messages, prayer or event selections, fixed times or offsets before or after an event, repeat counts, spacing and days of the week. Preview the next scheduled alerts before saving.
- Support editing, pausing and deleting individual notifications. Cancel pending alerts when disabled or removed. Avoid duplicates when prayer times, time zones or daylight saving change.
- Verify delivery on Android and iOS with the display in the background or closed. Document platform requirements and show a test notification on request. Keep existing on-screen reminders independent.

## Test/staging path on GitHub Pages (`/test` from a `test` branch)

Let changes land on a staging URL before going live, so `main` isn't the only way to see a change on Pages. The repo currently uses classic *deploy-from-branch* (`main` → root), which can only ever serve one branch — so this needs switching the Pages source to **GitHub Actions** and adding one deploy workflow that assembles the site: `main` → root (`…/masjidal-athanplus-display/`, live, URL unchanged), `test` branch → a `test/` subfolder (`…/masjidal-athanplus-display/test/`). Triggered on push to either branch. Work on `test`, see it at `/test/`, merge `test` → `main` to promote. The app's relative paths already let it run under any subpath, so no app code changes for the pathing.

Two things to handle at build time:
- **Keep test traffic out of the live usage counter.** A `/test/` site is still on `sacmusevents.github.io`, so its `?s4c=` pings would hit the live Stats4U counter (9700514213), polluting usage numbers and auto-enrolling masjids from test traffic. `isDevUrl` in `scripts/stats4u.js` only excludes localhost — add a `/test/`-path exclusion there (or disable the counter in the test build).
- **Shared storage.** `/test/` and `/` are the same origin, so localStorage settings bleed between them (cookies are path-scoped, so less so). Fine for a quick look; note it.

Simpler alternative if the subpath proves fiddly: a separate `…-display-test` repo = fully isolated (own URL, storage, counter) but you push to a different repo instead of a branch. (Discussed 2026-12-10; not started.)

## One PWA: fold the picker into Athan Display+

Consolidate everything into a single PWA, one repo, named **Athan Display+** — no native app, no kiosk wrapper, no separate picker repo. The display gains a built-in picker: on first open (or when nothing is saved and no masjid is in the link) it runs the picker so the user chooses/sets up their masjid and configures the look of the page; after that it goes straight to the display. Later, a location permission can offer the nearest masjid automatically. The existing Masjidal picker repo would then be demoted to an optional integration tool / standalone, or retired. Decide at build time: migrate the picker's chooser UI into the display, where the first-run flow lives, and how configuration/setup is presented. (Discussed 2026-12-04; not started.)

## Wider masjid list (after "Athan Display+")

The app is named *Athan Display+* and the Sacramento picker accepts any Masjidal ID ("Another masjid…"). Next: keep Sacramento as the default, add more areas to the same `masjids.json` shape (or one file per area), then a search box / "near me". Only then consider a neutral picker URL and repo name.

## Accessibility: tap anywhere to hear the times

A switch in **Settings → Advanced → Accessibility**. While on, a tap anywhere on the display (outside edit mode) reads out the main information with the browser's built-in speech (no files, works offline where the device has a voice): the current time, the next prayer and when it is, and the next Iqamah. For example: "It is 10:05 AM. Next: Dhuhr at 11:54 AM. Iqamah at 1:30 PM."

To decide: language and voice, volume relative to the Athan, never speaking over an Athan or a reminder, and whether a long press should repeat it more slowly.

## Stay quiet during meetings (work calendar)

A settings field for a calendar link that only shows free/busy, like a published Outlook (or Google) calendar: an ICS/iCal URL with the meeting details hidden. When the calendar shows a meeting at an Adhan time, the Athan is skipped (logged and shown as skipped, never silently), the same way Silent mode does it.

Things to work out:
- **Reading the calendar:** the page is static, so it fetches the ICS link from the browser. Many calendar hosts block that cross-site request (CORS), so it may need the Android app or a small fetch step (for example the existing GitHub Action pattern) to read it. The link itself is private and must never be put in the repo or a GitHub Action secret shared with others.
- **How often** to refresh it (e.g. every 15–30 minutes) and what to do when it can't be read (play as normal, and say the calendar couldn't be checked).
- **Scope:** only the Athan, or also the Iqamah chime and reminders; a little margin before and after each meeting.
- Probably a **home** default only (see "Masjid or home" below).
- **Simpler option, no calendar needed:** set work hours (days + from/to). During them, either play the Athan at a lower volume or replace it with a short beep/tone. Can ship before the calendar link and use the same "skip / quiet" path.

## Masjid or home: one choice that sets the defaults

When a display (or the Android app) is set up, ask once: **masjid** or **home**. The answer only picks defaults; every setting can still be changed by hand. Settings get a **Restore defaults** action that asks the same question again.

| Setting | Masjid | Home |
|---|---|---|
| Athan at Adhan time | Off (a short tone/bell instead, rarely the full Athan) | On (full Athan) |
| Tone at Adhan time | Off | — |
| Iqamah reminder (countdown + chime) | On | Off |
| Duha reminder / prohibited-time warning | On | Off |
| Hijri date + masjid name line | To decide: little use inside the masjid, but a masjid may want its name shown (branding) | On (useful to know which masjid the screen follows) |

Open questions: which tone(s) for Adhan and Iqamah at a masjid; whether "masjid" also changes the clock look or the screensaver; where the question appears in the Android app's first run.

## More prohibited prayer times

The warning (see-through amber, "Prohibited prayer time — ends in m:ss") exists for sunrise → Duha. Add, each with its own switch, off by default until reviewed:
- before Dhuhr (zawal): about 10–15 minutes before the Dhuhr Adhan (the user mentioned 30 minutes; confirm the window)
- after Asr until Maghrib (or the last minutes before Maghrib)

Times must come from the masjid's own schedule plus a chosen offset, never calculated.

## Swipe through upcoming moments (paused)

Swipe on the "Next:" area to preview the following moments ("Then: Asr at 2:25 PM", with that prayer's boxes and "in 3h 10m"), back to live after ~10 s or a tap.
Plan: reuse the sorted `moments()` list (no new structure); the preview stores the moment it shows, renders it with `heroPlan(moment.at - 1)` so Friday and Sunrise/Duha rules apply, keeps the live countdown/progress bar, adds arrow keys for TVs. Open question: swipe direction (left = later, like turning a page, vs right).
