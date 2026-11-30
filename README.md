# Masjidal / AthanPlus Prayer Times & Athan Display

A free, open-source prayer-time screen for **any masjid that publishes its schedule on Masjidal / AthanPlus**.
It shows the masjid's **own Adhan and Iqamah times**, a large clock, a countdown to the next prayer, and
**plays the Athan automatically** at each Adhan time. Put it on a TV in the musalla, a tablet at the entrance, or
a laptop at home.

**Keywords:** Masjidal, AthanPlus (Athan Plus), masjid / mosque prayer times, Iqamah, Adhan / Athan / Azan, Salah times, Jumu'ah,
masjid TV display, mosque prayer-time screen, digital signage, GitHub Pages.

- **No app, no account, no server, no API key.** It is one static web page (HTML/CSS/JavaScript).
- **Works for any Masjidal masjid right away.** Add `?masjid=<ID>` to the link. You don't need to fork or edit code.
- **Built to run for weeks unattended.** Times refresh in the background, the page never reloads itself, and each Athan plays once.
- **Runs on phones, tablets, laptops and TVs.** The layout scales from a 4-inch phone to a 4K screen.

![TV view right after an Adhan: big clock, current prayer, countdown to iqamah, today's times](docs/screenshot-tv.png)

| Within 30 minutes of an Adhan | Phone |
|---|---|
| ![Countdown turns large and orange before an Adhan](docs/screenshot-soon.png) | ![Phone layout](docs/screenshot-phone.png) |

---

## Use it right now (no install)

Open the hosted page with your masjid's Masjidal ID:

```
https://sacmusevents.github.io/masjidal-athanplus-display/?masjid=<MasjidalID>&tz=<Area/City>&name=<Masjid%20Name>
```

| Parameter | Required | Example | Meaning |
|---|---|---|---|
| `masjid` | yes | `masjid=0Lbpzqdo` | The masjid's Masjidal ID (see below). |
| `tz` | recommended | `tz=America/Chicago` | The masjid's [IANA time zone](https://en.wikipedia.org/wiki/List_of_tz_database_time_zones). Without it, the viewing device's zone is used. |
| `name` | optional | `name=Masjid%20An-Nur` | Shown in the browser tab and settings. |
| `now` | testing only | `now=2026-11-29T11:53:50` | Fakes the clock in the masjid's time zone, so you can test the Athan without waiting. |

With no `masjid` parameter, the page shows the default masjid set in [`js/config.js`](js/config.js).

**Finding the Masjidal ID.** Open your masjid's AthanPlus or Masjidal timetable, either the widget embedded on its
website or the link it shares, for example:
`https://timing.athanplus.com/masjid/widgets/monthly?masjid_id=AbCdEfGh`.
The value after `masjid_id=` is the ID. You can check an ID by opening
`https://masjidal.com/api/v1/time?masjid_id=<ID>`: a valid ID returns today's times, and an invalid one returns an error.

**Making it stick.** A link parameter applies to that visit only. To remember the masjid on a device, either:
- tap **Keep this masjid** on the banner that appears, or
- open **Athan settings → Masjid**, enter the ID, and click **Use this masjid**.

The choice is saved in that browser (localStorage plus a cookie) and survives restarts. **Reset to default** clears it.

**First time on each device.** Tap **Enable Athan audio** once, because browsers block sound until someone taps the page.
For a TV or tablet, also turn on **Athan settings → Keep screen awake**.

---

## Features

- **Times come only from the masjid's own published schedule.** Nothing is calculated, so the page always agrees with the masjid's timetable, Iqamah changes included.
- **Hero area:**
  - a large clock in the masjid's time zone
  - the next prayer with its Adhan and Iqamah times
  - a quiet countdown, for example *2H 30M 45S remaining*, with a progress bar
  - **Within 30 minutes before an Adhan**, the countdown grows and turns orange.
  - **Within 30 minutes after an Adhan**, it turns green and counts down to the Iqamah.
- **Today's table:**
  - Fajr, Sunrise, Dhuhr, Asr, Maghrib and Isha
  - the next prayer highlighted, and past prayers dimmed
  - each prayer's Athan status: scheduled, played, missed or off
  - Jumu'ah times
  - the Hijri date
- **Monthly timetable** for any month, read from the same schedule.
- **Automatic Athan** at every Adhan time. There is a master switch, per-prayer switches, volume, a test button and a Stop button. The recording is downloaded once and cached, so it plays even when the internet is down.
- **Optional title** at the top, set in **Athan settings → Display**. There is none by default.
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

To change the Athan recording, set `ATHAN_URL` in `js/config.js`. The URL must allow cross-origin requests (CORS), or the file must be in the repo.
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

- **One tap per page load.** Browsers forbid sound until the user interacts with the page.
  - Tap **Enable Athan audio** once.
  - Background schedule refreshes never undo this, and the page never reloads itself.
  - After a manual reload or a browser restart, one tap is needed again, unless autoplay is allowed for the site (see [Browser limitations](#browser-limitations-please-read)).
- **Each Athan plays once.** It is recorded as `date|prayer` the moment it fires. Refreshes, recalculations, reloads and a second open tab never play it again.
- **Sleep and wake.** If the device slept through an Adhan, the Athan plays on wake only if it is **five minutes late or less**. Otherwise it is marked *missed*.
- **Failures are never silent.** If playback is blocked or fails, a red banner explains why and offers to enable audio. The page also runs a silent audio check every 30 minutes.
- **Separate from data refresh.** The audio engine is independent of schedule refreshes. New data only re-plans the upcoming events.

## Running for weeks on a TV or tablet

- **Background refresh:** times refresh every ~45 minutes. They also refresh when the masjid's date changes at midnight, when the tab becomes visible, when the network returns and after the device wakes. The monthly view refreshes too.
- **Outages:** if Masjidal is unreachable, the last valid schedule stays in use and the page retries after 1, 2, 5 and 10 minutes. New data replaces saved data only after it passes validation.
- **Settings:** volume, switches, masjid choice and title survive refreshes and restarts. They are stored per browser.

### Browser limitations (please read)

- **The page must stay open and the device awake.** Nothing can play from a closed tab, a closed browser, or a sleeping or locked device. Keep the device plugged in, and turn off auto-sleep and screen savers.
- **Keep the tab in the foreground.** Browsers throttle background tabs, and iPhone and iPad suspend pages when the screen locks. Android tablets, Android TV or Fire TV browsers, laptops and mini-PCs make the most reliable unattended players.
- **Skipping the tap after a restart:**
  - Firefox: padlock → *Permissions* → *Autoplay* → **Allow Audio and Video**.
  - Safari on Mac: *Settings for this website* → *Auto-Play* → **Allow All Auto-Play**.
  - Chrome/Chromium in kiosk mode: launch with `--autoplay-policy=no-user-gesture-required`.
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
| `index.html`, `css/style.css` | Page markup and responsive styles (phone → TV) |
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
- **Default Athan recording:** Al-Hussaini, from [praytimes.org](https://praytimes.org).
- **Code:** [MIT License](LICENSE). Use it, fork it and adapt it for your masjid.
