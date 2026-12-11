const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync('F:\\Users\\User\\airflow_migration_project\\infinity_memory\\github_repos.db');
console.log(JSON.stringify(db.prepare('SELECT name, path, language_top, commit_count FROM repos ORDER BY name').all(), null, 2));
console.log('sample commits', JSON.stringify(db.prepare('SELECT subject FROM commits LIMIT 5').all()));
db.close();

// time: real 2026-12-11T07:27:44.792Z  |  warped 2026-12-11T07:27:46.074Z (+00:00:00.651)  |  5.0x  |  saved 0.651s  |  real 00:00:00.325  |  modelled 00:00:00.976  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
