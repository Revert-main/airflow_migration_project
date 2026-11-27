'use strict';

/* Live regression for Sara's answer merge. Run through cd_airflow like every
 * other test in this project:
 *   node data\cd_airflow.cjs -k -t 300 data\sara_live_grounded_test.cjs
 *
 * The fixed-route portal must be running on 127.0.0.1:80. No URL, question
 * bank or credential is supplied by the caller: both questions are constants
 * here, and the expected IP is measured from the OS default route at run time.
 *
 * What this guards: a grounded answer that read THIS machine must outrank both
 * a 100-hit knowledge search (unlimited/auto mode) and a taught lesson whose
 * title happens to match. A taught lesson must still win when no live source
 * answered, so the fix must not make 'learned' useless. */

const assert = require('assert');
const http = require('http');
const path = require('path');
const lanIp = require(path.join(__dirname, 'lan_ip.cjs'));

const PORTAL = { host: '127.0.0.1', port: 80, path: '/api/sara/ask' };
const PORTS_Q = 'พอร์ตใดบ้างที่เปิดรับการเชื่อมต่ออยู่ตอนนี้';
const LESSON_Q = 'How do I use a Python f-string?';

let pass = 0;
function ok(label, cond) {
    assert.ok(cond, label);
    pass++;
    console.log('  ok    ' + label);
}

function ask(question, mode) {
    const body = Buffer.from(JSON.stringify({ question, mode }), 'utf8');
    return new Promise((resolve, reject) => {
        const req = http.request({
            host: PORTAL.host, port: PORTAL.port, path: PORTAL.path, method: 'POST',
            headers: { 'content-type': 'application/json', 'content-length': body.length }
        }, res => {
            const chunks = [];
            res.on('data', c => chunks.push(c));
            res.on('end', () => {
                const raw = Buffer.concat(chunks).toString('utf8');
                let json = null;
                try { json = JSON.parse(raw); } catch (e) { /* reported below */ }
                resolve({ status: res.statusCode, json, raw });
            });
        });
        req.setTimeout(90000, () => req.destroy(new Error('portal ask timed out')));
        req.on('error', reject);
        req.end(body);
    });
}

function groundedMeta(r) {
    const c = (r.json && r.json.candidates || []).find(x => x && x.source === r.json.winner);
    return String((c && c.meta) || '');
}

(async () => {
    const live = lanIp.current();
    ok('live LAN IP is measured from the default route', !!(live && live.ip));

    for (const mode of ['auto', 'assistant']) {
        const r = await ask(PORTS_Q, mode);
        ok(mode + ': portal answers the fixed ask route', r.status === 200 && !!r.json);
        ok(mode + ': request is ok', !!(r.json && r.json.ok === true));
        ok(mode + ': live grounded answer wins', !!(r.json && r.json.winner === 'assistant'));
        ok(mode + ': winner meta names real system data', /real system data/.test(groundedMeta(r)));
        ok(mode + ': answer carries the measured LAN IP', !!(r.json && String(r.json.answer).includes(live.ip)));
        ok(mode + ': answer names the live portal port', /:80\b/.test(String(r.json && r.json.answer)));
    }

    const lesson = await ask(LESSON_Q, 'assistant');
    ok('taught lesson: portal answers', lesson.status === 200 && !!(lesson.json && lesson.json.ok));
    ok('taught lesson still wins when no live source answered', lesson.json.winner === 'learned');
    ok('taught lesson content really came from the lesson', /f-string/i.test(String(lesson.json.answer)));

    console.log('PASS ' + pass);
})().catch(e => {
    console.error('FAIL: ' + (e && e.stack || e));
    process.exitCode = 1;
});
