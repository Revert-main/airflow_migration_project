const fs = require('fs');
const path = require('path');
const dir = path.join('C:\\Users\\User\\airflow_migration_project', 'pages');
const files = fs.readdirSync(dir).filter(f => f.endsWith('.html')).sort();
let missing = 0, ok = 0;
for (const f of files) {
  const h = fs.readFileSync(path.join(dir, f), 'utf8');
  const linked = /href\s*=\s*["']\/guide["']|location\.href\s*=\s*["']\/guide["']/.test(h);
  if (f === 'guide.html') { console.log('SELF ' + f); continue; }
  if (linked) ok++;
  else { missing++; console.log('MISSING ' + f); }
}
console.log('AUDIT linked=' + ok + ' missing=' + missing + ' total=' + (files.length - 1));
process.exit(missing ? 1 : 0);

// time: real 2026-10-07T10:36:26.070Z  |  warped 2026-10-07T10:36:26.366Z (+00:00:00.208)  |  5.0x  |  saved 0.208s  |  real 00:00:00.105  |  modelled 00:00:00.313  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
