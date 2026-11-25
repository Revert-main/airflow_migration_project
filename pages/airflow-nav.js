/* SARA airflow nav sidebar — tools for the Airflow page (2026-09-26) */
(function () {
  'use strict';
  if (window.__afNav) return;
  window.__afNav = true;

  var CSS = [
    '#sbToggle{font:inherit;font-size:11.5px;color:var(--dim, #828a99);background:transparent;',
    'border:1px solid transparent;border-radius:6px;padding:5px 9px;cursor:pointer;transition:.14s}',
    '#sbToggle:hover{color:#d6dae2;border-color:#28303d;background:#171b24}',
    '#sbToggle.on{color:#3ec9e2;border-color:rgba(62,201,226,.35)}',
    '#afSide{position:fixed;left:0;top:0;bottom:0;width:264px;z-index:9992;display:flex;flex-direction:column;',
    'background:linear-gradient(180deg,#141821,#0d1016);border-right:1px solid #28303d;',
    'box-shadow:14px 0 40px rgba(0,0,0,.5);transform:translateX(-100%);transition:transform .2s cubic-bezier(.2,.8,.2,1);',
    'font-family:"JetBrains Mono","Kanit","Noto Sans Thai","Segoe UI","Leelawadee UI",Tahoma,monospace;color:#d6dae2}',
    '#afSide.open{transform:none}',
    'body.afSbOpen #helpBotRoot{transform:translateX(276px);transition:transform .2s}',
    '#afSide .h{display:flex;align-items:center;gap:8px;padding:11px 13px;border-bottom:1px solid #232b38}',
    '#afSide .h b{font-size:12.5px;letter-spacing:1.6px;text-transform:uppercase;color:#3ec9e2}',
    '#afSide .h .x{margin-left:auto;background:transparent;border:0;color:#828a99;font-size:17px;cursor:pointer;line-height:1;padding:2px 7px;border-radius:5px}',
    '#afSide .h .x:hover{color:#fff;background:rgba(255,255,255,.07)}',
    '#afSide .bd{flex:1;overflow:auto;padding:10px 11px 78px}',
    '#afSide .g{margin-bottom:13px}',
    '#afSide .g>h4{font-size:9.5px;letter-spacing:1.6px;text-transform:uppercase;color:#5d6675;margin:0 0 6px}',
    '#afSide .i{display:flex;align-items:center;gap:9px;width:100%;text-align:left;cursor:pointer;',
    'background:transparent;border:1px solid transparent;border-radius:8px;padding:7px 9px;color:#c3ccdb;',
    'font:inherit;font-size:12.5px;text-decoration:none;transition:.13s}',
    '#afSide .i:hover{background:rgba(62,201,226,.09);border-color:#2c3a4a;color:#fff;text-decoration:none}',
    '#afSide .i .ic{width:22px;flex:none;text-align:center;color:#3ec9e2;font-size:12px}',
    '#afSide .i .tt{display:block;line-height:1.25}',
    '#afSide .i .dd{display:block;font-size:10.5px;color:#6d7686;line-height:1.3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '#afSide .card{background:#11151d;border:1px solid #232b38;border-radius:10px;padding:10px 11px;font-size:11.5px;line-height:1.75;color:#9aa4b2}',
    '#afSide .card b{color:#d6dae2;font-weight:600}',
    '#afSide .card .kv{display:flex;justify-content:space-between;gap:8px}',
    '#afSide .card .kv span:last-child{font-family:"JetBrains Mono","Kanit","Noto Sans Thai","Segoe UI","Leelawadee UI",Tahoma,monospace;color:#3ec9e2;text-align:right;word-break:break-all}',
    '#afSide .card .g1{color:#4ec9b0}#afSide .card .g0{color:#f48771}',
    '#afSide input{width:100%;background:#0b0e14;border:1px solid #232b38;color:#d6dae2;border-radius:7px;',
    'padding:7px 10px;font:12px "JetBrains Mono","Kanit","Noto Sans Thai","Segoe UI","Leelawadee UI",Tahoma,monospace;margin-bottom:7px}',
    '#afSide input:focus{outline:none;border-color:#3ec9e2}',
    '#afSide .dags{max-height:190px;overflow:auto;border:1px solid #1b222d;border-radius:8px;background:#0b0e14}',
    '#afSide .dags a{display:block;font:11px/1.6 "JetBrains Mono","Kanit","Noto Sans Thai","Segoe UI","Leelawadee UI",Tahoma,monospace;color:#9fd0ff;padding:4px 9px;',
    'text-decoration:none;border-bottom:1px solid #141a23;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '#afSide .dags a:hover{background:rgba(62,201,226,.1);color:#fff}',
    '#afSide .dags .none{padding:8px 9px;font:11px "JetBrains Mono","Kanit","Noto Sans Thai","Segoe UI","Leelawadee UI",Tahoma,monospace;color:#6d7686}',
    '#afSide .note{font-size:10.5px;color:#6d7686;line-height:1.6;margin-top:7px}',
    '#afSbBtn{position:fixed;left:0;top:50%;transform:translateY(-50%) translateX(-100%);z-index:9991;',
    'background:#141821;border:1px solid #28303d;border-left:0;border-radius:0 8px 8px 0;color:#3ec9e2;',
    'cursor:pointer;padding:11px 6px;font:11px "JetBrains Mono","Kanit","Noto Sans Thai","Segoe UI","Leelawadee UI",Tahoma,monospace;letter-spacing:1.6px;writing-mode:vertical-rl;transition:.2s}',
    'body.afSbOpen #afSbBtn{transform:translateY(-50%) translateX(264px)}',
    '#afSbBtn:hover{background:#1b2230;color:#fff}',
    '@media(max-width:700px){#afSide{width:238px}body.afSbOpen #afSbBtn{transform:translateY(-50%) translateX(238px)}}'
  ].join('');

  var st = { open: false, health: null, dags: [], assets: [] };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[<>&"']/g, function (c) {
      return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function get(p) {
    return fetch(p, { credentials: 'same-origin' }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; });
    }).catch(function (e) { return { ok: false, j: { error: e.message } }; });
  }
  function toast(t) {
    var el = document.getElementById('sbToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'sbToast';
      el.style.cssText = 'position:fixed;left:276px;bottom:16px;z-index:9993;background:#141821;border:1px solid #2c3a4a;' +
        'color:#d6dae2;border-radius:8px;padding:8px 13px;font:12px "JetBrains Mono","Kanit","Noto Sans Thai","Segoe UI","Leelawadee UI",Tahoma,monospace;box-shadow:0 8px 24px rgba(0,0,0,.45)';
      document.body.appendChild(el);
    }
    el.textContent = t;
    el.style.opacity = '1';
    clearTimeout(el.__t);
    el.__t = setTimeout(function () { el.style.opacity = '0'; }, 2200);
  }

  var GROUPS = [
    { g: 'views', items: [
      { i: '▣', t: 'Airflow UI', d: 'this page · embedded UI', h: '#', on: 1 },
      { i: '▤', t: 'Board', d: 'dags · assets · pools', h: '/airflow-board', pane: 'board' },
      { i: '⚒', t: 'Toolkit', d: 'our Airflow toolset', h: '/airflow-toolkit', pane: 'toolkit' },
      { i: '▣', t: 'Control', d: 'run · pause · pools · logs', h: '/control', pane: 'control' },
      { i: '◈', t: 'Showcase', d: 'DAG showcase + tools', h: '/airflow-showcase', pane: 'showcase' },
      { i: '☷', t: 'DAG properties', d: 'ทุก field ราย DAG + ตาราง task', h: '/airflow-showcase?view=props', pane: 'props' },
      { i: '◈', t: 'Asset catalog', d: 'producers · consumers', h: '/airflow-toolkit#assets', pane: 'toolkit', hash: 'assets' },
      { i: '☰', t: 'Open in new tab', d: 'full screen /airflow-ui/', t2: 'newtab' }
    ]},
    { g: 'actions', items: [
      { i: '↻', t: 'Reload UI', d: 'refresh the iframe', act: 'reload' },
      { i: '✓', t: 'Check health', d: 'version · health · dags · assets', act: 'health' },
      { i: '⧉', t: 'Copy API base', d: '/airflow-api', act: 'copybase' },
      { i: '⇱', t: 'Copy health URL', d: 'probe from anywhere', act: 'copyhealth' },
      { i: '⇶', t: 'Sync data to E:', d: 'run portal_sync now', act: 'sync' }
    ]},
    { g: 'identity', items: [
      { i: '☺', t: 'Portal account', d: 'login · personal token', act: 'account' },
      { i: '⚿', t: 'My tokens', d: 'create · copy · revoke', act: 'account' }
    ]},
    { g: 'docs', items: [
      { i: '✦', t: 'Airflow guide', d: 'chapter 6 of 16', h: '/guide/airflow' },
      { i: '✆', t: 'API manual', d: 'every endpoint', h: '/docs-manual' },
      { i: '⌥', t: 'All tools', d: 'side rail on every page', h: '/hub' }
    ]}
  ];

  function itemsHtml() {
    return GROUPS.map(function (grp) {
      return '<div class="g"><h4>' + grp.g + '</h4>' + grp.items.map(function (it) {
        var tag = it.h ? 'a' : 'button';
        var attr = it.h ? ' href="' + it.h + '"' : ' type="button"';
        var cls = ' class="i' + (it.on ? ' on' : '') + '"';
        return '<' + tag + cls + attr + ' data-t="' + esc(it.t) + '">' +
          '<span class="ic">' + it.i + '</span><span><span class="tt">' + esc(it.t) + '</span>' +
          '<span class="dd">' + esc(it.d) + '</span></span></' + tag + '>';
      }).join('') + '</div>';
    }).join('');
  }

  function healthCard() {
    var h = st.health;
    if (!h) return '<div class="card">not checked yet · press <b>check health</b> or reload this page</div>';
    var ok = h.health === 'healthy';
    var dbOk = h.db === 'healthy';
    return '<div class="card">' +
      '<div class="kv"><span>Airflow</span><span>' + esc(h.version || '?') + '</span></div>' +
      '<div class="kv"><span>scheduler</span><span class="' + (ok ? 'g1' : 'g0') + '">' + esc(h.scheduler || '?') + '</span></div>' +
      '<div class="kv"><span>metadatabase</span><span class="' + (dbOk ? 'g1' : 'g0') + '">' + esc(h.db || '?') + '</span></div>' +
      '<div class="kv"><span>DAGs</span><span>' + esc(String(h.dags == null ? '?' : h.dags)) + '</span></div>' +
      '<div class="kv"><span>assets</span><span>' + esc(String(h.assets == null ? '?' : h.assets)) + '</span></div>' +
      '<div class="kv"><span>updated</span><span>' + esc(h.at || '') + '</span></div>' +
      '</div>';
  }

  function portalCard() {
    var u = st.me;
    if (!u) return '<div class="card">not signed in · the portal account owns the token</div>';
    if (!u.logged_in) return '<div class="card">guest access · LAN is open<br>memory root: <b>' + esc(u.mem_root || '') + '</b></div>';
    return '<div class="card">' +
      '<div class="kv"><span>user</span><span>' + esc(u.user.email) + '</span></div>' +
      '<div class="kv"><span>my tokens</span><span>' + esc(String(u.my_tokens)) + '</span></div>' +
      '<div class="kv"><span>memory root</span><span>' + esc(u.mem_root || '') + '</span></div>' +
      '</div>';
  }

  function dagsHtml() {
    if (!st.dags.length) return '<div class="none">no DAG list loaded yet</div>';
    return st.dags.map(function (d) {
      return '<a href="/airflow-ui/dags/' + encodeURIComponent(d) + '" target="_blank" rel="noopener" title="' + esc(d) + '">' + esc(d) + '</a>';
    }).join('');
  }

  function assetsHtml() {
    if (!st.assets.length) return '<div class="none">no data assets registered</div>';
    return st.assets.map(function (d) {
      return '<a href="/airflow-toolkit#assets" title="' + esc(d) + '">' + esc(d) + '</a>';
    }).join('');
  }

  function paint() {
    var el = document.getElementById('afSide');
    if (!el) return;
    el.querySelector('#sbHealth').innerHTML = healthCard();
    el.querySelector('#sbWho').innerHTML = portalCard();
    el.querySelector('#sbDags').innerHTML = dagsHtml();
    el.querySelector('#sbCount').textContent =
      (st.dags.length ? st.dags.length + ' dags' : '') +
      (st.dags.length && st.assets.length ? ' · ' : '') +
      (st.assets.length ? st.assets.length + ' assets' : '');
    if (el.querySelector('#sbAssets')) el.querySelector('#sbAssets').innerHTML = assetsHtml();
    var af = document.getElementById('afStat');
    if (af && st.health) {
      var bits = [];
      if (st.health.dags != null) bits.push(st.health.dags + ' dags');
      if (st.health.assets != null) bits.push(st.health.assets + ' assets');
      if (bits.length) af.textContent = bits.join(' · ');
    }
  }

  function checkHealth(quiet) {
    var dagCall = window.AIRFLOW ? AIRFLOW.dags(100) : get('/airflow-api/dags?limit=100').then(function (r) { return r.j || {}; });
    var assetCall = window.AIRFLOW ? AIRFLOW.assets(100) : get('/airflow-api/assets?limit=100').then(function (r) { return r.j || {}; });
    return Promise.all([
      get('/airflow-api/version'),
      get('/airflow-api/monitor/health'),
      dagCall,
      assetCall
    ])
      .then(function (r) {
        var v = r[0].j || {}, h = r[1].j || {}, d = r[2] || {}, a = r[3] || {};
        st.health = {
          version: v.version || (r[0].ok ? '?' : 'offline'),
          scheduler: (h.scheduler && h.scheduler.status) || (r[1].ok ? '?' : 'offline'),
          db: (h.metadatabase && h.metadatabase.status) || (r[1].ok ? '?' : 'offline'),
          dags: d.total_entries != null ? d.total_entries : (Array.isArray(d.dags) ? d.dags.length : null),
          assets: a.total_entries != null ? a.total_entries : (Array.isArray(a.assets) ? a.assets.length : null),
          at: new Date().toLocaleTimeString('en-GB')
        };
        st.dags = (Array.isArray(d.dags) ? d.dags : []).map(function (x) { return x.dag_id; });
        st.assets = (Array.isArray(a.assets) ? a.assets : []).map(function (x) { return x.name || x.uri || ('#' + x.id); });
        paint();
        if (!quiet) toast('checked · ' + st.health.scheduler + ' · ' + (st.health.dags == null ? '?' : st.health.dags) +
          ' dags · ' + (st.health.assets == null ? '?' : st.health.assets) + ' assets');
        return st.health;
      });
  }

  function loadMe() {
    return get('/api/user/me').then(function (r) { st.me = r.j; paint(); });
  }

  function act(name) {
    if (name === 'reload') {
      var f = document.getElementById('ui');
      if (f) f.src = '/airflow-ui/';
      toast('โหลด UI ใหม่แล้ว');
      setTimeout(function () { checkHealth(true); }, 1400);
    } else if (name === 'health') {
      checkHealth(false);
    } else if (name === 'copybase') {
      copy(location.origin + '/airflow-api');
    } else if (name === 'copyhealth') {
      copy(location.origin + '/airflow-api/monitor/health');
    } else if (name === 'account') {
      if (window.__saraAccount && window.__saraAccount.open) window.__saraAccount.open();
      else location.href = '/#account';
    } else if (name === 'sync') {
      toast('sync running…');
      fetch('/api/portal-sync/run', { method: 'POST', credentials: 'same-origin' })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (x) {
          if (!x.ok || x.j.ok === false) throw new Error((x.j && x.j.error) || ('HTTP ' + x.ok));
          var af = x.j.airflow || {};
          toast('synced · dags ' + af.dags + ' · assets ' + af.assets + ' → E:\\sara_sync');
        })
        .catch(function (e) { toast('sync failed · ' + e.message); });
    }
  }
  function copy(txt) {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(txt).then(function () { toast('คัดลอกแล้ว'); },
        function () { toast('คัดลอกไม่สำเร็จ'); });
    } else toast('เบราว์เซอร์ไม่ให้คัดลอก');
  }

  function build() {
    var css = document.createElement('style');
    css.textContent = CSS;
    document.head.appendChild(css);

    var side = document.createElement('aside');
    side.id = 'afSide';
    side.innerHTML =
      '<div class="h"><b>sara airflow tools</b><span id="sbCount" style="font:10.5px "JetBrains Mono","Kanit","Noto Sans Thai","Segoe UI","Leelawadee UI",Tahoma,monospace;color:#6d7686"></span>' +
      '<button class="x" type="button" title="close">×</button></div>' +
      '<div class="bd">' +
        itemsHtml() +
        '<div class="g"><h4>health</h4><div id="sbHealth"></div></div>' +
        '<div class="g"><h4>portal account</h4><div id="sbWho"></div></div>' +
        '<div class="g"><h4>data assets</h4><div class="dags" id="sbAssets"></div></div>' +
        '<div class="g"><h4>all dags</h4><input id="sbQ" placeholder="filter dag name…"><div class="dags" id="sbDags"></div>' +
        '<p class="note">click a name to open it in a new Airflow UI tab</p></div>' +
      '</div>';
    document.body.appendChild(side);

    var btn = document.createElement('button');
    btn.id = 'afSbBtn';
    btn.type = 'button';
    btn.title = 'เครื่องมือ Airflow (Alt+B)';
    btn.textContent = 'TOOLS';
    document.body.appendChild(btn);

    side.querySelector('.x').addEventListener('click', function () { toggle(false); });
    btn.addEventListener('click', function () { toggle(); });

    side.addEventListener('click', function (e) {
      var row = e.target.closest('.i');
      if (!row) return;
      var title = row.getAttribute('data-t');
      var found = null;
      GROUPS.forEach(function (g) {
        g.items.forEach(function (it) { if (it.t === title) found = it; });
      });
      if (!found) return;
      if (found.on) { e.preventDefault(); return; }
      if (found.act) { e.preventDefault(); act(found.act); return; }
      if (found.t2 === 'newtab') {
        e.preventDefault();
        window.open('/airflow-ui/', '_blank', 'noopener');
        return;
      }
      if (found.pane) {
        // on the tabbed /airflow host: switch the tab in place instead of
        // navigating away; href stays as fallback if no host tab exists
        var tabBtn = document.querySelector('#tabs button[data-pane="' + found.pane + '"]');
        if (tabBtn) {
          e.preventDefault();
          tabBtn.click();
          if (found.hash) {
            var fr = document.getElementById('paneToolkit');
            if (fr) { try { fr.contentWindow.location.hash = found.hash; } catch (e2) {} }
          }
          toggle(false);
        }
      }
    });

    side.addEventListener('input', function (e) {
      if (e.target.id !== 'sbQ') return;
      var v = e.target.value.trim().toLowerCase();
      var box = side.querySelector('#sbDags');
      var list = st.dags.filter(function (d) { return !v || d.toLowerCase().indexOf(v) >= 0; });
      box.innerHTML = list.length
        ? list.map(function (d) {
            return '<a href="/airflow-ui/dags/' + encodeURIComponent(d) + '" target="_blank" rel="noopener" title="' + esc(d) + '">' + esc(d) + '</a>';
          }).join('')
        : '<div class="none">ไม่พบ DAG ที่ตรงกับคำค้น</div>';
    });

    document.addEventListener('keydown', function (e) {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'b' || e.key === 'B') { e.preventDefault(); toggle(); }
    });
  }

  function toggle(force) {
    var side = document.getElementById('afSide');
    if (!side) return;
    st.open = force === undefined ? !st.open : !!force;
    side.classList.toggle('open', st.open);
    document.body.classList.toggle('afSbOpen', st.open);
    var t = document.getElementById('sbToggle');
    if (t) t.classList.toggle('on', st.open);
    if (st.open) { checkHealth(true); loadMe(); }
  }

  function start() {
    build();
    checkHealth(true);
    loadMe();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
