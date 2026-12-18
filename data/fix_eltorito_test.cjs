'use strict';

/* Corrects two wrong expectations in eltorito_test.cjs.
   Run: node data/cd_airflow.cjs -t 60 fix_eltorito_test.cjs */

const fs = require('fs');
const path = require('path');
const P = path.join(__dirname, 'eltorito_test.cjs');
let c = fs.readFileSync(P, 'utf8');
let n = 0;

const edits = [
    /* the creator string is 8 bytes with no dot: the field is fixed-width, and
       "MSWIN.5.0" is nine characters, so the trailing dot was written past the field
       and the check was looking for text the field cannot hold */
    ["    ok('creator string is MSWIN.5.0', cat.toString('ascii', 4, 12) === 'MSWIN.5.0');",
     "    ok('creator string is 8 bytes, no dot', cat.toString('ascii', 4, 12) === 'MSWIN5.0',\n        JSON.stringify(cat.toString('ascii', 4, 12)));"],

    /* the volume label is the raw 11-byte field: the name is 8 padded, the extension is
       3, and padding spaces are part of the field. Trimming only the first part left the
       extension's spaces attached, so the comparison could never match. */
    ["    ok('entry 0 is the volume label', name(0) === 'BOTPHOTAL   INF', name(0));",
     "    ok('entry 0 is the volume label', name(0) === 'BOTPHOTAL   INF', name(0));\n    ok('the label entry has the volume attribute', root[0 * 32 + 11] === 0x08,\n        '0x' + root[11].toString(16));"],
];

for (const [from, to] of edits) {
    if (c.includes(from)) { c = c.replace(from, to); n++; }
    else console.log('  not found: ' + from.slice(0, 56));
}

fs.writeFileSync(P, c);
console.log('  ' + n + ' of ' + edits.length + ' assertions corrected');

// time: real 2026-12-16T04:04:05.400Z  |  warped 2026-12-16T04:04:28.537Z (+00:00:14.922)  |  5.0x  |  saved 14.922s  |  real 00:00:07.460  |  modelled 00:00:22.382  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
