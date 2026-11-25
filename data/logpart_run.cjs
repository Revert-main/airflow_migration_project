'use strict';

/* Runs the log partitioner in the background and reports progress to a file.
   The tool copies 12 GB, so it is started detached and checked with logpart_status.cjs.
   Run: node data/logpart_run.cjs [--keep N] */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const argv = process.argv.slice(2);
const keepAt = argv.indexOf('--keep');
const keep = keepAt >= 0 ? argv[keepAt + 1] : '30';

const LOG = 'F:/Users/User/AppData/Local/Temp/opencode/logpart.log';
const ERR = 'F:/Users/User/AppData/Local/Temp/opencode/logpart.err';
const PID = 'F:/Users/User/AppData/Local/Temp/opencode/logpart.pid';

fs.writeFileSync(LOG, '');
fs.writeFileSync(ERR, '');

const out = fs.openSync(LOG, 'a');
const err = fs.openSync(ERR, 'a');

const child = spawn(process.execPath, [path.join(__dirname, 'logpart.cjs'), '--apply', '--keep', keep], {
    cwd: path.join(__dirname, '..'),
    detached: true,
    stdio: ['ignore', out, err]
});
child.unref();

fs.writeFileSync(PID, String(child.pid));
console.log('  started pid ' + child.pid);
console.log('  log  ' + LOG);
console.log('  check with: node data/logpart_status.cjs');
console.log('');
console.log('  it copies every byte before removing anything, so an interrupted run leaves');
console.log('  the originals intact and the archive with a partial partition in it.');

// time: real 2026-11-25T08:34:05.745Z  |  warped 2026-11-25T08:34:50.019Z (+00:00:02.992)  |  5.0x  |  saved 2.992s  |  real 00:00:01.497  |  modelled 00:00:04.489  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
