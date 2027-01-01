// Opt-in TV preview. Keep all local information outside the hosted player.
(function () {
  'use strict';
  var box = document.createElement('section');
  box.id = 'makkah';
  box.innerHTML =
    '<header><div><strong id="mkClock"></strong><span id="mkDate"></span></div>' +
    '<div class="mkNext"><span id="mkKind"></span><strong id="mkEvent"></strong></div></header>' +
    '<div id="mkVideo"></div>' +
    '<footer><a href="https://aloula.sba.sa/en/live/quran" target="_blank" rel="noopener">Makkah · Aloula ↗</a>' +
    '<strong id="mkLeft"></strong><div><button id="mkFull">Full screen</button><button id="mkExit">Exit</button></div>' +
    '<div class="mkTrack"><div id="mkBar"></div></div></footer>';
  document.body.appendChild(box);
  var id = function (key) { return document.getElementById(key); };
  var player, restore = false, interrupted = false;
  id('mkFull').onclick = function () { id('btnFullscreen').click(); };
  id('mkExit').onclick = function () {
    var w = window.parent.ATHAN_SHELL ? window.parent : window;
    var url = new URL(w.location.href);
    url.searchParams.delete('makkah');
    w.location.replace(url.href);
  };
  function checkAudio() {
    var pause = !id('cue').hidden || !id('forbid').hidden || !id('btnStopNow').hidden;
    box.classList.toggle('interrupted', pause);
    if (!player || interrupted === pause) return;
    interrupted = pause;
    if (pause) {
      restore = !player.isMuted();
      player.mute();
    } else if (restore) player.unMute();
  }
  var observer = new MutationObserver(checkAudio);
  ['cue','forbid','btnStopNow'].forEach(function (key) {
    observer.observe(id(key), {attributes:true,attributeFilter:['hidden']});
  });
  window.onYouTubeIframeAPIReady = function () {
    new YT.Player('mkVideo', {
      videoId: 'IsJTAdC3-Jw',
      playerVars: { playsinline:1, fs:0, origin:location.origin },
      events: {
        onReady:function (e) { player = e.target; player.mute(); checkAudio(); player.playVideo(); },
        onStateChange:function (e) { if (e.data === YT.PlayerState.ENDED) unavailable(); },
        onError:unavailable
      }
    });
  };
  function unavailable() {
    player = null;
    id('mkVideo').replaceWith(fallback());
  }
  function fallback() {
    var a = document.createElement('a');
    a.id = 'mkVideo'; a.href = 'https://aloula.sba.sa/en/live/quran';
    a.textContent = 'Stream unavailable · Watch on Aloula ↗'; a.target = '_blank'; a.rel = 'noopener';
    return a;
  }
  var api = document.createElement('script');
  api.src = 'https://www.youtube.com/iframe_api';
  api.onerror = unavailable;
  document.head.appendChild(api);
  window.updateMakkah = function (clock, date, kind, event, left, percent) {
    id('mkClock').textContent = clock;
    id('mkDate').textContent = date;
    id('mkKind').textContent = kind;
    id('mkEvent').textContent = event;
    id('mkLeft').textContent = left;
    id('mkBar').style.width = percent;
  };
})();
