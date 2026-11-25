const fs = require('fs');
const s = fs.readFileSync('F:/Users/User/airflow_migration_project/chocolate_server/server.cjs', 'utf8');
const i = s.indexOf('function fileAuth');
console.log(s.slice(i, i + 2600));

// time: real 2026-11-25T08:34:06.175Z  |  warped 2026-11-25T08:34:51.310Z (+00:00:03.854)  |  5.0x  |  saved 3.854s  |  real 00:00:01.927  |  modelled 00:00:05.781  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
