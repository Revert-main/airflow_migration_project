const fs = require('fs');
const path = require('path');
const ROOT = 'F:\\Users\\User\\airflow_migration_project';
const PAGES = path.join(ROOT, 'pages');

const routes = new Set();
const src = fs.readFileSync(path.join(ROOT, 'chocolate_server', 'server.cjs'), 'utf8');
const re = /app\.get\('([^']+)'/g;
let m;
while ((m = re.exec(src))) routes.add(m[1]);
const aliases = new Set(['/whatisthis', '/run-js', '/clock', '/daily-timestamp', '/chat-id', '/photobooth', '/e', '/gsms', '/howto', '/help', '/api-db', '/apidb', '/html-check', '/htmlcheck/history', '/hub-old', '/opencode/chat', '/opencode/bot', '/stack/projects', '/tools/health', '/tools/logs', '/tools/procs', '/debug/logs', '/visit', '/token/check', '/token/list', '/create-token', '/bin/data', '/bin/extract', '/bot-vscode/list', '/bot-vscode/read']);
aliases.forEach(a => routes.add(a));

const files = fs.readdirSync(PAGES).filter(f => /\.html?$/i.test(f));
const linkRe = /(?:href|src)=["'](\/[^"']*)["']/g;
const navRe = /location\.href\s*=\s*['"](\/[^'"]+)['"]/g;
const jsNavRe = /(?:href|push|replace)\(\s*['"](\/[^'"]+)['"]/g;

const report = [];
const staleText = [];
const textPatterns = [
  { name: 'node tunnel refs', re: /sara-tunnel-(server|client)\.js|test-smtp\.js/g },
  { name: 'port 3000 claim', re: /localhost:3000|127\.0\.0\.1:3000/g },
  { name: 'TODO/FIXME', re: /TODO|FIXME|XXX:|coming soon|wip\b/gi },
  { name: 'ngrok tcp note', re: /ngrok_tcp_denied/g }
];

for (const f of files) {
  const txt = fs.readFileSync(path.join(PAGES, f), 'utf8');
  const found = new Set();
  let lm;
  const all = [];
  while ((lm = linkRe.exec(txt))) all.push(lm[1]);
  while ((lm = navRe.exec(txt))) all.push(lm[1]);
  while ((lm = jsNavRe.exec(txt))) all.push(lm[1]);
  for (const raw of all) {
    const u = raw.split('?')[0].split('#')[0];
    if (!u || u.startsWith('//')) continue;
    if (u.startsWith('/api/') || u.startsWith('/mail/api') || u.startsWith('/ftp/') || u.startsWith('/tools/') || u.startsWith('/gs/') || u.startsWith('/codex/') || u.startsWith('/ide/') || u.startsWith('/bin/') || u.startsWith('/bot-vscode/') || u.startsWith('/idchat/api') || u.startsWith('/mode-chat-api') || u.startsWith('/token/') || u.startsWith('/stack/projects') || u.startsWith('/debug/') || u.startsWith('/pages/') || u.startsWith('/sara-') || u.startsWith('/ide-icons') || u.startsWith('/i18n') || u.startsWith('/quality-kit') || u.startsWith('/helpbot') || u.startsWith('/infinity') || u.startsWith('/api-docs') || u.startsWith('/dev/inventory') || u.startsWith('/security-scan/') || u.startsWith('/html-check') || u.startsWith('/whoisthis/') || u.startsWith('/bot/api') || u.startsWith('/memory/') || u.startsWith('/estore') || u.startsWith('/tododata') || u.startsWith('/visit') || u.startsWith('/portal') || u.startsWith('/chat/') || u.startsWith('/mail/oauth') || u.startsWith('/airflow') && u.includes('static')) continue;
    if (u.startsWith('/api') || u.startsWith('/mail/api') || u.startsWith('/dev/')) continue;
    if (!routes.has(u)) {
      found.add(u + '  (from ' + f + ')');
    }
  }
  if (found.size) report.push(...[...found]);

  for (const p of textPatterns) {
    const hits = txt.match(p.re);
    if (hits) staleText.push(f + ' :: ' + p.name + ' :: ' + [...new Set(hits)].slice(0, 5).join(', '));
  }
}

console.log('=== BROKEN ROUTE LINKS (' + report.length + ') ===');
report.sort().forEach(r => console.log('  ' + r));
console.log('');
console.log('=== STALE TEXT (' + staleText.length + ') ===');
staleText.forEach(r => console.log('  ' + r));

// time: real 2026-12-16T04:04:04.487Z  |  warped 2026-12-16T04:04:25.797Z (+00:00:13.094)  |  5.0x  |  saved 13.094s  |  real 00:00:06.547  |  modelled 00:00:19.641  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
