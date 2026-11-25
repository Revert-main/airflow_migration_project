const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync('F:\\Users\\User\\airflow_migration_project\\infinity_memory\\github_repos.db');
console.log(JSON.stringify(db.prepare('SELECT name, path, language_top, commit_count FROM repos ORDER BY name').all(), null, 2));
console.log('sample commits', JSON.stringify(db.prepare('SELECT subject FROM commits LIMIT 5').all()));
db.close();

// time: real 2026-11-25T08:34:05.586Z  |  warped 2026-11-25T08:34:49.543Z (+00:00:02.675)  |  5.0x  |  saved 2.675s  |  real 00:00:01.338  |  modelled 00:00:04.013  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
