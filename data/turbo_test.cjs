'use strict';

/* Does turbo actually make waiting faster without doing less work?
   Run: node data/turbo_test.cjs */

const { Turbo } = require('./turbo.cjs');

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  ok    ' + l + (d ? '  [' + d + ']' : '')); }
    else { fail++; console.log('  FAIL  ' + l + (d ? '  [' + d + ']' : '')); }
};

(async () => {
    console.log('=== off by default when TURBO is unset ===');
    {
        const t = new Turbo();
        t.factor = 1;
        ok('no speedup requested', t.on === false);
        const s = Date.now();
        await t.sleep(600);
        const took = Date.now() - s;
        ok('a 600 ms sleep really takes ~600 ms', took >= 550 && took < 900, took + ' ms');
        ok('work counter advanced', t.work === 1, String(t.work));
    }

    console.log('\n=== 3x: three waits in a third of the time, same step count ===');
    {
        const t = new Turbo();
        t.factor = 3;
        const s = Date.now();
        await t.sleep(300); await t.sleep(300); await t.sleep(300);
        const took = Date.now() - s;
        ok('900 ms of waiting took ~300 ms', took >= 250 && took < 600, took + ' ms');
        ok('3 steps, not fewer', t.work === 3, String(t.work));
        ok('reported saved ~600 ms', t.savedMs >= 550, Math.round(t.savedMs) + ' ms');
        ok('virtual clock still counts the full 900 ms', t.virtualMs >= 880, t.virtualMs + ' ms');
        ok('measured speedup is near 3x', t.actualSpeedup > 2.4 && t.actualSpeedup < 3.6, t.actualSpeedup + 'x');
    }

    console.log('\n=== the cap ===');
    {
        const t = new Turbo();
        t.factor = 3;
        ok('never scales past 3x', t.scaled(3000) === 1000, t.scaled(3000) + ' ms for 3000');
        /* a poll interval must not go under the Windows floor */
        const got = await t.sleepAtLeast(50, 100);
        ok('a tiny wait is floored at 100 ms', got >= 100, got + ' ms');
    }

    console.log('\n=== deadlines are never scaled ===');
    {
        const t = new Turbo();
        t.factor = 3;
        ok('a 30 s deadline stays 30 s', t.deadline(30000) === 30000, t.deadline(30000) + ' ms');
    }

    console.log('\n=== poll: same number of attempts, less wall clock ===');
    {
        const real = new Turbo(); real.factor = 1;
        const fast = new Turbo(); fast.factor = 3;

        let n = 0;
        const cond = async () => ++n >= 4;

        const s1 = Date.now();
        const r1 = await real.poll(cond, { every: 100, until: 5000, label: 'real' });
        const tookReal = Date.now() - s1;

        let m = 0;
        const cond2 = async () => ++m >= 4;
        const s2 = Date.now();
        const r2 = await fast.poll(cond2, { every: 100, until: 5000, label: 'fast', floor: 100 });
        const tookFast = Date.now() - s2;

        ok('real run: succeeded', r1.ok);
        ok('turbo run: succeeded', r2.ok);
        ok('same number of attempts', r1.tries === r2.tries, r1.tries + ' vs ' + r2.tries);
        ok('turbo finished no slower', tookFast <= tookReal + 60, tookReal + ' ms vs ' + tookFast + ' ms');
    }

    console.log('\n=== poll timeout: turbo still honours the modelled deadline ===');
    {
        const t = new Turbo();
        t.factor = 3;
        const s = Date.now();
        const r = await t.poll(async () => false, { every: 200, until: 1200, floor: 100 });
        const took = Date.now() - s;
        ok('it gave up', r.ok === false);
        ok('after about 1200 modelled ms', r.waitedVirtual >= 1150, r.waitedVirtual + ' ms virtual');
        ok('in about a third of that real time', took < 900, took + ' ms real');
    }

    console.log('\n=== verify: a faster run that did less work is caught ===');
    {
        const t = new Turbo();
        t.factor = 3;
        await t.sleep(300); await t.sleep(300);
        const v = t.verify(2);
        ok('work matches when it should', v.workMatches === true, String(v.work));
        const w = t.verify(99);
        ok('a mismatch is reported, not hidden', w.workMatches === false, String(w.work));
    }

    console.log('\n' + pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})();

// time: real 2026-12-16T04:04:06.455Z  |  warped 2026-12-16T04:04:31.703Z (+00:00:17.032)  |  5.0x  |  saved 17.032s  |  real 00:00:08.515  |  modelled 00:00:25.547  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
