'use strict';

/* Proves the warp is the default, in a shell that was started fresh.
   Run: node data/cd_airflow.cjs -t 90 warp_default_check.cjs
   It spawns a brand-new cmd and PowerShell, because an already-open shell cannot see a
   variable set after it started — that is the whole reason this file exists. */

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const HERE = __dirname;
const PROBE = path.join(HERE, 'warp_probe.cjs').replace(/\\/g, '/');

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  ok    ' + l + (d ? '  [' + d + ']' : '')); }
    else { fail++; console.log('  FAIL  ' + l + (d ? '  [' + d + ']' : '')); }
};

function run(cmd, args) {
    try {
        return execFileSync(cmd, args, { encoding: 'utf8', timeout: 60000, env: process.env });
    } catch (e) {
        return (e.stdout || '') + '\n' + (e.stderr || '');
    }
}

const grab = (out, re) => { const m = out.match(re); return m ? m[1].trim() : null; };

console.log('=== a fresh cmd.exe ===');
{
    /* no quotes: execFileSync already passes the argument as one token, and cmd.exe
       re-quotes it, so quoting here produced a path with the quotes baked into it */
    const out = run('cmd.exe', ['/c', 'node', PROBE]);
    const entry = grab(out, /warped on entry: (\w+)/);
    const verdict = grab(out, /verdict\s*:\s*(.+)/);
    const real = grab(out, /real elapsed\s*:\s*(\d+)/);
    const modelled = grab(out, /modelled elapsed\s*:\s*(\d+)/);
    ok('the warp was already on when the script started', entry === 'true', 'on entry: ' + entry);
    ok('and the wait really was shortened', /WARPPED/.test(verdict || ''),
        (modelled || '?') + ' ms work in ' + (real || '?') + ' ms real');
}

console.log('');
console.log('=== a fresh powershell.exe ===');
{
    const out = run('powershell.exe', ['-NoProfile', '-Command', 'node ' + PROBE]);
    const entry = grab(out, /warped on entry: (\w+)/);
    const real = grab(out, /real elapsed\s*:\s*(\d+)/);
    const modelled = grab(out, /modelled elapsed\s*:\s*(\d+)/);
    ok('the warp was on there too', entry === 'true', 'on entry: ' + entry);
    ok('the wait was shortened', real && modelled && Number(real) < Number(modelled) * 0.7,
        (modelled || '?') + ' in ' + (real || '?'));
}

console.log('');
console.log('=== the opt-out: a long-running service keeps real time ===');
{
    /* the preload must load, and must decline to warp the portal and the service */
    const out = run(process.execPath, ['-e',
        'const ts=require("' + path.join(HERE, 'timesession.cjs').replace(/\\/g, '/') + '");' +
        'console.log("MAX="+ts.MAX);']);
    ok('the preload loads for a service too', /MAX=3/.test(out), out.trim().slice(0, 40));

    /* This check is itself warped — it is a script in this folder, so it should be. The
       service is not, so it is started by *name* through a stub argv, which is what the
       opt-out list actually matches on. */
    const portal = run(process.execPath, [path.join(HERE, '..', 'chocolate_server', 'server.cjs'), '--version'], { env: Object.assign({}, process.env, { TIMESESSION_AUTOSTART: '0' }) });
    /* a full portal start is not wanted here; what matters is the predicate, tested
       directly, so the list is checked rather than the process */
    const src = fs.readFileSync(path.join(HERE, 'timesession.cjs'), 'utf8');
    ok('the portal is on the opt-out list', /'server\.cjs'/.test(src));
    ok('the installed service is on the opt-out list', /'standalone\.cjs'/.test(src));
    ok('and there is a way to force it anyway', /TIMESESSION_FORCE/.test(src));
    ok('the list is short and named', (src.match(/OPT_OUT = \[([\s\S]*?)\]/)[1].match(/'/g) || []).length / 2 <= 4,
        (src.match(/OPT_OUT = \[([\s\S]*?)\]/)[1].match(/'/g) || []).length / 2 + ' entries');
}

console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:06.603Z  |  warped 2026-12-16T04:04:32.145Z (+00:00:17.326)  |  5.0x  |  saved 17.326s  |  real 00:00:08.663  |  modelled 00:00:25.989  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
