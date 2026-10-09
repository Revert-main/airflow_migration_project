const fs = require('fs');
const files = [
  'C:\\Users\\User\\airflow_migration_project\\pages\\files.html',
  'C:\\Users\\User\\airflow_migration_project\\pages\\codex.html',
  'C:\\Users\\User\\airflow_migration_project\\pages\\ide.html'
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

// time: real 2026-10-07T10:36:26.082Z  |  warped 2026-10-07T10:36:26.402Z (+00:00:00.232)  |  5.0x  |  saved 0.232s  |  real 00:00:00.117  |  modelled 00:00:00.349  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
