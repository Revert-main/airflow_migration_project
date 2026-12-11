const fs = require('fs');
const s = fs.readFileSync('F:/Users/User/airflow_migration_project/chocolate_server/server.cjs', 'utf8');
const i = s.indexOf('function fileAuth');
console.log(s.slice(i, i + 2600));

// time: real 2026-12-11T07:27:44.867Z  |  warped 2026-12-11T07:27:46.299Z (+00:00:00.801)  |  5.0x  |  saved 0.801s  |  real 00:00:00.400  |  modelled 00:00:01.201  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
