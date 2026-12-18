'use strict';

/* Every stamped file must still parse. A footer is one line of text and it can still be
   wrong: a comment marker that does not match the file, a JSON file that stopped being
   JSON, a shell script whose last line is no longer last.
   Run: node data/verify_stamps.cjs */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const MOD = path.join(ROOT, 'chocolate_server', 'whatisthis');
const DATA = path.join(ROOT, 'data');

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  ok    ' + l + (d ? '  [' + d + ']' : '')); }
    else { fail++; console.log('  FAIL  ' + l + (d ? '  [' + d + ']' : '')); }
};

function walk(dir, out) {
    let names;
    try { names = fs.readdirSync(dir); } catch (e) { return out; }
    for (const n of names) {
        const p = path.join(dir, n);
        const st = fs.statSync(p);
        if (st.isDirectory()) walk(p, out);
        else out.push(p);
    }
    return out;
}

const targets = walk(MOD, []).concat(walk(DATA, []))
    .filter((f) => /\.(cjs|js|py|ps1|html|json|md|sh|sql)$/i.test(f));

console.log('=== every stamped file has the mark on its last line ===');
const stamped = [], unstamped = [];
for (const f of targets) {
    let body;
    try { body = fs.readFileSync(f, 'utf8'); } catch (e) { continue; }
    const last = body.trimEnd().split('\n').pop() || '';
    if (/time: real \d{4}-\d{2}-\d{2}T/.test(last) || /"_timesession"/.test(body.slice(-400))) stamped.push(f);
    else unstamped.push(f);
}
ok('files scanned', targets.length > 30, targets.length + '');
ok('stamped', stamped.length > 20, stamped.length + '');
console.log('       not stamped: ' + unstamped.length + (unstamped.length ? ' — ' +
    unstamped.slice(0, 5).map(f => path.basename(f)).join(', ') : ''));

console.log('');
console.log('=== the mark carries both clocks ===');
{
    let withBoth = 0;
    for (const f of stamped) {
        const b = fs.readFileSync(f, 'utf8');
        if (/real \d{4}-\d{2}-\d{2}T/.test(b) && /warped \d{4}-\d{2}-\d{2}T/.test(b) &&
            /saved [\d.]+s/.test(b) && /real \d{2}:\d{2}:\d{2}\.\d{3}/.test(b)) withBoth++;
    }
    ok('all of them say real, warped, saved and elapsed', withBoth === stamped.length,
        withBoth + ' of ' + stamped.length);
}

console.log('');
console.log('=== the code still parses ===');
{
    let checked = 0, broken = [];
    for (const f of stamped) {
        const ext = path.extname(f).toLowerCase();
        if (!['.cjs', '.js'].includes(ext)) continue;
        checked++;
        try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); }
        catch (e) { broken.push(path.basename(f) + ': ' + String(e.stderr || e).slice(0, 120)); }
    }
    ok('every stamped .cjs/.js parses', broken.length === 0, checked + ' checked');
    for (const b of broken) console.log('      ' + b);
}

console.log('');
console.log('=== the JSON files are still JSON ===');
{
    let checked = 0, broken = [];
    for (const f of stamped) {
        if (path.extname(f).toLowerCase() !== '.json') continue;
        checked++;
        try { JSON.parse(fs.readFileSync(f, 'utf8')); }
        catch (e) { broken.push(path.basename(f) + ': ' + e.message.slice(0, 90)); }
    }
    ok('every stamped .json parses', broken.length === 0, checked + ' checked');
    for (const b of broken) console.log('      ' + b);
}

console.log('');
console.log('=== the PowerShell still parses ===');
{
    let checked = 0, broken = [];
    for (const f of stamped) {
        if (path.extname(f).toLowerCase() !== '.ps1') continue;
        checked++;
        let bad = false;
        try {
            execFileSync('powershell', ['-NoProfile', '-Command',
                '$e=$null;[void][System.Management.Automation.Language.Parser]::ParseFile("' + f + '",[ref]$null,[ref]$e);if($e -and $e.Count){exit 1}'],
                { stdio: 'pipe' });
        } catch (e) { bad = true; }
        if (bad) broken.push(path.basename(f));
    }
    ok('every stamped .ps1 parses', broken.length === 0, checked + ' checked');
    for (const b of broken) console.log('      ' + b);
}

console.log('');
console.log('=== the mark is the last thing in the file ===');
{
    let bad = [];
    for (const f of stamped) {
        if (path.extname(f).toLowerCase() === '.json') continue;   /* a member, not a line */
        const lines = fs.readFileSync(f, 'utf8').trimEnd().split('\n');
        const last = lines[lines.length - 1];
        if (!/time: real /.test(last)) bad.push(path.basename(f));
    }
    ok('nothing follows the mark', bad.length === 0, bad.slice(0, 4).join(', '));
}

console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:06.569Z  |  warped 2026-12-16T04:04:32.043Z (+00:00:17.259)  |  5.0x  |  saved 17.259s  |  real 00:00:08.629  |  modelled 00:00:25.888  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
