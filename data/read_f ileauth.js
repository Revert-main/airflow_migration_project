const fs = require('fs');
const s = fs.readFileSync('C:/Users/User/airflow_migration_project/chocolate_server/server.cjs', 'utf8');
const i = s.indexOf('function fileAuth');
console.log(s.slice(i, i + 2600));

// time: real 2026-10-07T10:36:26.136Z  |  warped 2026-10-07T10:36:26.564Z (+00:00:00.340)  |  5.0x  |  saved 0.340s  |  real 00:00:00.171  |  modelled 00:00:00.511  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
