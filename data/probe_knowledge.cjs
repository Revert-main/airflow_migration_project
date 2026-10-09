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

// time: real 2026-10-07T10:36:26.130Z  |  warped 2026-10-07T10:36:26.548Z (+00:00:00.330)  |  5.0x  |  saved 0.330s  |  real 00:00:00.165  |  modelled 00:00:00.495  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
