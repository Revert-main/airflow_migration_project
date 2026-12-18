'use strict';
/* Does the browser's Accept-Encoding stall the SSE door?
 *
 * Node sends no Accept-Encoding and gets headers in ~100 ms; Chrome sends
 * "gzip, deflate, br, zstd" and got NOTHING for 120 s. If a compression
 * middleware wraps the stream it BUFFERS small writes until a threshold (or
 * the end of the response), which is exactly "no headers while the run is
 * quiet, everything at once at the end". This measures ttfb per header set.
 * Run: node data\cd_airflow.cjs -k -t 300 data\ask_encoding_test.cjs */

const http = require('http');

const BODY = JSON.stringify({ question: 'how many dags are running in the 8091 pod', mode: 'airflow' });

function streamTtfb(headers, timeoutMs) {
    return new Promise((resolve, reject) => {
        const t0 = Date.now();
        const req = http.request({
            host: '127.0.0.1', port: 80, path: '/api/wt/sara/ask/stream', method: 'POST',
            headers: Object.assign({
                'content-type': 'application/json',
                'content-length': Buffer.byteLength(BODY)
            }, headers)
        }, (res) => {
            const out = {
                status: res.statusCode, ttfb: Date.now() - t0,
                contentEncoding: res.headers['content-encoding'] || '(none)',
                contentType: res.headers['content-type'] || '(none)'
            };
            let bytes = 0;
            res.on('data', (d) => { bytes += d.length; });
            res.on('end', () => { out.totalBytes = bytes; out.totalMs = Date.now() - t0; resolve(out); });
            /* read a little then stop: we only need the headers' timing */
            setTimeout(() => { req.destroy(); resolve(out); }, 15000);
        });
        req.setTimeout(timeoutMs, () => req.destroy(new Error('timeout ' + timeoutMs)));
        req.on('error', (e) => { if (e.message !== 'socket hang up') reject(e); });
        req.end(BODY);
    });
}

async function main() {
    let pass = 0, fail = 0;
    const ok = (label, cond, detail) => {
        if (cond) { pass++; console.log('  ok   ' + label); }
        else { fail++; console.log('  FAIL ' + label + (detail ? ' -- ' + detail : '')); }
    };

    console.log('[1] node defaults (no Accept-Encoding)');
    const plain = await streamTtfb({}, 30000);
    console.log('       ttfb=' + plain.ttfb + 'ms encoding=' + plain.contentEncoding + ' type=' + plain.contentType);
    ok('headers arrive fast', plain.ttfb < 5000, plain.ttfb + 'ms');
    ok('not compressed', plain.contentEncoding === '(none)', plain.contentEncoding);

    console.log('\n[2] browser Accept-Encoding (gzip, deflate, br, zstd)');
    const gz = await streamTtfb({ 'accept-encoding': 'gzip, deflate, br, zstd' }, 30000);
    console.log('       ttfb=' + gz.ttfb + 'ms encoding=' + gz.contentEncoding + ' type=' + gz.contentType);
    ok('headers arrive fast with browser encoding', gz.ttfb < 5000, gz.ttfb + 'ms');

    console.log('\n[3] full browser-like header set (origin, ua, cookie-free)');
    const full = await streamTtfb({
        'accept-encoding': 'gzip, deflate, br, zstd',
        origin: 'http://localhost',
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/141 Safari/537.36',
        accept: '*/*',
        'sec-fetch-dest': 'empty',
        'sec-fetch-mode': 'cors',
        'sec-fetch-site': 'same-origin'
    }, 30000);
    console.log('       ttfb=' + full.ttfb + 'ms encoding=' + full.contentEncoding + ' type=' + full.contentType);
    ok('headers arrive fast with full browser headers', full.ttfb < 5000, full.ttfb + 'ms');

    console.log('\n' + (fail ? 'FAIL ' : 'PASS ') + pass + '/' + (pass + fail));
    process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('crashed: ' + (e.stack || e)); process.exit(1); });

// time: real 2026-12-16T04:04:04.462Z  |  warped 2026-12-16T04:04:25.721Z (+00:00:13.043)  |  5.0x  |  saved 13.043s  |  real 00:00:06.522  |  modelled 00:00:19.565  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
