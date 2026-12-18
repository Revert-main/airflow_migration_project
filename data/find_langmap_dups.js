const fs = require('fs');
const src = fs.readFileSync('F:\\Users\\User\\airflow_migration_project\\gs_inventory.ps1', 'utf8');
const lines = src.split(/\r?\n/);
let start = -1, end = -1;
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('$LangMap = [ordered]@{')) start = i;
  if (start >= 0 && i > start && lines[i].trim() === '}') { end = i; break; }
}
if (start < 0 || end < 0) { console.error('LangMap bounds not found'); process.exit(1); }
const re = /'([^']+)'\s*=/g;
const seen = new Map();
for (let i = start + 1; i < end; i++) {
  const line = lines[i];
  let m;
  re.lastIndex = 0;
  while ((m = re.exec(line)) !== null) {
    const key = m[1].toLowerCase();
    if (!seen.has(key)) seen.set(key, []);
    seen.get(key).push({ line: i + 1, text: line.trim() });
  }
}
const dups = [...seen.entries()].filter(([, v]) => v.length > 1);
console.log('LangMap lines', start + 1, '-', end + 1, 'total keys', seen.size, 'dup keys', dups.length);
for (const [key, occ] of dups) {
  console.log('DUP', key, 'count=' + occ.length, 'lines=' + occ.map(o => o.line).join(','));
  for (const o of occ) console.log('   L' + o.line + ': ' + o.text);
}

// time: real 2026-12-16T04:04:05.397Z  |  warped 2026-12-16T04:04:28.527Z (+00:00:14.914)  |  5.0x  |  saved 14.914s  |  real 00:00:07.457  |  modelled 00:00:22.371  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
