'use strict';
/* v3 of the probe. v2 measured 1x, which is impossible with quantum 3, so the
   "real" clock it captured was not real: a warp was already installed when the
   probe captured performance.now and setTimeout. v3 therefore stops the
   exported singleton FIRST (that uninstalls anything), then captures the real
   clocks, then starts a fresh instance. It prints the ratio and the instance
   report so the verdict comes from the numbers, not from an assumption. */
const mod = require('./timewarp.cjs');
const TimeWarp = mod.TimeWarp;

/* 1. uninstall whatever a previous run may have left installed */
const wasRunning = mod.running;
const wasQuantum = mod.quantum;
if (mod.running) mod.stop();

const realPerf = performance.now.bind(performance);
const realTimeout = setTimeout.bind(global);
const realDateNow = Date.now.bind(Date);

const w = new TimeWarp();
const p0 = realPerf();
const w0 = realDateNow();
w.start(5, 5);

const real_ms = [], warped_ms = [], stamps = [];
const end = realPerf() + 2000;
(function sample() {
    real_ms.push(Number((realPerf() - p0).toFixed(3)));
    realDateNow();                     /* keep Date.now warm for the reader */
    warped_ms.push(Number(w.now().toFixed(3)));
    if (real_ms.length === 10) stamps.push(w.stampLocal());
    if (realPerf() < end) realTimeout(sample, 50);
    else {
        const rep = w.report();
        w.stop();
        const dReal = real_ms[real_ms.length - 1] - real_ms[0];
        const dWarp = warped_ms[warped_ms.length - 1] - warped_ms[0];
        console.log(JSON.stringify({
            preinstalled: { wasRunning: wasRunning, quantum: wasQuantum },
            nodeOptions: process.env.NODE_OPTIONS || '',
            real_ms: real_ms,
            warped_ms: warped_ms,
            stamps: stamps,
            span_real_ms: dReal,
            span_warped_ms: dWarp,
            ratio: dReal > 0 ? Number((dWarp / dReal).toFixed(4)) : 0,
            report: rep
        }));
    }
})();

// time: real 2026-12-16T04:04:06.189Z  |  warped 2026-12-16T04:04:30.902Z (+00:00:16.497)  |  5.0x  |  saved 16.497s  |  real 00:00:08.249  |  modelled 00:00:24.746  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
