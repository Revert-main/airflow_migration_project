const k = require('../chocolate_server/whatisthis/thiscode/lib/knowledge.cjs');
const c = k.load();
console.log('  chunks :', c.chunks.length);
console.log('  sources:');
c.sources.forEach(s => console.log('    ' + (s.file || '') + '  ' + (s.bytes ? s.bytes + 'b' : 'skipped: ' + s.skipped)));
if (c.errors.length) { console.log('  errors:'); c.errors.forEach(e => console.log('    ' + e)); }
const q = process.argv[2] || 'gs_inventory.ps1 ทำอะไร';
console.log('');
console.log('  query: ' + q);
const hits = k.search(q, 3);
if (!hits.length) console.log('    (nothing scored)');
hits.forEach(ch => console.log('    ' + ch.id + '  ' + ch.text.length + ' chars'));
console.log('');
console.log('  rendered {{MEMORY}}: ' + k.render(q).length + ' chars');
console.log('  empty query      : ' + k.render('').length + ' chars (must be 0)');
console.log('  nonsense query   : ' + k.render('zzqqxx flurble').length + ' chars (must be 0)');

// time: real 2026-12-16T04:04:06.059Z  |  warped 2026-12-16T04:04:30.514Z (+00:00:16.239)  |  5.0x  |  saved 16.239s  |  real 00:00:08.119  |  modelled 00:00:24.358  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
