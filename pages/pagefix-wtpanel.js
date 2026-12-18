/* pagefix: wtpanel */
(function () {
  'use strict';
  if (window.__wtPanel) return;
  window.__wtPanel = true;

  var LS_RAIL = 'wtRailOff', LS_CAR = 'wtCarOff';
  var railOff = false, carOff = false, toastT = 0;
  try {
    railOff = localStorage.getItem(LS_RAIL) === '1';
    carOff = localStorage.getItem(LS_CAR) === '1';
  } catch (e) { /* private mode: state lives for this page only */ }

  function store(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function carEl() { return document.getElementById('saraCar'); }

  function toast(msg) {
    var t = document.getElementById('wtToast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }

  /* ---------- 1. the rail hider ---------- */
  function applyRail() {
    document.documentElement.classList.toggle('wtRailOff', !!railOff);
  }
  function setRail(off) {
    railOff = !!off;
    store(LS_RAIL, railOff ? '1' : '0');
    applyRail();
    renderTools();
  }
  function showRail() {
    setRail(false);
    var r = document.getElementById('saraRail');
    if (r) r.classList.add('open');
    try { localStorage.setItem('saraSideOpen', '1'); } catch (e) {}
  }

  /* ---------- 2. the carousel hider (kit's `h` forgets on reload) ---------- */
  function applyCar() {
    var c = carEl();
    if (c) c.classList.toggle('hideCar', !!carOff);
  }
  function setCar(off) {
    carOff = !!off;
    store(LS_CAR, carOff ? '1' : '0');
    applyCar();
    renderTools();
  }

  /* ---------- 3. the panel ---------- */
  var GO = [
    ['⌂', 'Home', 'start page', '/'],
    ['▦', 'Hub', 'every tool', '/hub'],
    ['☰', 'Guide', '16 chapters', '/guide'],
    ['✦', 'Bot AI', 'chat + memory', '/bot'],
    ['⚒', 'Tools', 'ports · logs · scan', '/tools'],
    ['▤', 'Console', '8 tabs + log', '/console'],
    ['◈', 'System', 'health · skills', '/system'],
    ['⚙', 'Ops', 'servers + restart', '/ops'],
    ['⌕', 'Files', 'search files', '/files'],
    ['✉', 'Mail', 'inbox · gateway', '/mail'],
    ['⌨', 'IDE', 'code studio', '/ide'],
    ['⛁', 'API DB', 'tables + chart', '/apidb'],
    ['ε', 'E: Storage', 'files on E:', '/estore'],
    ['>_ ', 'opencode', 'AI gateway', '/opencode']
  ];

  function fixes() {
    var out = [];
    var els = document.querySelectorAll('[id^="pagefix-"]');
    for (var i = 0; i < els.length; i++) {
      out.push(els[i].id.replace('pagefix-', ''));
    }
    if (document.getElementById('sara-kit-css')) out.push('sara-kit');
    if (document.getElementById('sara-side-css')) out.push('sara-side');
    return out;
  }

  function exportJson() {
    var data = {
      url: location.href,
      title: document.title,
      exportedAt: new Date().toISOString(),
      viewport: { w: window.innerWidth, h: window.innerHeight },
      fixes: fixes(),
      text: (document.body.innerText || '').slice(0, 200000)
    };
    try {
      var blob = new Blob([JSON.stringify(data, null, 2)],
                          { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = (location.pathname.replace(/^\//, '').replace(/\//g, '-') || 'page')
                   + '-' + Date.now() + '.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      toast('exported page JSON (' + data.fixes.length + ' fixes recorded)');
    } catch (e) {
      toast('export failed: ' + e.message);
    }
  }

  function copyLink() {
    var txt = location.href;
    function legacy() {
      var ta = document.createElement('textarea');
      ta.value = txt;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      ta.remove();
      toast(ok ? 'URL copied' : 'cannot copy in this browser');
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(
        function () { toast('URL copied'); }, legacy);
    } else { legacy(); }
  }

  function openSearch() {
    var gs = document.getElementById('globalSearch');
    if (!gs) { toast('this page has no search box'); return; }
    gs.classList.add('open');
    var i = gs.querySelector('input');
    if (i) { try { i.focus(); } catch (e) {} }
  }

  function toggleFs() {
    if (!document.fullscreenElement) {
      var d = document.documentElement;
      var req = d.requestFullscreen || d.webkitRequestFullscreen;
      if (req) { try { req.call(d); } catch (e) { toast('fullscreen failed'); } }
      else { toast('this browser has no fullscreen'); }
    } else if (document.exitFullscreen) {
      try { document.exitFullscreen(); } catch (e) {}
    }
  }

  function item(ic, tt, dd, fn) {
    return { ic: ic, tt: tt, dd: dd, fn: fn };
  }

  function renderTools() {
    var pane = $('#wtPanel .bd[data-pane="tools"]');
    if (!pane) return;
    var page = [
      item('↻', 'Reload', 'load this page again',
           function () { location.reload(); }),
      item('⧉', 'Copy link', 'copy this page URL', copyLink),
      item('⤓', 'Export JSON', 'title · url · page text', exportJson),
      item('⎙', 'Print', 'print / save PDF',
           function () { window.print(); }),
      item('⛶', 'Fullscreen', 'fullscreen toggle', toggleFs),
      item('⌕', 'Search all', 'Ctrl+K across the portal', openSearch)
    ];
    var screen = railOff
      ? [item('▸', 'Show SARA rail', 'back at the right edge', showRail)]
      : [item('◂', 'Hide SARA rail', 'remembered · grey tab / Alt+K',
              function () {
                setRail(true);
                toast('rail hidden -- bring it back with the grey tab on the '
                      + 'right edge, or Alt+K');
              })];
    screen.push(carOff
      ? item('◰', 'Show saracar', 'back in the bottom-left corner',
             function () { setCar(false); toast('saracar shown'); })
      : item('✕', 'Hide saracar', 'remembered · h key or reopen here',
             function () { setCar(true); toast('saracar hidden'); }));

    var html = '<h5>This page</h5><div class="grid">';
    page.forEach(function (it, i) {
      html += '<button class="it" type="button" data-a="p' + i + '">' +
        '<span class="ic">' + it.ic + '</span><span class="tx">' +
        '<span class="tt">' + it.tt + '</span>' +
        '<span class="dd">' + it.dd + '</span></span></button>';
    });
    html += '</div><h5>Screen</h5><div class="grid">';
    screen.forEach(function (it, i) {
      html += '<button class="it" type="button" data-a="s' + i + '">' +
        '<span class="ic">' + it.ic + '</span><span class="tx">' +
        '<span class="tt">' + it.tt + '</span>' +
        '<span class="dd">' + it.dd + '</span></span></button>';
    });
    html += '</div><h5>Go to</h5><div class="grid">';
    GO.forEach(function (g, i) {
      html += '<a class="it" href="' + g[3] + '" data-a="g' + i + '">' +
        '<span class="ic">' + g[0] + '</span><span class="tx">' +
        '<span class="tt">' + g[1] + '</span>' +
        '<span class="dd">' + g[2] + '</span></span></a>';
    });
    html += '</div>';
    pane.innerHTML = html;

    pane.onclick = function (e) {
      var el = e.target.closest('.it');
      if (!el || !pane.contains(el)) return;
      var key = el.getAttribute('data-a') || '';
      if (key.charAt(0) === 'g') {
        /* Go-to links are real anchors: navigate explicitly (a bare
           preventDefault+return left all 14 dead -- fixed 2026-10-11). */
        var g = GO[parseInt(key.slice(1), 10)];
        if (g && g[3]) { location.href = g[3]; return; }
        e.preventDefault(); return;
      }
      var list = key.charAt(0) === 'p' ? page : screen;
      var it = list[parseInt(key.slice(1), 10)];
      if (it && it.fn) it.fn();
    };
  }

  var HELP = '' +
    '<h5>How to open this panel</h5>' +
    '<ol>' +
    '<li>The <code>&#9776; Tools</code> button at the end of the ' +
    '<b>saracar</b> bar (bottom-left corner)</li>' +
    '<li>Press <kbd>Alt</kbd>+<kbd>T</kbd> on any page</li>' +
    '<li>Open the <b>SARA</b> rail on the right ' +
    '(<kbd>Alt</kbd>+<kbd>K</kbd>) and click <i>New tools panel</i></li>' +
    '</ol>' +
    '<h5>What each button actually does</h5>' +
    '<table>' +
    '<tr><td>Reload</td><td>Loads this page again (re-reads everything from ' +
    'the database / API for the whole page)</td></tr>' +
    '<tr><td>Copy link</td><td>Copies the current page URL to the clipboard</td></tr>' +
    '<tr><td>Export JSON</td><td>Downloads a JSON with url, title, time, the ' +
    'list of fixes in effect and the page text (attach it to a bug report)</td></tr>' +
    '<tr><td>Print / Fullscreen</td><td>print (save PDF) and fullscreen toggle</td></tr>' +
    '<tr><td>Search all</td><td>Opens the portal search box ' +
    '(same as <kbd>Ctrl</kbd>+<kbd>K</kbd>)</td></tr>' +
    '<tr><td>Hide SARA rail</td><td>Hides the tool rail on the right — ' +
    'remembered on this machine; bring it back with the grey tab on the right ' +
    'edge or <kbd>Alt</kbd>+<kbd>K</kbd></td></tr>' +
    '<tr><td>Hide saracar</td><td>Hides the announcement carousel in the ' +
    'bottom-left corner — remembered here (the portal&#39;s own <kbd>h</kbd> ' +
    'button hides it but forgets on every new page)</td></tr>' +
    '<tr><td>Go to</td><td>Links to every main portal page</td></tr>' +
    '</table>' +
    '<h5>Keyboard</h5>' +
    '<table>' +
    '<tr><td><kbd>Alt</kbd>+<kbd>K</kbd></td><td>show / hide the SARA rail ' +
    '(restores it if it was hidden)</td></tr>' +
    '<tr><td><kbd>Alt</kbd>+<kbd>T</kbd></td><td>show / hide this tools panel</td></tr>' +
    '<tr><td><kbd>h</kbd></td><td>show / hide saracar (remembered here)</td></tr>' +
    '<tr><td><kbd>Ctrl</kbd>+<kbd>K</kbd></td><td>search everything</td></tr>' +
    '<tr><td><kbd>Esc</kbd></td><td>close this panel</td></tr>' +
    '</table>' +
    '<h5>Why some portal buttons do nothing</h5>' +
    '<p>The original SARA rail calls buttons owned by ' +
    '<code>sara-kit.js</code> such as <code>saraTbReload</code>, which only ' +
    'exist once that script has built them — this panel <b>does not depend</b> ' +
    'on any of that: every button here works on its own.</p>' +
    '<h5>Which URLs get the fixes</h5>' +
    '<table>' +
    '<tr><td><code>http://localhost:8081/...</code><br>' +
    '<code>http://192.168.108.128.nip.io:8081/...</code></td>' +
    '<td>through the proxy → the same set of fixes everywhere ' +
    '(ytfix, faders, photalfix, carfix, wtpanel)</td></tr>' +
    '<tr><td><code>http://localhost/</code> (port 80)</td>' +
    '<td>the same proxy once the port 80 service is installed — one copy of ' +
    'the code, nothing to keep in sync by hand</td></tr>' +
    '<tr><td><code>http://192.168.1.23/</code> (the Windows host itself)</td>' +
    '<td><b>no fixes at all</b> — those files cannot be written from here. If ' +
    'two URLs disagree, compare against the standard IP table at ' +
    '<code>/ipmap</code> (or <code>~/whatisthis-knowledge/work.md</code>)</td></tr>' +
    '</table>';

  function build() {
    if (document.getElementById('wtPanel')) return;

    var p = document.createElement('div');
    p.id = 'wtPanel';
    p.setAttribute('role', 'dialog');
    p.setAttribute('aria-label', 'tools panel');
    p.innerHTML =
      '<div class="ph"><b>Tools</b>' +
      '<button class="tg on" type="button" data-tab="tools">Tools</button>' +
      '<button class="tg" type="button" data-tab="help">How to use</button>' +
      '<button class="x" type="button" aria-label="close">&#10005; Close</button></div>' +
      '<div class="bd" data-pane="tools"></div>' +
      '<div class="bd" data-pane="help" hidden></div>';
    document.body.appendChild(p);

    var toastEl = document.createElement('div');
    toastEl.id = 'wtToast';
    toastEl.setAttribute('role', 'status');
    document.body.appendChild(toastEl);

    var peek = document.createElement('div');
    peek.id = 'wtPeek';
    peek.title = 'Bring the SARA rail back (Alt+K)';
    peek.addEventListener('click', function () {
      showRail();
      toast('SARA rail shown');
    });
    document.body.appendChild(peek);

    p.addEventListener('click', function (e) {
      var tab = e.target.closest('.tg');
      if (tab) {
        var name = tab.getAttribute('data-tab');
        var tabs = p.querySelectorAll('.tg');
        for (var i = 0; i < tabs.length; i++) {
          tabs[i].classList.toggle('on', tabs[i] === tab);
        }
        var panes = p.querySelectorAll('.bd');
        for (var j = 0; j < panes.length; j++) {
          var show = panes[j].getAttribute('data-pane') === name;
          panes[j].hidden = !show;
          if (show && name === 'help' && !panes[j].innerHTML) {
            panes[j].innerHTML = HELP;
          }
        }
        return;
      }
      if (e.target.closest('.x')) { close(); }
    });

    $('#wtPanel .bd[data-pane="help"]').innerHTML = HELP;
    renderTools();
    applyRail();
    applyCar();
  }

  function open() { build(); var p = document.getElementById('wtPanel'); if (p) p.classList.add('open'); }
  function close() { var p = document.getElementById('wtPanel'); if (p) p.classList.remove('open'); }
  function toggle() {
    var p = document.getElementById('wtPanel');
    if (!p || !p.classList.contains('open')) open(); else close();
  }

  /* ---------- wiring to elements the portal builds at runtime ---------- */
  function wireRail() {
    var ph = $('#saraRail .ph');
    if (ph && !document.getElementById('wtRailHide')) {
      var b = document.createElement('button');
      b.id = 'wtRailHide';
      b.type = 'button';
      b.className = 'tg';
      b.textContent = 'Hide rail';
      b.title = 'Hide the SARA rail (remembered)';
      b.style.marginLeft = 'auto';
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        setRail(true);
        toast('rail hidden -- bring it back with the grey tab on the right '
              + 'edge, or Alt+K');
      });
      ph.appendChild(b);
      var sp = ph.querySelector('span');
      if (sp) sp.style.marginLeft = '8px';
    }
    var host = $('#saraRail .panel');
    if (host && !document.getElementById('wtRailRow')) {
      var g = document.createElement('div');
      g.className = 'grp';
      g.innerHTML = '<h4>New panel</h4>';
      var row = document.createElement('button');
      row.type = 'button';
      row.className = 'row';
      row.id = 'wtRailRow';
      row.innerHTML = '<span class="ic">&#9776;</span><span class="tx">' +
        '<span class="tt">New tools panel</span>' +
        '<span class="dd">buttons that work + how to use</span></span>';
      row.addEventListener('click', function (e) {
        e.stopPropagation();
        open();
      });
      g.appendChild(row);
      host.appendChild(g);
    }
    return !!(ph && host);
  }

  function wireCar() {
    var c = carEl();
    if (!c) return false;
    if (!document.getElementById('wtOpenCar')) {
      var b = document.createElement('button');
      b.id = 'wtOpenCar';
      b.type = 'button';
      b.title = 'New tools panel (Alt+T)';
      b.textContent = '☰ Tools';
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        toggle();
      });
      c.appendChild(b);
    }
    applyCar();
    return true;
  }

  var tries = 0;
  var iv = setInterval(function () {
    var railDone = wireRail();
    var carDone = wireCar();
    if ((railDone && carDone) || ++tries > 120) clearInterval(iv);   /* 30s */
  }, 250);
  wireRail();
  wireCar();

  /* ---------- keys ---------- */
  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' ||
              (t.isContentEditable))) return;

    if (e.key === 'Escape') {
      var p = document.getElementById('wtPanel');
      if (p && p.classList.contains('open')) { e.preventDefault(); close(); }
      return;
    }
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    var k = (e.key || '').toLowerCase();
    if (k === 't') { e.preventDefault(); toggle(); return; }
    if (k === 'k' && railOff) {
      /* sara-side.js (registered first) already toggled a rail we hid:
         unhide it and make sure it ends up open. */
      e.preventDefault();
      showRail();
    }
  });

  /* kit's `h` handler runs first when it is on the document, last when it is
     on the window -- so read the class after the event has fully dispatched. */
  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' ||
              t.isContentEditable)) return;
    if ((e.key === 'h' || e.key === 'H') && !e.altKey && !e.ctrlKey && !e.metaKey) {
      setTimeout(function () {
        var c = carEl();
        if (!c) return;
        carOff = c.classList.contains('hideCar');
        store(LS_CAR, carOff ? '1' : '0');
        renderTools();
      }, 0);
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { build(); });
  } else {
    build();
  }
})();

// time: real 2026-10-26T15:11:22.430Z  |  warped 2026-10-26T15:13:12.539Z (+00:01:50.110)  |  5.0x  |  saved 110.110s  |  real 00:00:55.054  |  modelled 00:02:45.164  |  timesession: saved by the session that wrote it
