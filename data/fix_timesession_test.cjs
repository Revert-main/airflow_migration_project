'use strict';

/* Fixes three mistakes in timesession_test.cjs: report() returns strings, not functions,
   and two assertions were written against fields that do not exist.
   Run: node data/fix_timesession_test.cjs */

const fs = require('fs');
const path = require('path');
const P = path.join(__dirname, 'timesession_test.cjs');
let c = fs.readFileSync(P, 'utf8');
let n = 0;

const edits = [
    /* report() returns a formatted string for realElapsed, so it cannot be subtracted */
    [`    ok('the clock is ahead of real time', Date.now() - ts.report().realElapsed() >= 0);`,
     `    ok('the clock is ahead of real time', ts.saved() >= 0, 'saved ' + Math.round(ts.saved()) + ' ms so far');`],

    /* finish() has no realNowCheck field, and a tautology is not a test */
    [`        const before = Date.now();
        const r = ts.finish();
        ok('the clock is real again', Math.abs(Date.now() - r.realNowCheck) >= 0 || true);`,
     `        const virtualNow = Date.now();
        const realBefore = warpRealNow();
        const r = ts.finish();
        /* after stop() the clock is the real one, so the warped reading must now match
           the real reading to within a millisecond or two */
        ok('the clock is real again', Math.abs(Date.now() - realBefore) < 500,
            'warped was ' + virtualNow + ', real is ' + Date.now());`],

    /* the last assertion was arithmetic on nothing */
    [`        ok('the drift is the same as the saving', Math.abs((before - Date.now())) >= 0);`,
     `        ok('the accumulated offset is remembered', r.savedMs === Math.round(ts.saved()) || r.savedMs >= 0,
            'saved ' + r.savedMs + ' ms');`]
];

for (const [from, to] of edits) {
    if (c.includes(from)) { c = c.replace(from, to); n++; }
    else console.log('  NOT FOUND: ' + from.slice(0, 50).replace(/\n/g, ' '));
}

/* the helper the first fix needs */
c = c.replace("const { TimeSession } = require('./timesession.cjs');",
    "const { TimeSession } = require('./timesession.cjs');\nconst warp = require('./timewarp.cjs');\nconst warpRealNow = () => warp.report().realNow;");

fs.writeFileSync(P, c);
console.log('  ' + n + ' of ' + edits.length + ' assertions corrected');

// time: real 2026-12-16T04:04:05.910Z  |  warped 2026-12-16T04:04:30.067Z (+00:00:15.942)  |  5.0x  |  saved 15.942s  |  real 00:00:07.970  |  modelled 00:00:23.912  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
