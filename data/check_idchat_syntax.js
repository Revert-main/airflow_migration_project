const fs = require('fs');
const html = fs.readFileSync('F:\\Users\\User\\airflow_migration_project\\pages\\idchat.html', 'utf8');
const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(m => m[1]).filter(s => s.trim());
let i = 0;
for (const s of scripts) {
  i++;
  try { new Function(s); console.log('SCRIPT_OK', i, s.length); }
  catch (e) { console.log('SCRIPT_FAIL', i, e.message); process.exit(1); }
}
if (!i) { console.log('SCRIPT_FAIL none'); process.exit(1); }
console.log('IDCHAT_SYNTAX_OK');

// time: real 2026-12-16T04:04:05.120Z  |  warped 2026-12-16T04:04:27.696Z (+00:00:14.361)  |  5.0x  |  saved 14.361s  |  real 00:00:07.180  |  modelled 00:00:21.541  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
