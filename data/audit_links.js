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

// time: real 2026-11-25T08:34:04.794Z  |  warped 2026-11-25T08:34:47.168Z (+00:00:01.093)  |  5.0x  |  saved 1.093s  |  real 00:00:00.546  |  modelled 00:00:01.639  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
