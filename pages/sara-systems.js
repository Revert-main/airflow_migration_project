/* ---------------------------------------------------------------------------
   sara-systems.js - one system layer shared by /gs, /ps1 and /ms.

   Both sides of this machine are now linked through one same-origin door:

     POST /api/exec  {"system":"ps1","command":"..."}
                     {"system":"ms","action":"status"|"run","command":"..."}
                     {"system":"gs","action":"status"|"run","mode":...,"target":...}

   The front door reads the exec token on the server; the browser never sees
   it. This module also applies the REAL visit state defined in visit.html
   (sessionStorage.saraVisitOk, localStorage.saraVisitRemember, ?visit=1) and
   cross-links the UI, the deploy console and the Showcase.

   Released 2026-11-19. English source; Thai is rendered by /thai-text.js.
   --------------------------------------------------------------------------- */
(function () {
  'use strict';
  if (window.SaraSystems) return;

  var api = function (body, done) {
    var q = new URLSearchParams(location.search);
    var visit = q.get('visit');
    var payload = Object.assign({}, body);
    if (visit === '1') payload.visit = 1;
    return fetch('/api/exec', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (r) {
      return r.text().then(function (t) {
        var d = {};
        try { d = JSON.parse(t); } catch (e) { d = { ok: false, raw: t.slice(0, 400) }; }
        if (done) done(d, r.status);
        return d;
      });
    }).catch(function (e) {
      var d = { ok: false, error: String(e) };
      if (done) done(d, 0);
      return d;
    });
  };

  /* visit state, read the same way visit.html writes it */
  function visitState() {
    var ok = false, remember = false;
    try { ok = sessionStorage.getItem('saraVisitOk') === '1'; } catch (e) {}
    try { remember = localStorage.getItem('saraVisitRemember') === '1'; } catch (e) {}
    var token = '';
    ['saraWebToken', 'hubToken', 'gsToken', 'modeChatToken', 'dataSearchToken'].some(function (k) {
      try { token = token || localStorage.getItem(k) || ''; } catch (e) {}
      return !!token;
    });
    return { ok: ok, remember: remember, token: !!token,
             query: new URLSearchParams(location.search).get('visit') === '1' };
  }

  function applyVisit() {
    var v = visitState();
    document.documentElement.dataset.visitOk = v.ok ? '1' : '0';
    document.documentElement.dataset.visitQuery = v.query ? '1' : '0';
    return v;
  }

  /* Write side of file prep: POST /api/stage -> portal /api/workbench/page.
     The portal keeps the backup, extension allowlist and .py syntax gate; the
     browser sends plain content and never sees a token. */
  function stage(path, content, done) {
    return fetch('/api/stage', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: path, content: content })
    }).then(function (r) {
      return r.text().then(function (t) {
        var d = {};
        try { d = JSON.parse(t); } catch (e) { d = { ok: false, raw: t.slice(0, 400) }; }
        if (done) done(d, r.status);
        return d;
      });
    }).catch(function (e) {
      var d = { ok: false, error: String(e) };
      if (done) done(d, 0);
      return d;
    });
  }

  /* the four EUR-Lex DAGs and every other task that benefits from them */
  var CATALOG = [
    { id: 'eurlex_ai_act', kind: 'watch', helps: 'AI Act 32024R1689: in-force status, ELI, EN/FR/DE titles and baseline drift',
      output: 'PASS/WARN/FAIL + shared eu_intel ledger', used: 'legal review, AI-system compliance, /showcase', tool: 'eurlex_intel watch --label ai_act' },
    { id: 'eurlex_gdpr', kind: 'watch', helps: 'GDPR 32016R0679: entry/end dates, ELI, Thai title and baseline drift',
      output: 'PASS/WARN/FAIL + shared eu_intel ledger', used: 'data-protection review, DPIA, /showcase', tool: 'eurlex_intel watch --label gdpr' },
    { id: 'eurlex_search_ai', kind: 'scan', helps: 'New AI legal acts from 4 search terms, remembers every CELEX ever seen',
      output: 'new CELEX list + seen-set', used: 'legal watch, AI policy updates', tool: 'eurlex_intel scan --label search_ai' },
    { id: 'eurlex_search_data', kind: 'scan', helps: 'New data-protection/privacy acts from 6 search terms',
      output: 'new CELEX list + seen-set', used: 'privacy watch, GDPR amendments', tool: 'eurlex_intel scan --label search_data' },
    { id: 'eurlex_intel', kind: 'tool', helps: 'Shared watch/scan/brief layer for all four DAGs and this agent',
      output: 'eu_intel/ledger.json + baseline-*.json', used: 'agent CLI, DAGs, this UI', tool: 'eurlex_intel brief' }
  ];

  function esc(s) { return (s == null ? '' : String(s)).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  function catalogHtml() {
    return '<div class="sw-grid">' + CATALOG.map(function (d) {
      return '<div class="sw-card"><b>' + esc(d.id) + '</b>' +
        '<div class="sw-kind">' + esc(d.kind) + '</div>' +
        '<div>helps: ' + esc(d.helps) + '</div>' +
        '<div>output: ' + esc(d.output) + '</div>' +
        '<div>used: ' + esc(d.used) + '</div>' +
        '<code>' + esc(d.tool) + '</code></div>';
    }).join('') + '</div>';
  }

  function panelHtml() {
    return '<section id="sara-systems" class="sw">' +
      '<h3>systems - one exec API, both sides</h3>' +
      '<div class="sw-links">' +
        '<a href="/gs">deploy /gs</a><a href="/ps1">ps1</a>' +
        '<a href="/ms">mode chat</a><a href="/showcase">showcase</a>' +
        '<a href="/hub">hub</a><a href="/?visit=1">visit</a>' +
      '</div>' +
      '<div class="sw-row"><button data-sys="ps1">run ps1</button>' +
        '<button data-sys="ms">mode chat status</button>' +
        '<button data-sys="gs">gs status</button>' +
        '<button data-sys="brief">intel brief</button></div>' +
      '<textarea id="sw-command" placeholder="command (ps1) or message (ms)" rows="2"></textarea>' +
      '<pre id="sw-out">ready</pre>' +
      '<h4>DAG properties - what each task helps, what it returns, where it is used</h4>' +
      catalogHtml() +
      '<h4>prepare a file for update</h4>' +
      '<div class="sw-row"><input id="sw-path" placeholder="pages/my-page.html" size="34">' +
        '<button id="sw-prep">stage file</button></div>' +
      '<textarea id="sw-content" placeholder="new file content" rows="3"></textarea>' +
      '<pre id="sw-prep-out">not staged</pre>' +
      '</section>';
  }

  function styleOnce() {
    if (document.getElementById('sara-systems-css')) return;
    var el = document.createElement('style');
    el.id = 'sara-systems-css';
    el.textContent =
      '.sw{margin:18px 0;padding:14px;border:1px solid #1a2744;border-radius:10px;background:#0d1528}' +
      '.sw h3{margin:0 0 8px;font-size:15px}.sw h4{margin:14px 0 6px;font-size:12px;color:#7f92b8}' +
      '.sw-links{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px}' +
      '.sw-links a{color:#4d9fff;text-decoration:none;font-size:12px}' +
      '.sw-row{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0}' +
      '.sw button,.sw input,.sw textarea{font:inherit;font-size:12px;background:#0a1222;color:#d7e4ff;border:1px solid #1a2744;border-radius:6px;padding:6px 9px}' +
      '.sw textarea{display:block;width:100%;margin:6px 0;box-sizing:border-box;resize:vertical}' +
      '.sw pre{white-space:pre-wrap;word-break:break-all;font-size:11px;color:#5eead4;max-height:180px;overflow:auto}' +
      '.sw-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:8px}' +
      '.sw-card{border:1px solid #1a2744;border-radius:8px;padding:8px;font-size:11px;line-height:1.5}' +
      '.sw-card b{color:#d7e4ff}.sw-kind{color:#ffd166;font-size:10px;text-transform:uppercase}' +
      '.sw-card code{display:block;color:#7c5cff;margin-top:4px;font-size:10px;word-break:break-all}';
    document.head.appendChild(el);
  }

  function mount() {
    var host = document.getElementById('sara-systems');
    if (host) return;
    var anchor = document.getElementById('toolbar') || document.body.firstElementChild || document.body;
    anchor.insertAdjacentHTML('afterend', panelHtml());
    styleOnce();
    applyVisit();
    document.querySelectorAll('#sara-systems button[data-sys]').forEach(function (b) {
      b.addEventListener('click', function () {
        var sys = b.getAttribute('data-sys');
        var cmd = document.getElementById('sw-command').value;
        var out = document.getElementById('sw-out');
        out.textContent = 'running ' + sys + ' ...';
        if (sys === 'brief') {
          var INTEL = '/api/exec';
          fetch(INTEL, { method: 'POST', credentials: 'same-origin',
                         headers: { 'Content-Type': 'application/json' },
                         body: JSON.stringify({ system: 'ps1', command:
                           '& "$HOME/airflow/tools/eurlex_intel.py" brief --json' }) })
            .then(function (r) { return r.text(); })
            .then(function (t) { out.textContent = t.slice(0, 4000); })
            .catch(function (e) { out.textContent = 'ERR ' + e; });
          return;
        }
        var body = sys === 'ps1' ? { system: 'ps1', command: cmd || 'Write-Output ok' }
          : sys === 'ms' ? { system: 'ms', action: 'status' }
          : { system: 'gs', action: 'status' };
        api(body, function (d, status) {
          out.textContent = 'http=' + status + '\n' + JSON.stringify(d, null, 2).slice(0, 4000);
        });
      });
    });
    document.getElementById('sw-prep').addEventListener('click', function () {
      var path = document.getElementById('sw-path').value.trim();
      var content = document.getElementById('sw-content').value;
      var out = document.getElementById('sw-prep-out');
      if (!path || !content) { out.textContent = 'path and content required'; return; }
      out.textContent = 'staging ' + path + ' ...';
      /* Stage through /api/stage -> portal /api/workbench/page. The portal
         writes into pages/, backs up any overwrite, gates .py syntax and logs
         an audit entry. The token stays server-side. */
      stage(path, content, function (d, status) {
        out.textContent = 'http=' + status + '\n' + JSON.stringify(d, null, 2).slice(0, 1500);
      });
    });
  }

  window.SaraSystems = { api: api, visitState: visitState, applyVisit: applyVisit,
                         catalog: CATALOG, mount: mount };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();
