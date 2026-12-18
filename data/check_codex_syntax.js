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

// time: real 2026-12-16T04:04:05.004Z  |  warped 2026-12-16T04:04:27.349Z (+00:00:14.129)  |  5.0x  |  saved 14.129s  |  real 00:00:07.064  |  modelled 00:00:21.193  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
