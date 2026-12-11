'use strict';
const fs = require('fs');
const p = 'F:\\Users\\User\\airflow_migration_project\\pages\\whatisthis.html';
const html = fs.readFileSync(p, 'utf8');
const scripts = [...html.matchAll(/<script(?:[^>]*)>([\s\S]*?)<\/script>/g)].map(m => m[1]).filter(Boolean);
if (!scripts.length) { console.log('HOME_SCRIPT_FAIL no_inline'); process.exit(1); }
scripts.forEach((s, i) => {
  try { new Function(s); console.log('HOME_SCRIPT_OK[' + i + '] len=' + s.length); }
  catch (e) { console.log('HOME_SCRIPT_FAIL[' + i + '] ' + e.message); process.exit(1); }
});

// time: real 2026-12-11T07:27:44.706Z  |  warped 2026-12-11T07:27:45.815Z (+00:00:00.478)  |  5.0x  |  saved 0.478s  |  real 00:00:00.239  |  modelled 00:00:00.717  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
