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

// time: real 2026-12-26T13:03:20.221Z  |  warped 2026-12-26T13:03:20.947Z (+00:00:00.546)  |  5.0x  |  saved 0.546s  |  real 00:00:00.273  |  modelled 00:00:00.819  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
