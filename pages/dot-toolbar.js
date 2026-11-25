/* dot-toolbar.js - the floating toolbar any page can wear.
 *
 * Written 2026-10-14 by photal/dot as the "build it for real, immediately"
 * half of the toolbar bot: one file, no build, no framework. Drop
 * <script src="/pages/dot-toolbar.js"></script> into any page and a compact
 * dark toolbar appears bottom-right: live health chip (measured, never a
 * badge someone set), and the doors worth opening. Served by the portal's
 * PAGE_ASSET middleware at /pages/dot-toolbar.js -- no route change needed.
 */
(function () {
  if (window.__dotToolbar) return;
  window.__dotToolbar = true;

  var DOORS = [
    ['hub', '/whatisthis'], ['mini', '/whatisthismini'],
    ['truth', '/truth'], ['work', '/work'], ['wlog', '/wlog'],
    ['airflow', '/airflow'], ['terminal', 'http://192.168.108.128:8080/terminal']
  ];

  var css = document.createElement('style');
  css.textContent =
    '#dotBar{position:fixed;right:14px;bottom:14px;z-index:9000;' +
    'display:flex;gap:6px;align-items:center;flex-wrap:wrap;max-width:92vw;' +
    'background:#0d1117ee;border:1px solid #21262d;border-radius:10px;' +
    'padding:7px 10px;font:12px/1.4 ui-monospace,Menlo,Consolas,monospace;' +
    'color:#dfe4ea;backdrop-filter:blur(4px)}' +
    '#dotBar a{color:#dfe4ea;text-decoration:none;border:1px solid #21262d;' +
    'border-radius:6px;padding:3px 9px}' +
    '#dotBar a:hover{border-color:#58a6ff;color:#58a6ff}' +
    '#dotBar .chip{border:1px solid #21262d;border-radius:999px;padding:3px 10px;' +
    'color:#8b949e}' +
    '#dotBar .chip b{font-weight:600}' +
    '#dotBar .chip.ok b{color:#3fb950}#dotBar .chip.bad b{color:#f85149}' +
    '#dotBar .brand{color:#8b949e;letter-spacing:.5px;margin-right:2px}';
  document.head.appendChild(css);

  var bar = document.createElement('div');
  bar.id = 'dotBar';
  bar.innerHTML = '<span class="brand">dot</span>' +
    '<span class="chip" id="dotChip"><b>&hellip;</b> health</span>' +
    DOORS.map(function (d) {
      return '<a href="' + d[1] + '">' + d[0] + '</a>';
    }).join('');
  document.body.appendChild(bar);

  /* the chip measures: one real GET, an 8s leash, green only on a real 200 */
  var chip = document.getElementById('dotChip');
  var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 8000);
  fetch('/tools/health', ctrl ? { signal: ctrl.signal } : {})
    .then(function (r) {
      clearTimeout(timer);
      chip.className = 'chip ' + (r.status === 200 ? 'ok' : 'bad');
      chip.innerHTML = '<b>' + r.status + '</b> portal';
    })
    .catch(function () {
      clearTimeout(timer);
      chip.className = 'chip bad';
      chip.innerHTML = '<b>down</b> portal';
    });
})();

// time: real 2026-10-26T15:11:22.388Z  |  warped 2026-10-26T15:13:12.412Z (+00:01:50.025)  |  5.0x  |  saved 110.025s  |  real 00:00:55.012  |  modelled 00:02:45.037  |  timesession: saved by the session that wrote it
