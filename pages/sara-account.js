/* SARA account — per-user login, own tokens, own memory (2026-09-26) */
(function () {
  'use strict';
  if (window.__saraAccount) return;
  window.__saraAccount = { open: openDlg, close: closeDlg, refresh: refresh };

  var CSS = [
    '#saraAccountDlg{position:fixed;inset:0;z-index:9994;display:none;align-items:center;justify-content:center;',
    'background:rgba(0,0,0,.64);backdrop-filter:blur(4px);padding:20px}',
    '#saraAccountDlg.open{display:flex}',
    '#saraAccountDlg .dlg{width:min(680px,95vw);max-height:88vh;overflow:auto;position:relative}',
    '#saraAccountDlg .x{position:absolute;top:10px;right:12px;background:transparent;border:0;color:#7a8698;',
    'font-size:20px;cursor:pointer;line-height:1;padding:4px 8px;border-radius:6px}',
    '#saraAccountDlg .x:hover{color:#fff;background:rgba(255,255,255,.07)}',
    '#saraAccount{background:linear-gradient(160deg,rgba(18,24,38,.98),rgba(10,14,22,.98));',
    'border:1px solid #26314a;border-radius:16px;padding:18px;margin:0 0 20px}',
    '#saraAccount h3{margin:0 0 4px;font-size:16px;color:#e6edf8;letter-spacing:.3px}',
    '#saraAccount .sub{font-size:11.5px;color:#7a8698;margin-bottom:14px;line-height:1.6}',
    '#saraAccount .row2{display:flex;gap:10px;flex-wrap:wrap}',
    '#saraAccount .col{flex:1;min-width:210px}',
    '#saraAccount label{display:block;font-size:10.5px;letter-spacing:1.3px;text-transform:uppercase;color:#5f6b7e;margin:0 0 5px}',
    '#saraAccount input{width:100%;background:#0a1220;border:1px solid #26314a;color:#dbe4f4;',
    'border-radius:8px;padding:9px 11px;font:13px/1.3 "Segoe UI",system-ui,sans-serif;margin-bottom:10px}',
    '#saraAccount input:focus{outline:none;border-color:#4d9fff}',
    '#saraAccount button{background:#1d3a63;border:1px solid #2f5a94;color:#cfe2ff;border-radius:8px;',
    'padding:9px 15px;font:600 12.5px/1 "Segoe UI",system-ui,sans-serif;cursor:pointer;transition:.14s}',
    '#saraAccount button:hover{background:#27508c;border-color:#4d9fff;color:#fff}',
    '#saraAccount button.alt{background:#173a2c;border-color:#2f6b4f;color:#bdf0d6}',
    '#saraAccount button.alt:hover{background:#1d5540}',
    '#saraAccount .msg{margin-top:10px;font-size:12px;line-height:1.6;min-height:17px}',
    '#saraAccount .msg.ok{color:#5eead4}',
    '#saraAccount .msg.err{color:#f48771}',
    '#saraAccount .who{display:flex;align-items:center;gap:11px;padding:12px;border:1px solid #26314a;',
    'border-radius:11px;background:rgba(94,234,212,.05);margin-bottom:14px;flex-wrap:wrap}',
    '#saraAccount .who .av{width:38px;height:38px;border-radius:50%;display:grid;place-items:center;',
    'background:linear-gradient(145deg,#2b4a7d,#16233a);color:#cfe2ff;font-weight:700;font-size:15px}',
    '#saraAccount .who .id b{display:block;font-size:13.5px;color:#e6edf8}',
    '#saraAccount .who .id span{font-size:11px;color:#7a8698}',
    '#saraAccount .meta{margin-left:auto;text-align:right;font-size:10.5px;color:#5f6b7e;line-height:1.7}',
    '#saraAccount .meta code{color:#8fb6ff}',
    '#saraAccount table{width:100%;border-collapse:collapse;margin-top:12px;font-size:12px}',
    '#saraAccount th{text-align:left;font-size:10px;letter-spacing:1.2px;text-transform:uppercase;color:#5f6b7e;',
    'padding:6px 8px;border-bottom:1px solid #1e2636}',
    '#saraAccount td{padding:8px;border-bottom:1px solid #161d2b;color:#c3ccdb;vertical-align:middle}',
    '#saraAccount td.mono{font:11.5px "JetBrains Mono","Kanit","Noto Sans Thai","Segoe UI","Leelawadee UI",Tahoma,monospace;color:#8fb6ff;word-break:break-all}',
    '#saraAccount .off{opacity:.45}',
    '#saraAccount .pill{display:inline-block;padding:2px 8px;border-radius:99px;font-size:10px;',
    'background:rgba(94,234,212,.14);color:#5eead4;border:1px solid rgba(94,234,212,.35)}',
    '#saraAccount .pill.no{background:rgba(244,135,113,.12);color:#f48771;border-color:rgba(244,135,113,.35)}',
    '#saraAccount .miniact{border:0;background:transparent;color:#8fb6ff;cursor:pointer;font-size:11.5px;padding:2px 6px}',
    '#saraAccount .miniact:hover{color:#fff;text-decoration:underline}',
    '@media(max-width:600px){#saraAccount .meta{margin-left:0;text-align:left}}'
  ].join('');

  function api(method, path, body) {
    return fetch(path, {
      method: method,
      credentials: 'same-origin',
      headers: body ? { 'content-type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) { return r.json().catch(function () { return {}; }); });
  }

  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[<>&"']/g, function (c) {
      return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  var st = { user: null, tokens: [], mem: '', users: 0, logged: false, providers: [] };
  var PROVIDERS = ['github', 'gitlab', 'azure', 'google', 'zapier', 'url'];
  var PROVIDER_HINT = {
    github: 'ghp_... or github_pat_...',
    gitlab: 'glpat-...',
    azure: 'Azure DevOps / Entra token',
    google: 'AIza... or service account key',
    zapier: 'webhook key or full URL',
    url: 'https://endpoint/for/this/user'
  };

  function loadMe() {
    return api('GET', '/api/user/me').then(function (j) {
      st.logged = !!j.logged_in;
      st.user = j.user || null;
      st.mem = j.mem_root || '';
      st.users = j.user_count || 0;
      return j;
    });
  }
  function loadTokens() {
    if (!st.logged) { st.tokens = []; return Promise.resolve(); }
    return api('GET', '/api/user/tokens').then(function (j) { st.tokens = (j && j.tokens) || []; });
  }
  function loadProviders() {
    if (!st.logged) { st.providers = []; return Promise.resolve(); }
    return api('GET', '/api/user/providers').then(function (j) { st.providers = (j && j.connected) || []; });
  }

  function tokenTable() {
    if (!st.tokens.length) return '<p class="sub" style="margin:10px 0 0">ยังไม่มี token ของคุณ · กด "สร้าง token ของฉัน" ด้านบน</p>';
    var rows = st.tokens.map(function (t, i) {
      return '<tr class="' + (t.active ? '' : 'off') + '">' +
        '<td>' + esc(t.name) + '</td>' +
        '<td class="mono">' + esc(t.hint) + '</td>' +
        '<td>' + esc((t.created || '').slice(0, 10)) + '</td>' +
        '<td>' + (t.active ? '<span class="pill">active</span>' : '<span class="pill no">revoked</span>') + '</td>' +
        '<td style="text-align:right;white-space:nowrap">' +
          (t.active ? '<button class="miniact" data-revoke="' + i + '">revoke</button>' : '') +
        '</td></tr>';
    }).join('');
    return '<table><thead><tr><th>ชื่อ</th><th>token</th><th>สร้าง</th><th>สถานะ</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>';
  }

  function providerSection() {
    var set = {};
    st.providers.forEach(function (p) { set[p.provider] = p; });
    var rows = PROVIDERS.map(function (name) {
      var c = set[name];
      return '<tr>' +
        '<td><b>' + name + '</b></td>' +
        '<td class="mono">' + (c ? esc(c.mask) + (c.url ? ' · ' + esc(c.url) : '') : '<span class="off">not set</span>') + '</td>' +
        '<td><input data-provin="' + name + '" placeholder="' + esc(PROVIDER_HINT[name]) + '" autocomplete="off" spellcheck="false"></td>' +
        '<td style="text-align:right;white-space:nowrap">' +
          '<button class="miniact" data-provsave="' + name + '">save</button>' +
          (c ? '<button class="miniact" data-provdel="' + name + '">remove</button>' : '') +
        '</td></tr>';
    }).join('');
    return '<h3 style="margin-top:18px;font-size:13.5px;color:#e6edf8">provider tokens</h3>' +
      '<p class="sub" style="margin-bottom:4px">paste a token for each service you want the portal to sign in with — ' +
      'stored per account and never sent back in full (masked only).</p>' +
      '<table><thead><tr><th>provider</th><th>stored</th><th>token / url</th><th></th></tr></thead><tbody>' +
      rows + '</tbody></table>';
  }

  function render() {
    var el = document.getElementById('saraAccount');
    if (!el) return;
    if (st.logged && st.user) {
      var initials = String(st.user.name || st.user.email).trim().slice(0, 2).toUpperCase();
      el.innerHTML =
        '<h3>บัญชีของฉัน</h3>' +
        '<p class="sub">ทุกคนใช้ของของตัวเอง — token และข้อมูลของคุณถูกแยกเก็บตามอีเมล</p>' +
        '<div class="who"><div class="av">' + esc(initials) + '</div>' +
          '<div class="id"><b>' + esc(st.user.name || st.user.email) + '</b><span>' + esc(st.user.email) + '</span></div>' +
          '<div class="meta">token ของฉัน <b>' + st.tokens.filter(function (t) { return t.active; }).length + '</b> ใช้งาน<br>' +
            'ที่เก็บ <code>' + esc(st.mem) + '</code><br>สมาชิกทั้งหมด ' + st.users + ' คน</div>' +
        '</div>' +
        '<div class="row2">' +
          '<div class="col"><label>สร้าง token ของฉัน</label>' +
            '<input id="accTokName" placeholder="เช่น laptop · phone · tablet" maxlength="40">' +
            '<button id="accMkTok">สร้าง token ของฉัน</button></div>' +
          '<div class="col"><label>บัญชี</label><input id="accEmailRO" readonly value="' + esc(st.user.email) + '">' +
            '<button class="alt" id="accLogout">ออกจากระบบ</button></div>' +
        '</div>' +
        tokenTable() +
        providerSection() +
        '<p class="sub" style="margin-top:10px">ใช้ token ตัวเองเปิดจากเครื่องอื่น: <code>/page?token=TOKEN</code> · หรือล็อกอินแล้วใช้ session นี้ได้เลย</p>' +
        '<p class="msg" id="accMsg"></p>';
      return;
    }
    el.innerHTML =
      '<h3>เข้าสู่ระบบ · สร้างบัญชีของตัวเอง</h3>' +
      '<p class="sub">หน้าแรกคือจุดเริ่มต้นของ login — สร้างบัญชีแล้วระบบจะออก token ส่วนตัวให้ เก็บไว้ที่ ' +
        '<code>' + esc(st.mem || 'E:\\sara_memory') + '</code> ไม่ปะปนกับของคนอื่น</p>' +
      '<div class="row2">' +
        '<div class="col"><label>อีเมล</label><input id="accEmail" type="email" placeholder="you@sara.com" autocomplete="username">' +
          '<label>รหัสผ่าน</label><input id="accPass" type="password" placeholder="อย่างน้อย 6 ตัว" autocomplete="current-password">' +
          '<button id="accLogin">เข้าสู่ระบบ</button> ' +
          '<button class="alt" id="accReg">สร้างบัญชีใหม่</button></div>' +
        '<div class="col"><label>ชื่อที่แสดง (ตอนสร้างบัญชี)</label><input id="accName" placeholder="ชื่อของคุณ" maxlength="40">' +
          '<label>อีเมลของคุณคือ</label><input readonly value="ใช้กับทุกหน้า · LAN ฟรี">' +
          '<p class="sub" style="margin-top:6px">สมัครแล้วจะได้ token แรกทันที ใช้เปิดหน้าเว็บจากอินเทอร์เน็ตหรือเครื่องอื่นได้</p></div>' +
      '</div>' +
      '<p class="msg" id="accMsg"></p>';
  }

  function msg(text, kind) {
    var m = document.getElementById('accMsg');
    if (m) { m.textContent = text; m.className = 'msg ' + (kind || ''); }
  }

  function refresh() {
    return loadMe().then(loadTokens).then(loadProviders).then(render);
  }

  function showToken(t) {
    var box = document.getElementById('tokenToast');
    if (!box) {
      box = document.createElement('div');
      box.id = 'tokenToast';
      box.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:99999;max-width:440px;background:#12231a;border:1px solid #2ea043;color:#d7f5df;padding:14px 16px;border-radius:10px;font:13px/1.6 ui-monospace,monospace;box-shadow:0 10px 34px #000a;';
      document.body.appendChild(box);
    }
    box.innerHTML = '<b>WEB TOKEN - saved in this browser forever</b><br><code style="word-break:break-all">' + esc(t) + '</code><br><small>Copied to clipboard. Use as x-web-token or ?token=.</small>';
    if (navigator.clipboard) navigator.clipboard.writeText(t).catch(function () { });
  }

  function afterLogin(j, what) {
    if (!j || !j.ok) return msg((j && j.error) || 'login failed', 'err');
    if (j.token) {
      msg('Logged in. Web token shown in the notification.', 'ok');
      showToken(j.token);
    } else {
      msg('Logged in as ' + ((j.user && (j.user.name || j.user.email)) || 'user'), 'ok');
    }
    return refresh();
  }

  if (/[?&]login_token=1/.test(location.search)) {
    fetch('/api/user/web-token', { credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (j && j.ok && j.token) showToken(j.token); })
      .catch(function () { });
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t.closest) return;
    var el = document.getElementById('saraAccount');
    if (!el || !el.contains(t)) return;

    if (t.id === 'accLogin') {
      api('POST', '/api/user/login', {
        email: (document.getElementById('accEmail') || {}).value,
        password: (document.getElementById('accPass') || {}).value
      }).then(function (j) { return afterLogin(j, 'login'); });
    } else if (t.id === 'accReg') {
      api('POST', '/api/user/register', {
        email: (document.getElementById('accEmail') || {}).value,
        name: (document.getElementById('accName') || {}).value,
        password: (document.getElementById('accPass') || {}).value
      }).then(function (j) { return afterLogin(j, 'register'); });
    } else if (t.id === 'accLogout') {
      api('POST', '/api/user/logout').then(function () { msg('ออกจากระบบแล้ว', 'ok'); return refresh(); });
    } else if (t.id === 'accMkTok') {
      var nameInput = document.getElementById('accTokName');
      api('POST', '/api/user/token', { name: (nameInput && nameInput.value) || '' }).then(function (j) {
        if (!j || !j.ok) return msg((j && j.error) || 'สร้างไม่สำเร็จ', 'err');
        if (navigator.clipboard) navigator.clipboard.writeText(j.token).catch(function () { });
        return refresh().then(function () { msg('สร้าง token แล้ว (คัดลอกให้แล้ว): ' + j.token, 'ok'); });
      });
    } else if (t.dataset && t.dataset.revoke !== undefined) {
      var tk = st.tokens[Number(t.dataset.revoke)];
      if (!tk) return;
      api('POST', '/api/user/token/revoke', { id: tk.id }).then(function (j) {
        if (!j || !j.ok) return msg((j && j.error) || 'ยกเลิกไม่สำเร็จ', 'err');
        return refresh().then(function () { msg('ยกเลิก token ' + tk.name + ' แล้ว', 'ok'); });
      });
    } else if (t.dataset && t.dataset.provsave) {
      var provName = t.dataset.provsave;
      var provInput = document.querySelector('input[data-provin="' + provName + '"]');
      var provVal = provInput ? String(provInput.value || '').trim() : '';
      if (!provVal) return msg('ใส่ token ของ ' + provName + ' ก่อนกด save', 'err');
      api('POST', '/api/user/providers/save', { provider: provName, value: provVal }).then(function (j) {
        if (!j || !j.ok) return msg((j && j.error) || 'save ไม่สำเร็จ', 'err');
        return refresh().then(function () { msg('บันทึก ' + provName + ' แล้ว · ' + j.connected.mask, 'ok'); });
      });
    } else if (t.dataset && t.dataset.provdel) {
      var provDel = t.dataset.provdel;
      api('POST', '/api/user/providers/remove', { provider: provDel }).then(function (j) {
        if (!j || !j.ok) return msg((j && j.error) || 'ลบไม่สำเร็จ', 'err');
        return refresh().then(function () { msg('ลบ ' + provDel + ' แล้ว', 'ok'); });
      });
    } else if (t.dataset && t.dataset.copy) {
      var v = t.dataset.copy;
      if (navigator.clipboard) navigator.clipboard.writeText(v).then(function () { msg('คัดลอก token แล้ว', 'ok'); });
    }
  });

  function openDlg() {
    var d = document.getElementById('saraAccountDlg');
    if (!d) return;
    d.classList.add('open');
    refresh();
  }
  function closeDlg() {
    var d = document.getElementById('saraAccountDlg');
    if (d) d.classList.remove('open');
    if (location.hash === '#account') history.replaceState(null, '', location.pathname + location.search);
  }

  function mount() {
    var css = document.createElement('style');
    css.textContent = CSS;
    document.head.appendChild(css);

    if (!document.getElementById('saraAccountDlg')) {
      var d = document.createElement('div');
      d.id = 'saraAccountDlg';
      d.innerHTML = '<div class="dlg"><button class="x" type="button" title="ปิด">×</button>' +
        '<div id="saraAccount"></div></div>';
      document.body.appendChild(d);
      d.querySelector('.x').addEventListener('click', closeDlg);
      d.addEventListener('click', function (e) { if (e.target === d) closeDlg(); });
    }
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDlg(); });
    document.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('[data-sara-account]')) { e.preventDefault(); openDlg(); }
    });
    if (location.hash === '#account') setTimeout(openDlg, 120);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
