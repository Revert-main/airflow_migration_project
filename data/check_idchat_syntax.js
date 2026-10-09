const fs = require('fs');
const html = fs.readFileSync('C:\\Users\\User\\airflow_migration_project\\pages\\idchat.html', 'utf8');
const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(m => m[1]).filter(s => s.trim());
let i = 0;
for (const s of scripts) {
  i++;
  try { new Function(s); console.log('SCRIPT_OK', i, s.length); }
  catch (e) { console.log('SCRIPT_FAIL', i, e.message); process.exit(1); }
}
if (!i) { console.log('SCRIPT_FAIL none'); process.exit(1); }
console.log('IDCHAT_SYNTAX_OK');

// time: real 2026-10-07T10:36:26.083Z  |  warped 2026-10-07T10:36:26.407Z (+00:00:00.236)  |  5.0x  |  saved 0.236s  |  real 00:00:00.118  |  modelled 00:00:00.354  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
