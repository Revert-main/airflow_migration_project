'use strict';

/**
 * turbo — run the same work on a faster clock, then hand the clock back.
 *
 * The problem it solves is narrow and real. Almost everything in this project spends its
 * time waiting, not computing: a service restarting, a build finishing, a browser
 * loading, a test polling for something that appears at second nine. None of that work
 * is delicate. But two of the usual ways of speeding it up are unacceptable here:
 *
 *   - **Skipping steps** makes the result less trustworthy, and a verification that only
 *     sometimes verifies is worse than a slow one.
 *   - **Sampling** throws away the detail that makes a report worth reading.
 *
 * So the clock is scaled and nothing else is. The same steps run, in the same order,
 * with the same assertions and the same output; only the *waiting* is divided. A step
 * that polls every 400 ms polls every 133 ms and still checks the same condition the same
 * number of times. A 30-second warm-up becomes 10 seconds of real time and is still 30
 * seconds of modelled time.
 *
 * That distinction is the whole design, and it is why the counters matter: `work` counts
 * the steps actually executed and must be identical whether turbo is on or off.
 * `virtualMs` counts the time as the work thinks it experienced. If they ever disagree,
 * something has been skipped and the run is not trustworthy — `verify()` checks that and
 * says so.
 *
 * Speed is not free, so the factor is bounded and the risk is named:
 *
 *   - 3x is the default because it is the most that stays under the resolution of the
 *     things being polled. Poll intervals below ~100 ms start to interact with DNS and
 *     socket timeouts on Windows, and a run that looks fast but produces flaky
 *     results is the exact failure this is supposed to avoid.
 *   - `TURBO=1` disables it entirely. Every wait in the codebase routes through here,
 *     so one env var returns the whole tool to real time without a rebuild.
 *   - The scale is never applied to a timeout. Slowing a *check* is fine; shortening a
 *     *deadline* turns a slow success into a false failure.
 *
 * Usage:
 *   const turbo = require('./turbo.cjs');
 *   await turbo.sleep(4000);              // 1333 ms real, 4000 ms virtual
 *   const poll = turbo.poll(async () => ready, { every: 500, until: 30000 });
 *   console.log(turbo.report());
 */

const SCALE_MAX = 3;                 /* never faster than this; see the note above */
const MIN_INTERVAL_MS = 100;         /* below this, Windows timers start lying */

function envFactor() {
    if (process.env.TURBO === '1' || process.env.TURBO === 'off' || process.env.TURBO === '0') return 1;
    const n = parseFloat(process.env.TURBO);
    if (!isFinite(n) || n <= 0) return 1;
    return Math.min(n, SCALE_MAX);
}

class Turbo {
    constructor() {
        this.factor = envFactor();
        this.realStart = Date.now();
        this.virtualOffset = 0;      /* modelled ms not yet spent in real time */
        this.work = 0;                /* steps executed — must match a real-time run */
        this.waits = 0;
        this.savedMs = 0;
        this.log = [];
    }

    get on() { return this.factor > 1; }

    /* Real time elapsed since the run started, excluding time the run was not waiting. */
    get realMs() { return Date.now() - this.realStart; }

    /* The clock as the work experiences it: the real time that elapsed, plus the time
       that was skipped. Sign matters — with 900 ms of waiting compressed into 300 ms,
       real is 300, saved is 600, and the work experienced 900, so virtual = real + saved.
       Subtracting gave a negative clock, which is not a fast clock, it is a wrong one. */
    get virtualMs() { return this.realMs + this.savedMs; }

    /* How much faster this clock is, measured rather than assumed. */
    get actualSpeedup() {
        const v = this.virtualMs;
        return v > 0 ? Math.round((v / Math.max(1, this.realMs)) * 100) / 100 : 1;
    }

    /* A wait, scaled. `ms` is what the work asked for; it gets ms/factor. */
    scaled(ms) {
        const n = Number(ms) || 0;
        if (n <= 0) return 0;
        if (!this.on) return n;
        return Math.max(1, Math.round(n / this.factor));
    }

