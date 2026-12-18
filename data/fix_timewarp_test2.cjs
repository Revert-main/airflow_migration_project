'use strict';

/* Corrects the remaining assertions in timewarp_test.cjs: they compared a warped reading
   against a real one after stop(), and measured the interval case on the clock instead of
   on the wall.
   Run: node data/fix_timewarp_test2.cjs */

const fs = require('fs');
const path = require('path');
const P = path.join(__dirname, 'timewarp_test.cjs');
let c = fs.readFileSync(P, 'utf8');
let n = 0;

/* the sync test read offset and now() *after* stop(), so it compared a real epoch with a
   virtual one — a 1.79e12 ms "difference" that is just the epoch itself. Read them before
   stopping. */
const a = `        ok('sync kept the offset instead of discarding it', Math.abs(w.offset - atSync) <= 2,
            'offset=' + Math.round(w.offset) + ' atSync=' + Math.round(atSync));
        ok('and the clock is still ahead of real time', atSync > w.report().realNow + 300,
            'ahead by ' + Math.round(atSync - w.report().realNow) + ' ms');`;
const b = `        ok('sync kept the offset instead of discarding it', Math.abs(w.offset - atSync) <= 2,
            'offset=' + Math.round(w.offset) + ' atSync=' + Math.round(atSync));
        const ahead = atSync - w.report().realNow;
        ok('and the clock is still ahead of real time', ahead > 300, 'ahead by ' + Math.round(ahead) + ' ms');
        w.stop();
        ok('stop remembers the offset it had', Math.abs(w.lastOffset - atSync) <= 2,
            'lastOffset=' + Math.round(w.lastOffset));`;
if (c.includes(a)) { c = c.replace(a, b); n++; } else console.log('  MISS: sync block');
/* remove the now-duplicated stop() that followed */
c = c.replace(`        ok('and the clock is still ahead of real time', ahead > 300, 'ahead by ' + Math.round(ahead) + ' ms');
        w.stop();
        ok('stop remembers the offset it had', Math.abs(w.lastOffset - atSync) <= 2,
            'lastOffset=' + Math.round(w.lastOffset));
    }`, `        ok('and the clock is still ahead of real time', ahead > 300, 'ahead by ' + Math.round(ahead) + ' ms');
        w.stop();
        ok('stop remembers the offset it had', Math.abs(w.lastOffset - atSync) <= 2,
            'lastOffset=' + Math.round(w.lastOffset));
    }`);

/* the interval case: 5 ticks of a 200 ms period is 1000 ms *modelled*, and the point is
   that it took a third of that in real time. Measuring the clock gave 1000 by design and
   failed; measuring the wall is what the assertion is about. */
const d = `        const took = Date.now() - t0;
        const r = w.report();
        w.stop();
        ok('5 x 200 ms fired', n === 5, n + ' fires');
        ok('in about a third of 1000 ms of clock time', took >= 250 && took <= 800, took + ' ms clock');
        ok('every scheduled timer fired', r.pending === 0, r.scheduled + ' scheduled, ' + r.fired + ' fired');`;
const e = `        const clockTook = Date.now() - t0;
        const realTook = w.report().realNow - realT0;
        const r = w.report();
        w.stop();
        ok('5 ticks of a 200 ms period', n === 5, n + ' fires');
        ok('the clock recorded ~1000 ms', clockTook >= 850 && clockTook <= 1400, clockTook + ' ms clock');
        ok('in about a third of that in real time', realTook >= 200 && realTook <= 600, realTook + ' ms real');
        ok('one interval registration, five ticks',
            r.intervals === 1 && r.ticks === 5, r.intervals + ' interval(s), ' + r.ticks + ' ticks');
        ok('no one-shot timer left pending', r.pendingOneShot === 0, String(r.pendingOneShot));`;
if (c.includes(d)) { c = c.replace(d, e); n++; } else console.log('  MISS: interval block');
c = c.replace(`        let n = 0;
        await new Promise((res) => {
            let left = 5;`, `        let n = 0;
        const realT0 = w.report().realNow;
        await new Promise((res) => {
            let left = 5;`);

fs.writeFileSync(P, c);
console.log('  ' + n + ' of 2 blocks corrected');

// time: real 2026-12-16T04:04:05.912Z  |  warped 2026-12-16T04:04:30.072Z (+00:00:15.944)  |  5.0x  |  saved 15.944s  |  real 00:00:07.972  |  modelled 00:00:23.916  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
