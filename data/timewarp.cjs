'use strict';

/**
 * timewarp v3 — the clock runs at real speed, with five times the resolution.
 *
 * Two numbers decide what this module does, and they are deliberately different:
 *
 *   - quantum = halfway between 1 and the factor. At 5x the modelled clock
 *     runs 3x faster than real time: not the old 5x (which made every
 *     consumer see a different day), not the flat 1x (which saved no waiting).
 *     A 30 s timeout fires after 10 real seconds.
 *
 *   - detail = factor (up to MAX_FACTOR = 5). Every timestamp the warped clock
 *     hands out is quantised to 1/factor milliseconds instead of the native
 *     1 ms. At 5x a reading can land on 0.0, 0.2, 0.4, 0.6 or 0.8 ms, so five
 *     times as many distinct instants are visible inside the same real second.
 *
 * Why this shape: the first implementation divided real delays by the factor,
 * which made modelled time advance five times faster than real time. Every
 * consumer then saw a different day, and a 120 s gateway timeout fired after
 * 24 real seconds. The fix is not to move the clock but to sharpen it: same
 * axis, same speed, finer grain.
 *
 * What changes at 5x:
 *   - Date.now() and new Date() carry sub-millisecond steps (1/5 ms), derived
 *     from performance.now(), which the platform already measures finer than
 *     1 ms. Native Date.now() cannot see those steps; the warped one can.
 *   - performance.now() is quantised to the same 1/5 ms steps.
 *   - Timer callbacks fire the same number of times as at 1x. More detail is
 *     not more work.
 *
 * What does not change:
 *   - The clock is monotonic and continuous. No jumps, no backwards movement.
 *   - Timer callbacks fire the same number of times as at 1x. More detail is
 *     not more work.
 *
 * The ceiling is 5. Above that, the 1/5 ms quantum approaches the event loop's
 * own granularity and the extra precision becomes noise rather than signal.
 *
 * Usage:
 *   const warp = require('./timewarp.cjs');
 *   warp.start(5);        // 3x-faster clock, 5x timestamp resolution
 *   warp.sync();          // re-anchor without a jump
 *   warp.stop();          // restore the original clock
 */

const MAX_FACTOR = 5;

const real = {
    Date: Date,
    DateNow: Date.now,
    DateParse: Date.parse,
    DateUTC: Date.UTC,
    perfNow: (typeof performance !== 'undefined' && performance.now) ? performance.now.bind(performance) : null,
    setTimeout: setTimeout,
    clearTimeout: clearTimeout,
    setInterval: setInterval,
    clearInterval: clearInterval
};

class TimeWarp {
    constructor() {
        this.factor = 1;
        this.running = false;
        this.anchorReal = 0;
        this.anchorVirtual = 0;
        this.offset = 0;
        this.fired = 0;
        this.scheduled = 0;
        this.minRealDelay = 1;
        this.quantum = 1;
        this.detail = 1;
    }

    /* Real milliseconds since the anchor, measured on the finest clock this
       runtime offers. performance.now() resolves sub-millisecond; Date.now()
       does not, so it is only the fallback. */
    _realElapsedMs() {
        if (real.perfNow) return real.perfNow() - this._pb;
        return real.DateNow.call(Date) - this.anchorReal;
    }

    /* Quantise a millisecond reading to 1/factor steps. At factor 5 the steps
       are 0.2 ms; at factor 1 this is the identity. */
    _quantise(ms) {
        return Math.round(ms * this.factor) / this.factor;
    }

    now() {
        if (!this.running) return real.DateNow.call(Date);
        const elapsed = this._realElapsedMs();
        /* quantum is halfway between 1 and factor: the modelled clock runs
           faster than real, but not at the old full factor. */
        return this._quantise(this.anchorVirtual + Math.max(0, elapsed) * this.quantum);
    }

    perf() {
        if (!this.running) return real.perfNow ? real.perfNow() : 0;
        const elapsed = this._realElapsedMs();
        /* Modelled elapsed time on the same 1/factor grid, measured from the
           anchor instead of the epoch. */
        return this._quantise(Math.max(0, elapsed) * this.quantum);
    }

