'use strict';
const fs = require('fs');
const p = 'C:\\Users\\User\\airflow_migration_project\\pages\\whatisthis.html';
const html = fs.readFileSync(p, 'utf8');
const scripts = [...html.matchAll(/<script(?:[^>]*)>([\s\S]*?)<\/script>/g)].map(m => m[1]).filter(Boolean);
if (!scripts.length) { console.log('HOME_SCRIPT_FAIL no_inline'); process.exit(1); }
scripts.forEach((s, i) => {
  try { new Function(s); console.log('HOME_SCRIPT_OK[' + i + '] len=' + s.length); }
  catch (e) { console.log('HOME_SCRIPT_FAIL[' + i + '] ' + e.message); process.exit(1); }
});

// time: real 2026-10-07T10:36:26.083Z  |  warped 2026-10-07T10:36:26.405Z (+00:00:00.234)  |  5.0x  |  saved 0.234s  |  real 00:00:00.118  |  modelled 00:00:00.352  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
