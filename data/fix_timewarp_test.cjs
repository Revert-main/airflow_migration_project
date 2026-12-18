'use strict';

/* Corrects two assertions in timewarp_test.cjs that measured the wrong thing.
   Run: node data/fix_timewarp_test.cjs */

const fs = require('fs');
const path = require('path');
const P = path.join(__dirname, 'timewarp_test.cjs');
let c = fs.readFileSync(P, 'utf8');

/* A 300 ms timer under 3x fires after 100 ms of real time, so the clock advances by
   300 ms — the *modelled* duration — not 900 ms. What makes it faster is that 300 ms of
   work is done in a third of the wall clock, which has to be measured in real time. */
c = c.replace(
`    console.log('\\n=== 3x: 900 ms of clock time in ~300 ms of real time ===');
    {
        const w = new TimeWarp();
        w.start(3);
        const t0 = Date.now();
        const r0 = Date.now() - w.report().realNow;   /* the warped offset at start */
        await sleep(300);
        const virtualElapsed = (Date.now() - t0);
        w.stop();
        ok('a 300 ms sleep advanced the clock ~900 ms', virtualElapsed >= 700 && virtualElapsed <= 1250,
            virtualElapsed + ' ms on the clock');
    }`,
`    console.log('\\n=== 3x: a 300 ms wait is done in a third of the wall clock ===');
    {
        const w = new TimeWarp();
        w.start(3);
        const t0 = Date.now();
        const realT0 = w.report().realNow;
        await sleep(300);                       /* a 300 ms timer, which fires at ~100 ms real */
        const realElapsed = w.report().realNow - realT0;
        const clockElapsed = Date.now() - t0;
        w.stop();
        ok('the wait took ~100 ms of real time', realElapsed >= 60 && realElapsed <= 200,
            realElapsed + ' ms real');
        ok('and the clock recorded the full 300 ms', clockElapsed >= 250 && clockElapsed <= 450,
            clockElapsed + ' ms on the clock');
        ok('so the ratio really is about 3x', clockElapsed / realElapsed > 2.2,
            (clockElapsed / realElapsed).toFixed(2) + 'x');
    }`);

/* Same correction: the clock advance equals the modelled duration, and the point is
   that it took a third of the real time. */
c = c.replace(
`    console.log('\\n=== sync keeps the accumulated time ===');
    {
        const w = new TimeWarp();
        w.start(3);
        const realStart = w.report().realNow;
        await sleep(400);
        w.sync();
        const atSync = w.now();
        w.stop();
        const advanced = atSync - realStart;
        ok('the clock advanced by roughly 3x the sleep', advanced >= 900 && advanced <= 1700,
            Math.round(advanced) + ' ms of virtual time');
        ok('the offset is kept, not discarded', w.offset === atSync, String(Math.round(w.offset)));
    }`,
`    console.log('\\n=== sync keeps the accumulated time ===');
    {
        const w = new TimeWarp();
        w.start(3);
        const clockStart = w.now();
        const realT0 = w.report().realNow;
        await sleep(600);                       /* fires at ~200 ms real */
        w.sync();
        const atSync = w.now();
        const realElapsed = w.report().realNow - realT0;
        w.stop();
        ok('600 ms of clock time passed', atSync - clockStart >= 520 && atSync - clockStart <= 780,
            Math.round(atSync - clockStart) + ' ms of clock time');
        ok('in about a third of that in real time', realElapsed <= 320,
            Math.round(realElapsed) + ' ms real');
        ok('sync kept the offset instead of discarding it', Math.abs(w.offset - atSync) <= 2,
            'offset=' + Math.round(w.offset) + ' atSync=' + Math.round(atSync));
        ok('and the clock is still ahead of real time', atSync > w.report().realNow + 300,
            'ahead by ' + Math.round(atSync - w.report().realNow) + ' ms');
    }`);

fs.writeFileSync(P, c);
console.log('  2 assertions rewritten to measure the right thing');

// time: real 2026-12-16T04:04:05.911Z  |  warped 2026-12-16T04:04:30.069Z (+00:00:15.942)  |  5.0x  |  saved 15.942s  |  real 00:00:07.971  |  modelled 00:00:23.913  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
