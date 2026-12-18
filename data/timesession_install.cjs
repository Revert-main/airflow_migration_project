'use strict';

/* Installs the time warp as the default for this project.
   Run: node data/timesession_install.cjs [--uninstall]

   Two parts:
     1. a NODE_OPTIONS preload, set per-machine, so every `node something.cjs` in this
        project starts at 3x without the script knowing;
     2. a stamp step that can be run over a directory.

   The environment variable is set at Machine scope because the whole point is that the
   scripts should not each have to opt in, and this is a single-user machine. `--uninstall`
   takes it back out. */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const HERE = __dirname;
const PRELOAD = path.join(HERE, 'timesession.cjs');
const UNINSTALL = process.argv.includes('--uninstall');

function ps(cmd) {
    return execFileSync('powershell', ['-NoProfile', '-Command', cmd], { encoding: 'utf8' }).trim();
}

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  ok    ' + l + (d ? '  [' + d + ']' : '')); }
    else { fail++; console.log('  FAIL  ' + l + (d ? '  [' + d + ']' : '')); }
};

console.log(UNINSTALL ? '=== removing the machine-wide preload ===' : '=== installing the preload ===');
ok('the preload file exists', fs.existsSync(PRELOAD), PRELOAD);

if (UNINSTALL) {
    try {
        ps('[Environment]::SetEnvironmentVariable("NODE_OPTIONS", $null, "Machine")');
        ok('NODE_OPTIONS cleared', true);
    } catch (e) { ok('could not clear NODE_OPTIONS', false, e.message.slice(0, 90)); }
} else {
    /* -r only, no -r for the tests: the preload must not print a report on its own,
       otherwise every test run ends with a timesession banner. */
    const value = '-r "' + PRELOAD + '"';
    try {
        ps('[Environment]::SetEnvironmentVariable("NODE_OPTIONS", \'' + value + '\', "Machine")');
        const back = ps('[Environment]::GetEnvironmentVariable("NODE_OPTIONS", "Machine")');
        ok('NODE_OPTIONS is set at machine scope', back.includes('timesession.cjs'), back);
    } catch (e) { ok('could not set NODE_OPTIONS', false, e.message.slice(0, 90)); }
}

console.log('');
console.log('  note: a process started before this needs a new shell, because the');
console.log('  environment is read when it starts.');
console.log('');
console.log('  to use it explicitly in one script, without the machine-wide setting:');
console.log('      const ts = require(\'./timesession.cjs\'); ts.start();');
console.log('  and stamp what it wrote:');
console.log('      ts.stampAll([\'file.js\'], \'what it does\'); ts.finish();');

console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:06.186Z  |  warped 2026-12-16T04:04:30.895Z (+00:00:16.493)  |  5.0x  |  saved 16.493s  |  real 00:00:08.246  |  modelled 00:00:24.739  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
