'use strict';

/* Fixes the name collision in timesession.cjs: `const done` was both the guard flag and
   the function, which is a redeclaration. Also sets the autostart flag at machine and user
   scope so the warp really is the default in a fresh shell.
   Run: node data/fix_timesession_done.cjs */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const P = path.join(__dirname, 'timesession.cjs');
let c = fs.readFileSync(P, 'utf8');

if (!c.includes('let done = false;')) {
    console.log('  already fixed');
} else {
    c = c.replace(
        `    let done = false;
    const done = () => {`,
        `    let finished = false;
    const done = () => {`);
    c = c.replace(
        `        if (done) return;
        done = true;`,
        `        if (finished) return;
        finished = true;`);
    fs.writeFileSync(P, c);
    console.log('  the guard and the function no longer share a name');
}

/* the autostart flag, so a fresh shell warps without sourcing the profile */
const flag = '1';
for (const scope of ['Machine', 'User']) {
    try {
        execFileSync('powershell', ['-NoProfile', '-Command',
            '[Environment]::SetEnvironmentVariable("TIMESESSION_AUTOSTART",\'' + flag + '\',"' + scope + '")'],
            { stdio: 'pipe' });
        const back = execFileSync('powershell', ['-NoProfile', '-Command',
            '[Environment]::GetEnvironmentVariable("TIMESESSION_AUTOSTART","' + scope + '")'],
            { encoding: 'utf8' }).trim();
        console.log('  ' + scope + ' TIMESESSION_AUTOSTART = ' + (back || '(unset)'));
    } catch (e) {
        console.log('  ' + scope + ' failed: ' + e.message.slice(0, 70));
    }
}

// time: real 2026-12-16T04:04:05.910Z  |  warped 2026-12-16T04:04:30.065Z (+00:00:15.939)  |  5.0x  |  saved 15.939s  |  real 00:00:07.970  |  modelled 00:00:23.909  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
