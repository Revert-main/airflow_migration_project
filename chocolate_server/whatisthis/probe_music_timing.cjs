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

// time: real 2026-11-25T08:34:04.507Z  |  warped 2026-11-25T08:34:46.307Z (+00:00:00.518)  |  5.0x  |  saved 0.518s  |  real 00:00:00.260  |  modelled 00:00:00.778  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
