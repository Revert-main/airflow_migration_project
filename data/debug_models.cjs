'use strict';
/* Diagnostic: why /api/wt/opencode/models reports zero models. */
const terminal = require('../chocolate_server/whatisthis/terminal.cjs');
const { execFile } = require('child_process');
const found = terminal.userInstall();
const bin = terminal.resolveBin();
console.log('userInstall:', JSON.stringify(found));
console.log('resolveBin:', bin);
if (!bin) process.exit(0);
const env = terminal.terminalEnv();
console.log('profile env:', env.USERPROFILE, 'XDG_DATA_HOME:', env.XDG_DATA_HOME || '(unset)');
execFile(bin, ['models'], {
    timeout: 60000, windowsHide: true, maxBuffer: 1024 * 1024, env
}, (err, stdout, stderr) => {
    console.log('err:', err && err.message);
    console.log('stdout bytes:', (stdout || '').length);
    console.log('stdout head:', String(stdout || '').slice(0, 500).replace(/\r/g, ''));
    console.log('stderr head:', String(stderr || '').slice(0, 500).replace(/\r/g, ''));
});

// time: real 2026-12-16T04:04:05.187Z  |  warped 2026-12-16T04:04:27.899Z (+00:00:14.496)  |  5.0x  |  saved 14.496s  |  real 00:00:07.247  |  modelled 00:00:21.743  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
