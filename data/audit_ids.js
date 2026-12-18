const fs = require('fs');
const path = require('path');
const P = 'F:/Users/User/airflow_migration_project/pages';
const files = fs.readdirSync(P).filter(f => f.endsWith('.html')).sort();
const issues = [];
files.forEach(f => {
  const h = fs.readFileSync(path.join(P, f), 'utf8');
  const ids = new Set([...h.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
  const calls = new Set([
    ...[...h.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map(m => m[1]),
    ...[...h.matchAll(/\$\(['"]([^'"]+)['"]\)/g)].map(m => m[1])
  ]);
  const missing = [...calls].filter(c => c && !ids.has(c) && !/^(document|window|event|e|t|i|k|v|n|m|el|btn|row|box|val|txt|out|res|dat|d|q|s|p|r|a|b|c|f|g|j|k|l|m|n|o|q2|u|x|y|z)$/.test(c));
  if (missing.length) issues.push({ f, missing: [...new Set(missing)] });
});
console.log('pages=' + files.length + ' · with missing ids=' + issues.length);
issues.forEach(i => console.log('  ' + i.f.padEnd(24) + i.missing.join(' ')));
console.log(issues.length === 0 ? 'ID_AUDIT_CLEAN' : 'ID_ISSUES ' + issues.length);

// time: real 2026-12-16T04:04:04.476Z  |  warped 2026-12-16T04:04:25.763Z (+00:00:13.071)  |  5.0x  |  saved 13.071s  |  real 00:00:06.536  |  modelled 00:00:19.607  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
