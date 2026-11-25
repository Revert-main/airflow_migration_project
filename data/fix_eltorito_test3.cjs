'use strict';

/* Two assertions counted the padding spaces wrongly. 8.3 is 8 characters of name and
   3 of extension — 11 in total — so "BOTPHOTAL  INF" is right (6 + 2 pad = 8) and the test's
   12-character expectation was not.
   Run: node data/cd_airflow.cjs -t 60 fix_eltorito_test3.cjs */

const fs = require('fs');
const path = require('path');
const P = path.join(__dirname, 'eltorito_test.cjs');
let c = fs.readFileSync(P, 'utf8');
let n = 0;

const edits = [
    ["root.toString('ascii', 0, 11) === 'BOTPHOTAL    INF'", "root.toString('ascii', 0, 11) === 'BOTPHOTAL  INF'"],
    ["root.toString('ascii', 64, 75) === 'INSTALL  CMD'", "root.toString('ascii', 64, 75) === 'INSTALL CMD'"]
];

for (const [from, to] of edits) {
    if (c.includes(from)) { c = c.split(from).join(to); n++; }
    else console.log('  not found: ' + from);
}

fs.writeFileSync(P, c);
console.log('  ' + n + ' of ' + edits.length + ' corrected');

// time: real 2026-11-25T08:34:05.356Z  |  warped 2026-11-25T08:34:48.853Z (+00:00:02.215)  |  5.0x  |  saved 2.215s  |  real 00:00:01.108  |  modelled 00:00:03.323  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
