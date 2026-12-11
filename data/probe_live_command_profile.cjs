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

// time: real 2026-12-11T07:27:44.854Z  |  warped 2026-12-11T07:27:46.261Z (+00:00:00.776)  |  5.0x  |  saved 0.776s  |  real 00:00:00.387  |  modelled 00:00:01.163  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
