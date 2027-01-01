'use strict';
const core = require('../js/core');

// The theme 0 table uses a 12-hour clock without meridiems.
module.exports = function widgetMonth(html, from, to, previous, id) {
  if (!html.includes('masjid_id=' + id + '&action=previous&date=' + from))
    throw new Error('Unexpected widget month or masjid: ' + from);
  const prayers = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
  const days = {}, shifts = core.parseJumuahWidget(html);
  if (!shifts.length) throw new Error('Missing Friday schedule');
  for (const row of html.split(/<tr\b/i)) {
    const cells = Array.from(row.split('</tr>')[0].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi),
      m => m[1].replace(/<[^>]*>/g, '').trim());
    if (!/^\d+, [A-Z]{3}$/.test(cells[0])) continue;
    const date = from.slice(0, 8) + core.pad(parseInt(cells[0], 10));
    const weekday = new Date(date).toUTCString().slice(0,3).toUpperCase();
    if (cells.length !== 8 || !cells[0].endsWith(weekday) || date > to || days[date])
      throw new Error('Invalid widget row ' + date);
    const old = previous[date];
    const day = { hijri: old && parseInt(old.hijri,10) === Number(cells[1]) ? old.hijri : '',
      adhan: {}, iqamah: {}, jumuah: shifts };
    let last = '';
    prayers.forEach((key,i) => {
      const pair = cells[i+2].split('|').map(v => core.parseTime(v.trim() + (i < 2 || (key === 'dhuhr' && v.trim().startsWith('11:')) ? ' AM' : ' PM')));
      if (!pair[0] || pair[0] <= last || (i !== 1 && !pair[1]))
        throw new Error('Invalid ' + key + ' on ' + date + ': ' + cells[i+2]);
      day.adhan[key] = last = pair[0];
      if (i !== 1) day.iqamah[key] = pair[1];
    });
    days[date] = day;
  }
  if (Object.keys(days).length !== Number(to.slice(-2))) throw new Error('Incomplete month ' + from);
  return days;
};

module.exports.fetchMonth = async function(id, from, previous = {}) {
  const to = from.slice(0,8) + core.daysInMonth(+from.slice(0,4), +from.slice(5,7));
  const url = require('../js/config').WIDGET_MONTHLY + '?theme=0&masjid_id=' + encodeURIComponent(id) + '&date=' + from;
  const response = await fetch(url, {signal: AbortSignal.timeout(20000)});
  if (!response.ok) throw new Error('Widget HTTP ' + response.status);
  return module.exports(await response.text(), from, to, previous, id);
};
