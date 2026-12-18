'use strict';

/* Is the time warp actually reaching the work, or only the runner?
   Run: node data/cd_airflow.cjs warp_probe.cjs            (run it through cd_airflow)
   or: node data/warp_probe.cjs                           (run it directly, for comparison) */

const path = require('path');
const warp = require('./timewarp.cjs');

const IN = (process.env.WT_PROBE_INPUT || '600').toString();

console.log('  pid            : ' + process.pid);
console.log('  NODE_OPTIONS   : ' + (process.env.NODE_OPTIONS || '(unset)'));
console.log('  TIMESESSION_AUTOSTART : ' + (process.env.TIMESESSION_AUTOSTART || '(unset)'));
console.log('  warped on entry: ' + warp.running + ' (factor ' + warp.factor + ')');
console.log('  this process was launched as: ' + (process.argv[1] || '?').split(/[\\/]/).pop());

if (!warp.running) warp.start(3);

const t0 = Date.now();
const realT0 = warp.report().realNow;
console.log('');
console.log('  sleeping ' + IN + ' ms as the work understands it...');
setTimeout(() => {
    const modelled = Date.now() - t0;
    const real = warp.report().realNow - realT0;
    console.log('');
    console.log('  modelled elapsed : ' + modelled + ' ms');
    console.log('  real elapsed     : ' + real + ' ms');
    console.log('  verdict          : ' + (real < modelled * 0.7
        ? 'WARPPED — the wait really was shortened'
        : 'NOT warped — this process ran at 1x'));
    warp.stop();
    console.log('  stopped: clock is real again');
}, Number(IN));

// time: real 2026-12-16T04:04:06.603Z  |  warped 2026-12-16T04:04:32.147Z (+00:00:17.327)  |  5.0x  |  saved 17.327s  |  real 00:00:08.664  |  modelled 00:00:25.991  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
