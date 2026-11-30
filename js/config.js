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

  // The Athan recording (fixed; not changeable from the page). Downloaded once and
  // kept in the browser so it still plays offline.
  ATHAN_URL: 'https://praytimes.org/audio/sunni/Al-Hussaini.mp3',
  ATHAN_NAME: 'Al-Hussaini',

  REFRESH_MINUTES: 45,          // routine refresh cadence (jittered ±5 min)
  RETRY_MINUTES: [1, 2, 5, 10], // back-off after a failed refresh
  FETCH_DAYS_BACK: 1,           // fetch window for the main display / offline buffer
  FETCH_DAYS_AHEAD: 35,
  LATE_PLAY_MINUTES: 5,         // after sleep/offline: still play if ≤ this late, else mark "missed"
  STALE_HOURS: 24,              // warn when last live refresh is older than this
  // Watchdog: full page reload at these masjid-local times (24 h "HH:MM"). Pick times that
  // can never be near a prayer anywhere you use it (1:15 AM avoids the 2 AM DST switch).
  // Users can turn it off under Athan settings.
  WATCHDOG_TIMES: ['01:15', '10:00'],
  // ...and one more reload this many minutes before each day's Fajr Adhan, so the page
  // starts the day freshly loaded (0 = off).
  WATCHDOG_BEFORE_FAJR_MINUTES: 30
});
