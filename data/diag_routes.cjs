'use strict';
// Check if /api/settings/health and /api/localhost/run exist
const fetch = require('node-fetch');
const BASE = 'http://127.0.0.1';

async function main() {
    console.log('--- Checking /api/settings/health ---');
    const r1 = await fetch(BASE + '/api/settings/health', {
        headers: { 'x-web-token': 'sara-test-1234567890abcdef' }
    });
    console.log('GET /api/settings/health:', r1.status);
    const j1 = await r1.json();
    console.log('  body:', JSON.stringify(j1).slice(0, 200));

    console.log('\n--- Checking /api/localhost/run (does it exist?) ---');
    const r2 = await fetch(BASE + '/api/localhost/run', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ cmd: 'echo test', service: 'airflow', action: 'start' })
    });
    console.log('POST /api/localhost/run:', r2.status);
    const j2 = await r2.json();
    console.log('  body:', JSON.stringify(j2).slice(0, 200));

    console.log('\n--- Checking CSP header ---');
    const r3 = await fetch(BASE + '/');
    console.log('GET / status:', r3.status);
    console.log('  CSP:', r3.headers.get('content-security-policy')?.slice(0, 300));
}

main().catch(e => { console.error('FATAL:', e.message); process.exit(1); });

// time: real 2026-11-25T08:34:05.202Z  |  warped 2026-11-25T08:34:48.391Z (+00:00:01.907)  |  5.0x  |  saved 1.907s  |  real 00:00:00.954  |  modelled 00:00:02.861  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
