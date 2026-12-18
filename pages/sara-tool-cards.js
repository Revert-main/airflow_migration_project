/* Sara modal tool-function layer (2026-12-12).
 *
 * Adds the left-rail tab switcher, the tool card grid, the Activity feed and
 * the Ctrl+K palette on top of the EXISTING handlers in sara.html. Every card
 * only clicks or focuses elements that already exist, so this file carries no
 * route of its own: one network call (GET /api/sara/toolregistry) for the
 * header chip and the palette's registry rows. Strings are English. */
(function () {
  'use strict';
  if (window.__saraToolCards) return;
  window.__saraToolCards = true;

  var TAB_KEY = 'sara.tab';
  var MODE_KEY = 'sara.mode';

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function has(id) { return !!$(id); }
  /* A closed <details> swallows both focus and sight: open the enclosing
     accordion first so a card run is visible to the user, not just logical. */
  function openDetails(el) {
    var d = el && el.closest ? el.closest('details') : null;
    if (d && !d.open) d.open = true;
  }
  function click(id) { if (!has(id)) return; openDetails($(id)); $(id).click(); }
  function focus(id) { if (!has(id)) return; openDetails($(id)); $(id).focus(); }
  function save(key, val) { try { localStorage.setItem(key, val); } catch (_) {} }
  function load(key) { try { return localStorage.getItem(key); } catch (_) { return null; } }

  /* ---- tabs ---------------------------------------------------------- */
  /* 2026-12-16: five merged pages joined the rail (resume / mode / flow /
     code / files) so /sara can replace them all. showTab stays the single
     door: it validates against this list and then tells the page which tab
     opened, so the lazy loader in sara.html runs exactly once per tab. */
  var TABS = ['ask', 'resume', 'mode', 'flow', 'code', 'files', 'tools', 'atlas', 'mem', 'forge', 'status'];

  function showTab(name) {
    if (TABS.indexOf(name) < 0) name = 'ask';
    var rail = $('saraRail');
    var panels = $('saraPanels');
    if (!rail || !panels) return;
    Array.prototype.forEach.call(rail.querySelectorAll('button[data-tab]'), function (b) {
      b.classList.toggle('on', b.dataset.tab === name);
    });
    Array.prototype.forEach.call(panels.querySelectorAll('section[data-panel]'), function (s) {
      s.classList.toggle('on', s.dataset.panel === name);
    });
    save(TAB_KEY, name);
    if (typeof window.__saraTabShown === 'function') {
      try { window.__saraTabShown(name); } catch (_) { /* loader must never break the switch */ }
    }
  }
  window.showTab = showTab; // sara.html handlers call this (sourceBtn, cards)

  /* ---- tool cards ----------------------------------------------------- */
  /* group order matches the design: Query / Observe / Write / Doors.
     focus:[] means "switch tab and put the caret where input is needed". */
  var CARDS = [
    { g: 'Query', id: 'ask', t: 'Ask Sara', d: 'Chat with unlimited sources: memory, knowledge, web, local assistant.', a: function () { showTab('ask'); focus('q'); } },
    { g: 'Query', id: 'knowledge', t: 'Knowledge search', d: 'Search every indexed knowledge, code and design file.', a: function () { showTab('ask'); click('knowledgeBtn'); } },
    { g: 'Query', id: 'find', t: 'Universal find', d: 'One query over knowledge + memory + systems + plan.', a: function () { showTab('tools'); focus('findQuery'); } },
    { g: 'Query', id: 'memsearch', t: 'Memory search', d: 'Search the private, gitignored infinity_memory notes.', a: function () { showTab('mem'); click('memoryBtn'); } },
    { g: 'Query', id: 'websearch', t: 'Web search', d: 'google / youtube / wiki / github / files / music / weather in one box.', a: function () { showTab('resume'); focus('webQ'); } },

    { g: 'Observe', id: 'sessions', t: 'Resume sessions', d: 'opencode sessions plus whoisthis, bot and idchat history.', a: function () { showTab('resume'); } },
    { g: 'Observe', id: 'flowfeed', t: 'Flow ledger', d: 'botflow stats and the last 50 rows of the message ledger.', a: function () { showTab('flow'); } },
    { g: 'Observe', id: 'modechat', t: 'Mode chat', d: 'Ops command chat proxied to the mode-chat backend on :8022.', a: function () { showTab('mode'); focus('mdQ'); } },

    { g: 'Observe', id: 'observe', t: 'Live work', d: 'git status, new logs and the module manifest right now.', a: function () { showTab('ask'); click('observeBtn'); } },
    { g: 'Observe', id: 'hub', t: 'Hub walk', d: 'Walk every /hub group, drill into topics, count pending work.', a: function () { showTab('ask'); click('hubBtn'); } },
    { g: 'Observe', id: 'systems', t: 'Systems map', d: 'Present/repairable systems, localhost map, plan progress.', a: function () { showTab('tools'); click('systemsBtn'); } },
    { g: 'Observe', id: 'doctor', t: 'Doctor check', d: 'Deep guard check: SSRF, hash, banned names, order.', a: function () { showTab('tools'); click('capDoctor'); } },
    { g: 'Observe', id: 'values', t: 'Bot values', d: 'Measured live: airflow, duo, video, online numbers.', a: function () { showTab('tools'); click('valLoad'); } },
    { g: 'Observe', id: 'status', t: 'Service status', d: 'Refresh every portal service probe and the services table.', a: function () { showTab('status'); click('refresh'); } },

    { g: 'Write', id: 'remember', t: 'Remember a note', d: 'Append one note to the private memory ledger.', a: function () { showTab('mem'); focus('memText'); } },
    { g: 'Write', id: 'save', t: 'Guarded file save', d: 'Write a file through /api/workfiles/save: backup + secret deny-list.', a: function () { showTab('forge'); focus('path'); } },
    { g: 'Write', id: 'forge', t: 'Forge new file', d: 'Create from a fixed template, then the guarded save applies.', a: function () { showTab('forge'); focus('forgeName'); } },
    { g: 'Write', id: 'hash', t: 'Hash a file', d: 'md5 / sha1 / sha256 / sha512 of any readable path.', a: function () { showTab('tools'); focus('hashPath'); } },
    { g: 'Write', id: 'repair', t: 'Repair plan', d: 'Plan (never run) a guarded repair for a selected system.', a: function () { showTab('tools'); focus('sysId'); } },
    { g: 'Write', id: 'source', t: 'Add knowledge source', d: 'Register a folder or file for unlimited knowledge.', a: function () { showTab('tools'); focus('sourcePath'); } },
    { g: 'Write', id: 'snippets', t: 'Code gallery', d: 'Snippets: view, copy, send to AI, delete.', a: function () { showTab('code'); } },
    { g: 'Write', id: 'filebrowse', t: 'File browser', d: 'Browse every drive on this box and read any file or image.', a: function () { showTab('files'); focus('fbPath'); } },

    { g: 'Doors', id: 'vscode', t: 'Open /vscode', d: 'VS Code doors: workspaces, profiles, tasks.', a: function () { click('openVscode'); } },
    { g: 'Doors', id: 'toolspage', t: 'Open /tools', d: 'The portal tools page in a new tab.', a: function () { click('openTools'); } }
  ];

  var GROUP_ORDER = ['Query', 'Observe', 'Write', 'Doors'];

  function cardState(cardId, cls, text) {
    var chip = document.querySelector('.card[data-card="' + cardId + '"] .state');
    if (!chip) return;
    chip.className = 'state ' + (cls || '');
    chip.textContent = text || 'ready';
  }

  function renderCards() {
    var host = $('toolCards');
    if (!host) return;
    var html = '';
    GROUP_ORDER.forEach(function (g, gi) {
      html += '<div class="gtitle"' + (gi === 0 ? ' id="gtitleFirst"' : '') + '>' + esc(g) + '</div>';
      html += '<div class="cards" style="margin-bottom:2px">';
      CARDS.filter(function (c) { return c.g === g; }).forEach(function (c) {
        html += '<div class="card" data-card="' + esc(c.id) + '">' +
          '<h3>' + esc(c.t) + '</h3>' +
          '<div class="cd">' + esc(c.d) + '</div>' +
          '<div class="cr"><button type="button" data-run="' + esc(c.id) + '">run</button>' +
          '<span class="state">ready</span></div>' +
          '</div>';
      });
      html += '</div>';
    });
    host.innerHTML = html;
    Array.prototype.forEach.call(host.querySelectorAll('button[data-run]'), function (b) {
      b.addEventListener('click', function () { runCard(b.dataset.run); });
    });
  }

  function runCard(id) {
    var card = CARDS.filter(function (c) { return c.id === id; })[0];
    if (!card) return;
    cardState(id, 'run', 'running');
    try { card.a(); } catch (e) { cardState(id, 'fail', 'error'); return; }
    window.setTimeout(function () { cardState(id, 'ok', 'done'); }, 900);
    window.setTimeout(function () { cardState(id, '', 'ready'); }, 4000);
  }

  /* ---- Activity feed: one channel for every tool result ---------------- */
  /* The chat log and the hint spans are the existing feedback surfaces; this
     observer mirrors them into a single timestamped list so the user reads
     one stream instead of hunting per-panel messages. */
  var actSeq = 0;

  function actLine(target, msg, cls) {
    var list = $('actList');
    if (!list) return;
    if (actSeq === 0) list.innerHTML = '';
    actSeq++;
    var row = document.createElement('div');
    row.className = 'act';
    var t = new Date().toTimeString().slice(0, 8);
    row.innerHTML = '<span class="t">' + esc(t) + '</span>' +
      '<span class="m ' + (cls === 'err' ? 'state fail' : cls === 'ok' ? 'state ok' : 'state') + '">' +
      esc(target) + '</span>' +
      '<span class="d">' + esc(msg) + '</span>';
    var detail = document.createElement('div');
    detail.className = 'full';
    detail.style.display = 'none';
    detail.textContent = msg;
    row.addEventListener('click', function () {
      var open = detail.style.display !== 'none';
      detail.style.display = open ? 'none' : 'block';
      row.querySelector('.d').style.whiteSpace = open ? 'nowrap' : 'normal';
    });
    list.insertBefore(row, list.firstChild);
    list.insertBefore(detail, list.firstChild);
    while (list.children.length > 60) list.removeChild(list.lastChild);
  }

  function watchHints() {
    ['toolMsg', 'saveMsg', 'memMsg', 'forgeMsg', 'sourceMsg', 'valMsg',
     'capMsg', 'capDoctorMsg', 'capTable', 'lastWinner'].forEach(function (id) {
      var el = $(id);
      if (!el || el.__watched) return;
      el.__watched = true;
      var mo = new MutationObserver(function () {
        var txt = (el.textContent || '').trim();
        if (!txt) return;
        var first = txt.split('\n')[0].slice(0, 160);
        actLine(id.replace(/Msg$/, ''), first,
          /error|fail|refused/i.test(txt) ? 'err' : /ok|saved|added|pass|200|done/i.test(txt) ? 'ok' : '');
      });
      mo.observe(el, { childList: true, characterData: true, subtree: true });
    });
  }

  function watchLog() {
    var log = $('log');
    if (!log || log.__watched) return;
    log.__watched = true;
    var mo = new MutationObserver(function (muts) {
      muts.forEach(function (m) {
        Array.prototype.forEach.call(m.addedNodes, function (n) {
          if (n.nodeType !== 1 || !n.classList || !n.classList.contains('msg')) return;
          var who = n.querySelector('.who');
          var body = (n.textContent || '').replace((who && who.textContent) || '', '').trim();
          actLine(who ? who.textContent.split('|')[0].trim() : 'log',
            body.split('\n')[0].slice(0, 160) || '(empty)',
            n.classList.contains('err') ? 'err' : '');
        });
      });
    });
    mo.observe(log, { childList: true });
  }

  /* ---- tool registry chip + palette rows -------------------------------- */
  var registryTools = [];

  function paintRegistry(j) {
    var c = j.counts || {};
    var info = (c.enabled || 0) + '/' + (c.total || 0) + ' tools enabled, ' +
      (c.calls || 0) + ' calls, ' + (c.ok || 0) + ' ok';
    if ($('toolRegInfo')) $('toolRegInfo').textContent = 'tool registry live';
    if ($('toolRegCount')) $('toolRegCount').textContent = info;
    var chip = $('regChip');
    if (chip) {
      chip.style.display = 'inline-block';
      chip.textContent = 'tools ' + (c.enabled || 0) + '/' + (c.total || 0) +
        (c.calls ? ' | ' + c.calls + ' calls' : '');
    }
    registryTools = (j.tools || []).slice();
    if ($('toolRegRow')) $('toolRegRow').classList.add('on');
  }

  function loadRegistry() {
    fetch('/api/sara/toolregistry', { credentials: 'same-origin' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) { if (j && j.ok !== false) paintRegistry(j); })
      .catch(function (e) {
        if ($('toolRegInfo')) $('toolRegInfo').textContent = 'registry: ' + e.message;
      });
  }

  /* ---- Ctrl+K palette ---------------------------------------------------- */
  var palSel = 0;
  var palRows = [];

  function paletteEntries(q) {
    var query = (q || '').toLowerCase();
    var rows = [];
    CARDS.forEach(function (c) {
      rows.push({ k: c.g.toLowerCase(), label: c.t + ' - ' + c.d, run: function () { runCard(c.id); } });
    });
    registryTools.forEach(function (t) {
      rows.push({
        k: 'registry' + (t.enabled === false ? ' off' : ''),
        label: 'tool: ' + t.id + ' (' + (t.access || '-') + ', ' + (t.calls || 0) + ' calls)',
        run: function () {
          showTab('ask');
          if ($('q')) { $('q').value = 'use tool ' + t.id + ': '; $('q').focus(); }
        }
      });
    });
    TABS.forEach(function (t) {
      rows.push({ k: 'tab', label: 'Go to ' + t, run: function () { showTab(t); } });
    });
    if (!query) return rows;
    return rows.filter(function (r) { return r.label.toLowerCase().indexOf(query) >= 0; });
  }

  function paintPalette() {
    var list = $('paletteList');
    if (!list) return;
    palRows = paletteEntries($('paletteQ') ? $('paletteQ').value : '');
    if (palSel >= palRows.length) palSel = 0;
    list.innerHTML = palRows.map(function (r, i) {
      return '<li class="' + (i === palSel ? 'sel' : '') + '" data-i="' + i + '">' +
        '<span>' + esc(r.label) + '</span><span class="k">' + esc(r.k) + '</span></li>';
    }).join('') || '<li class="k" style="cursor:default">no match</li>';
    Array.prototype.forEach.call(list.querySelectorAll('li[data-i]'), function (li) {
      li.addEventListener('click', function () { palSel = +li.dataset.i; paletteRun(); });
    });
  }

  function paletteOpen() {
    var p = $('palette');
    if (!p) return;
    palSel = 0;
    if ($('paletteQ')) $('paletteQ').value = '';
    paintPalette();
    /* standard layer: wtUI owns the backdrop, Escape, scroll lock and focus
       return (pages/wt-ui.js). The palette keeps its own markup and keys. */
    if (window.wtUI && window.wtUI.layer) window.wtUI.layer(p, 'custom');
    else p.classList.add('on');
    if ($('paletteQ')) $('paletteQ').focus();
  }
  function paletteClose() {
    var p = $('palette');
    if (!p) return;
    if (window.wtUI && window.wtUI.closeLayer) {
      if (!window.wtUI.closeLayer(p)) p.classList.remove('on');
    } else p.classList.remove('on');
  }
  function paletteRun() {
    var r = palRows[palSel];
    paletteClose();
    if (r) r.run();
  }

  /* ---- boot -------------------------------------------------------------- */
  function boot() {
    renderCards();
    watchHints();
    watchLog();

    var rail = $('saraRail');
    if (rail) {
      rail.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('button[data-tab]');
        if (b) showTab(b.dataset.tab);
      });
      showTab(load(TAB_KEY) || 'ask');
    }

    /* mode persistence: the selected answer mode survives a reload */
    var mode = $('mode');
    if (mode) {
      var saved = load(MODE_KEY);
      if (saved && mode.querySelector('option[value="' + saved + '"]')) mode.value = saved;
      mode.addEventListener('change', function () { save(MODE_KEY, mode.value); });
    }

    if ($('toolRegRefresh')) $('toolRegRefresh').onclick = loadRegistry;
    loadRegistry();

    document.addEventListener('keydown', function (e) {
      var inField = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target.tagName || ''));
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        if ($('palette') && $('palette').classList.contains('on')) paletteClose(); else paletteOpen();
        return;
      }
      if (!$('palette') || !$('palette').classList.contains('on')) return;
      if (e.key === 'Escape') { e.preventDefault(); paletteClose(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); palSel = Math.min(palSel + 1, palRows.length - 1); paintPalette(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); palSel = Math.max(palSel - 1, 0); paintPalette(); }
      else if (e.key === 'Enter') { e.preventDefault(); paletteRun(); }
      else if (e.key === 'Tab') { /* keep focus cycling inside the palette */ e.preventDefault(); }
      void inField;
    });
    if ($('paletteQ')) $('paletteQ').addEventListener('input', function () { palSel = 0; paintPalette(); });

    var hint = document.querySelector('#toolActivity');
    if (hint) { /* the feed only appears with content; keep header quiet */ }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
}());
