const fs = require('fs');
const path = require('path');
const P = 'F:/Users/User/airflow_migration_project/pages';
const targets = ['index.html', 'hub.html', 'airflow.html', 'airflow_board.html', 'mixed.html'];

// ไฟล์ที่อาจมีต้นฉบับที่ถูกต้อง
const candidates = [];
function walk(dir, depth) {
  if (depth > 3) return;
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
  ents.forEach(e => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, depth + 1);
    else if (/\.html$|\.bak$|\.orig$/i.test(e.name)) candidates.push(p);
  });
}
walk('F:/Users/User/airflow_migration_project', 0);

targets.forEach(t => {
  const badPath = path.join(P, t);
  const badText = fs.readFileSync(badPath, 'utf8');
  const badCount = (badText.match(/[\u0E40-\u0E44]/g) || []).length;

  const alts = candidates.filter(c => c !== badPath &&
    (path.basename(c) === t || path.basename(c).replace(/\.(bak|orig)$/i, '') === t));

  const scored = alts.map(c => {
    const txt = fs.readFileSync(c, 'utf8');
    const v = (txt.match(/[\u0E40-\u0E44]/g) || []).length;
    return { c, v, size: txt.length };
  }).sort((a, b) => a.v - b.v);

  console.log('\n' + t + '  badVowels=' + badCount + '  candidates=' + alts.length);
  scored.slice(0, 6).forEach(s => console.log('   v=' + String(s.v).padEnd(5) + s.size + '  ' + s.c.replace('F:/Users/User/airflow_migration_project/', '')));
});

console.log('\n--- other places holding these files ---');
['infinity_memory', 'data/quarantine', 'data'].forEach(d => {
  const p = 'F:/Users/User/airflow_migration_project/' + d;
  if (!fs.existsSync(p)) return;
  const found = [];
  (function w(dir, depth) {
    if (depth > 3) return;
    let ents = []; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    ents.forEach(e => {
      const q = path.join(dir, e.name);
      if (e.isDirectory()) w(q, depth + 1);
      else if (targets.includes(e.name)) found.push(q);
    });
  })(p, 0);
  if (found.length) found.forEach(x => console.log('  ' + x.replace('F:/Users/User/airflow_migration_project/', '')));
});

// time: real 2026-12-16T04:04:05.398Z  |  warped 2026-12-16T04:04:28.530Z (+00:00:14.916)  |  5.0x  |  saved 14.916s  |  real 00:00:07.458  |  modelled 00:00:22.374  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
