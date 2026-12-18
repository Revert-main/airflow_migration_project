'use strict';

/* Patches logpart.cjs to buffer writes instead of one appendFileSync per line.
   Idempotent: running it twice does nothing the second time. */

const fs = require('fs');
const path = require('path');

const P = path.join(__dirname, 'logpart.cjs');
let c = fs.readFileSync(P, 'utf8');

if (c.includes("emit(line + '\\n')")) {
    console.log('already patched — nothing to do');
    process.exit(0);
}

const edits = [
    /* the per-line write becomes a buffered emit */
    [
        "                if (!dryRun && partName) fs.appendFileSync(path.join(ARCHIVE, partName), line + '\\n');\n                partBytes += lineBytes;",
        "                emit(line + '\\n');\n                partBytes += lineBytes;"
    ],
    /* switching partition on size must flush first */
    [
        "                if (partBytes && partBytes + lineBytes > MAX_PARTITION_BYTES) {\n                    out.push({ name: partName, bytes: partBytes });",
        "                if (partBytes && partBytes + lineBytes > MAX_PARTITION_BYTES) {\n                    flushBuf(true);\n                    out.push({ name: partName, bytes: partBytes });"
    ],
    /* switching partition on day must flush first */
    [
        "                    if (first || stamp > day) {\n                        if (partBytes > 0) out.push({ name: partName, bytes: partBytes });",
        "                    if (first || stamp > day) {\n                        flushBuf(true);\n                        if (partBytes > 0) out.push({ name: partName, bytes: partBytes });"
    ],
    /* the trailing partial line and the final flush */
    [
        "            if (!dryRun) fs.appendFileSync(path.join(ARCHIVE, partName), carry);\n            partBytes += lineBytes;\n        }\n        if (partBytes) out.push({ name: partName, bytes: partBytes });",
        "            emit(carry);\n            partBytes += lineBytes;\n        }\n        flushBuf(true);\n        if (partBytes) out.push({ name: partName, bytes: partBytes });"
    ]
];

let applied = 0;
for (const [from, to] of edits) {
    if (c.includes(from)) { c = c.replace(from, to); applied++; }
    else console.log('  NOT FOUND: ' + from.slice(0, 60).replace(/\n/g, ' '));
}

fs.writeFileSync(P, c);
console.log('  applied ' + applied + ' of ' + edits.length + ' edits');

// time: real 2026-12-16T04:04:06.025Z  |  warped 2026-12-16T04:04:30.410Z (+00:00:16.169)  |  5.0x  |  saved 16.169s  |  real 00:00:08.085  |  modelled 00:00:24.254  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
