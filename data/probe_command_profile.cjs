'use strict';

const path = require('path');
const assert = require('assert');
const terminal = require('../chocolate_server/whatisthis/terminal.cjs');

const found = terminal.userInstall();
console.log('userInstall       =', JSON.stringify(found));
assert(found, 'userInstall returned null');
assert.strictEqual(path.normalize(found.home).toLowerCase(), 'c:\\users\\user',
    'profile is not C:\\Users\\User');
assert(found.bin.includes(path.join('@opencode', 'cli')),
    'binary is not the @opencode/cli layout: ' + found.bin);
assert(require('fs').existsSync(found.bin), 'resolved binary does not exist');

const env = terminal.terminalEnv();
console.log('terminalEnv       =', JSON.stringify({
    USERPROFILE: env.USERPROFILE,
    HOME: env.HOME,
    APPDATA: env.APPDATA,
    LOCALAPPDATA: env.LOCALAPPDATA
}));
assert.strictEqual(path.normalize(env.USERPROFILE).toLowerCase(), 'c:\\users\\user',
    'child environment is not the localhost gateway profile');

const bin = terminal.resolveBin();
console.log('resolveBin        =', bin);
assert.strictEqual(bin, found.bin, 'resolveBin disagrees with userInstall');

console.log('RESULT: PASS - commands run under F:\\Users\\User (localhost gateway profile)');

// time: real 2026-12-26T13:03:20.326Z  |  warped 2026-12-26T13:03:21.260Z (+00:00:00.754)  |  5.0x  |  saved 0.754s  |  real 00:00:00.378  |  modelled 00:00:01.132  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
