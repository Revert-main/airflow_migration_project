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

// time: real 2026-11-25T08:34:04.958Z  |  warped 2026-11-25T08:34:47.659Z (+00:00:01.419)  |  5.0x  |  saved 1.419s  |  real 00:00:00.710  |  modelled 00:00:02.129  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
