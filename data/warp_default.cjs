'use strict';

/**
 * make the warp the default, for real.
 *
 * Setting the machine environment variable is not enough on its own, and the reason is
 * worth recording because it cost a whole round of confusion: a process reads its
 * environment when it *starts*. The shell that was open when the variable was set never
 * saw it, and neither did anything it launched. So the variable was set, the code was
 * right, and every script still ran at 1x.
 *
 * Four places are set, because there is no single one that covers everything:
 *
 *   1. **Machine** — every new process, whatever started it.
 *   2. **User**    — this account, which survives a machine-wide change being missed.
 *   3. **PowerShell profile** — a shell that was already open still re-reads the profile
 *      when it is dot-sourced, so this is the part that actually reaches the shells in
 *      use. It sets `$env:NODE_OPTIONS` in the session rather than relying on the
 *      machine value, which is why it works retroactively.
 *   4. **This runner** — `cd_airflow` passes it to the process it spawns, so work run
 *      through it is warped whatever the environment says.
 *
 * The profile edit is the delicate one: it has to be idempotent, it has to keep whatever
 * was in the profile before, and it has to be able to take itself back out. A duplicated
 * `-r` on every shell start would be a slow leak, so the block is delimited and replaced
 * rather than appended.
 *
 * Run: node data/warp_default.cjs            install
 *      node data/warp_default.cjs --uninstall remove
 *      node data/warp_default.cjs --check    report only
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const HERE = __dirname;
const PRELOAD = path.join(HERE, 'timesession.cjs').replace(/\\/g, '/');
const NODE_OPTIONS = '-r ' + PRELOAD;
const MARK_BEGIN = '# >>> botphotal warp >>>';
const MARK_END = '# <<< botphotal warp <<<';

const UNINSTALL = process.argv.includes('--uninstall');
const CHECK = process.argv.includes('--check');

function ps(cmd) {
    return execFileSync('powershell', ['-NoProfile', '-Command', cmd], { encoding: 'utf8' }).trim();
}

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  ok    ' + l + (d ? '  [' + d + ']' : '')); }
    else { fail++; console.log('  FAIL  ' + l + (d ? '  [' + d + ']' : '')); }
};

function profilePath() {
    try {
        return ps('$PROFILE.CurrentUserAllHosts');
    } catch (e) {
        return path.join(os.homedir(), 'Documents', 'PowerShell',
            'Microsoft.PowerShell_profile.ps1');
    }
}

const BLOCK = [
    MARK_BEGIN,
    '# The clock runs at 3x for scripts in this project. Set in the session rather than',
    '# only in the machine environment, because a shell that is already open never saw',
    '# the machine value — it is read at process start.',
    '$env:NODE_OPTIONS = (($env:NODE_OPTIONS + " ' + NODE_OPTIONS + '").Trim() -replace',
    '  "\\s*-r\\s+' + PRELOAD.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*", "").Trim()',
    '$env:TIMESESSION_AUTOSTART = "1"',
    MARK_END
].join('\r\n');

/* ------------------------------------------------------------------ report */

