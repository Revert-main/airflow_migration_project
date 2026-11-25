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

// time: real 2026-11-25T08:34:04.923Z  |  warped 2026-11-25T08:34:47.553Z (+00:00:01.349)  |  5.0x  |  saved 1.349s  |  real 00:00:00.675  |  modelled 00:00:02.024  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
