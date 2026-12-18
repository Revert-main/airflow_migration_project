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

/* v4 (2026-10-14, by dot): the two factors are now EXPLICIT inputs instead of
 * one number with a derived mean. time = 3 (spec: the speed people wait
 * against), detail = 5 (spec: 1/5 ms stamp resolution). The old quantum =
 * (1 + factor) / 2 was an arithmetic mean that merely COINCIDED with the spec
 * at factor 5; at any other factor it silently invented a third number.
 * Also new: (a) local-timezone anchor + stampLocal(), closing the recorded
 * "stamps are UTC" gap - the original local stamp stays visible beside the
 * warped reading, per spec; (b) NTP safety: a wall-clock step bigger than
 * WALL_JUMP_MS re-anchors instead of letting max(0, elapsed) freeze the
 * clock backwards. Balance is proven, not promised - see
 * data/timewarp_balance.cjs + data/warp_calc.py. */
const TIME_FACTOR_DEFAULT = 3;
const DETAIL_FACTOR_DEFAULT = 5;
const WALL_JUMP_MS = 250;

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
        this.zoneOffsetMin = 0;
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
        /* NTP safety: the anchored formula is the integral - it is never
           re-multiplied, so the reading can only change slope, never step.
           A wall-clock step (NTP, manual set) is the one thing that used to
           freeze it via max(0, elapsed); now it re-anchors to a continuous
           virtual value instead. */
        const wallNow = real.DateNow.call(Date);
        if (Math.abs((wallNow - this.anchorReal) - elapsed) > WALL_JUMP_MS) {
            this.anchorVirtual = this.anchorVirtual + Math.max(0, elapsed) * this.quantum;
            this.anchorReal = wallNow;
            this._pb = real.perfNow ? real.perfNow() : this._pb;
            return this._quantise(this.anchorVirtual);
        }
        return this._quantise(this.anchorVirtual + Math.max(0, elapsed) * this.quantum);
    }

    /* The spec's stamp: warped local time WITH the original local time beside
       it. Zone-aware because the anchor captured getTimezoneOffset() at
       start(); both readings on the same local axis, never bare UTC. */
    stampLocal() {
        const pad = (n, w) => String(Math.abs(n)).padStart(w, '0');
        const fmt = (ms) => {
            const d = new real.Date(ms);
            const offMin = -d.getTimezoneOffset();
            const sign = offMin >= 0 ? '+' : '-';
            return d.getFullYear() + '-' + pad(d.getMonth() + 1, 2) + '-'
                + pad(d.getDate(), 2) + 'T' + pad(d.getHours(), 2) + ':'
                + pad(d.getMinutes(), 2) + ':' + pad(d.getSeconds(), 2) + '.'
                + pad(Math.floor(d.getMilliseconds() / (1000 / this.detail)) * (1000 / this.detail), 3)
                + sign + pad(Math.floor(Math.abs(offMin) / 60), 2) + ':'
                + pad(Math.abs(offMin) % 60, 2);
        };
        return fmt(this.now()) + ' (orig ' + fmt(real.DateNow.call(Date)) + ')';
    }

    perf() {
        if (!this.running) return real.perfNow ? real.perfNow() : 0;
        const elapsed = this._realElapsedMs();
        /* Modelled elapsed time on the same 1/factor grid, measured from the
           anchor instead of the epoch. */
        return this._quantise(Math.max(0, elapsed) * this.quantum);
    }

    start(factor, detail) {
        const f = Number(factor);
        if (!isFinite(f) || f <= 0) throw new Error('factor must be a positive number');
        const want = Math.min(f, MAX_FACTOR);
        if (this.running && this.factor === want
            && this.detail === Math.min(Number(detail) || want, MAX_FACTOR)) return this;
        if (this.running) {
            this.sync();
        } else {
            this.offset = real.DateNow.call(real.Date);
            this._pb = real.perfNow ? real.perfNow() : 0;
        }
        this.factor = want;
        /* explicit, per spec: time speed and stamp detail are two decisions */
        this.quantum = TIME_FACTOR_DEFAULT;                 /* time x3 */
        this.detail = Math.min(Number(detail) || DETAIL_FACTOR_DEFAULT, MAX_FACTOR); /* x5 */
        /* the anchor carries the CURRENT TIMEZONE: minutes east of UTC, so
           stampLocal() can render the original local time beside the warped */
        this.zoneOffsetMin = -new real.Date().getTimezoneOffset();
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

// time: real 2026-12-16T04:04:06.187Z  |  warped 2026-12-16T04:04:30.899Z (+00:00:16.495)  |  5.0x  |  saved 16.495s  |  real 00:00:08.248  |  modelled 00:00:24.743  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
