# Backlog

Ideas agreed in discussion but not built yet. Newest at the top. Move an item to the README once it ships.

## Peek at the prayer times without edit mode

When the prayer-times card is hidden and the screen is not in edit mode, let anyone bring the times up **temporarily** (30–60 s), then they slide away again by themselves.

The hard part is making it read as temporary, not as the permanent split view that edit mode gives. Ideas to try:
- an **overlay** (a sheet over the clock card, not the side-by-side layout), with a thin bar that visibly drains while it's up
- opened by a tap on a small edge tab or the clock card's corner, closed by any tap or the timer
- no arrow that implies "move this here for good"

## Android app: "Athan Display+", any masjid (planned in steps)

1. **Rename the app** to *Athan Display+* (app label and launcher name only; package id unchanged). Android app session, tiny.
2. **Picker: "Another masjid…"** at the end of the Sacramento list (`sacramento-masjids/picker.js`): a Masjidal ID box plus an optional name. Check the ID live (`masjidal.com/api/v1/time?masjid_id=`, same test as `scripts/check-masjids.js`), use the device's time zone, save it in the browser like a list choice, and show it in the bar ("Change masjid" still works). No change to the display or the app.
3. **Later, a wider list:** keep the Sacramento list as the default, add more areas to the same `masjids.json` shape (or one file per area), then a search box / "near me". Only then consider a neutral picker URL and repo name.

Each step stands alone, so none of them has to be redone for the next.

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
