const fs = require('fs');
const html = fs.readFileSync('F:\\Users\\User\\airflow_migration_project\\pages\\codex.html', 'utf8');
const m = html.match(/<script>([\s\S]*?)<\/script>/);
if (!m) { console.error('no inline script'); process.exit(1); }
const js = m[1];
try {
  new Function(js);
  console.log('CODEX_SYNTAX_OK len=' + js.length);
  process.exit(0);
} catch (e) {
  console.error('CODEX_SYNTAX_FAIL', e.message);
  process.exit(1);
}

// time: real 2026-12-11T07:27:44.699Z  |  warped 2026-12-11T07:27:45.795Z (+00:00:00.465)  |  5.0x  |  saved 0.465s  |  real 00:00:00.232  |  modelled 00:00:00.697  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
