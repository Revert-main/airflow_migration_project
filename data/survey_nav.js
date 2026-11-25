const fs = require('fs');
const path = require('path');
const dir = path.join('F:\\Users\\User\\airflow_migration_project', 'pages');
const files = fs.readdirSync(dir).filter(f => f.endsWith('.html')).sort();
console.log('total=' + files.length);
for (const f of files) {
  const h = fs.readFileSync(path.join(dir, f), 'utf8');
  const toolbar = /id="toolbar"/.test(h);
  const hubBtn = /[^a-zA-Z]hub[^a-zA-Z]/i.test(h) && (/>[^<]*hub[^<]*</.test(h));
  const arrowHub = /←\s*hub|&larr;\s*hub/i.test(h);
  const arrowHome = /←\s*home|&larr;\s*home/i.test(h);
  const hrefHub = /href\s*=\s*["']\/hub["']/.test(h);
  const locHub = /location\.href\s*=\s*['"]\/hub['"]/.test(h);
  const guide = /\/guide/.test(h);
  const kit = /sara-kit\.js/.test(h);
  // find a candidate anchor line: first line containing /hub link or ← home
  const lines = h.split(/\r?\n/);
  let cand = '';
  for (const ln of lines.slice(0, 80)) {
    if (/\/hub['"]|←\s*(hub|home)|&larr;\s*(hub|home)/i.test(ln)) { cand = ln.trim().slice(0, 110); break; }
  }
  console.log([f.padEnd(24),
    'tb=' + (toolbar ? 'Y' : 'n'),
    'kit=' + (kit ? 'Y' : 'n'),
    'hrefHub=' + (hrefHub ? 'Y' : 'n'),
    'locHub=' + (locHub ? 'Y' : 'n'),
    'guide=' + (guide ? 'Y' : 'n'),
    'cand=' + (cand || '-')
  ].join(' | '));
}

// time: real 2026-11-25T08:34:06.522Z  |  warped 2026-11-25T08:34:52.352Z (+00:00:04.549)  |  5.0x  |  saved 4.549s  |  real 00:00:02.274  |  modelled 00:00:06.823  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
