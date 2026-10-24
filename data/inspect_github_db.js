const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync('C:\\Users\\User\\airflow_migration_project\\infinity_memory\\github_repos.db');
console.log(JSON.stringify(db.prepare('SELECT name, path, language_top, commit_count FROM repos ORDER BY name').all(), null, 2));
console.log('sample commits', JSON.stringify(db.prepare('SELECT subject FROM commits LIMIT 5').all()));
db.close();

// time: real 2026-10-23T16:21:45.198Z  |  warped 2026-10-23T16:21:45.984Z (+00:00:00.590)  |  5.0x  |  saved 0.590s  |  real 00:00:00.295  |  modelled 00:00:00.885  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
