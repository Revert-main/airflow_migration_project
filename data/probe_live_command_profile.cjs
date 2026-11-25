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

// time: real 2026-11-25T08:34:06.057Z  |  warped 2026-11-25T08:34:50.956Z (+00:00:03.618)  |  5.0x  |  saved 3.618s  |  real 00:00:01.809  |  modelled 00:00:05.427  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
