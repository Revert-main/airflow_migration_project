'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const ROOT = 'F:\\Users\\User\\airflow_migration_project';
const serverSrc = fs.readFileSync(path.join(ROOT, 'chocolate_server', 'server.cjs'), 'utf8');
const pagesDir = path.join(ROOT, 'pages');

// routes registered in server.cjs
const routeRe = /app\.(get|post|patch|delete|put)\(\s*'([^']+)'/g;
const routes = new Map();
let m;
while ((m = routeRe.exec(serverSrc))) {
  const key = m[1].toUpperCase() + ' ' + m[2];
  routes.set(key, true);
  // also store path only for lookup
}
const routePaths = new Set();
const routeRe2 = /app\.(get|post|patch|delete|put)\(\s*'([^']+)'/g;
while ((m = routeRe2.exec(serverSrc))) routePaths.add(m[2]);

// fetch calls in pages
const fetchRe = /fetch\(\s*(?:apiUrl\()?\s*[`'"]([^`'"]+)[`'"]/g;
const callsByPage = {};
const allCalls = new Set();
for (const f of fs.readdirSync(pagesDir).filter(x => x.endsWith('.html') || x === 'helpbot.js')) {
  const s = fs.readFileSync(path.join(pagesDir, f), 'utf8');
  const calls = [];
  let mm;
  const re = new RegExp(fetchRe.source, 'g');
  while ((mm = re.exec(s))) {
    let u = mm[1];
    if (!u.startsWith('/')) continue;
    // strip template/query placeholders for matching base path
    const base = u.split('?')[0].replace(/\$\{[^}]+\}/g, ':param');
    calls.push(base);
    allCalls.add(base);
  }
  callsByPage[f] = [...new Set(calls)];
}

// check which page-call bases are missing routes (allow prefix params)
/* Two of this portal's routes are prefix mounts, not paths: the proxy at
 * /mode-chat-api and the proxy at /opencode-api. Every path under them is
 * served by the service behind. The audit looked for app.get only, so it
 * reported eight missing routes that are all there -- a check that cries wolf
 * is a check nobody reads. */
const PREFIX_ROUTES = ['/mode-chat-api', '/opencode-api'];

function hasRoute(base) {
  if (routePaths.has(base)) return true;
  if (PREFIX_ROUTES.some((pre) => base === pre || base.indexOf(pre + '/') === 0)) return true;
  // /playlists/:id style
  for (const r of routePaths) {
    if (r === base) return true;
    // pattern match :params
    const rp = r.replace(/:[^/]+/g, '[^/]+');
    if (new RegExp('^' + rp + '$').test(base.replace(/:param/g, 'x'))) return true;
    if (r.startsWith(base + '/')) return true;
    if (base.startsWith(r + '/')) return true;
    // base with :param segments
    const bp = base.replace(/:param/g, '[^/]+');
    if (new RegExp('^' + bp + '$').test(r)) return true;
  }
  return false;
}

console.log('=== STATIC ROUTE AUDIT ===');
const missing = [];
for (const c of [...allCalls].sort()) {
  const ok = hasRoute(c);
  if (!ok) missing.push(c);
  console.log((ok ? 'OK  ' : 'MISS') + ' ' + c);
}
console.log('missing_count=' + missing.length);

console.log('\n=== KNOWN_PAGE ROUTES vs SERVER ===');
const kb = fs.readFileSync(path.join(ROOT, 'chocolate_server', 'helpbot_knowledge.cjs'), 'utf8');
const pageRe = /\{\s*route:\s*'([^']+)'/g;
while ((m = pageRe.exec(kb))) {
  const r = m[1];
  if (r.startsWith('/api/')) continue;
  const ok = routePaths.has(r);
  if (!ok) console.log('MISS kb-page ' + r);
}

console.log('\n=== LIVE HTTP PROBE ===');
function req(method, p, body) {
  return new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port: 80, path: p, method, family: 4,
      headers: body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {} }, res => {
      let b = ''; res.on('data', c => b += c);
      res.on('end', () => resolve({ s: res.statusCode, b }));
    });
    r.on('error', e => resolve({ s: 0, b: e.message }));
    r.setTimeout(6000, () => r.destroy(new Error('timeout')));
    if (body) r.end(body); else r.end();
  });
}

