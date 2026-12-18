'use strict';
/* How long does a music search take, and does it always come back?
 * Run: node probe_music_timing.cjs music เพลง adele shape+of+you
 */
const w = require('./websearch.cjs');

(async () => {
    const qs = process.argv.slice(2);
    if (!qs.length) { console.log('usage: node probe_music_timing.cjs <query> ...'); return; }
    for (const q of qs) {
        const t = Date.now();
        const r = await w.youtube(q, { limit: 5 });
        const ms = Date.now() - t;
        console.log(`${JSON.stringify(q).padEnd(18)} ok=${r.ok} n=${r.results.length} ms=${ms} err=${r.error || '-'}`);
        for (const x of r.results) console.log('     ' + x.id + '  ' + x.title.slice(0, 58));
    }
})();

// time: real 2026-12-16T04:04:03.892Z  |  warped 2026-12-16T04:04:24.013Z (+00:00:11.906)  |  5.0x  |  saved 11.906s  |  real 00:00:05.952  |  modelled 00:00:17.858  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
