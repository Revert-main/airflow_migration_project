'use strict';

/* The two time tests assert 3x, because 3 was the ceiling when they were written. The
   ceiling is 5 now, so the expectations are rewritten to read the ceiling from the module
   rather than to hard-code a number that will be wrong again.
   Run: node data/cd_airflow.cjs -t 60 fix_warp5x_tests.cjs */

const fs = require('fs');
const path = require('path');
const HERE = __dirname;

let n = 0;
function patch(file, edits) {
    const p = path.join(HERE, file);
    let c = fs.readFileSync(p, 'utf8');
    for (const [from, to] of edits) {
        if (c.includes(from)) { c = c.split(from).join(to); n++; }
        else console.log('  not found in ' + file + ': ' + from.slice(0, 64).replace(/\n/g, ' '));
    }
    fs.writeFileSync(p, c);
    console.log('  patched ' + file);
}

patch('timewarp_test.cjs', [
    /* read the ceiling instead of assuming it */
    ["const { TimeWarp } = require('./timewarp.cjs');",
     "const tw = require('./timewarp.cjs');\nconst { TimeWarp } = tw;\nconst CEIL = tw.MAX_FACTOR;"],

    /* the heading and the assertion of the first timing block */
    ["    console.log('\\n=== 3x: a 300 ms wait is done in a third of the wall clock ===');\n    {\n        const w = new TimeWarp();\n        w.start(3);",
     "    console.log('\\n=== ' + CEIL + 'x: a 600 ms wait is done in a fifth of the wall clock ===');\n    {\n        const w = new TimeWarp();\n        w.start(CEIL);"],
    ["        await sleep(300);                       /* a 300 ms timer, which fires at ~100 ms real */",
     "        await sleep(600);                       /* a 600 ms timer, which fires at ~120 ms real */"],
    ["        ok('the wait took ~100 ms of real time', realElapsed >= 60 && realElapsed <= 200,\n            realElapsed + ' ms real');",
     "        ok('the wait took a fraction of the requested time', realElapsed >= 60 && realElapsed <= 260,\n            realElapsed + ' ms real for 600 ms of work');"],
    ["        ok('and the clock recorded the full 300 ms', clockElapsed >= 250 && clockElapsed <= 450,\n            clockElapsed + ' ms on the clock');",
     "        ok('and the clock recorded the full 600 ms', clockElapsed >= 500 && clockElapsed <= 800,\n            clockElapsed + ' ms on the clock');"],
    ["        ok('so the ratio really is about 3x', clockElapsed / realElapsed > 2.2,\n            (clockElapsed / realElapsed).toFixed(2) + 'x');",
     "        ok('so the ratio really is about ' + CEIL + 'x', clockElapsed / realElapsed > CEIL * 0.7,\n            (clockElapsed / realElapsed).toFixed(2) + 'x');"],

    /* the sync block */
    ["        w.start(3);\n        const clockStart = w.now();", "        w.start(CEIL);\n        const clockStart = w.now();"],
    ["        await sleep(600);                       /* fires at ~200 ms real */\n        w.sync();",
     "        await sleep(600);                       /* fires at ~120 ms real */\n        w.sync();"],
    ["        ok('in about a third of that in real time', realElapsed <= 320,",
     "        ok('in a fraction of that in real time', realElapsed <= 260,"],

    /* performance block */
    ["    console.log('\\n=== performance.now() is virtual too, and is a duration ===');\n    {\n        const w = new TimeWarp();\n        w.start(3);",
     "    console.log('\\n=== performance.now() is virtual too, and is a duration ===');\n    {\n        const w = new TimeWarp();\n        w.start(CEIL);"],

    /* monotonic block */
    ["    console.log('\\n=== monotonic: never goes backwards, even across a sync ===');\n    {\n        const w = new TimeWarp();\n        w.start(3);",
     "    console.log('\\n=== monotonic: never goes backwards, even across a sync ===');\n    {\n        const w = new TimeWarp();\n        w.start(CEIL);"],

    /* the cap block: it asked for 10 and expected 3 */
    ["    console.log('\\n=== the cap: 3x is the ceiling ===');\n    {\n        const w = new TimeWarp();\n        w.start(10);\n        ok('asked for 10x, got 3x', w.factor === 3, String(w.factor));\n        w.stop();\n    }",
     "    console.log('\\n=== the cap: ' + CEIL + 'x is the ceiling ===');\n    {\n        const w = new TimeWarp();\n        w.start(99);\n        ok('asked for 99x, got the ceiling', w.factor === CEIL, String(w.factor));\n        ok('and the ceiling is 5', CEIL === 5, String(CEIL));\n        w.stop();\n    }"],

    /* interval block */
    ["        const w = new TimeWarp();\n        w.start(3);\n        const t0 = Date.now();\n        let n = 0;",
     "        const w = new TimeWarp();\n        w.start(CEIL);\n        const t0 = Date.now();\n        let n = 0;"],

    /* nested block */
    ["        const w = new TimeWarp();\n        w.start(2);\n        w.start(3);\n        ok('factor replaced, not multiplied', w.factor === 3, String(w.factor));",
     "        const w = new TimeWarp();\n        w.start(2);\n        w.start(CEIL);\n        ok('factor replaced, not multiplied', w.factor === CEIL, String(w.factor));"],

    /* the honesty check, which runs both factors */
    ["        const one = await run(1);\n        const three = await run(3);\n        ok('1x fired 6 timers', one === 6, String(one));\n        ok('3x fired the same 6 timers', three === 6, String(three));\n        ok('faster, not fewer', one === three);",
     "        const one = await run(1);\n        const fast = await run(CEIL);\n        ok('1x fired 6 timers', one === 6, String(one));\n        ok(CEIL + 'x fired the same 6 timers', fast === 6, String(fast));\n        ok('faster, not fewer', one === fast);"]
]);

patch('timesession_test.cjs', [
    ["    console.log('=== the warp is on, at the maximum ===');\n    ok('it started', start.running === 3, 'asked ' + start.requested + ', running ' + start.running);",
     "    const CEIL = require('./timewarp.cjs').MAX_FACTOR;\n    console.log('=== the warp is on, at the maximum ===');\n    ok('it started', start.running === CEIL, 'asked ' + start.requested + ', running ' + start.running);"],
    ["        ok('a 900 ms wait took ~300 ms of real time', real >= 200 && real <= 500, Math.round(real) + ' ms');",
     "        ok('a 900 ms wait took a fraction of that in real time', real >= 100 && real <= 420, Math.round(real) + ' ms');"]
]);

console.log('  ' + n + ' replacements');

// time: real 2026-12-16T04:04:05.913Z  |  warped 2026-12-16T04:04:30.076Z (+00:00:15.947)  |  5.0x  |  saved 15.947s  |  real 00:00:07.973  |  modelled 00:00:23.920  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
