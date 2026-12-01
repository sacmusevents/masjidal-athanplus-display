/*
 * Masjidal / AthanPlus Prayer Times & Athan Display — https://github.com/sacmusevents/masjidal-athanplus-display
 *
 * AthanIdle: the one place that knows whether someone is using the page.
 * Activity is a touch, a click, a key press (TV remotes too) or moving a mouse; a TV that
 * nobody touches stays idle. Times are real time (Date.now), not the ?now= test clock.
 *
 *   AthanIdle.after(ms, onIdle, onActive)  run onIdle once the page has been idle for ms,
 *                                          and onActive at the next activity after that
 *   AthanIdle.idleFor()                    ms since the last activity (or since the page loaded)
 *   AthanIdle.nextActivity(fn)             run fn once, at the next touch, click or key press
 *                                          (not a mouse move: that is too easy to do by accident)
 *
 * Elements marked data-idle-hide in the page fade out while html.idle is set (see app.js and
 * css/style.css); they keep their space, so nothing moves when they go or come back.
 */
(function (root) {
  'use strict';
  var last = Date.now(), watchers = [], CHECK_MS = 15000;

  function check() {
    var idle = Date.now() - last;
    for (var i = 0; i < watchers.length; i++) {
      var w = watchers[i];
      if (!w.fired && idle >= w.ms) { w.fired = true; try { w.onIdle(); } catch (e) { /* keep the others going */ } }
    }
  }
  var nextFns = [];
  function active(e) {
    last = Date.now();
    if (!e || e.type !== 'pointermove') {
      var fns = nextFns; nextFns = [];
      for (var k = 0; k < fns.length; k++) try { fns[k](); } catch (err) { /* keep the others going */ }
    }
    for (var i = 0; i < watchers.length; i++) {
      var w = watchers[i];
      if (w.fired) { w.fired = false; if (w.onActive) try { w.onActive(); } catch (e) { /* keep the others going */ } }
    }
  }

  // capture phase: seen before any button handles the tap
  document.addEventListener('pointerdown', active, true);
  document.addEventListener('keydown', active, true);
  document.addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse') active(e); }, true);
  setInterval(check, CHECK_MS);

  root.AthanIdle = {
    after: function (ms, onIdle, onActive) { watchers.push({ ms: ms, onIdle: onIdle, onActive: onActive, fired: false }); },
    idleFor: function () { return Date.now() - last; },
    nextActivity: function (fn) { nextFns.push(fn); }
  };
})(typeof window !== 'undefined' ? window : this);
