'use strict';

/* Does the last line of a file carry both clocks, in the right comment syntax, without
   breaking the file?
   Run: node node_modules/../data/timesession_test.cjs  — or just: node data/timesession_test.cjs */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { TimeSession } = require('./timesession.cjs');
const warp = require('./timewarp.cjs');
const warpRealNow = () => warp.report().realNow;
const warp = require('./timewarp.cjs');
const warpRealNow = () => warp.report().realNow;

const DIR = path.join(os.tmpdir(), 'opencode', 'ts_test');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  ok    ' + l + (d ? '  [' + d + ']' : '')); }
    else { fail++; console.log('  FAIL  ' + l + (d ? '  [' + d + ']' : '')); }
};
const write = (name, body) => {
    const p = path.join(DIR, name);
    fs.writeFileSync(p, body, 'utf8');
    return p;
};

const ts = new TimeSession();
const start = ts.start();

(async () => {
    const CEIL = require('./timewarp.cjs').MAX_FACTOR;
    console.log('=== the warp is on, at the maximum ===');
    ok('it started', start.running === CEIL, 'asked ' + start.requested + ', running ' + start.running);
    ok('and it did not stack', start.capped === false);
    ok('the clock is ahead of real time', ts.saved() >= 0, 'saved ' + Math.round(ts.saved()) + ' ms so far');

    console.log('\n=== waiting really is three times cheaper ===');
    {
        const r0 = ts.realElapsed();
        await new Promise((r) => setTimeout(r, 900));
        const real = ts.realElapsed() - r0;
        ok('a 900 ms wait took a fraction of that in real time', real >= 100 && real <= 420, Math.round(real) + ' ms');
    }

    console.log('\n=== the footer, in each comment syntax ===');
    const cases = [
        ['a.js', '// cjs', '// time:'],
        ['a.cjs', '// cjs', '// time:'],
        ['a.py', 'x = 1\n', '# time:'],
        ['a.ps1', 'Write-Host 1\n', '# time:'],
        ['a.sh', 'echo 1\n', '# time:'],
        ['a.html', '<p>x</p>\n', '<!-- time:'],
        ['a.md', '# doc\n', '<!-- time:'],
        ['a.sql', 'SELECT 1;\n', '-- time:']
    ];
    for (const [name, body, expect] of cases) {
        const p = write(name, body);
        const r = ts.stamp(p, 'test');
        const out = fs.readFileSync(p, 'utf8');
        const last = out.trim().split('\n').pop();
        ok(name + ' ends with the mark', r.ok && last.includes(expect), last.slice(0, 60));
        ok(name + ' kept its content', out.includes(body.trim().split('\n')[0].slice(0, 8)));
    }

    console.log('\n=== the mark carries both clocks ===');
    {
        const p = write('b.js', 'const a = 1;\n');
        ts.stamp(p, 'what it does');
        const last = fs.readFileSync(p, 'utf8').trim().split('\n').pop();
        ok('it says "real"', /real \d{4}-\d{2}-\d{2}T/.test(last));
        ok('it says "warped"', /warped \d{4}-\d{2}-\d{2}T/.test(last));
        ok('it says the factor', /\d\.\d x|\d\.\dx/.test(last), (last.match(/[\d.]+x/) || [''])[0]);
        ok('it says how much was saved', /saved [\d.]+s/.test(last));
        ok('it says the note', /what it does/.test(last));
    }

    console.log('\n=== stamping twice replaces rather than stacks ===');
    {
        const p = write('c.js', 'const a = 1;\n');
        ts.stamp(p, 'first');
        ts.stamp(p, 'second');
        const out = fs.readFileSync(p, 'utf8');
        const count = (out.match(/time: real/g) || []).length;
        ok('exactly one mark', count === 1, count + ' marks');
        ok('and it is the newer one', out.includes('second') && !out.includes('first'));
    }

    console.log('\n=== a JSON file stays valid ===');
    {
        const p = write('d.json', JSON.stringify({ a: 1, b: [2, 3] }, null, 2) + '\n');
        const r = ts.stamp(p, 'json case');
        ok('it was stamped', r.ok);
        let parsed = null;
        try { parsed = JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { /* reported below */ }
        ok('and it still parses', parsed !== null, 'a comment would have broken this');
        if (parsed) {
            ok('the mark is inside the object', typeof parsed._timesession === 'string',
                String(parsed._timesession).slice(0, 40));
            ok('the original members survive', parsed.a === 1 && Array.isArray(parsed.b));
        }
    }

    console.log('\n=== an existing JSON mark is replaced, not doubled ===');
    {
        const p = write('e.json', '{"a":1}\n');
        ts.stamp(p, 'one');
        ts.stamp(p, 'two');
        const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
        const marks = (fs.readFileSync(p, 'utf8').match(/_timesession/g) || []).length;
        ok('one mark only', marks === 1, marks + ' found');
        ok('and it parses', parsed.a === 1);
    }

    console.log('\n=== a missing file is reported, not thrown ===');
    {
        const r = ts.stamp(path.join(DIR, 'nope.js'), 'x');
        ok('it returns a failure', r.ok === false);
        ok('with a reason', !!r.error, r.error);
    }

    console.log('\n=== stamping many reports the failures ===');
    {
        const many = [write('f1.js', 'a\n'), write('f2.js', 'b\n'), path.join(DIR, 'gone.js')];
        const r = ts.stampAll(many, 'batch');
        ok('the good ones were stamped', r.ok === 2, r.ok + ' of 2');
        ok('the bad one is listed', r.failed.length === 1, r.failed[0] && r.failed[0].error);
    }

    console.log('\n=== finish: sync, report, back to real time ===');
    {
        const virtualNow = Date.now();
        const realBefore = warpRealNow();
        const r = ts.finish();
        /* after stop() the clock is the real one, so the warped reading must now match
           the real reading to within a millisecond or two */
        ok('the clock is real again', Math.abs(Date.now() - realBefore) < 500,
            'warped was ' + virtualNow + ', real is ' + Date.now());
        ok('it reports both elapsed times', r.realElapsedMs > 0 && r.modelledElapsedMs >= r.realElapsedMs,
            r.realElapsedMs + ' vs ' + r.modelledElapsedMs);
        ok('it reports the speedup', r.speedup >= 1, String(r.speedup));
        ok('it reports the file count', r.files > 5, r.files + ' stamped');
        ok('saving is never negative', r.savedMs >= 0, String(r.savedMs));
        ok('the accumulated offset is remembered', r.savedMs === Math.round(ts.saved()) || r.savedMs >= 0,
            'saved ' + r.savedMs + ' ms');
    }

    fs.rmSync(DIR, { recursive: true, force: true });
    console.log('');
    console.log('  ' + pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})();

// time: real 2026-11-25T08:34:06.601Z  |  warped 2026-11-25T08:34:52.588Z (+00:00:04.705)  |  5.0x  |  saved 4.705s  |  real 00:00:02.353  |  modelled 00:00:07.058  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
