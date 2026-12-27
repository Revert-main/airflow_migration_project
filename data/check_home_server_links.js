const fs = require('fs');
const path = require('path');

const file = path.join('C:', 'Users', 'User', 'airflow_migration_project', 'pages', 'whatisthis.html');
const t = fs.readFileSync(file, 'utf8');
const checks = [
  ['ps1 href', t.includes('href="/ps1"')],
  ['gs href', t.includes('href="/gs-server"')],
  ['ms href', t.includes('href="/ms"')],
  ['a chip ps1', t.includes('class="fx-chip ps1"')],
  ['a chip gs', t.includes('class="fx-chip gs"')],
  ['a chip ms', t.includes('class="fx-chip ms"')],
  ['text-decoration none css', t.includes('text-decoration:none;color:inherit;cursor:pointer;')],
];
let ok = true;
for (const [n, v] of checks) {
  console.log(v ? 'PASS' : 'FAIL', n);
  if (!v) ok = false;
}
console.log(ok ? 'HOME_LINKS_OK' : 'HOME_LINKS_FAIL');
process.exit(ok ? 0 : 1);

// time: real 2026-12-26T13:03:20.169Z  |  warped 2026-12-26T13:03:20.791Z (+00:00:00.443)  |  5.0x  |  saved 0.443s  |  real 00:00:00.221  |  modelled 00:00:00.664  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
