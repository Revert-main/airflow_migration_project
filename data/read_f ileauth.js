const fs = require('fs');
const s = fs.readFileSync('C:/Users/User/airflow_migration_project/chocolate_server/server.cjs', 'utf8');
const i = s.indexOf('function fileAuth');
console.log(s.slice(i, i + 2600));

// time: real 2026-10-23T16:21:45.251Z  |  warped 2026-10-23T16:21:46.143Z (+00:00:00.697)  |  5.0x  |  saved 0.697s  |  real 00:00:00.348  |  modelled 00:00:01.045  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
