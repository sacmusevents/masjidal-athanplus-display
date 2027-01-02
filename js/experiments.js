/* Test site only. Each entry describes a view and the URL parameters it owns.
   Layout and palette options come directly from Settings. */
window.initExperiments = function (host, apply) {
  'use strict';
  var id = function (key) { return document.getElementById(key); };
  var dialog = id('lab'), history = host.history, active = '', dispose, previousMode;
  var previews = [
    ['', 'Standard', 'Live · Clock and countdown bars'],
    ['glass', 'Frosted glass', 'Live · Soft edges around the video'],
    ['live', 'Live overlay', 'Live · Text over the broadcast']
  ];
  var fadeKey = 'athan.tvSoftFade', fade = id('fadeToggle');
  try { fade.checked = localStorage.getItem(fadeKey) === '1'; } catch (e) {}
  fade.onchange = function () {
    try { localStorage.setItem(fadeKey, fade.checked ? '1' : '0'); } catch (e) {}
    id('makkah').classList.toggle('fade', fade.checked);
    dialog.close();
  };
  function options(key) {
    return Array.from(id(key + 'Pick').options, function (o) { return [o.value, o.text]; });
  }
  var groups = [
    { key:'overlay', title:'Makkah', items:previews, hint:'Prayer times follow your local masjid.' },
    { key:'layout', title:'Layouts', items:options('layout'), hint:'Preview a layout with your current colors.' },
    { key:'palette', title:'Themes', items:options('palette'), hint:'Preview colors without changing saved settings.' }
  ];
  function button(label, parent, click) {
    var b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.onclick = click;
    parent.appendChild(b); return b;
  }
  function depth() { return (history.state && history.state.labDepth) || 0; }
  function render() {
    var url = new URL(host.location.href), q = url.searchParams;
    // A previous release had a separate Soft fade view.
    if (q.get('overlay') === 'fade') {
      q.set('overlay','live');
      fade.checked = true;
      history.replaceState(history.state, '', url.href);
    }
    if (q.has('overlay') && !previews.some(function (item) { return item[0] === q.get('overlay'); })) {
      q.delete('overlay');
      history.replaceState(history.state, '', url.href);
    }
    if (host !== window) window.history.replaceState(null, '', location.pathname + url.search + url.hash);
    var mode = q.get('makkah') === '1' ? q.get('overlay') || '' : null;
    if (dialog.open) dialog.close();
    if (dispose && mode !== previousMode) {
      if (mode !== null) dispose.changeFrame(mode);
      else { dispose(); dispose = null; }
    }
    if (mode !== null && !dispose) dispose = window.mountMakkah(mode, openLab, back);
    if (mode !== null) id('makkah').classList.toggle('fade', mode === 'live' && fade.checked);
    previousMode = mode;
    id('labBack').hidden = !depth();
    apply(q);
    window.scrollTo(0, 0);
  }
  function change(key, value) {
    var url = new URL(host.location.href), q = url.searchParams;
    if (key !== 'palette') {
      q.delete('makkah'); q.delete('overlay');
    }
    if (key === 'overlay') q.set('makkah','1');
    if (key && value) q.set(key, value);
    if (url.href !== host.location.href) {
      if (!key) history.replaceState(null, '', url.href);
      else {
        var panel = !id('settings').hidden ? 'btnSettings' : !id('monthly').hidden ? 'btnMonthly' : '';
        history.replaceState({labDepth:depth(), labPanel:panel}, '', host.location.href);
        history.pushState({labDepth:depth()+1}, '', url.href);
      }
    }
    render();
    (id('mkLabs') || id('btnLabs')).focus({preventScroll:true});
  }
  function back() { if (depth()) history.back(); else change('', ''); }
  var goingHome = false;
  function home() {
    dialog.close();
    if (depth()) { goingHome = true; history.go(-depth()); }
    else if (previousMode !== null) change('', '');
    else { render(); }
  }
  function show(group) {
    active = group.key;
    var list = id('labChoices');
    list.textContent = '';
    list.setAttribute('aria-labelledby','labTab-' + active);
    list.dataset.group = active;
    groups.forEach(function (g) {
      var tab = id('labTab-' + g.key);
      tab.setAttribute('aria-selected', String(g === group));
      tab.tabIndex = g === group ? 0 : -1;
    });
    id('fadeOption').hidden = active !== 'overlay' || previousMode !== 'live';
    id('labHint').textContent = active === 'overlay' ? 'Theme · ' + id('palettePick').selectedOptions[0].text :
      active === 'layout' ? 'Opens the prayer display.' : group.hint;
    group.items.forEach(function (item) {
      var selected = active === 'overlay' ? previousMode === item[0] :
        (previousMode === null || active === 'palette') && id(active + 'Pick').value === item[0];
      var b = button(item[1], list, function () {
        if (selected) dialog.close(); else change(group.key, item[0]);
      });
      b.dataset.value = item[0];
      if (item[2]) {
        var detail = document.createElement('small');
        detail.textContent = item[2]; b.appendChild(detail);
      }
      if (active === 'palette') b.classList.add('sample',item[0]);
      if (selected) b.setAttribute('aria-current','true');
    });
  }
  groups.forEach(function (g) {
    var tab = button(g.title, id('labTabs'), function () { show(g); });
    tab.id = 'labTab-' + g.key;
    tab.setAttribute('role','tab'); tab.setAttribute('aria-controls','labChoices');
  });
  function openLab() {
    var start = previousMode !== null ? 'overlay' : active || 'overlay';
    show(groups.filter(function (g) { return g.key === start; })[0]);
    document.documentElement.classList.add('lab-open');
    dialog.showModal();
    id('labTab-' + start).focus();
  }
  // Do not leave a modal over the countdown or local Adhan controls.
  var alerts = new MutationObserver(function () {
    if (dialog.open && ['cue','forbid','btnStopNow'].some(function (key) { return !id(key).hidden; })) dialog.close();
  });
  ['cue','forbid','btnStopNow'].forEach(function (key) {
    alerts.observe(id(key), {attributes:true,attributeFilter:['hidden']});
  });
  dialog.addEventListener('close', function () { document.documentElement.classList.remove('lab-open'); });
  id('btnLabs').onclick = function () { change('overlay', ''); };
  id('labBack').onclick = back;
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || dialog.open || e.defaultPrevented || document.querySelector('dialog[open]')) return;
    if (previousMode !== null && id('cue').hidden && id('forbid').hidden) back();
  });
  id('labClose').onclick = function () { dialog.close(); };
  id('labHome').onclick = home;
  dialog.addEventListener('keydown', function (e) {
    if (e.target === fade && e.key === 'Enter') {
      if (!document.documentElement.classList.contains('locked')) return; // global switch handler
      e.preventDefault(); fade.click(); return;
    }
    if (!/^Arrow/.test(e.key)) return;
    e.preventDefault();
    var t = e.target, list = id('labChoices'), items = Array.from(list.children);
    var tabs = Array.from(id('labTabs').children), col = getComputedStyle(list).gridTemplateColumns.split(' ').length;
    var i = items.indexOf(t), j = tabs.indexOf(t), next;
    var extra = !id('fadeOption').hidden ? fade : null;
    if (t === fade) next = e.key === 'ArrowDown' ? id('labHome') : items[items.length-1];
    else if (j >= 0 && /Left|Right/.test(e.key)) {
      next = tabs[(j + (e.key === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length]; next.click();
    } else if (i >= 0) {
      i += {ArrowLeft:-1,ArrowRight:1,ArrowUp:-col,ArrowDown:col}[e.key];
      next = i < 0 ? id('labTab-' + active) : items[i] || extra || id('labHome');
    } else if (j >= 0) next = e.key === 'ArrowUp' ? id('labClose') : items[0];
    else next = t === id('labHome') ? extra || items[items.length-1] : id('labTab-' + active);
    next.focus();
  });
  function pop() {
    if (goingHome) {
      goingHome = false;
      change('', '');
    } else {
      render();
      var panel = history.state && history.state.labPanel;
      if (previousMode === null && (panel === 'btnSettings' || panel === 'btnMonthly') &&
          document.documentElement.classList.contains('edit')) id(panel).click();
    }
  }
  host.addEventListener('popstate', pop);
  window.addEventListener('pagehide', function () { host.removeEventListener('popstate', pop); });
  if (host.location.search !== location.search || new URLSearchParams(location.search).get('makkah') === '1' || depth()) render();
  else previousMode = null;
};
