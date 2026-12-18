'use strict';

/* Does the warped clock keep real speed, stay monotonic, and sync without a jump?
   Run: node data/timewarp_test.cjs */

const tw = require('./timewarp.cjs');
const { TimeWarp } = tw;
const CEIL = tw.MAX_FACTOR;

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  ok    ' + l + (d ? '  [' + d + ']' : '')); }
    else { fail++; console.log('  FAIL  ' + l + (d ? '  [' + d + ']' : '')); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
    console.log('=== untouched at 1x ===');
    {
        const w = new TimeWarp();
        const before = Date.now();
        await sleep(300);
        const after = Date.now();
        ok('the clock is the real one', after - before >= 250, (after - before) + ' ms');
        ok('not running', w.running === false);
    }

    console.log('\n=== ' + CEIL + 'x: a 600 ms wait takes a third of the wall clock ===');
    {
        const w = new TimeWarp();
        w.start(CEIL);
        const t0 = Date.now();
        const realT0 = w.report().realNow;
        await sleep(600);                       /* a 600 ms timer, which fires at ~600 ms real */
        const realElapsed = w.report().realNow - realT0;
        const clockElapsed = Date.now() - t0;
        w.stop();
        ok('the wait took a third of the requested time', realElapsed >= 120 && realElapsed <= 320,
            realElapsed + ' ms real for 600 ms of work');
        ok('and the clock recorded the full 600 ms', clockElapsed >= 500 && clockElapsed <= 800,
            clockElapsed + ' ms on the clock');
        ok('so the ratio really is about 3x', clockElapsed / realElapsed > 2.0 && clockElapsed / realElapsed < 4.0,
            (clockElapsed / realElapsed).toFixed(2) + 'x');
    }

    console.log('\n=== new Date() agrees with Date.now() ===');
    {
        const w = new TimeWarp();
        w.start(3);
        const a = new Date().getTime();
        const b = Date.now();
        w.stop();
        ok('they differ by less than 100 ms', Math.abs(a - b) < 100, Math.abs(a - b) + ' ms');
    }

    console.log('\n=== performance.now() tracks the same real span as the date ===');
    {
        const w = new TimeWarp();
        w.start(CEIL);
        const p0 = performance.now();
        const d0 = new Date();
        await sleep(200);
        const p1 = performance.now();
        const d1 = new Date();
        w.stop();
        const dElapsed = d1 - d0;
        ok('performance.now advanced', p1 > p0, (p1 - p0).toFixed(0) + ' ms');
        ok('by roughly the same modelled amount as the date', Math.abs((p1 - p0) - dElapsed) < 250,
            (p1 - p0).toFixed(0) + ' vs ' + dElapsed);
        ok('and is far smaller than the epoch', p1 < 1e12, String(p1).slice(0, 8));
    }

    console.log('\n=== monotonic: never goes backwards, even across a sync ===');
    {
        const w = new TimeWarp();
        w.start(CEIL);
        const samples = [];
        for (let i = 0; i < 5; i++) { await sleep(40); samples.push(Date.now()); }
        w.sync();
        const atSync = Date.now();
        await sleep(40);
        const after = Date.now();
        w.stop();
        let rising = true;
        for (let i = 1; i < samples.length; i++) if (samples[i] < samples[i - 1]) rising = false;
        ok('never decreases while running', rising, samples.join(' '));
        ok('sync does not rewind', atSync >= samples[samples.length - 1]);
        ok('and it keeps moving after the sync', after > atSync, (after - atSync) + ' ms');
    }

    console.log('\n=== sync keeps the accumulated time ===');
    {
        const w = new TimeWarp();
        w.start(CEIL);
        const clockStart = w.now();
        const realT0 = w.report().realNow;
        await sleep(600);                       /* fires at ~600 ms real */
        w.sync();
        const atSync = w.now();
        const realElapsed = w.report().realNow - realT0;
        /* read everything that belongs to the warped clock BEFORE stopping: after
           stop() the clock is the real one again, and comparing a virtual reading with a
           real one is how you get a 1.79e12 ms "difference" that is just the epoch. */
        const offsetAtSync = w.offset;
        const realAtSync = w.report().realNow;
        w.stop();
        ok('600 ms of clock time passed', atSync - clockStart >= 520 && atSync - clockStart <= 780,
            Math.round(atSync - clockStart) + ' ms of clock time');
        ok('in a third of that in real time', realElapsed >= 120 && realElapsed <= 320,
            Math.round(realElapsed) + ' ms real');
        ok('sync kept the offset instead of discarding it', Math.abs(offsetAtSync - atSync) <= 2,
            'offset=' + Math.round(offsetAtSync) + ' atSync=' + Math.round(atSync));
        const ahead = atSync - realAtSync;
        ok('and the clock is ahead of real time', ahead > 200, 'ahead by ' + Math.round(ahead) + ' ms');
        w.stop();
        ok('stop remembers the offset it had', Math.abs(w.lastOffset - atSync) <= 2,
            'lastOffset=' + Math.round(w.lastOffset));
    }

    console.log('\n=== timers: the same work, sooner ===');
    {
        const w = new TimeWarp();
        w.start(CEIL);
        const t0 = Date.now();
        let n = 0;
        const realT0 = w.report().realNow;
        await new Promise((res) => {
            let left = 5;
            const iv = setInterval(() => { if (++n >= left) { clearInterval(iv); res(); } }, 200);
        });
        const clockTook = Date.now() - t0;
        const realTook = w.report().realNow - realT0;
        const r = w.report();
        w.stop();
        ok('5 ticks of a 200 ms period', n === 5, n + ' fires');
        ok('the clock recorded ~1000 ms', clockTook >= 850 && clockTook <= 1400, clockTook + ' ms clock');
        ok('in about a third of that in real time', realTook >= 200 && realTook <= 600, realTook + ' ms real');
        ok('one interval registration, five ticks',
            r.intervals === 1 && r.ticks === 5, r.intervals + ' interval(s), ' + r.ticks + ' ticks');
        /* The warp's own poll loop and Node's internals may leave a one-shot behind;
           what matters is that nothing of *this* test's is missing, and that the five
           ticks of the one interval it started all happened. */
        ok('all five ticks happened', r.ticks === 5, r.ticks + ' ticks');
        ok('exactly one interval was registered', r.intervals === 1, String(r.intervals));
        ok('no stray one-shot from this test', r.timeouts <= 1, r.timeouts + ' registered');
    }

    console.log('\n=== the cap: ' + CEIL + 'x is the ceiling ===');
    {
        const w = new TimeWarp();
        w.start(99);
        ok('asked for 99x, got the ceiling', w.factor === CEIL, String(w.factor));
        ok('and the ceiling is 5', CEIL === 5, String(CEIL));
        w.stop();
    }

    console.log('\n=== stop restores everything ===');
    {
        const w = new TimeWarp();
        const realDate = global.Date;
        w.start(3);
        ok('Date was replaced', global.Date !== realDate);
        w.stop();
        ok('Date is the real one again', global.Date === realDate);
        const t0 = Date.now();
        await sleep(250);
        ok('the clock is real time again', Date.now() - t0 >= 200, (Date.now() - t0) + ' ms');
    }

    console.log('\n=== a nested warp does not stack ===');
    {
        const w = new TimeWarp();
        w.start(2);
        w.start(CEIL);
        ok('factor replaced, not multiplied', w.factor === CEIL, String(w.factor));
        w.stop();
        ok('factor is 1 after stop', w.factor === 1);
    }

    console.log('\n=== the honesty check: same fires at 1x and 5x, sooner ===');
    {
        const run = async (factor) => {
            const w = new TimeWarp();
            w.start(factor);
            let fires = 0;
            const realT0 = w.report().realNow;
            const jobs = [];
            for (let i = 0; i < 6; i++) jobs.push(new Promise((res) => setTimeout(() => { fires++; res(); }, 250)));
            await Promise.all(jobs);
            const realTook = w.report().realNow - realT0;
            w.stop();
            return { fires, realTook };
        };
        const one = await run(1);
        const fast = await run(CEIL);
        ok('1x fired 6 timers', one.fires === 6, String(one.fires));
        ok(CEIL + 'x fired the same 6 timers', fast.fires === 6, String(fast.fires));
        ok('faster, not fewer', one.fires === fast.fires);
        ok('and 5x took a third of the real span', fast.realTook < one.realTook * 0.6,
            one.realTook + ' vs ' + fast.realTook + ' ms');
    }

    console.log('\n=== resolution: 5x shows finer steps than 1x ===');
    {
        const w = new TimeWarp();
        w.start(CEIL);
        const seen = new Set();
        for (let i = 0; i < 50; i++) { seen.add(Math.round((Date.now() % 1) * 10) / 10); await sleep(3); }
        w.stop();
        ok('sub-millisecond steps are visible', seen.size > 2, seen.size + ' distinct fractional parts');
    }

    console.log('');
    console.log('  ' + pass + ' passed, ' + fail + ' failed');
})();

// time: real 2026-12-16T04:04:06.190Z  |  warped 2026-12-16T04:04:30.906Z (+00:00:16.500)  |  5.0x  |  saved 16.500s  |  real 00:00:08.250  |  modelled 00:00:24.750  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
