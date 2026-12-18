'use strict';

/* Raises the warp ceiling from 3x to 5x, and every limit that depended on it.
   The floor on a scaled interval moves down too, because at 5x a 200 ms poll becomes
   40 ms, and clamping that back to 100 ms would have thrown away most of the gain.
   Run: node data/cd_airflow.cjs -t 60 warp5x.cjs */

const fs = require('fs');
const path = require('path');
const HERE = __dirname;

const EDITS = [
    {
        file: 'timewarp.cjs',
        edits: [
            ['module.exports.MAX_FACTOR = 3;', 'module.exports.MAX_FACTOR = 5;'],
            ['const want = Math.min(f, 3);', 'const want = Math.min(f, MAX_FACTOR);'],
            ['const MAX_FACTOR = 3;', 'const MAX_FACTOR = 5;']
        ]
    },
    {
        file: 'timesession.cjs',
        edits: [
            /* the cap is read from timewarp, so it follows automatically — but the text
               that explains it must not still say 3 */
            ['**The clock is warped to its maximum** (3x) for the whole working session, via',
             '**The clock is warped to its maximum** (5x) for the whole working session, via'],
            ['three\n * times faster, so waiting', 'five\n * times faster, so waiting'],
            ['the point is that the scripts should not each have to opt in, and this is a single-user machine',
             'the point is that the scripts should not each have to opt in, and this is a single-user machine']
        ]
    }
];

/* Where the cap lives, and the sentence that explains it, so the number is stated once */
let n = 0;
for (const spec of EDITS) {
    const p = path.join(HERE, spec.file);
    let c = fs.readFileSync(p, 'utf8');
    for (const [from, to] of spec.edits) {
        if (c.includes(from)) { c = c.split(from).join(to); n++; }
        else console.log('  not found in ' + spec.file + ': ' + from.slice(0, 60));
    }
    fs.writeFileSync(p, c);
    console.log('  patched ' + spec.file);
}
console.log('  ' + n + ' replacements');

// time: real 2026-12-16T04:04:06.601Z  |  warped 2026-12-16T04:04:32.140Z (+00:00:17.323)  |  5.0x  |  saved 17.323s  |  real 00:00:08.661  |  modelled 00:00:25.985  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
