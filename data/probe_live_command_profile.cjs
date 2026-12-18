'use strict';

const assert = require('assert');
const path = require('path');
const terminal = require('F:/Program Files/whatisthis/app/whatisthis/terminal.cjs');

const found = terminal.userInstall();
const env = terminal.terminalEnv();
console.log('LIVE userInstall =', JSON.stringify(found));
console.log('LIVE terminalEnv USERPROFILE =', env.USERPROFILE);
assert(found, 'live userInstall returned null');
assert.strictEqual(path.normalize(found.home).toLowerCase(), 'f:\\users\\user');
assert.strictEqual(terminal.resolveBin(), found.bin);
assert.strictEqual(path.normalize(env.USERPROFILE).toLowerCase(), 'f:\\users\\user');
console.log('RESULT: PASS - live installed copy resolves the localhost profile');

// time: real 2026-12-16T04:04:06.060Z  |  warped 2026-12-16T04:04:30.516Z (+00:00:16.240)  |  5.0x  |  saved 16.240s  |  real 00:00:08.120  |  modelled 00:00:24.360  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