function report() {
    console.log('  preload        : ' + PRELOAD);
    try {
        const m = ps('[Environment]::GetEnvironmentVariable("NODE_OPTIONS","Machine")');
        const u = ps('[Environment]::GetEnvironmentVariable("NODE_OPTIONS","User")');
        console.log('  machine NODE_OPTIONS : ' + (m || '(unset)'));
        console.log('  user NODE_OPTIONS    : ' + (u || '(unset)'));
        ok('the machine variable points at the preload', String(m).includes('timesession.cjs'), String(m).slice(0, 70));
    } catch (e) { ok('could not read the machine variable', false, e.message.slice(0, 60)); }

    const prof = profilePath();
    console.log('  profile        : ' + prof);
    let body = '';
    try { body = fs.readFileSync(prof, 'utf8'); } catch (e) { body = ''; }
    const hasBlock = body.includes(MARK_BEGIN) && body.includes(MARK_END);
    ok('the profile carries the block', hasBlock, hasBlock ? '' : 'not there');
    if (hasBlock) {
        const n = (body.match(new RegExp(MARK_BEGIN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;
        ok('and only once, so it cannot accumulate', n === 1, n + ' copies');
    }
    return { prof, body, hasBlock };
}

if (CHECK) {
    console.log('=== checking ===');
    report();
    console.log('');
    console.log('  ' + pass + ' passed, ' + fail + ' failed');
    process.exit(0);
}

/* ------------------------------------------------------------------ install */

if (!UNINSTALL) {
    console.log('=== installing the warp as the default ===');
    ok('the preload exists', fs.existsSync(PRELOAD));

    try {
        ps('[Environment]::SetEnvironmentVariable("NODE_OPTIONS",\'' + NODE_OPTIONS + '\',"Machine")');
        ok('machine scope set', ps('[Environment]::GetEnvironmentVariable("NODE_OPTIONS","Machine")').includes('timesession.cjs'));
    } catch (e) { ok('machine scope', false, e.message.slice(0, 80)); }

    try {
        ps('[Environment]::SetEnvironmentVariable("NODE_OPTIONS",\'' + NODE_OPTIONS + '\',"User")');
        ok('user scope set', ps('[Environment]::GetEnvironmentVariable("NODE_OPTIONS","User")').includes('timesession.cjs'));
    } catch (e) { ok('user scope', false, e.message.slice(0, 80)); }

    try {
        const prof = profilePath();
        fs.mkdirSync(path.dirname(prof), { recursive: true });
        let body = '';
        try { body = fs.readFileSync(prof, 'utf8'); } catch (e) { body = ''; }
        /* strip any previous block, keep everything else, then append one */
        const re = new RegExp('\\r?\\n?' +
            MARK_BEGIN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
            '[\\s\\S]*?' +
            MARK_END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\r?\\n?', 'g');
        body = body.replace(re, '\n').replace(/\n{3,}/g, '\n\n');
        if (!body.trim()) {
            body = '# PowerShell profile for ' + os.userInfo().username + '\n';
        }
        fs.writeFileSync(prof, body.replace(/\s*$/, '\n\n') + BLOCK + '\n', 'utf8');
        ok('the profile was updated', fs.readFileSync(prof, 'utf8').includes(MARK_BEGIN));
    } catch (e) { ok('the profile', false, e.message.slice(0, 90)); }

    console.log('');
    console.log('  to use it in a shell that is already open, run this once:');
    console.log('      . $PROFILE');
} else {
    console.log('=== removing the warp default ===');
    for (const scope of ['Machine', 'User']) {
        try {
            ps('[Environment]::SetEnvironmentVariable("NODE_OPTIONS",$null,"' + scope + '")');
            ok(scope + ' scope cleared', !ps('[Environment]::GetEnvironmentVariable("NODE_OPTIONS","' + scope + '")'));
        } catch (e) { ok(scope + ' scope', false, e.message.slice(0, 70)); }
    }
    try {
        const prof = profilePath();
        let body = fs.readFileSync(prof, 'utf8');
        const re = new RegExp('\\r?\\n?' +
            MARK_BEGIN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
            '[\\s\\S]*?' +
            MARK_END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\r?\\n?', 'g');
        body = body.replace(re, '');
        fs.writeFileSync(prof, body, 'utf8');
        ok('the profile block removed', !fs.readFileSync(prof, 'utf8').includes(MARK_BEGIN));
    } catch (e) { ok('the profile', false, e.message.slice(0, 80)); }
}

console.log('');
console.log('=== verifying ===');
report();
console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:06.602Z  |  warped 2026-12-16T04:04:32.143Z (+00:00:17.325)  |  5.0x  |  saved 17.325s  |  real 00:00:08.662  |  modelled 00:00:25.987  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
