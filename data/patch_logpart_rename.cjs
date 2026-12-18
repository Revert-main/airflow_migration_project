'use strict';

/* Renames the write buffer in logpart.cjs so it stops clashing with the read buffer,
   and defines the flush threshold. Idempotent. */

const fs = require('fs');
const path = require('path');

const P = path.join(__dirname, 'logpart.cjs');
let c = fs.readFileSync(P, 'utf8');

if (c.includes('const FLUSH_AT')) {
    console.log('already renamed — nothing to do');
    process.exit(0);
}

/* the read buffer is CHUNK-sized and the write buffer is text; they are different
   things and sharing a name is why the file did not parse */
c = c.replace('    let buf = \'\';                  /* pending writes for the current partition */',
    '    let pending = \'\';              /* text written but not yet flushed to disk */');
c = c.replace('        buf = \'\';\n        if (!dryRun) fs.mkdirSync(ARCHIVE, { recursive: true });',
    '        pending = \'\';\n        if (!dryRun) fs.mkdirSync(ARCHIVE, { recursive: true });');
c = c.replace('    if (dryRun || !buf) return;\n    if (!force && buf.length < FLUSH_AT) return;\n        fs.appendFileSync(path.join(ARCHIVE, partName), buf);\n        buf = \'\';',
    '    if (dryRun || !pending) return;\n    if (!force && pending.length < FLUSH_AT) return;\n        fs.appendFileSync(path.join(ARCHIVE, partName), pending);\n        pending = \'\';');
c = c.replace('        buf += s;\n        if (buf.length >= FLUSH_AT) flushBuf(false);',
    '        pending += s;\n        if (pending.length >= FLUSH_AT) flushBuf(false);');

/* the threshold, next to the other size constants */
c = c.replace('const MAX_PARTITION_BYTES = MAX_PARTITION_MB * MB;',
    `const MAX_PARTITION_BYTES = MAX_PARTITION_MB * MB;

/* How much text accumulates before it is written. One megabyte turns 120 million
   per-line syscalls into about twelve thousand. */
const FLUSH_AT = 1024 * 1024;`);

fs.writeFileSync(P, c);
console.log('  renamed and FLUSH_AT added');

// time: real 2026-12-16T04:04:06.026Z  |  warped 2026-12-16T04:04:30.414Z (+00:00:16.172)  |  5.0x  |  saved 16.172s  |  real 00:00:08.086  |  modelled 00:00:24.258  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