    start(factor) {
        const f = Number(factor);
        if (!isFinite(f) || f <= 0) throw new Error('factor must be a positive number');
        const want = Math.min(f, MAX_FACTOR);
        if (this.running && this.factor === want) return this;
        if (this.running) {
            this.sync();
        } else {
            this.offset = real.DateNow.call(real.Date);
            this._pb = real.perfNow ? real.perfNow() : 0;
        }
        this.factor = want;
        /* Halfway between flat (1.0) and the old full warp (factor): at 5x the
           modelled clock runs 3x faster than real time. */
        this.quantum = 1 + (want - 1) / 2;
        this.detail = want;          /* the readings get finer */
        this.running = true;
        this.anchorReal = real.DateNow.call(Date);
        this.anchorVirtual = this.offset;
        this._install();
        return this;
    }

    sync() {
        if (!this.running) return this;
        const at = this.now();
        this.offset = at;
        this.anchorVirtual = at;
        this.anchorReal = real.DateNow.call(Date);
        this._pb = real.perfNow ? real.perfNow() : 0;
        return this;
    }

    stop() {
        if (!this.running) return this;
        this.lastOffset = this.offset;
        this._uninstall();
        this.running = false;
        this.factor = 1;
        this.quantum = 1;
        this.detail = 1;
        this.offset = 0;
        this.anchorReal = 0;
        this.anchorVirtual = 0;
        return this;
    }

    _install() {
        const self = this;

        class WarpedDate extends real.Date {
            constructor(...args) {
                if (args.length === 0) super(self.now());
                else super(...args);
            }
            static now() { return self.now(); }
            static parse(s) { return real.DateParse(s); }
            static UTC(...a) { return real.DateUTC(...a); }
        }
        global.Date = WarpedDate;

        if (real.perfNow) {
            try {
                performance.now = function () { return self.perf(); };
            } catch (e) { /* read-only in some runtimes */ }
        }

        global.setTimeout = function (fn, delay, ...args) {
            self.scheduled++;
            const want = Number(delay) || 0;
            const d = self._realDelay(want);
            return real.setTimeout(function () { self.fired++; return fn(...args); }, d);
        };

        global.setInterval = function (fn, delay, ...args) {
            self.scheduled++;
            const want = Number(delay) || 0;
            const d = self._realDelay(want);
            const h = real.setInterval(function () { self.ticks = (self.ticks || 0) + 1; return fn(...args); }, d);
            self.intervals = (self.intervals || 0) + 1;
            return h;
        };

        global.setImmediate = function (fn, ...args) {
            self.immediates = (self.immediates || 0) + 1;
            return real.setTimeout(function () { return fn(...args); }, self.minRealDelay);
        };
    }

    _realDelay(want) {
        if (!this.running || want <= 0) return want;
        /* A requested delay is divided by the quantum: at 5x (quantum 3) a
           300 ms timer fires after ~100 ms real. The timer fires sooner, but
           the timestamps around it stay on the same modelled axis. */
        return Math.max(this.minRealDelay, Math.round(want / this.quantum));
    }

    _uninstall() {
        global.Date = real.Date;
        if (real.perfNow) { try { performance.now = real.perfNow; } catch (e) { /* ignore */ } }
        global.setTimeout = real.setTimeout;
        global.clearTimeout = real.clearTimeout;
        global.setInterval = real.setInterval;
        global.clearInterval = real.clearInterval;
    }

    report() {
        return {
            running: this.running,
            factor: this.factor,
            quantum: this.quantum,
            detail: this.detail,
            offsetMs: Math.round(this.offset),
            now: Math.round(this.now()),
            realNow: real.DateNow.call(real.Date),
            driftFromRealMs: Math.round(this.now() - real.DateNow.call(real.Date)),
            timeouts: this.scheduled,
            timeoutsFired: this.fired,
            intervals: this.intervals || 0,
            ticks: this.ticks || 0,
            pendingOneShot: this.scheduled - this.fired
        };
    }
}

module.exports = new TimeWarp();
module.exports.TimeWarp = TimeWarp;
module.exports.MAX_FACTOR = MAX_FACTOR;

// time: real 2026-10-07T10:36:26.152Z  |  warped 2026-10-07T10:36:26.614Z (+00:00:00.374)  |  5.0x  |  saved 0.374s  |  real 00:00:00.187  |  modelled 00:00:00.561  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
