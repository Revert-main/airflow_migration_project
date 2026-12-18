const fs = require('fs');
const root = 'F:/Users/User/airflow_migration_project';
const server = fs.readFileSync(root + '/chocolate_server/server.cjs', 'utf8');
const help = fs.readFileSync(root + '/chocolate_server/helpbot_knowledge.cjs', 'utf8');
const kit = fs.readFileSync(root + '/pages/sara-kit.js', 'utf8');

const checks = [
  ['route /ps1', server.includes("app.get('/ps1'")],
  ['route /gs-server', server.includes("app.get('/gs-server'")],
  ['route /ms', server.includes("app.get('/ms'")],
  ['BOT ps1', server.includes("ps1: '/ps1'")],
  ['BOT ms', server.includes("ms: '/ms'")],
  ['BOT gsserver', server.includes("gsserver: '/gs-server'")],
  ['helpbot /ps1', help.includes("route: '/ps1'")],
  ['helpbot /gs-server', help.includes("route: '/gs-server'")],
  ['helpbot /ms', help.includes("route: '/ms'")],
  ['kit fx /ps1', kit.includes("'/ps1':'fx-platinum'")],
  ['kit fx /gs-server', kit.includes("'/gs-server':'fx-emerald'")],
  ['kit fx /ms', kit.includes("'/ms':'fx-amethyst'")],
  ['kit tool /ps1', kit.includes("h: '/ps1'")],
  ['kit tool /gs-server', kit.includes("h: '/gs-server'")],
  ['kit tool /ms', kit.includes("h: '/ms'")],
];
let ok = true;
for (const [n, v] of checks) {
  console.log(v ? 'PASS' : 'FAIL', n);
  if (!v) ok = false;
}
console.log(ok ? 'WIRE_ALL_OK' : 'WIRE_ALL_FAIL');
process.exit(ok ? 0 : 1);

// time: real 2026-12-16T04:04:05.138Z  |  warped 2026-12-16T04:04:27.751Z (+00:00:14.397)  |  5.0x  |  saved 14.397s  |  real 00:00:07.198  |  modelled 00:00:21.595  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
