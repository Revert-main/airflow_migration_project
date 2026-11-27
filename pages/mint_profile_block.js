/* Mint profile + blob tree + full settings — one block, three hosts.
 *
 * /profile on the Windows portal (:80) is a token/account page. Mint's own
 * /profile on :8080 is a different page: host identity, live machine glance,
 * localhost listeners, page settings and a tree/blob viewer. This block adds
 * all of that to :80, plus the ten profile.* settings the Mint page owns, plus
 * the owner's safe account facts (whatisthis@sara.com) from /api/profile/owner.
 *
 * registerMint already proxies Mint's GET-only JSON and /tree to :80, so every
 * read here is same-origin. No token value, session id, password hash or salt
 * is ever rendered: only token NAMES and counts. Nothing writes to Mint.
 * Mounted on /profile, /workfiles and /assistant/profile.
 */
(function () {
  if (window.__mintProfileBlock) return;
  window.__mintProfileBlock = true;

  var ACCENTS = { teal: '#5eead4', sky: '#7dd3fc', green: '#86efac',
                  amber: '#fbbf24', rose: '#fb7185', violet: '#c4b5fd' };
  var DENSITY = { comfortable: { pad: '14px', gap: '10px' },
                  compact: { pad: '9px', gap: '7px' } };
  var FONTS = { s: '13px', m: '14px', l: '16px' };
  var PREF_KEYS = ['profile.avatar', 'profile.name', 'profile.handle', 'profile.role',
                   'profile.bio', 'profile.accent', 'profile.density', 'profile.font',
                   'profile.refresh', 'profile.panels'];
  var PANELS = [{ id: 'identity', label: 'identity of this host' },
                { id: 'glance', label: 'this machine, just now' },
                { id: 'ports', label: 'localhost listeners' },
                { id: 'cfg', label: 'settings on the server' }];

  var esc = function (v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };
  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }
  function chosenPanels() {
    var raw = lsGet('profile.panels', '');
    if (!raw) return PANELS.map(function (p) { return p.id; });
    try { return JSON.parse(raw); } catch (e) { return PANELS.map(function (p) { return p.id; }); }
  }
  function applyPrefs() {
    var acc = ACCENTS[lsGet('profile.accent', 'teal')] ? lsGet('profile.accent', 'teal') : 'teal';
    var den = DENSITY[lsGet('profile.density', 'comfortable')] ? lsGet('profile.density', 'comfortable') : 'comfortable';
    var fs = FONTS[lsGet('profile.font', 'm')] ? lsGet('profile.font', 'm') : 'm';
    document.documentElement.style.setProperty('--mpb-acc', ACCENTS[acc]);
    document.documentElement.style.setProperty('--mpb-pad', DENSITY[den].pad);
    document.documentElement.style.setProperty('--mpb-gap', DENSITY[den].gap);
    document.documentElement.style.setProperty('--mpb-fs', FONTS[fs]);
  }
  function css() {
    if (document.getElementById('mpbCss')) return;
    applyPrefs();
    var s = document.createElement('style');
    s.id = 'mpbCss';
    s.textContent =
      '.mpb{font:var(--mpb-fs,14px)/1.55 ui-monospace,Menlo,Consolas,monospace;color:#d6dae2;--mpb-acc:#5eead4}' +
      '.mpb h3{font-size:12px;letter-spacing:.6px;text-transform:uppercase;color:var(--mpb-acc);margin:16px 0 7px}' +
      '.mpb .mpbCard{border:1px solid #28303d;border-radius:9px;background:rgba(18,21,28,.82);padding:var(--mpb-pad,14px);margin:8px 0;overflow:auto}' +
      '.mpb table{border-collapse:collapse;width:100%}' +
      '.mpb td,.mpb th{text-align:left;padding:4px 9px 4px 0;border-bottom:1px solid #28303d;vertical-align:top}' +
      '.mpb th{color:#828a99;font-weight:600;font-size:11px}' +
      '.mpb .k{color:#828a99}.mpb .ok{color:#4ec9b0}.mpb .bad{color:#f48771}' +
      '.mpb a{color:var(--mpb-acc);text-decoration:none}.mpb a:hover{text-decoration:underline}' +
      '.mpb .mpbStats{display:flex;gap:9px;flex-wrap:wrap}' +
      '.mpb .mpbStat{border:1px solid #28303d;border-radius:7px;padding:7px 10px;min-width:105px}' +
      '.mpb .mpbStat b{display:block;font-size:15px;color:#4ec9b0}' +
      '.mpb .mpbStat span{font-size:10.5px;color:#828a99}' +
      '.mpb .mpbRoots{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0}' +
      '.mpb .mpbRoots a{border:1px solid #28303d;border-radius:999px;padding:3px 9px;font-size:11px}' +
      '.mpb .mpbRoots a.on{border-color:var(--mpb-acc);color:var(--mpb-acc)}' +
      '.mpb .mpbBlob{max-height:260px;overflow:auto;white-space:pre-wrap;word-break:break-word;background:#12151c;border:1px solid #28303d;border-radius:7px;padding:9px}' +
      '.mpb .mpbForm{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:var(--mpb-gap,10px)}' +
      '.mpb label.f{display:block;font-size:11px;color:#828a99}' +
      '.mpb input[type=text],.mpb select,.mpb textarea{width:100%;margin-top:3px;background:#12151c;border:1px solid #28303d;border-radius:6px;color:#d6dae2;padding:6px 8px;font:inherit}' +
      '.mpb textarea{min-height:54px;resize:vertical}' +
      '.mpb .mpbChecks{display:flex;gap:12px;flex-wrap:wrap;margin:6px 0}' +
      '.mpb .mpbChecks label{font-size:11.5px;color:#b8c1cf}' +
      '.mpb .mpbBtn{border:1px solid #28303d;background:#161b24;color:#d6dae2;border-radius:6px;padding:5px 11px;cursor:pointer;font:inherit}' +
      '.mpb .mpbBtn:hover{border-color:var(--mpb-acc);color:var(--mpb-acc)}' +
      '.mpb .mpbAvatar{width:48px;height:48px;border-radius:50%;border:1px solid var(--mpb-acc);object-fit:cover;background:#12151c;display:grid;place-items:center;color:var(--mpb-acc);font-size:17px;margin-bottom:8px}' +
      '.mpb .mpbNote{font-size:11px;color:#828a99;margin-top:8px}';
    document.head.appendChild(s);
  }
  function get(path, asText) {
    return fetch(path, { cache: 'no-store', credentials: 'same-origin' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status + ' on ' + path);
        return asText ? r.text() : r.json();
      });
  }
  function table(rows) {
    return rows && rows.length
      ? '<table><tbody>' + rows.join('') + '</tbody></table>'
      : '<span class="k">no data</span>';
  }
  function row(k, v) {
    return '<tr><td class="k">' + esc(k) + '</td><td>' + esc(v) + '</td></tr>';
  }
  function age(v) {
    if (typeof v !== 'number' || !isFinite(v)) return '-';
    if (v > 1e12) v = (Date.now() - v) / 1000;
    v = Math.max(0, Math.round(v));
    if (v < 60) return v + 's';
    if (v < 3600) return Math.round(v / 60) + 'm';
    if (v < 86400) return Math.round(v / 3600) + 'h';
    return Math.round(v / 86400) + 'd';
  }

  /* Mint's /tree is HTML, not JSON. Tree rows are /tree?path=..., blob rows
   * carry view=blob. The current root is plain text "<b>[thiscode]</b>", so
   * it is added explicitly instead of being read from a link. */
  function parseTree(html) {
    var doc = new DOMParser().parseFromString(html, 'text/html');
    var roots = [], rows = [];
    var chips = doc.querySelectorAll('a[href*="/tree?root="]');
    for (var i = 0; i < chips.length; i++) {
      var h = chips[i].getAttribute('href') || '';
      if (h.indexOf('path=') >= 0) continue;
      var name = (chips[i].textContent || '').trim();
      if (name && roots.indexOf(name) < 0) roots.push(name);
    }
    var rootsLine = doc.body ? doc.body.textContent.match(/roots:\s*\[([^\]]+)\]/) : null;
    if (rootsLine && roots.indexOf(rootsLine[1].trim()) < 0) roots.unshift(rootsLine[1].trim());
    var links = doc.querySelectorAll('a[href*="/tree?"]');
    for (var j = 0; j < links.length; j++) {
      var href = links[j].getAttribute('href') || '';
      if (href.indexOf('path=') < 0) continue;
      var cell = links[j].closest('tr');
      var tds = cell ? cell.querySelectorAll('td') : [];
      var kind = tds.length > 1 ? (tds[tds.length - 1].textContent || '').trim() : '';
      if (kind !== 'tree' && kind !== 'blob') continue;
      rows.push({ name: (links[j].textContent || '').trim().replace(/^[^\w]+\s*/, ''),
                  kind: kind, href: href });
    }
    var sub = doc.querySelector('p.sub');
    return { roots: roots, rows: rows,
             where: sub ? (sub.textContent || '').trim() : '' };
  }

  function mount(target, opts) {
    var root = typeof target === 'string' ? document.getElementById(target) : target;
    if (!root || root.__mpbMounted) return;
    root.__mpbMounted = true;
    css();
    var o = opts || {};
    var state = { root: 'thiscode', path: '', rows: [], roots: ['thiscode'] };
    root.className = 'mpb';
    root.innerHTML =
      '<div class="mpbCard"><b>mint profile · live from :8080 through this portal</b>' +
      '<div class="k">/profile here keeps its token tools; the Mint profile facts, the full ' +
      'profile.* settings and the tree/blob values are added below. Same-origin reads only — ' +
      'no page writes to Mint and no token value is rendered.</div>' +
      '<div style="margin-top:7px">' +
      '<a href="/profile">/profile</a> · <a href="/workfiles">/workfiles</a> · ' +
      '<a href="/tree">/tree</a> · ' +
      '<a href="http://localhost:8080/profile" target="_blank" rel="noopener">localhost:8080/profile</a>' +
      '</div></div>' +

      '<h3>your profile · this browser (all profile.* settings)</h3>' +
      '<div class="mpbCard"><div id="mpbAvatar" class="mpbAvatar"></div>' +
      '<div class="mpbForm">' +
      '<label class="f">name<input type="text" id="pfName" placeholder="display name"></label>' +
      '<label class="f">handle<input type="text" id="pfHandle" placeholder="@handle"></label>' +
      '<label class="f">role / title<input type="text" id="pfRole" placeholder="role"></label>' +
      '<label class="f">avatar URL or initials<input type="text" id="pfAvatar" placeholder="https://… or TH"></label>' +
      '<label class="f">accent<select id="pfAccent">' + Object.keys(ACCENTS).map(function (k) {
        return '<option value="' + k + '">' + k + '</option>'; }).join('') + '</select></label>' +
      '<label class="f">density<select id="pfDensity"><option value="comfortable">comfortable</option>' +
      '<option value="compact">compact</option></select></label>' +
      '<label class="f">text size<select id="pfFont"><option value="s">small</option>' +
      '<option value="m">medium</option><option value="l">large</option></select></label>' +
      '<label class="f">auto refresh<select id="pfRefresh"><option value="0">off</option>' +
      '<option value="15">every 15s</option><option value="30">every 30s</option>' +
      '<option value="60">every 60s</option></select></label>' +
      '</div>' +
      '<label class="f" style="margin-top:var(--mpb-gap,10px)">bio<textarea id="pfBio" placeholder="short bio"></textarea></label>' +
      '<div class="k" style="margin-top:8px">panels shown</div><div class="mpbChecks" id="pfPanels">' +
      PANELS.map(function (p) {
        return '<label><input type="checkbox" data-for="' + p.id + '"> ' + esc(p.label) + '</label>';
      }).join('') + '</div>' +
      '<div style="margin-top:8px;display:flex;gap:7px;flex-wrap:wrap">' +
      '<button type="button" class="mpbBtn" id="pfSave">save profile</button>' +
      '<button type="button" class="mpbBtn" id="pfReset">reset</button>' +
      '<span class="k" id="pfStatus"></span></div>' +
      '<div class="mpbNote">Stored in this origin’s localStorage under profile.avatar, name, ' +
      'handle, role, bio, accent, density, font, refresh and panels. A token is never written here.</div>' +
      '</div>' +

      '<h3>owner account · whatisthis@sara.com</h3><div class="mpbCard" id="mpbOwner">loading…</div>' +
      '<h3>identity of this host</h3><div class="mpbCard" id="mpbIdentity">loading…</div>' +
      '<h3>this machine, just now</h3><div class="mpbCard" id="mpbGlance">loading…</div>' +
      '<h3>every localhost live from /localhost.json</h3><div class="mpbCard" id="mpbPorts">loading…</div>' +
      '<h3>settings on the server, from /profile.json</h3><div class="mpbCard" id="mpbConfig">loading…</div>' +
      '<h3>blob tree · mint ' + esc(o.title || 'workfiles') + '</h3>' +
      '<div class="mpbCard" id="mpbTreeCard"><div class="mpbRoots" id="mpbRoots"></div>' +
      '<div class="k" id="mpbWhere"></div>' +
      '<div id="mpbTree">loading…</div><div id="mpbBlob"></div></div>';

    function $(id) { return root.querySelector('#' + id); }

    /* ---- the ten profile.* settings ---------------------------------- */
    function paintAvatar() {
      var v = lsGet('profile.avatar', ''), box = $('mpbAvatar');
      if (/^(https?:|data:image\/)/.test(v))
        box.innerHTML = '<img src="' + esc(v) + '" alt="avatar" style="width:48px;height:48px;border-radius:50%;object-fit:cover">';
      else
        box.textContent = (lsGet('profile.name', '') || v || '?').trim().slice(0, 2).toUpperCase();
    }
    function fillPrefs() {
      $('pfName').value = lsGet('profile.name', '');
      $('pfHandle').value = lsGet('profile.handle', '');
      $('pfRole').value = lsGet('profile.role', '');
      $('pfAvatar').value = /^(https?:|data:image\/)/.test(lsGet('profile.avatar', '')) ? lsGet('profile.avatar', '') : '';
      var initials = /^(https?:|data:image\/)/.test(lsGet('profile.avatar', '')) ? '' : lsGet('profile.avatar', '');
      $('pfAvatar').placeholder = 'https://… or ' + (initials || 'TH');
      $('pfBio').value = lsGet('profile.bio', '');
      $('pfAccent').value = ACCENTS[lsGet('profile.accent', 'teal')] ? lsGet('profile.accent', 'teal') : 'teal';
      $('pfDensity').value = DENSITY[lsGet('profile.density', 'comfortable')] ? lsGet('profile.density', 'comfortable') : 'comfortable';
      $('pfFont').value = FONTS[lsGet('profile.font', 'm')] ? lsGet('profile.font', 'm') : 'm';
      $('pfRefresh').value = lsGet('profile.refresh', '0');
      var on = chosenPanels();
      var boxes = root.querySelectorAll('#pfPanels input[data-for]');
      for (var i = 0; i < boxes.length; i++) boxes[i].checked = on.indexOf(boxes[i].dataset.for) >= 0;
      applyPrefs();
      paintAvatar();
      var shown = chosenPanels();
      $('mpbIdentity').parentNode.style.display = shown.indexOf('identity') >= 0 ? '' : 'none';
      $('mpbGlance').parentNode.style.display = shown.indexOf('glance') >= 0 ? '' : 'none';
      $('mpbPorts').parentNode.style.display = shown.indexOf('ports') >= 0 ? '' : 'none';
      $('mpbConfig').parentNode.style.display = shown.indexOf('cfg') >= 0 ? '' : 'none';
    }
    $('pfSave').dataset.action = 'saveProfile()';
    $('pfSave').addEventListener('click', function () {
      function val(id) { return $(id).value.trim(); }
      var avatar = val('pfAvatar');
      if (!/^(https?:|data:image\/)/.test(avatar)) {
        var initials = avatar.slice(0, 2).toUpperCase();
        avatar = initials;
      }
      lsSet('profile.name', val('pfName'));
      lsSet('profile.handle', val('pfHandle'));
      lsSet('profile.role', val('pfRole'));
      lsSet('profile.avatar', avatar);
      lsSet('profile.bio', val('pfBio'));
      lsSet('profile.accent', $('pfAccent').value);
      lsSet('profile.density', $('pfDensity').value);
      lsSet('profile.font', $('pfFont').value);
      lsSet('profile.refresh', $('pfRefresh').value);
      var picked = [];
      var boxes = root.querySelectorAll('#pfPanels input[data-for]:checked');
      for (var i = 0; i < boxes.length; i++) picked.push(boxes[i].dataset.for);
      lsSet('profile.panels', JSON.stringify(picked));
      fillPrefs();
      $('pfStatus').textContent = 'saved · ' + PREF_KEYS.filter(function (k) { return lsGet(k, '') !== ''; }).length + '/10 keys set';
    });
    $('pfReset').dataset.action = 'resetProfile()';
    $('pfReset').addEventListener('click', function () {
      PREF_KEYS.forEach(lsDel);
      fillPrefs();
      $('pfStatus').textContent = 'reset · back to defaults';
    });
    fillPrefs();

    /* ---- owner account (safe facts only) ----------------------------- */
    get('/api/profile/owner').then(function (d) {
      var a = d.account || {}, rows = [];
      ['email', 'name', 'role', 'created', 'last_login'].forEach(function (k) {
        if (a[k]) rows.push(row(k, a[k]));
      });
      rows.push(row('sessions total / active', (d.sessions || {}).total + ' / ' + (d.sessions || {}).active));
      rows.push(row('web tokens total / active', (d.tokens || {}).total + ' / ' + (d.tokens || {}).active));
      rows.push(row('web token names', (d.tokens || {}).names && d.tokens.names.length ? d.tokens.names.join(', ') : 'none'));
      rows.push(row('provider links', d.providers && d.providers.length ? d.providers.join(', ') : 'none'));
      rows.push(row('users in this box', d.user_count));
      rows.push(row('memory root', d.mem_root));
      rows.push(row('loopback / LAN', d.lan ? 'LAN' : 'loopback'));
      $('mpbOwner').innerHTML = table(rows) +
        '<div class="mpbNote">Names and counts only. Session ids, hashes, salts and token values are' +
        ' deliberately not returned by /api/profile/owner.</div>';
    }).catch(function (e) {
      $('mpbOwner').innerHTML = '<span class="bad">/api/profile/owner — ' + esc(e.message) +
        '</span><div class="mpbNote">The portal must be restarted after the route was added.</div>';
    });

    get('/whoami.json').then(function (d) {
      var h = d.host || {}, rows = [];
      ['user', 'uid', 'home', 'host', 'cwd', 'login_shell'].forEach(function (k) {
        if (h[k] !== undefined) rows.push(row(k, h[k]));
      });
      Object.keys(d.Thiscode || {}).forEach(function (k) {
        rows.push(row('Thiscode ' + k, d.Thiscode[k]));
      });
      $('mpbIdentity').innerHTML = table(rows);
    }).catch(function (e) {
      $('mpbIdentity').innerHTML = '<span class="bad">/whoami.json — ' + esc(e.message) + '</span>';
    });

    Promise.all([
      get('/ubuntu.json').catch(function () { return null; }),
      get('/ops.json').catch(function () { return null; }),
      get('/engine.json').catch(function () { return null; }),
      get('/forge/pages').catch(function () { return null; })
    ]).then(function (a) {
      var cards = [], u = a[0] || {};
      if (u.system) {
        if (u.system.uptime) cards.push([u.system.uptime, 'uptime']);
        if (u.system.hostname) cards.push([u.system.hostname, 'hostname']);
        if (u.system.disk) cards.push([u.system.disk.split(/\s+/).pop(), 'disk mount']);
      }
      if (u.services && u.services.length)
        cards.push([u.services.filter(function (s) { return s.state === 'active'; }).length + '/' +
                    u.services.length, 'services active']);
      if (u.memory && u.memory.usedPct !== undefined)
        cards.push([u.memory.usedPct + '%', 'memory used']);
      if (a[2]) cards.push([a[2].ms + ' ms', a[2].healthy ? 'engine online' : 'engine down']);
      if (a[1] && a[1].backend) cards.push([age(a[1].backend.uptime), 'frontend uptime']);
      if (a[3] && typeof a[3].count === 'number') cards.push([a[3].count, 'pages wired']);
      $('mpbGlance').innerHTML = cards.length
        ? '<div class="mpbStats">' + cards.map(function (c) {
            return '<div class="mpbStat"><b>' + esc(c[0]) + '</b><span>' + esc(c[1]) + '</span></div>';
          }).join('') + '</div>'
        : '<span class="bad">no live panel answered</span>';
    });

    get('/localhost.json').then(function (d) {
      var rows = [], ls = (d.mint && d.mint.listeners) || [];
      rows.push(row('mint listeners', d.mint && d.mint.count));
      ls.forEach(function (r) { rows.push(row(r.port + ' · ' + r.bind, r.what)); });
      var wp = (d.windows && d.windows.ports) || [];
      wp.forEach(function (r) {
        rows.push(row('win ' + r.port, r.what + ' · ' +
          (r.reachable_from_mint ? 'reachable from mint' : 'not reachable')));
      });
      $('mpbPorts').innerHTML = table(rows);
    }).catch(function (e) {
      $('mpbPorts').innerHTML = '<span class="bad">/localhost.json — ' + esc(e.message) + '</span>';
    });

    get('/profile.json').then(function (d) {
      var c = (d && d.config) || {}, rows = [];
      Object.keys(c.defaults || {}).forEach(function (k) {
        rows.push(row('default · ' + k, JSON.stringify(c.defaults[k])));
      });
      Object.keys(c.machines || {}).forEach(function (m) {
        var pages = (c.machines[m] && c.machines[m].pages) || {};
        Object.keys(pages).forEach(function (p) {
          rows.push(row(m + ' · ' + p, JSON.stringify(pages[p])));
        });
      });
      $('mpbConfig').innerHTML = table(rows);
    }).catch(function (e) {
      $('mpbConfig').innerHTML = '<span class="bad">/profile.json — ' + esc(e.message) + '</span>';
    });

    function paintRoots() {
      $('mpbRoots').innerHTML = state.roots.map(function (r) {
        return '<a href="#" data-root="' + esc(r) + '" class="' +
               (r === state.root ? 'on' : '') + '">' + esc(r) + '</a>';
      }).join('');
    }
    function loadTree() {
      $('mpbTree').textContent = 'reading /tree…';
      var url = '/tree?root=' + encodeURIComponent(state.root);
      if (state.path) url += '&path=' + encodeURIComponent(state.path);
      get(url, true).then(function (html) {
        var t = parseTree(html);
        if (t.roots.length) state.roots = t.roots;
        state.rows = t.rows;
        $('mpbWhere').textContent = t.where + (state.path ? ' · path=' + state.path : '');
        var back = state.path
          ? '<div style="margin-bottom:6px"><a href="#" data-root="' + esc(state.root) +
            '" data-clear="1">← root</a></div>' : '';
        $('mpbTree').innerHTML = back + table(t.rows.map(function (r) {
          var attr = r.kind === 'blob' ? 'data-blob' : 'data-dir';
          var val = r.kind === 'blob' ? r.href : r.name;
          return '<tr><td><a href="#" ' + attr + '="' + esc(val) + '">' + esc(r.name) +
                 '</a></td><td class="k">' + esc(r.kind) + '</td></tr>';
        }));
        paintRoots();
      }).catch(function (e) {
        $('mpbTree').innerHTML = '<span class="bad">/tree — ' + esc(e.message) + '</span>';
      });
    }
    function showBlob(href) {
      $('mpbBlob').innerHTML = '<div class="k">reading blob…</div>';
      get(href, true).then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var pre = doc.querySelector('pre');
        var text = pre ? pre.textContent : '(no pre block in blob view)';
        $('mpbBlob').innerHTML = '<h3>blob value</h3><div class="mpbBlob">' +
          esc(text.slice(0, 12000)) + '</div>' +
          (text.length > 12000 ? '<div class="k">truncated</div>' : '');
      }).catch(function (e) {
        $('mpbBlob').innerHTML = '<span class="bad">blob — ' + esc(e.message) + '</span>';
      });
    }
    root.addEventListener('click', function (ev) {
      var a = ev.target.closest('[data-root],[data-dir],[data-blob]');
      if (!a) return;
      ev.preventDefault();
      if (a.dataset.root) {
        state.root = a.dataset.root;
        state.path = '';
        $('mpbBlob').innerHTML = '';
        loadTree();
        return;
      }
      if (a.dataset.dir) { state.path = a.dataset.dir; $('mpbBlob').innerHTML = ''; loadTree(); return; }
      if (a.dataset.blob) showBlob(a.dataset.blob);
    });
    paintRoots();
    loadTree();
  }

  window.mintProfileBlock = { mount: mount, parseTree: parseTree, PREF_KEYS: PREF_KEYS };
  document.addEventListener('DOMContentLoaded', function () {
    var auto = document.querySelectorAll('[data-mint-profile]');
    for (var i = 0; i < auto.length; i++) mount(auto[i]);
  });
})();
