'use strict';

/* Isolates where the ECONNRESET comes from: this script talks straight to the
   WSL api-server with the same client settings the control module uses, with no
   express and no browser in the way. If it is clean, the drop is introduced
   somewhere else; if it fails at the same rate, the relay itself is the cause. */

const http = require('http');

const AGENT = process.argv.includes('--keepalive');
const RETRIES = Number((process.argv.find(a => a.startsWith('--retries=')) || '--retries=0').split('=')[1]);
const ATTEMPTS = Number(process.env.PROBE_ATTEMPTS || 100);
const GAP = Number(process.env.PROBE_GAP || 1000);

const sleep = ms => new Promise(r => setTimeout(r, ms));

function attempt(path) {
    return new Promise(resolve => {
        const req = http.request({
            host: '127.0.0.1', port: 8091, path: path, method: 'GET',
            headers: { host: '127.0.0.1:8091' },
            agent: AGENT ? undefined : false,
            timeout: 20000
        }, res => {
            const n = [];
            res.on('data', d => n.push(d));
            res.on('end', () => resolve({ ok: res.statusCode === 200, status: res.statusCode, bytes: n.reduce((a, b) => a + b.length, 0) }));
        });
        req.on('error', e => resolve({ ok: false, status: 0, err: e.code || e.message }));
        req.on('timeout', () => { req.destroy(); resolve({ ok: false, status: 0, err: 'timeout' }); });
        req.end();
    });
}

async function once(path) {
    let last = null;
    for (let n = 0; n <= RETRIES; n++) {
        last = await attempt(path);
        // matches what the server does: replay a dropped connection, and replay a
        // 5xx too (Airflow returns one when SQLAlchemy has no live DB connection)
        const flaky = last.status >= 500 && last.status < 600;
        if (last.ok || last.status !== 0 && !flaky) return last;
        if (n < RETRIES) await sleep(150 * Math.pow(2, n));
    }
    return last;
}

(async () => {
    const fails = [];
    const times = [];
    for (let i = 0; i < ATTEMPTS; i++) {
        const t0 = Date.now();
        const r = await once('/api/v2/dags?limit=1&only_active=true');
        times.push(Date.now() - t0);
        if (!r.ok) fails.push(r.err || ('status ' + r.status));
        await sleep(GAP);
    }
    times.sort((a, b) => a - b);
    const tally = {};
    fails.forEach(f => { tally[f] = (tally[f] || 0) + 1; });
    console.log('agent=' + (AGENT ? 'keepalive' : 'close') +
        '  attempts=' + ATTEMPTS +
        '  ok=' + (ATTEMPTS - fails.length) +
        '  fail=' + fails.length +
        '  median=' + times[Math.floor(times.length / 2)] + 'ms' +
        '  p95=' + times[Math.floor(times.length * 0.95)] + 'ms' +
        '  max=' + times[times.length - 1] + 'ms');
    Object.keys(tally).forEach(k => console.log('   x' + tally[k] + ' ' + k));
})();

// time: real 2026-12-16T04:04:06.066Z  |  warped 2026-12-16T04:04:30.535Z (+00:00:16.254)  |  5.0x  |  saved 16.254s  |  real 00:00:08.126  |  modelled 00:00:24.380  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
