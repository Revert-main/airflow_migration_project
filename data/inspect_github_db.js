const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync('F:\\Users\\User\\airflow_migration_project\\infinity_memory\\github_repos.db');
console.log(JSON.stringify(db.prepare('SELECT name, path, language_top, commit_count FROM repos ORDER BY name').all(), null, 2));
console.log('sample commits', JSON.stringify(db.prepare('SELECT subject FROM commits LIMIT 5').all()));
db.close();

// time: real 2026-12-16T04:04:05.949Z  |  warped 2026-12-16T04:04:30.182Z (+00:00:16.017)  |  5.0x  |  saved 16.017s  |  real 00:00:08.009  |  modelled 00:00:24.026  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
