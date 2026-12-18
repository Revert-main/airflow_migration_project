'use strict';
/* Does an in-flight /api/sara/ask stall the stream door?
 *
 * The browser evidence: with chatlive's POST /api/sara/ask open, the boot's
 * POST /api/wt/sara/ask/stream got no headers in 120 s; with nothing else in
 * flight the same door answered in 7.7 s. This measures it from node with
 * exact timing: time-to-first-byte of the stream door, alone and while a JSON
 * ask is open. Run: node data\cd_airflow.cjs -k -t 300 data\ask_overlap_test.cjs */

const http = require('http');

const BODY = { question: 'how many dags are running in the 8091 pod', mode: 'airflow' };

function post(path, body, timeoutMs) {
    return new Promise((resolve, reject) => {
        const payload = JSON.stringify(body);
        const t0 = Date.now();
        const req = http.request({
            host: '127.0.0.1', port: 80, path: path, method: 'POST',
            headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) }
        }, (res) => {
            resolve({ path, status: res.statusCode, ttfb: Date.now() - t0, headers: res.headers, res });
            /* drain in background so the socket does not stall the server */
            res.on('data', () => { });
            res.on('end', () => { });
        });
        req.setTimeout(timeoutMs, () => req.destroy(new Error('timeout ' + timeoutMs + 'ms')));
        req.on('error', reject);
        req.end(payload);
    });
}

async function main() {
    let pass = 0, fail = 0;
    const ok = (label, cond, detail) => {
        if (cond) { pass++; console.log('  ok   ' + label); }
        else { fail++; console.log('  FAIL ' + label + (detail ? ' -- ' + detail : '')); }
    };

    console.log('[1] stream door alone (baseline)');
    const alone = await post('/api/wt/sara/ask/stream', BODY, 60000);
    ok('status 200', alone.status === 200, String(alone.status));
    ok('content-type is event-stream', String(alone.headers['content-type'] || '').indexOf('text/event-stream') === 0,
        String(alone.headers['content-type']));
    console.log('       ttfb=' + alone.ttfb + 'ms');
    alone.res.destroy();

    console.log('\n[2] stream door WHILE a JSON ask is in flight');
    const jsonP = post('/api/sara/ask', BODY, 120000).catch((e) => ({ error: e.message }));
    await new Promise((r) => setTimeout(r, 300)); /* let the ask get going */
    const overlapped = await post('/api/wt/sara/ask/stream', BODY, 90000);
    ok('stream still answers 200 under overlap', overlapped.status === 200, String(overlapped.status));
    ok('stream ttfb under 20s while an ask is open', overlapped.ttfb < 20000, overlapped.ttfb + 'ms');
    console.log('       ttfb=' + overlapped.ttfb + 'ms');
    overlapped.res.destroy();

    const json = await jsonP;
    ok('the overlapping JSON ask still answers', !!json && json.status === 200,
        json && json.error ? json.error : (json && String(json.status)));

    console.log('\n' + (fail ? 'FAIL ' : 'PASS ') + pass + '/' + (pass + fail));
    process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('crashed: ' + (e.stack || e)); process.exit(1); });

// time: real 2026-12-16T04:04:04.464Z  |  warped 2026-12-16T04:04:25.727Z (+00:00:13.047)  |  5.0x  |  saved 13.047s  |  real 00:00:06.524  |  modelled 00:00:19.571  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
