# Masjidal / AthanPlus Prayer Times & Athan Display

A free, open-source prayer-time screen for **any masjid that publishes its schedule on Masjidal / AthanPlus**.
It shows the masjid's **own Adhan and Iqamah times**, a large clock, a countdown to the next prayer, and
**plays the Athan automatically** at each Adhan time. Put it on a TV in the musalla, a tablet at the entrance, or
a laptop at home.

**Keywords:** Masjidal, AthanPlus (Athan Plus), masjid / mosque prayer times, Iqamah, Adhan / Athan / Azan, Salah times, Jumu'ah,
masjid TV display, mosque prayer-time screen, digital signage, GitHub Pages.

- **No app, no account, no server, no API key.** It is one static web page (HTML/CSS/JavaScript).
- **Works for any Masjidal masjid right away.** Add `?masjid=<ID>` to the link. You don't need to fork or edit code.
- **Built to run for weeks unattended.** Times refresh in the background, a watchdog reloads the page twice a day at prayer-free times, and each Athan plays once.
- **Runs on phones, tablets, laptops and TVs.** The layout scales from a 4-inch phone to a 4K screen.

![TV view: big clock, next prayer, countdown, today's times with Athan and Iqamah bells](docs/screenshot-tv.png)

| Within 30 minutes of an Adhan | Phone |
|---|---|
| ![Countdown turns large and orange before an Adhan](docs/screenshot-soon.png) | ![Phone layout](docs/screenshot-phone.png) |

| Last minute before an Iqamah |
|---|
| ![Full-screen blue countdown before the Iqamah](docs/screenshot-iqamah.png) |

| Screen care: dhikr over moving colours |
|---|
| ![Full-screen dhikr display with a moving blue-teal gradient](docs/screenshot-dhikr.png) |

---

## Use it right now (no install)

**Prefer to pick from a list?** Use the [masjid picker](https://sacmusevents.github.io/masjidal-athanplus-picker/): choose your masjid from a list, no ID needed.

Open the hosted page with your masjid's Masjidal ID:

```
https://sacmusevents.github.io/masjidal-athanplus-display/?masjid=<MasjidalID>&tz=<Area/City>&name=<Masjid%20Name>
```

| Parameter | Required | Example | Meaning |
|---|---|---|---|
| `masjid` | yes | `masjid=0Lbpzqdo` | The masjid's Masjidal ID (see below). |
| `tz` | recommended | `tz=America/Chicago` | The masjid's [IANA time zone](https://en.wikipedia.org/wiki/List_of_tz_database_time_zones). Without it, the viewing device's zone is used. |
| `name` | optional | `name=Masjid%20An-Nur` | Shown in the browser tab and settings. |
| `title` | optional | `title=Masjid%20An-Nur` | Title shown at the top of the page. Empty or absent means no title. |
| `now` | testing only | `now=2026-11-29T11:53:50` | Fakes the clock in the masjid's time zone, so you can test the Athan without waiting. |

With no `masjid` parameter, the page shows the default masjid set in [`js/config.js`](js/config.js).

**Finding the Masjidal ID.** Open your masjid's AthanPlus or Masjidal timetable, either the widget embedded on its
website or the link it shares, for example:
`https://timing.athanplus.com/masjid/widgets/monthly?masjid_id=AbCdEfGh`.
The value after `masjid_id=` is the ID. You can check an ID by opening
`https://masjidal.com/api/v1/time?masjid_id=<ID>`: a valid ID returns today's times, and an invalid one returns an error.

**Making it stick.** A link parameter applies to that visit only. To remember the masjid on a device, either:
- tap **Keep these settings** on the banner that appears, or
- enter **edit mode** (hold the pencil) and tap the **masjid name** on the clock card to open **Choose masjid** — pick one from the list (a short, curated set in `data/masjids.json`) or use **Another masjid…** to enter a Masjidal ID, or
- open **Settings → Masjid** to edit the current masjid's name or time zone.

The choice is saved in that browser (localStorage plus a cookie) and survives restarts. **Reset to default** clears it.

**Bookmarkable address.** Whenever you change the masjid or the title in the settings, the address bar updates to a link that
reproduces them (for example `?masjid=…&tz=…&name=…&title=…`). Bookmark it or copy it to another screen.

**First time on each device.** The page never interrupts you about sound. If the browser blocks sound until a tap, any tap on the page allows it; the dark *Tap anywhere to enable sound* layer (shown only while sound is blocked) does the same, plays a test chime and shows how to allow sound for good in that browser. Browsers such as Brave allow it by themselves (see [Browser limitations](#browser-limitations-please-read)).
The page keeps the screen awake by itself while it is open (where the browser supports it).

---

## Features

- **Times come only from the masjid's own published schedule.** Nothing is calculated, so the page always agrees with the masjid's timetable, Iqamah changes included.
- **Dark mode:** the button in the clock card's bottom-right corner shows the next look (☀ while dark, ☾ while light). Right after a switch it shows **A** for 5 seconds; tap it for **Auto** — light from the masjid's own sunrise until its Maghrib Adhan, dark the rest of the day (the *Auto* label then lingers briefly to confirm; a tap on it does nothing). Saved in the browser; the masjid picker follows it too.
- **Prohibited prayer time:** from sunrise until Duha, a see-through warm amber notice says *Prohibited prayer time — Ends in m:ss*; × closes it for that morning. Switch in **Settings → Advanced**. More prohibited times are planned in [BACKLOG.md](BACKLOG.md).
- **Iqamah changes:** when the Fajr or Isha Iqamah differs from the day before, it shows in orange with a small *changed* tag (under the clock and in the table) for that day. Turn it off under **Settings → Advanced**.
- **Edit mode & lock:** the screen is a display first, so it rests **locked** — it does not scroll, and (in full screen or as an installed app) its orientation is held. To make changes, **press and hold the pencil** (bottom-left; a ring fills around it) to enter edit mode: the page buttons come out (Timetable, Settings, Refresh, Full screen, Screensaver, **× Exit edit mode**) and a floating **Lock** button appears. Either **Lock** or **× Exit edit mode** returns it to the locked display; it also locks after 5 minutes without a touch, and it starts locked after every reload — only the very first open starts in edit mode. A keyboard or TV remote can hold with **Enter/Space**. Outside edit mode the bells, the theme and silent buttons, the clock's size tap and the prayer-times × do nothing; a quick tap on the pencil just reads *Hold to edit*. Dismiss buttons (Athan, reminders, screensaver, warnings) always work, even while locked.
- **Hold to change a setting:** in Settings, every on/off switch needs a short **hold** to flip, so a stray tap can't change it. And when the **screensaver** or the **prohibited-time warning** is showing, a footer explains why it's there with a *hold to turn off* checkbox that switches that feature off (turn it back on in Settings).
- **Sound:** when the browser blocks sound, a see-through dark layer says *Tap anywhere to enable sound*; one tap enables it and the layer goes away.
- **Idle screen:** after 10 minutes without a touch, the small controls (theme, bell unless Silent is on, the prayer-times × and list icon, the dots) fade out without moving anything; the next touch brings them back. Bells and times always stay.
- **Athan status** in the table appears only when something went wrong (*missed* or *failed*).
- **Hide the prayer times:** the × on the prayer-times card; the list icon in the clock card's corner brings them back.
- **Peek at the prayer times:** with them hidden and outside edit mode, tap the clock card: they slide up over the page for 45 seconds (a thin bar runs down), and any tap closes them sooner.
- **Silent mode:** the bell button in the same corner. While on it reads **🔕 Silent** (orange): no Athan plays (the table shows it as skipped, reason *silent mode*) and reminders still show but without the chime. It stays on through reloads until you tap it again.
- **Settings → Advanced** (collapsed): daily page refresh, screensaver all night and how often, screen brightness (Fully Kiosk), Duha time and the activity log.
- **Hero area:**
  - a large clock in the masjid's time zone; tap it (in edit mode) to cycle four looks: big with seconds, small with seconds, big, small
  - the date under the clock (e.g. *Tue 1, Dec*), then one line naming the very next moment in time order: *Next: Asr at 2:25 PM* (the Adhan), *Next: Iqamah at 2:35 PM*, *Next: Sunrise at 7:05 AM*, *Next: Duha at 7:20 AM* or *Next: 2nd Jumu'ah at 1:30 PM*
  - under it, a row of times: that prayer's Adhan and Iqamah (*Asr 2:25 PM · Iqamah 2:35 PM*); after Fajr, *Sunrise · Duha* with a note that there is no prayer from sunrise until Duha
  - on Fridays the row lists the Jumu'ah shifts (*1st 12:15 · 2nd 1:30 · 3rd 3:30*). Once the 2nd shift starts, Asr and its Iqamah join in time order; a shift that started stays until the next listed item begins, and Asr leaves after its Iqamah. When the last shift starts the row returns to the next prayer
  - the Hijri date at the bottom, followed by the masjid's name; on the 12th of a Hijri month a small orange note says *Tomorrow: White Days fasting (13, 14, 15)* (never in Dhul Hijjah, when the 13th is a day of Tashreeq)
  - a quiet countdown, for example *2h 30m remaining*, with a progress bar; seconds appear only in the last 5 minutes
  - **Within 30 minutes before an Adhan**, the countdown grows and turns orange.
  - **Within 30 minutes after an Adhan**, it turns green and counts down to the Iqamah.
- **Today's table:**
  - Fajr, Sunrise, Dhuhr, Asr, Maghrib and Isha
  - the next prayer highlighted, and past prayers dimmed
  - **two bells per prayer, both tappable switches:** the one next to the Adhan time turns that prayer's Athan on or off; the one next to the Iqamah time turns its Iqamah reminder on or off
  - Duha (shown in the Sunrise row; *Settings → Advanced → Duha time*, 10–30 minutes after the masjid's published sunrise, default 15) and each Jumu'ah time have their own reminder bell; Sunrise itself has none
  - each prayer's Athan result: played, missed or failed
  - Jumu'ah times
  - the Hijri date
- **Iqamah reminder:** before each selected Iqamah, Duha and (optionally) each Jumu'ah, the whole screen turns into a blue countdown. It lasts 1 minute by default; **Settings → Iqamah reminders → Countdown length** sets one length for all (1–30 minutes; a longer one suits a home), or **Custom for each prayer…** opens a minutes box per reminder (1–120, e.g. Fajr 20, Maghrib 13). Longer countdowns read like *14m 59s*, the last minute counts down in seconds. The countdown runs for its full length even when that starts before the Adhan (for example a 15-minute countdown to a Maghrib Iqamah that is 10 minutes after its Adhan); the Athan still plays at its time.
  - A quiet line at the top shows the title (if set), the time, the prayer with its Adhan and Iqamah times, and the date. At zero it shows the Iqamah's name with a large 📵 (phones off), or **Duha time**, for a minute and plays a short chime.
  - The chime is generated in the browser, so it needs no file and works offline. It never interrupts an Athan.
  - Each reminder fires once; a reload does not repeat it. Tap **×** to close the screen early.
  - On Fridays the Jumu'ah reminders replace the Dhuhr one.
  - Defaults: on for the five Iqamahs and Duha, off for every Jumu'ah. Change them with the bells or under **Settings → Iqamah reminders**, which also has a 10-second **Test reminder** button.
- **Screen care (burn-in protection):** a full-screen display of dhikr (Subhan Allah, Alhamdulillah, La ilaha illa Allah, Allahu Akbar, La hawla wa la quwwata illa billah), one phrase at a time with a soft fade, in Arabic and transliteration, over slowly moving theme colours.
  - **Daytime:** every 30 minutes (on the hour and half hour) it plays **one round** of the five phrases (about 45 seconds), then closes.
  - **Night** (1 hour after Isha's Iqamah until 30 minutes before Fajr): it loops and is **see-through**, so the times stay readable underneath.
  - **On demand:** the **Screensaver** button (bottom row, or Settings → Screensaver) shows it right away, see-through by default, and it stays up, even across reloads, until you dismiss it. A small **Make solid / Make see-through** link at the bottom corner of the screen switches between the two (night and on-demand).
  - **Never shown:** within 5 minutes of the page opening or of any touch, click or key press; from 15 minutes before an Adhan until 5 minutes after it; from just before the Iqamah countdown (countdown length + 2 minutes) until 10 minutes after the Iqamah (Jumu'ah alike); over an Athan or a reminder countdown.
  - **Always dismissible with ×** (or Esc): during the day that closes only the current round; at night it stays off for the rest of that night, even after a reload; on demand it ends on-demand mode.
  - Each phrase lands in a slightly different spot and the colours never stop moving. A dim footer line shows the title, the time, the next prayer and the time left (like *in 2h 34m 5s*).
  - **Settings → Screen care:** on/off, all night on/off, every 15/30/60 minutes, and **Show now**. Defaults and quiet windows are in `js/config.js` (`DHIKR_*`).
- **Timetable** for any month, read from the same schedule.
- **Athan** at every Adhan time. Turn each prayer's Athan on or off with its bell in the table; volume and a test button are in Settings. While an Athan plays, a wide, soft **Dismiss Athan ×** button (mostly white and see-through, muted red text, with a round × badge after the words so it clearly reads as a button) floats at the top of the screen, above everything, so anyone can stop it with one tap without it inviting them to. The recording is downloaded once and cached, so it plays even when the internet is down.
- **Optional title** at the top, set in **Settings → Display** or with `?title=`. There is none by default.
- **Full screen** shows only the display: the help text and footer are hidden and the cards fill the screen. This also applies to the browser's own full screen (F11, View → Enter Full Screen, kiosk mode).
  - It **stays on through the scheduled refreshes and Reload**: `index.html` is a thin outer page that holds full screen and never reloads, and those refreshes reload only the app inside it (`app.html`).
  - If the whole page is reloaded by hand (F5, pull to refresh), browsers drop full screen and do not let a page re-enter it without a tap. The full-screen layout returns at once with a quiet "Tap anywhere to return to full screen" hint, and the first tap or key press anywhere (a TV remote's OK works) restores it. Esc cancels it.
  - **Always full screen on Android:** install the page (Chrome menu → *Add to Home screen* → *Install*). The installed app opens full screen every time, reloads included, with no tap.
  - **Screen brightness:** a web page cannot change it. On Android, turn off *Adaptive brightness* and battery saver. In [Fully Kiosk Browser](https://www.fully-kiosk.com/), Settings → Advanced shows a *Screen brightness* choice (default 80%) that the page re-applies every 5 minutes.
  - **In full screen, a small × on the prayer-times card hides it**, leaving only the large clock card. It stays hidden through refreshes until full screen is left.
  - For screens nobody touches, the browser's own full screen (F11, or kiosk mode such as `brave --kiosk <url>`) is kept across reloads with no tap.
- **Status chips appear only when something needs attention:** audio not enabled yet, automatic Athan switched off, or the schedule offline.
- **Works offline after the first load.** A service worker caches the page files, and about five weeks of times are kept in the browser.

---

## Fork it and make it yours

You only need to fork if you want **your own default masjid** at a bare URL with no parameters, or if you want to change the code.

1. **Fork** this repository, or download it and create a new public repository.
2. Edit [`js/config.js`](js/config.js):
   ```js
   MASJID_ID: 'AbCdEfGh',          // your masjid's Masjidal ID
   MASJID_NAME: 'Masjid An-Nur',   // label
   TIMEZONE: 'America/Chicago',    // the masjid's IANA time zone
   ```
3. **Settings → Pages**: set *Source* to **Deploy from a branch**, *Branch* to `main`, and the folder to `/ (root)`, then save.
4. *(Optional, recommended)* **Settings → Actions → General → Workflow permissions**: choose **Read and write permissions**.
   Then go to the **Actions** tab and run **Update Masjidal prayer schedule snapshot** once (see [Data sources](#data-sources-and-api-access)).
5. Open `https://<your-user>.github.io/<repo>/`.

Any static host also works: Netlify, Cloudflare Pages, a Raspberry Pi running `python3 -m http.server`, and so on. There is no build step.

Athan recordings live in `assets/athan/` and are listed in `ATHAN_RECORDINGS` in `js/config.js` (`ATHAN_DEFAULT` picks the default). To add one, drop an MP3 into `assets/athan/` and add a line to the list; it then appears under **Settings → Recording**. Fajr has its own choice, **Fajr recording** (`FAJR_RECORDINGS`, default `FAJR_DEFAULT`; *Same as the other prayers* turns it off), with a **▶ Test Fajr Athan** button. Both chosen recordings are kept in the browser.
Visitors can't change the recording from the page.

---

## Data sources and API access

| Source | Auth | Used for |
|---|---|---|
| `https://masjidal.com/api/v1/time/range?masjid_id=<ID>&from_date=YYYY-MM-DD&to_date=YYYY-MM-DD` | **None.** Public, CORS-enabled. | Adhan, Iqamah, Hijri date and Jumu'ah, fetched live by the browser |
| `https://masjidal.com/api/v1/time?masjid_id=<ID>` | None | Validating an ID and reading the masjid's "today" |
| `https://timing.athanplus.com/masjid/widgets/monthly?masjid_id=<ID>` | None | Extra Jumu'ah times. The widget may list 3 while the API returns 2. Used only by the GitHub Action, for the default masjid. |
| `data/schedule.json` in this repo | None | Fallback snapshot for the default masjid if Masjidal is unreachable |

- **No credentials are needed, so none are stored anywhere, and GitHub Secrets are not used.**
- The optional GitHub Action (`.github/workflows/update-schedule.yml`) refreshes `data/schedule.json` twice a day. It uses only the repository's built-in `GITHUB_TOKEN`.
- If Masjidal ever requires authentication, keep the key in a repository secret and use it only in `scripts/fetch-schedule.js`. The page would then rely on the published snapshot, and the key never reaches the browser.

**Data quirks** the code handles:
- Times come as `"12:15 PM"` or `"1:30PM"`.
- Dates come as `"Sunday, Nov 29, 2026"`.
- Salah and Iqamah arrays are joined by date, not by array index.

A masjid's published schedule occasionally has a future Iqamah earlier than its Adhan, usually right after a DST change before the masjid updates it. The page shows it exactly as published and marks it with `*`.

This project is **not affiliated with Masjidal or AthanPlus**. It only reads the public schedule each masjid already publishes.

---

## How the Athan playback works

- **Sound permission belongs to the browser, not the page.** On load, the page silently checks whether the browser lets it play sound.
  - If it may, the Athan plays with no tap at all, and the page never asks.
  - If it may not, the page stays quiet about it (no pop-up, no warning). **Any tap anywhere** on the page allows sound until the next reload, because browsers treat a tap as permission.
  - **Allow audio** (bottom button, shown only while sound is blocked) does this on purpose: it enables sound, asks the browser to keep the Athan recording stored, plays the Iqamah chime as its test sound, and shows the exact setting for the visitor's browser (Brave, Edge, Safari, Firefox, Chrome, Opera, Samsung Internet, iPhone/iPad). A page cannot change the browser's own permission itself; only that setting makes it permanent.
  - If a scheduled Athan really is blocked, a red banner says so at that moment and offers **Allow audio**.
  - The tap lasts until the page reloads or the browser restarts. Background schedule refreshes never undo it.
  - To never need the tap, use a browser that can allow sound for the site (see [Browser limitations](#browser-limitations-please-read)).
- **Each Athan plays once.** It is recorded as `date|prayer` the moment it fires. Refreshes, recalculations, reloads and a second open tab never play it again.
- **Sleep and wake.** If the device slept through an Adhan, the Athan plays on wake only if it is **five minutes late or less**. Otherwise it is marked *missed*, but only with proof: the page was open before the Adhan and no copy of it in this browser ran at the Adhan time (each running page saves a heartbeat every second). An Adhan that passed during a reload or while the page was closed is not called missed. The reason, with the times the page was paused, is in the activity log, which is saved in the browser for 3 days and survives reloads.
- **Failures are never silent.** If playback is blocked or fails, a red banner explains why and offers to enable audio. Every banner has a **×** to dismiss it; it comes back only if a different problem appears (or after a reload). The page also runs a silent audio check every 30 minutes.
- **Separate from data refresh.** The audio engine is independent of schedule refreshes. New data only re-plans the upcoming events.

## Running for weeks on a TV or tablet

- **Background refresh:** times refresh every ~45 minutes. They also refresh when the masjid's date changes at midnight, when the tab becomes visible, when the network returns and after the device wakes. The monthly view refreshes too.
- **Outages:** if Masjidal is unreachable, the last valid schedule stays in use and the page retries after 1, 2, 5 and 10 minutes. New data replaces saved data only after it passes validation.
- **Settings:** volume, switches, masjid choice and title survive refreshes and restarts. They are stored per browser.
- **Watchdog reload:** the page reloads itself at **1:15 AM, 10:00 AM and 30 minutes before Fajr** masjid time (`WATCHDOG_TIMES` and `WATCHDOG_BEFORE_FAJR_MINUTES` in `js/config.js`). This clears slow memory growth on screens that run for weeks, and the pre-Fajr reload starts each day freshly loaded.
  - These times never fall near a prayer, and 1:15 AM stays clear of the usual 2 AM daylight-saving switch.
  - It is skipped while an Athan plays and within 15 minutes of any Adhan, Iqamah or enabled reminder. It does not check audio permission: the page assumes the browser allows sound (if a browser needs a tap after a reload, that is up to the user).
  - It runs only if the page was already open before the slot time; a page opened after it is already fresh. Each slot runs once a day.
  - Backups: besides the check in the clock loop, a separate once-a-minute check and a timer aimed at 2 minutes after each slot can trigger it, and if the browser ignores the reload it is retried after 30 s and 90 s. All of them share the same guards and the once-a-day record, so the page never reloads twice for one slot.
  - Turn it off under **Settings → Advanced → Daily page refresh**.
  - **To try it by hand:** press **Refresh** (reloads the schedule); for 30 seconds the button then reads **Reload**, and pressing it reloads the page exactly the way the scheduled refresh does.

### Browser limitations (please read)

- **The page must stay open and the device awake.** Nothing can play from a closed tab, a closed browser, or a sleeping or locked device. Keep the device plugged in, and turn off auto-sleep and screen savers.
- **Keep the tab in the foreground.** Browsers throttle background tabs, and iPhone and iPad suspend pages when the screen locks. Android tablets, Android TV or Fire TV browsers, laptops and mini-PCs make the most reliable unattended players.
- **Choosing a browser so the tap is never needed** (recommended for unattended screens):
  - **Brave:** allows sites to play sound by default (check `brave://settings/content/autoplay`). Works with no tap.
  - **Microsoft Edge:** *Site permissions* → *Media autoplay* → **Allow**.
  - **Safari on Mac:** *Settings for this website* → *Auto-Play* → **Allow All Auto-Play**.
  - **Firefox:** padlock → *Permissions* → *Autoplay* → **Allow Audio and Video**.
  - **Chrome/Chromium:** has no per-site setting and may ask again after a restart. For a kiosk, launch it with `--autoplay-policy=no-user-gesture-required`.
  - iPhone and iPad have no such setting, and they use the hardware volume buttons instead of the slider.

---

## Testing

Add `?now=YYYY-MM-DDTHH:MM[:SS]` (masjid local time) to fake the clock.
For example, `?now=2026-11-29T11:53:50` plays the Dhuhr Athan ten seconds later if Dhuhr is at 11:54.
Test mode keeps its own saved schedule and played history, so it never marks real prayers as played.

```bash
python3 -m http.server 8765                       # then open http://localhost:8765/
node scripts/fetch-schedule.js                    # rebuild data/schedule.json (Node 18+, no dependencies)
for f in js/*.js sw.js scripts/*.js; do node --check "$f"; done
```

## Files

| File | Purpose |
|---|---|
| `index.html` | Thin outer page: holds full screen and never reloads; the app runs inside it |
| `app.html`, `css/style.css` | The app's markup and responsive styles (phone → TV) |
| `js/config.js` | **Default masjid**, time zone, Athan URL, refresh timing. Shared with the Action. |
| `js/masjid.js` | Masjid selection: link parameters, then localStorage and cookie, then the default |
| `js/core.js` | Parsing and DST-safe time-zone math. Shared with the Action. |
| `js/data.js` | Schedule fetch, validation, cache, refresh and back-off |
| `js/audio-store.js` | IndexedDB copy of the Athan recording |
| `js/audio-engine.js` | Single persistent player: unlock, scheduler, duplicate guard |
| `js/app.js` | UI rendering and wiring |
| `scripts/fetch-schedule.js`, `.github/workflows/update-schedule.yml` | Optional snapshot Action (no secrets) |
| `sw.js`, `manifest.webmanifest`, `icon.svg` | Offline app shell and home-screen install |
| `AGENTS.md`, `llms.txt` | Guides for AI coding agents and assistants |

## Usage counter (per masjid)

The hosted page counts visits with an invisible [Stats4U](https://www.stats4u.net) counter
(#9700514213, design `980`: a 1×1 transparent pixel with no link, so nothing appears on screen).
Each visit is recorded **under the masjid it is showing** — a single hit at `/?s4c=<masjid id>` — so
the same counter answers both "how much is the display used?" and "which masjid most?". On top of
Stats4U's standard visit data (country/city/region, browser, OS, device — the usual counter metadata),
the only thing we add is the masjid's own (public) Masjidal id; no account or personal details.

- **Ranked report:** `node scripts/usage.js` prints every masjid by hit count, highest first, with
  the total (`--json` for machine-readable output). Names come from `data/masjids.json`. The daily
  backfill action also prints this to its run summary.
- **See the raw numbers:** https://www.stats4u.net/live/9700514213 — the `pages[]` export lists one
  `/?s4c=<id>` row per masjid (counter settings are on the same page once signed in).
- **One hit per session:** `index.html` fires it once per session (the watchdog reloads only the
  inner `app.html`, so refreshes don't inflate it); switching masjid in the picker records the new
  one too. The counter runs **only** for these `/?s4c=` hits, never on the outer page itself, so a
  session is counted exactly once. Opening `app.html` directly is not counted.
- **Offline or blocked:** the counter loads `async` from another site and the service worker ignores
  it, so the display works the same without it.
- **Forks:** remove the `s4c` ping block from `index.html` (and the `pingMasjid` call in `js/app.js`),
  or replace the `data-id` with your own counter.

## For AI assistants and coding agents

If you are an AI agent helping someone set up a prayer-time display for their masjid, read **[AGENTS.md](AGENTS.md)**.
In short, the user usually needs only a link:
`https://sacmusevents.github.io/masjidal-athanplus-display/?masjid=<MasjidalID>&tz=<Area/City>&name=<Name>`.
Find the Masjidal ID in the masjid's AthanPlus or Masjidal link, check it with the API, and give them the URL.

## Contributing

Issues and pull requests are welcome, especially reports from masjids whose schedule data looks different.
Please keep the project dependency-free and build-free (see [AGENTS.md](AGENTS.md)).

## Credits and license

- **Prayer times:** each masjid's own schedule, via Masjidal / AthanPlus (not affiliated).
- **Athan recordings** (in `assets/athan/`): Mansour al-Zahrani (default), Al-Hussaini (from [praytimes.org](https://praytimes.org)), Nasser Alqatami, Hamad Deghreri and Suhaib Khatba; for Fajr, Fajr Athan 1, 2 and 3 (default: Fajr Athan 1). All files have their tags and cover art removed.
- **Code:** [MIT License](LICENSE). Use it, fork it and adapt it for your masjid.
