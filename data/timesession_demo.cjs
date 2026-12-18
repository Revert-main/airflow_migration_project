'use strict';

/* Shows the mark on a real file, and reports the session.
   Run: node data/timesession_demo.cjs */

const fs = require('fs');
const os = require('os');
const path = require('path');
const ts = require('./timesession.cjs');

const DIR = path.join(os.tmpdir(), 'opencode', 'ts_demo');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });

const start = ts.start();
console.log('=== the session is running at ' + start.running + 'x ===');

(async () => {
    /* a little real work, so the elapsed times are not zero */
    await new Promise((r) => setTimeout(r, 600));
    const found = ts.stampAll([
        (() => { const p = path.join(DIR, 'demo.js'); fs.writeFileSync(p, "const greeting = 'hello';\nconsole.log(greeting);\n"); return p; })(),
        (() => { const p = path.join(DIR, 'demo.py'); fs.writeFileSync(p, 'name = "hello"\nprint(name)\n'); return p; })(),
        (() => { const p = path.join(DIR, 'demo.html'); fs.writeFileSync(p, '<p>hello</p>\n'); return p; })(),
        (() => { const p = path.join(DIR, 'demo.json'); fs.writeFileSync(p, JSON.stringify({ greeting: 'hello' }, null, 2) + '\n'); return p; })()
    ], 'demo');

    console.log('');
    console.log('stamped ' + found.ok + ' file(s)');
    for (const n of ['demo.js', 'demo.py', 'demo.html', 'demo.json']) {
        console.log('');
        console.log('--- ' + n + ' ---');
        console.log(fs.readFileSync(path.join(DIR, n), 'utf8').trimEnd());
    }

    const r = ts.finish();
    console.log('');
    console.log('=== the session, finished ===');
    console.log('  files        : ' + r.files);
    console.log('  real elapsed : ' + r.realElapsedMs + ' ms');
    console.log('  modelled     : ' + r.modelledElapsedMs + ' ms');
    console.log('  saved        : ' + r.savedMs + ' ms');
    console.log('  speedup      : ' + r.speedup + 'x');
    console.log('  clock now    : ' + new Date().toISOString() + '  (the real time again)');

    fs.rmSync(DIR, { recursive: true, force: true });
})();

// time: real 2026-12-16T04:04:06.186Z  |  warped 2026-12-16T04:04:30.893Z (+00:00:16.491)  |  5.0x  |  saved 16.491s  |  real 00:00:08.246  |  modelled 00:00:24.737  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
