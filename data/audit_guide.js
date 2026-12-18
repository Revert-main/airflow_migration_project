const fs = require('fs');
const http = require('http');
const P = 'F:/Users/User/airflow_migration_project/pages';
const chs = ['choose', 'hub', 'access', 'dashboards', 'airflow', 'runjs', 'csv', 'ai', 'gateway', 'files', 'deploy', 'mail', 'maintainer', 'security', 'endpoints', 'faq'];

function get(p) {
  return new Promise(res => {
    const r = http.get({ host: '127.0.0.1', port: 80, path: p }, x => {
      let b = ''; x.on('data', d => b += d); x.on('end', () => res({ s: x.statusCode, b }));
    });
    r.on('error', e => res({ s: 0, b: e.message }));
    r.setTimeout(15000, () => { r.destroy(); res({ s: 0, b: 'timeout' }); });
  });
}

const STALE = [
  [/<chapter/i, 'stray <chapter> tag'],
  [/<บท/i, 'stray <บท tag'],
  [/\(หน้า [1-8]\)/, 'old thai section ref (หน้า N)'],
  [/\(section [1-8]\)/, 'old en section ref (section N)'],
  [/หน้านี้ — คู่มือ/, 'stale "หน้านี้" endpoint row'],
  [/this page — TH\/EN guide/, 'stale "this page" endpoint row'],
  [/หน้านี้ \(คู่มือ/, 'stale "หน้านี้" files row'],
  [/undefined|NaN|\[object Object\]/, 'js leak in markup'],
  [/\bTODO\b|\bFIXME\b|Lorem ipsum/, 'placeholder text']
];

(async () => {
  const allLinks = new Set();
  let problems = 0;
  console.log('ch  file                     h3  tbl  kb   issues');
  for (const c of chs) {
    const f = P + '/guide-' + c + '.html';
    let h = fs.readFileSync(f, 'utf8');
    const issues = [];
    if (h.indexOf('data-chapter=') < 0) issues.push('no data-chapter');
    if (h.indexOf('id="chapSel"') < 0) issues.push('no chapter select');
    if (h.indexOf('id="pager"') < 0) issues.push('no pager');
    if (h.indexOf('id="crumbs"') < 0) issues.push('no breadcrumb');
    if (!/href="\/guide"/.test(h)) issues.push('no /guide link');
    if (!/href="\/hub"/.test(h)) issues.push('no /hub link');
    if (h.indexOf('/pages/guide.css') < 0) issues.push('no guide.css');
    if (h.indexOf('/pages/guide.js') < 0) issues.push('no guide.js');
    const h3 = (h.match(/<h3>/g) || []).length;
    const tbl = (h.match(/<table>/g) || []).length;
    if (h3 < 2) issues.push('thin: only ' + h3 + ' h3');
    if (!/<div class="lang th">/.test(h) || !/<div class="lang en">/.test(h)) issues.push('missing th/en block');
    for (const [re, msg] of STALE) if (re.test(h)) issues.push(msg);
    for (const m of h.matchAll(/href="(\/[^"#?]*)"/g)) allLinks.add(m[1]);
    problems += issues.length;
    console.log(String(c).padEnd(11) + ('guide-' + c + '.html').padEnd(25) + String(h3).padEnd(4) + String(tbl).padEnd(5) + (h.length / 1024).toFixed(1).padEnd(5) + (issues.join(' | ') || 'clean'));
  }
  const idx = fs.readFileSync(P + '/guide.html', 'utf8');
  console.log('\nindex: chapters linked=' + (idx.match(/href="\/guide\//g) || []).length + ' h3=' + (idx.match(/<h3>/g) || []).length);
  for (const [re, msg] of STALE) if (re.test(idx)) { console.log('index issue: ' + msg); problems++; }

  console.log('\nlink targets (' + allLinks.size + '):');
  const list = [...allLinks].sort();
  let bad = 0;
  for (const l of list) {
    const r = await get(l);
    if (r.s !== 200) { bad++; console.log('  BAD ' + l + ' -> ' + r.s + ' ' + r.b.slice(0, 40)); }
  }
  console.log('link check: ' + list.length + ' checked, ' + bad + ' broken');
  console.log('GUIDE_AUDIT ' + (problems === 0 && bad === 0 ? 'CLEAN' : 'issues=' + (problems + bad)));
})();

// time: real 2026-12-16T04:04:04.473Z  |  warped 2026-12-16T04:04:25.755Z (+00:00:13.066)  |  5.0x  |  saved 13.066s  |  real 00:00:06.533  |  modelled 00:00:19.599  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
