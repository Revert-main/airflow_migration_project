const fs = require('fs');
const s = fs.readFileSync('C:/Users/User/airflow_migration_project/chocolate_server/server.cjs', 'utf8');
const i = s.indexOf('function fileAuth');
console.log(s.slice(i, i + 2600));

// time: real 2026-12-26T13:03:20.349Z  |  warped 2026-12-26T13:03:21.329Z (+00:00:00.800)  |  5.0x  |  saved 0.800s  |  real 00:00:00.401  |  modelled 00:00:01.201  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