(async () => {
  const probes = [
    ['GET', '/'], ['GET', '/hub'], ['GET', '/tools'], ['GET', '/bot'], ['GET', '/mail'],
    ['GET', '/whatisthis'], ['GET', '/mode-chat'], ['GET', '/ide'], ['GET', '/system'],
    ['GET', '/gs'], ['GET', '/files'], ['GET', '/memory'], ['GET', '/chat'], ['GET', '/ftp'],
    ['GET', '/whoisthis'], ['GET', '/codegallery'], ['GET', '/botflow'], ['GET', '/estore'],
    ['GET', '/tododata'], ['GET', '/time'], ['GET', '/create-token'], ['GET', '/photo'],
    ['GET', '/photobooth'], ['GET', '/lex'], ['GET', '/binary'], ['GET', '/codex'], ['GET', '/dev'],
    ['GET', '/tools/health'], ['GET', '/tools/procs'], ['GET', '/tools/logs?src=debug&lines=5'],
    ['GET', '/gs/status'], ['POST', '/gs/run', '{}'],
    ['GET', '/api/code/list'], ['GET', '/api/system/overview'], ['GET', '/api/our-chat'],
    ['GET', '/api/todos'], ['GET', '/api/time'], ['GET', '/api/tododata'],
    ['GET', '/bot/api/history'], ['GET', '/botflow?limit=5'], ['GET', '/api/memory/bots'],
    ['GET', '/ide/tree'], ['GET', '/api/dev/inventory'], ['GET', '/mail/api/oauth/status'],
    ['GET', '/api/helpbot/knowledge'], ['GET', '/api/whoisthis/status'],
    ['GET', '/mode-chat-api/api/status'], ['GET', '/ftp/info'], ['GET', '/api/estore/data'],
    ['GET', '/api/memory/status'], ['GET', '/tools/health'],
  ];
  let bad = 0;
  /* Some routes answer a status on purpose, and that status IS the answer.
   * /mail/api/oauth/status answers 410 because the Gmail and Outlook login was
   * removed on purpose -- "create email @sara.com instead". A probe that calls
   * that a dead link is a false alarm, and a false alarm in a check is a check
   * people learn to ignore. */
  const BY_DESIGN = {
    '/mail/api/oauth/status': [410]
  };
  for (const [method, p, body] of probes) {
    const r = await req(method, p, body);
    const miss = r.b.includes('Cannot GET') || r.b.includes('Cannot POST');
    const byDesign = (BY_DESIGN[p] || []).includes(r.s);
    const flag = (r.s === 200 || r.s === 401 || (r.s === 400 && !miss) || byDesign) ? 'OK  ' : 'BAD ';
    if (flag === 'BAD ') bad++;
    console.log(flag + r.s + ' ' + method + ' ' + p + (miss ? ' MISSING_ROUTE' : '') + (byDesign ? ' BY_DESIGN' : ''));
  }
  console.log('bad=' + bad + '/' + probes.length);
  console.log(failSummary(missing, bad));
})().catch(e => console.error(e));

function failSummary(missing, bad) {
  const lines = [];
  if (missing.length) lines.push('STATIC_MISSING: ' + missing.join(', '));
  if (bad) lines.push('HTTP_BAD=' + bad);
  return lines.length ? lines.join('\n') : 'ALL_CLEAR';
}

// time: real 2026-12-16T04:04:04.483Z  |  warped 2026-12-16T04:04:25.785Z (+00:00:13.086)  |  5.0x  |  saved 13.086s  |  real 00:00:06.543  |  modelled 00:00:19.629  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
