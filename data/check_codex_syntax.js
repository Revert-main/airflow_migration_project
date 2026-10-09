const fs = require('fs');
const html = fs.readFileSync('C:\\Users\\User\\airflow_migration_project\\pages\\codex.html', 'utf8');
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

// time: real 2026-10-07T10:36:26.079Z  |  warped 2026-10-07T10:36:26.395Z (+00:00:00.228)  |  5.0x  |  saved 0.228s  |  real 00:00:00.114  |  modelled 00:00:00.342  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
