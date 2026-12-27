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

// time: real 2026-12-26T13:03:20.165Z  |  warped 2026-12-26T13:03:20.778Z (+00:00:00.434)  |  5.0x  |  saved 0.434s  |  real 00:00:00.217  |  modelled 00:00:00.651  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
