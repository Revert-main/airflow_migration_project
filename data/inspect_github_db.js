const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync('C:\\Users\\User\\airflow_migration_project\\infinity_memory\\github_repos.db');
console.log(JSON.stringify(db.prepare('SELECT name, path, language_top, commit_count FROM repos ORDER BY name').all(), null, 2));
console.log('sample commits', JSON.stringify(db.prepare('SELECT subject FROM commits LIMIT 5').all()));
db.close();

// time: real 2026-12-26T13:03:20.255Z  |  warped 2026-12-26T13:03:21.048Z (+00:00:00.614)  |  5.0x  |  saved 0.614s  |  real 00:00:00.307  |  modelled 00:00:00.921  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
