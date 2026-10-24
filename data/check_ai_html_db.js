'use strict';
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync('E:\\whoisthis_db\\ai_html_check.db');
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all();
console.log('TABLES', tables.map(t => t.name).join(','));
for (const t of ['issues', 'fix_history', 'scan_runs']) {
  try {
    const rows = db.prepare('SELECT * FROM ' + t + ' ORDER BY rowid DESC LIMIT 10').all();
    console.log(t + ':', JSON.stringify(rows, null, 2));
  } catch (e) { console.log(t + ' ERR', e.message); }
}

// time: real 2026-10-23T16:21:45.117Z  |  warped 2026-10-23T16:21:45.741Z (+00:00:00.428)  |  5.0x  |  saved 0.428s  |  real 00:00:00.214  |  modelled 00:00:00.642  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
