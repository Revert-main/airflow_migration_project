/* ============================================================
   SARA theme switcher (2026-11-11)

   One button, five palettes, and the choice follows you across every
   page of the stack -- the portal pages, the report set under
   /pages/whatiswhat, and the mint front door.

   Why a script and not a link
   --------------------------
   A stylesheet alone can only set variables for one palette at a
   time; choosing between them needs a click, and the click has to
   remember. So this script:
     - reads the stored name before the page paints (the block in the
       head runs first, so there is no flash of the wrong theme),
     - puts the name on <html data-sara-theme="...">,
     - builds the button and its palette panel,
     - and keeps the light/dark attribute in step for the report pages
       that have their own toggle.

   The choice is stored per origin, which is the only thing a browser
   can do. The portal and the mint front door are different origins,
   so each keeps its own name; the mint box mirrors the portal's name
   across when it can, so a visitor sees the same theme on both.
   ============================================================ */
(function () {
  'use strict';

  var KEY = 'saraTheme';
  var THEMES = [
    { id: 'aurora',   en: 'Aurora',   th: 'ออโรรา',   sw: ['#07090f', '#3ec9e2', '#7c8cff'] },
    { id: 'ember',    en: 'Ember',    th: 'อัมเบอร์',  sw: ['#120b07', '#f0a45c', '#e2705f'] },
    { id: 'paper',    en: 'Paper',    th: 'กระดาษ',   sw: ['#f4f1ea', '#b4531f', '#0f6f63'], light: true },
    { id: 'midnight', en: 'Midnight', th: 'เที่ยงคืน', sw: ['#06030f', '#ff2d95', '#00e5ff'] },
    { id: 'lagoon',   en: 'Lagoon',   th: 'ลาโกน',    sw: ['#40dac5', '#cdb289', '#ff7484'], light: true }
  ];
  var DEFAULT = 'aurora';

  function known(id) {
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === id) return true;
    return false;
  }
  function themeOf(id) {
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === id) return THEMES[i];
    return THEMES[0];
  }
  function stored() {
    try {
      var v = localStorage.getItem(KEY);
      return known(v) ? v : DEFAULT;
    } catch (e) { return DEFAULT; }
  }
  function store(id) {
    try { localStorage.setItem(KEY, id); } catch (e) {}
  }

  /* Apply the theme to the document. The light attribute matters: the
     report pages under /pages/whatiswhat have their own light mode
     keyed on [data-theme="light"], and without setting it the light
     palette would be half applied there. */
  function apply(id, persist) {
    var t = themeOf(id);
    var root = document.documentElement;
    root.setAttribute('data-sara-theme', t.id);
    if (t.light) root.setAttribute('data-theme', 'light');
    else if (root.getAttribute('data-theme') === 'light') root.removeAttribute('data-theme');
    if (persist) store(t.id);
    try {
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', t.sw[0]);
    } catch (e) {}
    return t;
  }

  /* Set as early as possible: this file is injected in the head, so the
     first line runs before the body is painted. */
  var current = stored();
  apply(current, false);

  function build() {
    if (document.getElementById('saraThemeBtn')) return;

    var lang = (function () {
      try { return (localStorage.getItem('saraLang') || '').toLowerCase(); } catch (e) { return ''; }
    })();
    var thai = lang === 'th';

    var btn = document.createElement('button');
    btn.id = 'saraThemeBtn';
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Theme / ธีม');
    btn.setAttribute('aria-haspopup', 'true');
    btn.setAttribute('aria-expanded', 'false');
    btn.title = 'Theme / ธีม';
    btn.innerHTML = '<span class="saraThemeDot" aria-hidden="true"></span>'
                  + '<span class="saraThemeLabel">' + (thai ? 'ธีม' : 'Theme') + '</span>';

    var panel = document.createElement('div');
    panel.id = 'saraThemePanel';
    panel.setAttribute('role', 'menu');
    panel.hidden = true;

    THEMES.forEach(function (t) {
      var item = document.createElement('button');
      item.type = 'button';
      item.className = 'saraThemeItem';
      item.setAttribute('role', 'menuitemradio');
      item.setAttribute('data-theme-id', t.id);
      item.setAttribute('aria-checked', t.id === current ? 'true' : 'false');
      var sw = t.sw.map(function (c) {
        return '<i style="background:' + c + '"></i>';
      }).join('');
      item.innerHTML = '<span class="saraThemeSw">' + sw + '</span>'
                      + '<span class="saraThemeName">' + (thai ? t.th : t.en) + '</span>'
                      + '<span class="saraThemeNameAlt">' + (thai ? t.en : t.th) + '</span>';
      item.addEventListener('click', function () {
        current = apply(t.id, true).id;
        paint();
        close();
      });
      panel.appendChild(item);
    });

    function paint() {
      var cur = themeOf(current);
      var dot = btn.querySelector('.saraThemeDot');
      if (dot) dot.style.background = 'linear-gradient(135deg,' + cur.sw[0] + ' 0 40%,' + cur.sw[1] + ' 40% 70%,' + cur.sw[2] + ' 70% 100%)';
      Array.prototype.forEach.call(panel.querySelectorAll('.saraThemeItem'), function (it) {
        var on = it.getAttribute('data-theme-id') === current;
        it.setAttribute('aria-checked', on ? 'true' : 'false');
        it.classList.toggle('is-on', on);
      });
    }

    function open() {
      panel.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      document.addEventListener('click', onDoc, true);
      document.addEventListener('keydown', onKey, true);
    }
    function close() {
      panel.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
      document.removeEventListener('click', onDoc, true);
      document.removeEventListener('keydown', onKey, true);
    }
    function onDoc(e) {
      if (!panel.contains(e.target) && !btn.contains(e.target)) close();
    }
    function onKey(e) {
      if (e.key === 'Escape') { close(); btn.focus(); }
    }

    btn.addEventListener('click', function () {
      if (panel.hidden) open(); else close();
    });

    document.body.appendChild(panel);
    document.body.appendChild(btn);
    place();
    paint();
  }

  /* Put the button where nothing else is.
     The stack already has floating chrome: the portal keeps its language and
     clock cluster in the bottom-left corner, the report pages keep a fixed
     sidebar on the left, and the tool rail sits on the right edge. Rather
     than guess a corner that is free on one page and covered on the next,
     the button measures the page and steps out of the way:
       - a wide fixed panel on the left is a sidebar: sit to its right;
       - a small fixed cluster in the bottom-left is the portal's own
         clock/language widget: sit above it.
     The result is a CSS variable the stylesheet reads. */
  function place() {
    var root = document.documentElement;
    var vw = window.innerWidth || 0;
    var vh = window.innerHeight || 0;
    var left = 16;
    var bottom = 16;
    var nodes = document.body ? document.body.querySelectorAll('*') : [];
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.id === 'saraThemeBtn' || el.id === 'saraThemePanel') continue;
      var st;
      try { st = window.getComputedStyle(el); } catch (e) { continue; }
      if (!st || st.position !== 'fixed' || st.display === 'none' || st.visibility === 'hidden') continue;
      var r;
      try { r = el.getBoundingClientRect(); } catch (e) { continue; }
      if (!r.width || !r.height) continue;
      if (r.left <= 24 && r.right < vw * 0.5) {
        if (r.width >= 190 && r.height >= vh * 0.4) {
          /* a fixed rail on the left (the report pages' sidebar) */
          if (r.right + 16 > left) left = r.right + 16;
        } else if (r.bottom >= vh - 40 && r.width < 340) {
          /* a small cluster sitting in the bottom-left corner
             (the portal's language and clock widget) */
          var off = vh - r.top + 14;
          if (off > bottom) bottom = off;
        }
      }
    }
    root.style.setProperty('--saraThemeLeft', left + 'px');
    root.style.setProperty('--saraThemeBottom', bottom + 'px');
  }

  /* The body may not exist yet when this file is injected in the head. */
  if (document.body) build();
  else document.addEventListener('DOMContentLoaded', build);

  /* Another page (or another tab) may change the theme; follow it. */
  window.addEventListener('resize', function () { if (document.getElementById('saraThemeBtn')) place(); });

  window.addEventListener('storage', function (e) {
    if (!e || e.key !== KEY) return;
    var id = stored();
    if (id !== current) { current = apply(id, false).id; build(); }
  });

  window.saraTheme = {
    get: function () { return current; },
    set: function (id) { current = apply(id, true).id; build(); return current; },
    themes: THEMES.map(function (t) { return { id: t.id, en: t.en, th: t.th }; })
  };
})();
