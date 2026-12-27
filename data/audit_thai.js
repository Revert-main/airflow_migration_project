const fs = require('fs');
const path = require('path');
const P = 'C:/Users/User/airflow_migration_project/pages';
const files = fs.readdirSync(P).filter(f => f.endsWith('.html')).sort();

function stats(str) {
  let thai = 0, tone = 0, thaiChar = 0;
  for (const c of str) {
    const k = c.codePointAt(0);
    if (k < 0x0E00 || k > 0x0E7F) continue;
    thai++;
    if (c >= '\u0E00' && c <= '\u0E7E') thaiChar++;
    if (k === 0x0E48 || k === 0x0E49 || k === 0x0E4A || k === 0x0E4B) tone++;
  }
  return { thai, tone, thaiChar };
}

const broken = [];
files.forEach(f => {
  const h = fs.readFileSync(path.join(P, f), 'utf8');
  const body = h.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
  const s = stats(body);
  if (s.thai >= 20 && s.tone === 0) broken.push({ f, thai: s.thai });
});

console.log('pages=' + files.length);
console.log('broken (thai>=20 but zero tone marks): ' + broken.length);
broken.forEach(b => console.log('   ' + b.f.padEnd(24) + 'thai=' + b.thai));
const healthy = files.length - broken.length;
console.log('\nhealthy=' + healthy);
console.log(broken.length === 0 ? 'THAI_OK' : 'THAI_BROKEN ' + broken.map(b => b.f).join(' '));

// time: real 2026-12-26T13:03:20.141Z  |  warped 2026-12-26T13:03:20.705Z (+00:00:00.385)  |  5.0x  |  saved 0.385s  |  real 00:00:00.193  |  modelled 00:00:00.578  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
