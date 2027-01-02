// Opt-in TV preview. The standard live view retains separate information bars.
(function () {
  'use strict';
  var mode = new URLSearchParams(location.search).get('overlay');
  var demo = mode === '1', cinema = demo || mode === 'live';
  var box = document.createElement('section');
  box.id = 'makkah';
  if (cinema) box.className = 'cinema';
  if (mode === 'glass' || mode === 'wood') box.className = mode;
  box.innerHTML =
    '<header><div><strong id="mkClock"></strong><span id="mkDate"></span></div>' +
    '<div class="mkNext"><span id="mkKind"></span><strong id="mkEvent"></strong></div></header>' +
    '<div id="mkVideo"></div>' +
    '<footer><a id="mkSource" href="https://aloula.sba.sa/en/live/quran" target="_blank" rel="noopener">Makkah · Aloula ↗</a>' +
    '<strong id="mkLeft"></strong><div class="mkTools"><button id="mkSound">Sound on</button><button id="mkFull">Full screen</button><button id="mkExit">Exit</button></div>' +
    '<div class="mkTrack"><div id="mkBar"></div></div></footer>';
  document.body.appendChild(box);
  var id = function (key) { return document.getElementById(key); };
  var player, restore = false, interrupted = false;
  id('mkFull').onclick = function () { id('btnFullscreen').click(); };
  id('mkExit').onclick = function () {
    var w = window.parent.ATHAN_SHELL ? window.parent : window;
    var url = new URL(w.location.href);
    url.searchParams.delete('makkah');
    url.searchParams.delete('overlay');
    w.location.replace(url.href);
  };
  var sound = id('mkSound');
  sound.disabled = true;
  sound.onclick = function () {
    if (!player || interrupted) return;
    if (player.isMuted()) { player.unMute(); player.playVideo(); sound.textContent = 'Mute'; }
    else { player.mute(); sound.textContent = 'Sound on'; }
  };
  function checkAudio() {
    var pause = (!cinema && !id('btnAudio').hidden) || !id('cue').hidden || !id('forbid').hidden || !id('btnStopNow').hidden;
    box.classList.toggle('interrupted', pause);
    if (!player || interrupted === pause) return;
    interrupted = pause;
    if (pause) {
      restore = !player.isMuted();
      player.mute();
    } else if (restore) player.unMute();
  }
  var observer = new MutationObserver(checkAudio);
  ['cue','forbid','btnStopNow','btnAudio'].forEach(function (key) {
    observer.observe(id(key), {attributes:true,attributeFilter:['hidden']});
  });
  window.onYouTubeIframeAPIReady = function () {
    new YT.Player('mkVideo', {
      videoId: 'IsJTAdC3-Jw',
      playerVars: { controls:0, playsinline:1, fs:0, origin:location.origin },
      events: {
        onReady:function (e) { player = e.target; sound.disabled = false; player.mute(); checkAudio(); player.playVideo(); },
        onStateChange:function (e) { if (e.data === YT.PlayerState.ENDED) unavailable(); },
        onError:unavailable
      }
    });
  };
  function unavailable() {
    player = null; sound.disabled = true;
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
  if (demo) {
    var film = document.createElement('video');
    film.id = 'mkVideo';
    film.autoplay = film.muted = film.loop = film.playsInline = true;
    film.src = 'assets/makkah-demo.mp4';
    film.onerror = unavailable;
    id('mkVideo').replaceWith(film);
    sound.remove();
    id('mkSource').outerHTML = '<div class="mkCredit"><b>Recorded preview</b><span><a target="_blank" rel="noopener" href="https://commons.wikimedia.org/wiki/File:Makkah_Al-Mukarramah_-Kaaba-_Ramadan_2016.webm">World of Travel · excerpt</a> · <a target="_blank" rel="noopener" href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a></span></div>';
  } else {
    if (cinema) box.classList.add('broadcast');
    if (cinema) id('mkSource').textContent = 'Aloula ↗';
    document.head.appendChild(api);
  }
  if (cinema) {
    var timer;
    function reveal() {
      box.classList.remove('quiet');
      clearTimeout(timer);
      timer = setTimeout(function () { box.classList.add('quiet'); }, 4000);
    }
    ['pointermove','pointerdown','keydown','focusin'].forEach(function (event) {
      document.addEventListener(event, reveal);
    });
    reveal();
  }
  window.updateMakkah = function (clock, date, kind, event, left, percent) {
    id('mkClock').textContent = clock;
    id('mkDate').textContent = date;
    id('mkKind').textContent = kind;
    id('mkEvent').textContent = event;
    id('mkLeft').textContent = left;
    id('mkBar').style.width = percent;
  };
})();
