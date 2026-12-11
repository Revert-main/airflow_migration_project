'use strict';
const fs = require('fs');
const files = [
  'F:\\Users\\User\\airflow_migration_project\\pages\\htmlcheck.html',
  'F:\\Users\\User\\airflow_migration_project\\pages\\whatisthis.html',
  'F:\\Users\\User\\airflow_migration_project\\pages\\visit.html'
];
let bad = 0;
for (const p of files) {
  const html = fs.readFileSync(p, 'utf8');
  const scripts = [...html.matchAll(/<script(?:[^>]*)>([\s\S]*?)<\/script>/g)].map(m => m[1]).filter(Boolean);
  if (!scripts.length) { console.log('FAIL ' + p + ' no_inline'); bad++; continue; }
  scripts.forEach((s, i) => {
    try {
      new Function(s);
      console.log('OK ' + p + ' script[' + i + '] len=' + s.length);
    } catch (e) {
      console.log('FAIL ' + p + ' script[' + i + '] ' + e.message);
      bad++;
    }
  });
}
if (bad) process.exit(1);
console.log('SCRIPT_SYNTAX_OK');

// time: real 2026-12-11T07:27:44.713Z  |  warped 2026-12-11T07:27:45.836Z (+00:00:00.492)  |  5.0x  |  saved 0.492s  |  real 00:00:00.246  |  modelled 00:00:00.738  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
