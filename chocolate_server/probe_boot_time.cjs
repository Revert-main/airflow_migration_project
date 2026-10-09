'use strict';
/* How long does the portal actually take to answer after a restart?
 *
 * Asked because a blind sleep was guessed twice: once too short (the check ran before
 * the server could serve) and once too long. Guessing either way is the thing to stop
 * doing, so the number is measured instead.
 *
 * Polls for readiness and records when each port first answers. Never sleeps for a fixed
 * period and calls it done.
 *
 * Run: node probe_boot_time.cjs [port ...]
 */
const http = require('http');

const TARGETS = process.argv.slice(2).length
    ? process.argv.slice(2).map(p => ({ port: +p, path: '/' }))
    : [
        { port: 80, path: '/tools/health' },
        { port: 8788, path: '/assistant' },
        { port: 8022, path: '/api/status' },
        { port: 5000, path: '/status' }
    ];

function probe(port, path, timeoutMs = 3000) {
    return new Promise((resolve) => {
        const req = http.get({ host: '127.0.0.1', port, path, timeout: timeoutMs }, (res) => {
            res.resume();
            resolve(res.statusCode === 200);
        });
        req.on('timeout', () => { req.destroy(); resolve(false); });
        req.on('error', () => resolve(false));
    });
}

(async () => {
    const t0 = Date.now();
    const pending = TARGETS.map(t => ({ ...t, at: null }));
    console.log(`  polling every 500ms from t=0, up to 120s`);
    while (Date.now() - t0 < 120000 && pending.some(p => p.at === null)) {
        for (const p of pending) {
            if (p.at !== null) continue;
            if (await probe(p.port, p.path)) p.at = Date.now() - t0;
        }
        if (pending.some(p => p.at === null)) await new Promise(r => setTimeout(r, 500));
    }
    console.log('');
    for (const p of pending) {
        console.log(`  :${String(p.port).padEnd(6)} ${p.at === null ? 'NEVER ANSWERED (120s)' : 'answered at ' + (p.at / 1000).toFixed(1) + 's'}`);
    }
    const times = pending.map(p => p.at).filter(a => a !== null);
    if (times.length) {
        console.log('');
        console.log(`  slowest service: ${(Math.max(...times) / 1000).toFixed(1)}s  <- this is the number a restart must allow`);
    }
})();
