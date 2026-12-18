'use strict';

/**
 * stamp_warptime.cjs — mark a file with the latest warptime (timewarp v3) footer.
 *
 * Usage:  node data/stamp_warptime.cjs <file> [note]
 *
 * Loads data/timesession.cjs (which requires timewarp.cjs, "timewarp v3"), starts
 * a warped session, stamps the file's last line with both clocks and prints the
 * report. Nothing else in the file is touched.
 */

const path = require('path');

const ts = require('./timesession.cjs');

const target = process.argv[2];
const note = process.argv[3] || 'warptime v3 stamp';

if (!target) {
    console.error('usage: node data/stamp_warptime.cjs <file> [note]');
    process.exit(2);
}

const abs = path.resolve(target);
console.log('warp factor available: ' + (ts.constructor ? '' : '') + require('./timewarp.cjs').MAX_FACTOR + 'x');

ts.start();
const res = ts.stamp(abs, note);
console.log('stamp result: ' + JSON.stringify(res));
const report = ts.finish();
console.log('session report: ' + JSON.stringify(report));

// time: real 2026-12-16T04:04:06.147Z  |  warped 2026-12-16T04:04:30.776Z (+00:00:16.413)  |  5.0x  |  saved 16.413s  |  real 00:00:08.207  |  modelled 00:00:24.620  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
