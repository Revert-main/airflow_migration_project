/* SARA side rail — redesigned page tools (2026-09-26)
   Replaces the old top-right bar + FAB dock with one grouped rail.
   Kit features (slides / flash / status modal) are reused by dispatching
   clicks to the hidden kit buttons, so no logic is duplicated. */
(function () {
  'use strict';
  if (window.__saraSide) return;
  // Allow page to opt-out via <meta name="sara-side" content="off">
  if (document.querySelector('meta[name="sara-side"][content="off"]')) return;
  window.__saraSide = true;

  var KEY = 'saraSideOpen';
  var GROUPS = [
    { g: 'บัญชี · account', items: [
      { i: '☺', t: 'เข้าสู่ระบบ / สมัคร', d: 'บัญชีของฉัน', k: 'acc' },
      { i: '⚿', t: 'token ของฉัน', d: 'สร้าง · คัดลอก · ยกเลิก', k: 'acc' },
      { i: '⇥', t: 'คู่มือ API', d: 'docs ฉบับอ่านง่าย', h: '/docs-manual' }
    ]},
    { g: 'หน้านี้ · page', items: [
      { i: '↻', t: 'รีเฟรช', d: 'reload ข้อมูลในหน้า', k: 'kit', a: 'saraTbReload' },
      { i: '⧉', t: 'คัดลอกลิงก์', d: 'copy URL + title', k: 'kit', a: 'saraTbCopy' },
      { i: '⤓', t: 'ส่งออก JSON', d: 'export page data', k: 'kit', a: 'saraTbExport' },
      { i: '⎙', t: 'พิมพ์หน้านี้', d: 'print / save PDF', k: 'fn', a: 'print' },
      { i: '⛶', t: 'เต็มจอ', d: 'fullscreen', k: 'fn', a: 'fs' }
    ]},
    { g: 'ไปที่ · go', items: [
      { i: '⌂', t: 'Home', d: 'หน้าแรก', h: '/' },
      { i: '▦', t: 'Hub', d: 'เครื่องมือทั้งหมด', h: '/hub' },
      { i: '☰', t: 'คู่มือ', d: 'คู่มือ 16 บท', h: '/guide' },
      { i: '⚙', t: 'Ops', d: 'เซิร์ฟเวอร์ + restart', h: '/ops' },
      { i: '▤', t: 'Console', d: '8 แท็บ + log', h: '/console' },
      { i: '◈', t: 'System', d: 'health · skills', h: '/system' },
      { i: '⚒', t: 'Tools', d: 'ports · logs · scan', h: '/tools' }
    ]},
    { g: 'งานหลัก · work', items: [
      { i: '✦', t: 'Bot AI', d: 'แชท + memory', h: '/bot' },
      { i: '>_', t: 'opencode', d: 'AI gateway', h: '/opencode' },
      { i: '✉', t: 'Mail', d: 'inbox · gateway', h: '/mail' },
      { i: '⌕', t: 'Files', d: 'ค้นหาไฟล์', h: '/files' },
      { i: '⌨', t: 'IDE', d: 'code studio', h: '/ide' },
      { i: '⇅', t: 'FTP', d: 'browse · upload', h: '/ftp' },
      { i: '⛁', t: 'API DB', d: 'ตาราง + chart', h: '/apidb' },
      { i: 'ε', t: 'E: Storage', d: 'ไฟล์บน E:', h: '/estore' }
    ]},
    { g: 'ระบบ · system', items: [
      { i: '⌂', t: 'Ops', d: 'ทุกบริการ + เครื่องมือ + RAM', h: '/ops' },
      { i: '▤', t: 'Local', d: 'ค่าดิบ + เฟรมแวร์ที่อัปเดตได้', h: '/local' },
      { i: '≋', t: 'Airflow', d: 'UI ผ่าน portal', h: '/airflow' },
      { i: '▤', t: 'Airflow Board', d: 'DAGs · pools', h: '/airflow-board' },
      { i: '▣', t: 'Airflow Control', d: 'run · pause · pools · logs', h: '/control' },
      { i: '☁', t: 'GS deploy', d: 'pipeline', h: '/gs' },
      { i: '⌘', t: 'PS1 server', d: 'PowerShell', h: '/ps1' },
      { i: '⧗', t: 'Run JS', d: 'รันโค้ดชั่วคราว', h: '/runjs' },
      { i: '⛨', t: 'Security scan', d: 'มัลแวร์ · tracker', h: '/security-scan' },
      { i: '✓', t: 'HTML check', d: 'ตรวจทุกหน้า', h: '/htmlcheck' },
      { i: '⚑', t: 'Bugs', d: 'รายงานบั๊ก (LAN)', h: '/bugs' }
    ]},
    { g: 'มุมมอง · view', items: [
      { i: '▶', t: 'สไลด์ถัดไป', d: 'เลื่อน hero', k: 'kit', a: 'fabSlide' },
      { i: '⚡', t: 'Flash FX', d: 'เอฟเฟกต์กระพริบ', k: 'kit', a: 'fabFlash' },
      { i: '◴', t: 'สถานะระบบ', d: 'kit status modal', k: 'kit', a: 'fabStatus' },
      { i: '☰', t: 'เครื่องมือเดิม', d: 'tool dock เดิมของ kit', k: 'kit', a: 'fabTools' },
      { i: '✉', t: 'ผู้ช่วย', d: 'help bot', k: 'el', a: 'helpBotOrb' }
    ]}
  ];

  var CSS = [
    '#saraToolsBar,#saraDock{display:none !important}',
    '#saraRail{position:fixed;right:0;top:50%;transform:translateY(-50%);z-index:9993;',
    'font-family:"Segoe UI",system-ui,sans-serif;display:flex;align-items:stretch}',
    '#saraRail .tab{writing-mode:vertical-rl;text-orientation:mixed;cursor:pointer;',
    'background:linear-gradient(180deg,#141a26,#0d1119);color:#8fb6ff;border:1px solid #26314a;border-right:0;',
    'border-radius:11px 0 0 11px;padding:13px 7px;font-size:11.5px;letter-spacing:2.4px;',
    'display:flex;align-items:center;gap:9px;box-shadow:-6px 0 22px rgba(0,0,0,.42);transition:.16s}',
    '#saraRail .tab:hover{color:#fff;background:linear-gradient(180deg,#1b2740,#101725)}',
    '#saraRail .tab .dot{width:7px;height:7px;border-radius:50%;background:#4ec9b0;box-shadow:0 0 9px #4ec9b0}',
    '#saraRail .panel{width:0;overflow:hidden;transition:width .2s ease;',
    'background:linear-gradient(180deg,rgba(18,22,31,.98),rgba(11,14,20,.98));',
    'border:1px solid #26314a;border-right:0;border-radius:11px 0 0 11px;',
    'box-shadow:-14px 0 40px rgba(0,0,0,.5);max-height:88vh;overflow:auto}',
    '#saraRail.open .panel{width:314px}',
    '#saraRail .ph{display:flex;align-items:center;gap:8px;padding:11px 13px;border-bottom:1px solid #1e2636;position:sticky;top:0;',
    'background:rgba(15,19,27,.97);backdrop-filter:blur(6px);z-index:2}',
    '#saraRail .ph b{font-size:12.5px;color:#dfe6f2;letter-spacing:.4px}',
    '#saraRail .ph span{font-size:10px;color:#6b7688;margin-left:auto}',
    '#saraRail .grp{padding:9px 11px 3px}',
    '#saraRail .grp>h4{font-size:9.5px;letter-spacing:1.6px;text-transform:uppercase;color:#5f6b7e;margin:0 0 6px}',
    '#saraRail .row{display:flex;align-items:center;gap:9px;width:100%;text-align:left;cursor:pointer;',
    'background:transparent;border:1px solid transparent;border-radius:8px;padding:7px 8px;color:#c3ccdb;',
    'font:inherit;font-size:12.5px;transition:.13s;text-decoration:none}',
    '#saraRail .row:hover{background:rgba(108,158,255,.10);border-color:#2c3a55;color:#fff}',
    '#saraRail .row .ic{width:24px;height:24px;flex:none;border-radius:6px;display:grid;place-items:center;',
    'background:rgba(108,158,255,.10);color:#8fb6ff;font-size:12px}',
    '#saraRail .row .tx{min-width:0}',
    '#saraRail .row .tt{display:block;font-weight:600;line-height:1.25}',
    '#saraRail .row .dd{display:block;font-size:10.5px;color:#6f7b8d;line-height:1.3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '#saraRail .ft{padding:9px 13px;border-top:1px solid #1e2636;font-size:10px;color:#5f6b7e;line-height:1.6}',
    '#saraRail .ft b{color:#8fb6ff;font-weight:600}',
    '@media(max-width:560px){#saraRail .panel{width:0}#saraRail.open .panel{width:270px}#saraRail .tab{font-size:10.5px;padding:11px 5px}}',
    '@media print{#saraRail,#saraDock,#saraToolsBar,#saraClock,#helpBotRoot{display:none !important}}'
  ].join('');

  var st = document.createElement('style');
  st.id = 'sara-side-css';
  st.textContent = CSS;
  document.head.appendChild(st);

  function go(href) { location.href = href; }
  function runAction(it) {
    if (it.h) return go(it.h);
    if (it.k === 'acc') {
      if (window.__saraAccount && window.__saraAccount.open) window.__saraAccount.open();
      else location.href = '/#account';
      return;
    }
    if (it.k === 'el' || it.k === 'kit') {
      var el = document.getElementById(it.a);
      if (el) el.click();
      return;
    }
    if (it.a === 'print') return window.print();
    if (it.a === 'fs') {
      if (!document.fullscreenElement) { (document.documentElement.requestFullscreen || function () {}).call(document.documentElement); }
      else if (document.exitFullscreen) document.exitFullscreen();
    }
  }

  var rail = document.createElement('div');
  rail.id = 'saraRail';
  var html = '<button class="tab" type="button" aria-label="เครื่องมือ"><span class="dot"></span> SARA TOOLS</button>' +
    '<div class="panel"><div class="ph"><b>เครื่องมือ</b><span>Alt+K</span></div>';
  var hasKit = !!window.__saraKit;
  GROUPS.forEach(function (grp) {
    var list = grp.items.filter(function (it) { return !(it.k === 'kit' && !hasKit); });
    if (!list.length) return;
    html += '<div class="grp"><h4>' + grp.g + '</h4>';
    list.forEach(function (it) {
      var tag = it.h ? 'a' : 'button';
      var attr = it.h ? ' href="' + it.h + '"' : ' type="button"';
      html += '<' + tag + ' class="row"' + attr + ' data-i="' + grp.g + '|' + it.t + '">' +
        '<span class="ic">' + it.i + '</span><span class="tx">' +
        '<span class="tt">' + it.t + '</span><span class="dd">' + it.d + '</span></span></' + tag + '>';
    });
    html += '</div>';
  });
  html += '<div class="ft">portal <b>:80</b> · Airflow <b>8091</b> · เวลา 3 โซน UTC-5 / UTC-4 / UTC+7<br>token ใช้ร่วมกันทุกหน้า</div></div>';
  rail.innerHTML = html;
  document.body.appendChild(rail);

  var tab = rail.querySelector('.tab');
  var open = localStorage.getItem(KEY) === '1';
  if (open) rail.classList.add('open');

  tab.addEventListener('click', function () {
    rail.classList.toggle('open');
    localStorage.setItem(KEY, rail.classList.contains('open') ? '1' : '0');
  });

  rail.addEventListener('click', function (e) {
    var row = e.target.closest('.row');
    if (!row) return;
    var key = row.getAttribute('data-i') || '';
    var grp = GROUPS.filter(function (x) { return key.indexOf(x.g) === 0; })[0];
    if (!grp) return;
    var title = key.split('|')[1];
    var it = grp.items.filter(function (x) { return x.t === title; })[0];
    if (!it) return;
    e.preventDefault();
    runAction(it);
  });

  document.addEventListener('keydown', function (e) {
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'k' || e.key === 'K') { e.preventDefault(); tab.click(); }
  });
})();
