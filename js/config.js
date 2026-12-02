/*
 * Masjidal / AthanPlus Prayer Times & Athan Display — https://github.com/sacmusevents/masjidal-athanplus-display
 * config.js — the only file you normally need to edit when you fork this project.
 * Shared by the page and by scripts/fetch-schedule.js (GitHub Action).
 *
 * MASJID_ID / MASJID_NAME / TIMEZONE are only the DEFAULT shown when a visitor has
 * not chosen a masjid. Anyone can pick another masjid without editing code:
 *   https://<your-site>/?masjid=<MasjidalID>&tz=<Area/City>&name=<label>
 * or in the page under Athan settings -> Masjid (remembered in that browser).
 */
(function (root, cfg) {
  if (typeof module === 'object' && module.exports) module.exports = cfg;
  else root.ATHAN_CONFIG = cfg;
})(typeof self !== 'undefined' ? self : this, {
  // DEFAULT masjid (change these three lines in your fork). The Masjidal ID is the
  // masjid_id=... value in the masjid's AthanPlus / Masjidal timetable link.
  MASJID_ID: '0Lbpzqdo',
  MASJID_NAME: 'Tarbiya Institute',
  // Times from Masjidal are the masjid's local wall-clock times. All clocks,
  // countdowns and Athan triggers are computed in this zone, whatever zone the
  // viewing device is set to.
  TIMEZONE: 'America/Los_Angeles',

  // Public, unauthenticated Masjidal endpoints (CORS enabled, no API key).
  API_RANGE: 'https://masjidal.com/api/v1/time/range',
  WIDGET_MONTHLY: 'https://timing.athanplus.com/masjid/widgets/monthly',
  SNAPSHOT_URL: 'data/schedule.json',  // built by the GitHub Action for the default masjid only

  // Athan recordings, hosted in this repo (assets/athan/). The page plays the one chosen
  // under Athan settings (ATHAN_DEFAULT until someone changes it). The chosen file is
  // downloaded once and kept in the browser, so it still plays offline.
  // To add one: drop an MP3 in assets/athan/ and add a line here.
  ATHAN_RECORDINGS: [
    { id: 'al-hussaini', name: 'Al-Hussaini', url: 'assets/athan/al-hussaini.mp3' },
    { id: 'nasser-alqatami', name: 'Nasser Alqatami', url: 'assets/athan/nasser-alqatami.mp3' },
    { id: 'hamad-deghreri', name: 'Hamad Deghreri', url: 'assets/athan/hamad-deghreri.mp3' },
    { id: 'suhaib-khatba', name: 'Suhaib Khatba', url: 'assets/athan/suhaib-khatba.mp3' },
    { id: 'mansour-al-zahrani', name: 'Mansour al-Zahrani', url: 'assets/athan/mansour-al-zahrani.mp3' }
  ],
  ATHAN_DEFAULT: 'mansour-al-zahrani',
  // Fajr can play its own recording (Athan settings -> Fajr recording); the other prayers keep
  // the one above. FAJR_DEFAULT is used until someone changes it ('same' = the recording above).
  FAJR_RECORDINGS: [
    { id: 'fajr-athan-1', name: 'Fajr Athan 1', url: 'assets/athan/fajr-athan-1.mp3' },
    { id: 'fajr-athan-2', name: 'Fajr Athan 2', url: 'assets/athan/fajr-athan-2.mp3' },
    { id: 'fajr-athan-3', name: 'Fajr Athan 3', url: 'assets/athan/fajr-athan-3.mp3' }
  ],
  FAJR_DEFAULT: 'fajr-athan-1',

  REFRESH_MINUTES: 45,          // routine refresh cadence (jittered ±5 min)
  RETRY_MINUTES: [1, 2, 5, 10], // back-off after a failed refresh
  FETCH_DAYS_BACK: 1,           // fetch window for the main display / offline buffer
  FETCH_DAYS_AHEAD: 35,
  LATE_PLAY_MINUTES: 5,         // after sleep/offline: still play if ≤ this late, else mark "missed"
  STALE_HOURS: 72,              // after this long offline the corner icon also shows the number of days
  // Watchdog: full page reload at these masjid-local times (24 h "HH:MM"). Pick times that
  // can never be near a prayer anywhere you use it (1:15 AM avoids the 2 AM DST switch).
  // Users can turn it off under Athan settings.
  WATCHDOG_TIMES: ['01:15', '10:00'],
  // ...and one more reload this many minutes before each day's Fajr Adhan, so the page
  // starts the day freshly loaded (0 = off).
  WATCHDOG_BEFORE_FAJR_MINUTES: 30,

  // Screen care: a full-screen dhikr display with moving colours, to prevent burn-in.
  // Daytime: one round of dhikr every DHIKR_EVERY_MIN minutes (aligned to the clock).
  // Overnight (after Isha iqamah + NIGHT_AFTER_ISHA until Fajr - NIGHT_BEFORE_FAJR): loops, see-through.
  // Quiet (never shown): Adhan - QUIET_BEFORE_ADHAN .. Adhan + QUIET_AFTER_ADHAN, and
  // Iqamah - (reminder countdown + 2) .. Iqamah + QUIET_AFTER_IQAMAH; also the first START_DELAY minutes after load or after any touch or key press.
  DHIKR_EVERY_MIN: 30,
  DHIKR_START_DELAY_MIN: 5,
  DHIKR_QUIET_BEFORE_ADHAN_MIN: 15,
  DHIKR_QUIET_AFTER_ADHAN_MIN: 5,
  DHIKR_QUIET_AFTER_IQAMAH_MIN: 10,
  DHIKR_NIGHT_AFTER_ISHA_MIN: 60,
  DHIKR_NIGHT_BEFORE_FAJR_MIN: 30
});
