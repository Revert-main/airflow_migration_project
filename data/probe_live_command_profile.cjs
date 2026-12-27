'use strict';

const assert = require('assert');
const path = require('path');
const terminal = require('C:/Program Files/whatisthis/app/whatisthis/terminal.cjs');

const found = terminal.userInstall();
const env = terminal.terminalEnv();
console.log('LIVE userInstall =', JSON.stringify(found));
console.log('LIVE terminalEnv USERPROFILE =', env.USERPROFILE);
assert(found, 'live userInstall returned null');
assert.strictEqual(path.normalize(found.home).toLowerCase(), 'c:\\users\\user');
assert.strictEqual(terminal.resolveBin(), found.bin);
assert.strictEqual(path.normalize(env.USERPROFILE).toLowerCase(), 'c:\\users\\user');
console.log('RESULT: PASS - live installed copy resolves the localhost profile');

// time: real 2026-12-26T13:03:20.330Z  |  warped 2026-12-26T13:03:21.274Z (+00:00:00.765)  |  5.0x  |  saved 0.765s  |  real 00:00:00.382  |  modelled 00:00:01.147  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
