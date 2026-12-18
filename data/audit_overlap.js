const fs = require('fs');
const path = require('path');
const P = 'F:/Users/User/airflow_migration_project/pages';
const files = fs.readdirSync(P).filter(f => f.endsWith('.html')).sort();

const issues = [];
files.forEach(f => {
  const h = fs.readFileSync(path.join(P, f), 'utf8');
  const css = [...h.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(m => m[1]).join('\n') +
    '\n' + [...h.matchAll(/style=["']([^"']*)["']/gi)].map(m => m[1]).join('\n');

  const layers = [];
  [...css.matchAll(/(^|[},])\s*([^{}@]{1,110}?)\{([^}]*)\}/g)].forEach(m => {
    const sel = m[2].replace(/\s+/g, ' ').trim();
    const body = m[3];
    if (!/position\s*:\s*(fixed|sticky)/i.test(body)) return;
    if (sel.indexOf('::') >= 0) return;
    const z = (body.match(/z-index\s*:\s*(-?\d+)/i) || [])[1];
    const pos = (body.match(/position\s*:\s*(fixed|sticky)/i) || [])[1];
    if (z === undefined) return;
    layers.push({ sel: sel.replace(/\/\*[\s\S]*?\*\//g, '').trim().slice(0, 44), pos, z: Number(z) });
  });

  if (layers.length < 2) return;

  const seen = new Map();
  layers.forEach(l => { if (!seen.has(l.z)) seen.set(l.z, []); seen.get(l.z).push(l.sel); });
  const dup = [...seen.entries()].filter(([z, s]) => s.length > 1).map(([z, s]) => 'z=' + z + ':' + s.join(' + '));

  const sorted = layers.slice().sort((a, b) => a.z - b.z);
  const unique = [];
  sorted.forEach(l => { if (!unique.some(u => u.z === l.z)) unique.push(l); });
  let monotonic = true;
  for (let i = 1; i < sorted.length; i++) if (sorted[i].z < sorted[i - 1].z && unique.every(u => u.z !== sorted[i].z)) monotonic = false;

  issues.push({ f, n: layers.length, dup, order: unique.map(u => u.z + ':' + u.sel).join('  →  ') });
});

console.log('pages with 2+ z-indexed floating layers: ' + issues.length + '\n');
issues.forEach(i => {
  console.log(i.f + '  (' + i.n + ' layers)');
  console.log('   order : ' + i.order);
  if (i.dup.length) console.log('   DUP   : ' + i.dup.join(' ; '));
  console.log('');
});
const bad = issues.filter(i => i.dup.length);
console.log(bad.length ? 'OVERLAP_ISSUES ' + bad.length : 'OVERLAP_CLEAN (no duplicate z-index collisions)');

// time: real 2026-12-16T04:04:04.486Z  |  warped 2026-12-16T04:04:25.794Z (+00:00:13.092)  |  5.0x  |  saved 13.092s  |  real 00:00:06.546  |  modelled 00:00:19.638  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
