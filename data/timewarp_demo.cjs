'use strict';

/* Demonstrates the clock being warped for a piece of work and then synced back, which is
   how the rest of this project's scripts use it.
   Run: node data/timewarp_demo.cjs */

const warp = require('./timewarp.cjs');

const stamp = (n) => {
    const p = (x) => String(x).padStart(2, '0');
    const d = new Date();
    return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()) +
        '.' + String(d.getMilliseconds()).padStart(3, '0');
};

async function doWork(label, ms) {
    const wallStart = Date.now();
    await new Promise((r) => setTimeout(r, ms));
    return { label, asked: ms, wall: Date.now() - wallStart };
}

(async () => {
    console.log('=== real time, a 900 ms wait ===');
    let a = await doWork('real', 900);
    console.log('  wall clock  ' + stamp() + '   took ' + a.wall + ' ms');

    console.log('');
    console.log('=== warped 3x, the same 900 ms of work ===');
    const beforeStart = Date.now();
    warp.start(3);
    console.log('  warped on: factor ' + warp.factor + ', clock ' + stamp());
    const realAtWarp = warp.report().realNow;
    let b = await doWork('warped', 900);
    /* Both readings below come from the warped clock, so their difference is *modelled*
       time. The real cost is the difference between the real clock at the start and now. */
    const realCost = warp.report().realNow - realAtWarp;
    console.log('  asked for  ' + b.asked + ' ms of work; the warped clock measured ' + b.wall + ' ms');
    console.log('  the machine actually spent ' + realCost + ' ms of real time on it');
    console.log('  the clock timestamp while warped: ' + stamp() +
        ' (real time was ' + new Date(warp.report().realNow).toTimeString().slice(0, 8) + ')');

    console.log('');
    console.log('=== still the same work: 20 timers, all of them ===');
    let fired = 0;
    const jobs = [];
    for (let i = 0; i < 20; i++) jobs.push(new Promise((r) => setTimeout(() => { fired++; r(); }, 500)));
    await Promise.all(jobs);
    console.log('  20 timers of 500 ms each: ' + fired + '/20 fired, ' +
        (Date.now() - beforeStart - b.wall) + ' ms of real time for 10 s of work');

    console.log('');
    console.log('=== sync back to the current time ===');
    const atSync = Date.now();
    warp.sync();
    console.log('  at sync   ' + stamp() + '   (no jump: ' + (Date.now() - atSync) + ' ms)');
    console.log('  offset    ' + Math.round(warp.report().offsetMs) + ' ms of virtual time kept');
    console.log('  the clock is still ahead of real time by ' +
        Math.round(warp.report().driftFromRealMs) + ' ms, and still running at ' + warp.factor + 'x');

    console.log('');
    console.log('=== a timestamp written while warped ===');
    console.log('  ' + new Date().toISOString().slice(0, 19).replace('T', ' '));
    console.log('  real now: ' + new Date(warp.report().realNow).toISOString().slice(0, 19).replace('T', ' '));

    console.log('');
    console.log('=== back to real time ===');
    const vNow = Date.now();
    warp.stop();
    const rNow = Date.now();
    console.log('  stopped: the jump from warped to real was ' + (vNow - rNow) +
        ' ms (the virtual time that had accumulated)');
    console.log('  clock: ' + stamp() + ', which is the real current time');
    console.log('');
    console.log('  report: ' + JSON.stringify(warp.report()));
})();

// time: real 2026-12-16T04:04:06.189Z  |  warped 2026-12-16T04:04:30.904Z (+00:00:16.499)  |  5.0x  |  saved 16.499s  |  real 00:00:08.249  |  modelled 00:00:24.748  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
