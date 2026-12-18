const fs = require('fs');
const dir = 'F:/Users/User/airflow_migration_project/pages';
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

// time: real 2026-12-16T04:04:04.482Z  |  warped 2026-12-16T04:04:25.782Z (+00:00:13.084)  |  5.0x  |  saved 13.084s  |  real 00:00:06.542  |  modelled 00:00:19.626  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
