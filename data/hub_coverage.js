const fs = require('fs');
const path = require('path');
const ROOT = 'C:/Users/User/airflow_migration_project';
const sc = fs.readFileSync(path.join(ROOT, 'chocolate_server/server.cjs'), 'utf8');

const pageRoutes = {};
const sendRe = /res\.sendFile\(path\.join\(PAGES_FOLDER, '([^']+)'\)\)/g;
let m;
while ((m = sendRe.exec(sc))) {
  const before = sc.slice(Math.max(0, m.index - 600), m.index);
  const g = [...before.matchAll(/app\.(?:get|use|post)\('([^']+)'/g)];
  const route = g.length ? g[g.length - 1][1] : null;
  if (!route) continue;
  if (!pageRoutes[m[1]]) pageRoutes[m[1]] = [];
  if (!pageRoutes[m[1]].includes(route)) pageRoutes[m[1]].push(route);
}

const hub = fs.readFileSync(path.join(ROOT, 'pages/index.html'), 'utf8');
const cards = [...hub.matchAll(/card\('[^']*','[^']*','([^']*)'/g)].map(x => x[1].replace(/^\//, '').split('?')[0]);
const cardSet = new Set(cards);
cardSet.add('');
cardSet.add('whatisthis');

const pages = fs.readdirSync(path.join(ROOT, 'pages')).filter(f => f.endsWith('.html'));
const missing = [];
for (const p of pages) {
  const routes = pageRoutes[p] || [];
  const hit = routes.some(r => cardSet.has(r.replace(/^\//, '')));
  if (!hit) missing.push(p + '   routes: ' + (routes.join(', ') || '(none)'));
}
console.log('cards=' + cards.length + '  pages=' + pages.length);
console.log('NOT IN HUB (' + missing.length + '):');
missing.forEach(x => console.log('  ' + x));

// time: real 2026-12-26T13:03:20.252Z  |  warped 2026-12-26T13:03:21.038Z (+00:00:00.607)  |  5.0x  |  saved 0.607s  |  real 00:00:00.304  |  modelled 00:00:00.911  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
