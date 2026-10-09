const fs = require('fs');
const dir = 'C:/Users/User/airflow_migration_project/pages';
const files = fs.readdirSync(dir).filter(f => f.endsWith('.html'));
const missG = [], missH = [];
for (const f of files) {
  const h = fs.readFileSync(dir + '/' + f, 'utf8');
  const g = /href\s*=\s*["'][^"']*\/guide["']/.test(h) || /location\.href\s*=\s*["']\/guide["']/.test(h);
  const u = /href\s*=\s*["'][^"']*\/hub["']/.test(h) || /location\.href\s*=\s*["']\/hub["']/.test(h);
  if (!g) missG.push(f);
  if (!u) missH.push(f);
}
console.log('MISSING guide (' + missG.length + '): ' + missG.join(' '));
console.log('MISSING hub (' + missH.length + '): ' + missH.join(' '));
console.log('total pages: ' + files.length);

// time: real 2026-10-07T10:36:26.070Z  |  warped 2026-10-07T10:36:26.368Z (+00:00:00.210)  |  5.0x  |  saved 0.210s  |  real 00:00:00.105  |  modelled 00:00:00.315  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