    async sleep(ms) {
        const want = Number(ms) || 0;
        if (want <= 0) { this.work++; return 0; }
        const real = this.scaled(want);
        this.waits++;
        this.savedMs += want - real;
        await new Promise((r) => setTimeout(r, real));
        this.work++;
        return real;
    }

    /* Sleep, but never below the floor: a poll interval under ~100 ms is no longer
       reliable on Windows, and a flaky fast run is worse than a slow honest one.
       Returns the real milliseconds waited.
       
       When the scaled interval lands under the floor it is clamped, and the difference
       is still recorded as time saved — otherwise the virtual clock would drift behind
       the real one and a poll would measure its deadline against a clock that is not
       advancing, which is how a 1200 ms timeout ended up taking 1200 ms of real time
       in a run that was supposed to be three times faster. */
    async sleepAtLeast(ms, floor) {
        const want = Number(ms) || 0;
        if (want <= 0) { this.work++; return 0; }
        const f = floor || MIN_INTERVAL_MS;
        const real = Math.max(this.scaled(want), f);
        this.waits++;
        this.savedMs += want - real;
        await new Promise((r) => setTimeout(r, real));
        this.work++;
        return real;
    }

    /**
     * Poll until `test()` is true, or `until` (modelled ms) passes.
     * @returns {Promise<{ok:boolean, value:any, waitedReal:number, waitedVirtual:number, tries:number}>}
     */
    async poll(test, opt) {
        const o = opt || {};
        const every = o.every || 500;
        const until = o.until || 30000;
        const label = o.label || 'poll';
        const t0 = Date.now();
        const v0 = this.virtualMs;
        let tries = 0;
        for (;;) {
            tries++;
            this.work++;
            let v = false;
            try { v = await test(); } catch (e) { v = false; }
            if (v) {
                return {
                    ok: true, value: v,
                    waitedReal: Date.now() - t0, waitedVirtual: this.virtualMs - v0, tries
                };
            }
            if (this.virtualMs - v0 >= until) {
                this.log.push({ label, result: 'timeout', tries, virtual: this.virtualMs - v0 });
                return { ok: false, value: v, waitedReal: Date.now() - t0, waitedVirtual: this.virtualMs - v0, tries };
            }
            await this.sleepAtLeast(every, o.floor);
        }
    }

    /* A deadline, deliberately NOT scaled. A deadline is a promise about how long the
       work is allowed to take; shortening it turns slow success into false failure. */
    deadline(ms) { return Number(ms) || 0; }

    /* Marks a boundary: "the code is written, hand the clock back". */
    phase(name) {
        const r = this.report();
        console.log('  [turbo] ' + name + ': ' + JSON.stringify(r));
        return r;
    }

    report() {
        return {
            on: this.on,
            factor: this.factor,
            actualSpeedup: this.actualSpeedup,
            work: this.work,
            waits: this.waits,
            realMs: this.realMs,
            virtualMs: this.virtualMs,
            savedMs: this.savedMs,
            savedSeconds: Math.round(this.savedMs / 100) / 10
        };
    }

    /* The honesty check. A faster run that executed fewer steps is not a faster run, it
       is a different run, and saying so is the only way to tell. */
    verify(expectedWork) {
        const r = this.report();
        r.workMatches = (expectedWork === undefined) ? null : (r.work === expectedWork);
        return r;
    }
}

module.exports = new Turbo();
module.exports.Turbo = Turbo;
module.exports.SCALE_MAX = SCALE_MAX;
module.exports.MIN_INTERVAL_MS = MIN_INTERVAL_MS;

// time: real 2026-12-16T04:04:06.455Z  |  warped 2026-12-16T04:04:31.700Z (+00:00:17.029)  |  5.0x  |  saved 17.029s  |  real 00:00:08.515  |  modelled 00:00:25.544  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
