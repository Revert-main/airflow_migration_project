const fs = require('fs');
const s = fs.readFileSync('F:/Users/User/airflow_migration_project/chocolate_server/server.cjs', 'utf8');
const i = s.indexOf('function fileAuth');
console.log(s.slice(i, i + 2600));

// time: real 2026-12-16T04:04:06.084Z  |  warped 2026-12-16T04:04:30.587Z (+00:00:16.287)  |  5.0x  |  saved 16.287s  |  real 00:00:08.144  |  modelled 00:00:24.431  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
