const fs = require('fs');
const files = [
  'F:\\Users\\User\\airflow_migration_project\\pages\\files.html',
  'F:\\Users\\User\\airflow_migration_project\\pages\\codex.html',
  'F:\\Users\\User\\airflow_migration_project\\pages\\ide.html'
];
let bad = 0;
for (const f of files) {
  const html = fs.readFileSync(f, 'utf8');
  const m = html.match(/<script>([\s\S]*?)<\/script>/);
  if (!m) { console.error('no inline script', f); bad++; continue; }
  try {
    new Function(m[1]);
    console.log('OK', f.split('\\').pop(), 'len=' + m[1].length);
  } catch (e) {
    console.error('FAIL', f.split('\\').pop(), e.message);
    bad++;
  }
}
if (bad) { console.log('FILES_SYNTAX_FAIL=' + bad); process.exit(1); }
console.log('FILES_SYNTAX_OK');

// time: real 2026-12-16T04:04:05.113Z  |  warped 2026-12-16T04:04:27.674Z (+00:00:14.345)  |  5.0x  |  saved 14.345s  |  real 00:00:07.173  |  modelled 00:00:21.518  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
