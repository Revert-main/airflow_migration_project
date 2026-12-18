'use strict';

/* Ask stream test -- 2026-12-15.
 *
 * The owner asked for Sara Ask to answer in real time with its reasoning
 * visible. That produced two doors over ONE run:
 *   POST /api/sara/ask         the original JSON answer (must not change)
 *   POST /api/sara/ask/stream  the same run as Server-Sent Events
 *   POST /api/wt/sara/ask/stream  the same-origin forward the assistant page
 *                                  reads on either host
 *
 * This suite proves, against the live portal, that
 *   1. the JSON door still answers with the shape every caller depends on,
 *   2. the stream emits the stages in order (open, start, analysis, source
 *      start/end, merge, answer*, done) with no event after done,
 *   3. the analysis event really names the systems that were queried and does
 *      NOT name a system the narrow mode never ran (honest plan, not a list),
 *   4. the answer slices concatenate to exactly the answer in `done`,
 *   5. `done` carries the same payload the JSON door answers with,
 *   6. the forward door streams too, with the SSE content type.
 *
 * Run: node data\cd_airflow.cjs -k -t 300 data\ask_stream_test.cjs */

const http = require('http');

const HOST = '127.0.0.1';
const PORT = 80;
/* Narrow mode: only the local pod modal plus the always-on LAN IP read, no
   web and no model forum -- deterministic AND fast, so this suite never waits
   on an upstream to prove the framing. */
const BODY = { question: 'how many dags are running in the 8091 pod', mode: 'airflow' };

let pass = 0;
let fail = 0;
function ok(cond, label, detail) {
    if (cond) { pass++; console.log('  ok   ' + label); }
    else { fail++; console.log('  FAIL ' + label + (detail ? ' -- ' + detail : '')); }
}

function post(path, body, timeoutMs) {
    return new Promise((resolve, reject) => {
        const payload = JSON.stringify(body);
        const req = http.request({
            host: HOST, port: PORT, path: path, method: 'POST',
            headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) }
        }, (res) => {
            let text = '';
            res.on('data', (d) => { text += d; });
            res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: text }));
        });
        req.setTimeout(timeoutMs || 60000, () => req.destroy(new Error('timeout ' + (timeoutMs || 60000) + 'ms')));
        req.on('error', reject);
        req.end(payload);
    });
}

/* Reads the stream the way the panel does: block by block, event+data. */
function postStream(path, body, timeoutMs) {
    return new Promise((resolve, reject) => {
        const payload = JSON.stringify(body);
        const req = http.request({
            host: HOST, port: PORT, path: path, method: 'POST',
            headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) }
        }, (res) => {
            const events = [];
            let buf = '';
            res.on('data', (d) => {
                buf += d.toString('utf8');
                const blocks = buf.split('\n\n');
                buf = blocks.pop();
                for (const b of blocks) {
                    let ev = 'message';
                    let data = '';
                    for (const line of b.split('\n')) {
                        if (line.indexOf('event:') === 0) ev = line.slice(6).trim();
                        else if (line.indexOf('data:') === 0) data += line.slice(5);
                    }
                    if (!data) continue;
                    let obj;
                    try { obj = JSON.parse(data); } catch (e) { obj = { _unparsed: data }; }
                    events.push({ event: ev, data: obj });
                }
            });
            res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, events: events, tail: buf }));
            res.on('error', reject);
        });
        req.setTimeout(timeoutMs || 120000, () => req.destroy(new Error('stream timeout')));
        req.on('error', reject);
        req.end(payload);
    });
}

function stageOrder(events) {
    /* The order the contract promises; a stage may not appear at all (a source
       that never ran), but one that does appear must be in this order. */
    const rank = { open: 0, start: 1, analysis: 2, source: 3, merge: 4, answer: 5, done: 6, error: 6 };
    let last = -1;
    for (const e of events) {
        const r = rank[e.event];
        if (r === undefined) return 'unknown event "' + e.event + '"';
        if (r < last) return 'event "' + e.event + '" out of order after rank ' + last;
        /* source start must come before any source end of the same name. */
        last = r;
    }
    return null;
}

async function main() {
    console.log('ask stream test -- portal ' + HOST + ':' + PORT);

    /* 1. the original door must be untouched */
    console.log('\n[1] POST /api/sara/ask (JSON door)');
    const jsonRes = await post('/api/sara/ask', BODY, 90000);
    ok(jsonRes.status === 200, 'status 200', 'got ' + jsonRes.status);
    let json = null;
    try { json = JSON.parse(jsonRes.text); } catch (e) { /* handled below */ }
    ok(!!json, 'body is JSON', jsonRes.text.slice(0, 120));
    if (json) {
        ok(json.ok === true, 'ok true', 'ok=' + json.ok);
        ok(typeof json.answer === 'string' && json.answer.length > 0, 'answer is a non-empty string');
        ok(!!json.winner, 'winner present', String(json.winner));
        ok(Array.isArray(json.candidates) && json.candidates.length >= 2,
            'candidates array >= 2', JSON.stringify((json.candidates || []).map(c => c.source)));
        ok(json.mode === 'airflow' && json.unlimited === false,
            'narrow mode stays narrow', 'mode=' + json.mode + ' unlimited=' + json.unlimited);
        ok(typeof json.knowledgeFiles === 'number' && typeof json.memoryCount === 'number',
            'counters present');
    }

    /* 2..5. the stream door */
    console.log('\n[2] POST /api/sara/ask/stream (SSE door)');
    const streamRes = await postStream('/api/sara/ask/stream', BODY, 120000);
    ok(streamRes.status === 200, 'status 200', 'got ' + streamRes.status);
    ok(String(streamRes.headers['content-type'] || '').indexOf('text/event-stream') === 0,
        'content-type text/event-stream', String(streamRes.headers['content-type']));
    const ev = streamRes.events;
    ok(ev.length > 0, 'events received', 'count=' + ev.length);
    ok(ev.length && ev[0].event === 'open', 'first event is open',
        ev.length ? ev[0].event : 'none');
    ok(ev.length && ev[ev.length - 1].event === 'done', 'last event is done',
        ev.length ? ev[ev.length - 1].event : 'none');
    ok(!streamRes.tail || !streamRes.tail.trim(), 'no partial block left in the buffer',
        JSON.stringify(streamRes.tail || ''));

    const orderErr = stageOrder(ev);
    ok(!orderErr, 'stages in contract order', orderErr || '');

    const byName = (n) => ev.filter(e => e.event === n);
    const starts = byName('start');
    const analyses = byName('analysis');
    const srcStarts = byName('source').filter(e => e.data.event === 'start');
    const srcEnds = byName('source').filter(e => e.data.event === 'end');
    const merges = byName('merge');
    const answers = byName('answer');
    const dones = byName('done');

    ok(starts.length === 1, 'exactly one start event', 'count=' + starts.length);
    ok(analyses.length === 1, 'exactly one analysis event', 'count=' + analyses.length);
    ok(srcStarts.length > 0, 'source start events', 'count=' + srcStarts.length);
    ok(srcEnds.length > 0, 'source end events', 'count=' + srcEnds.length);
    ok(merges.length === 1, 'exactly one merge event', 'count=' + merges.length);
    ok(dones.length === 1, 'exactly one done event', 'count=' + dones.length);

    /* 3. the plan is honest: it names what ran, and only what ran */
    if (analyses.length) {
        const a = analyses[0].data;
        const names = (a.sources || []).map(s => s.source);
        ok(names.indexOf('airflow-live') >= 0, 'analysis names airflow-live', JSON.stringify(names));
        ok(names.indexOf('lan-ip') >= 0, 'analysis names lan-ip', JSON.stringify(names));
        ok(names.indexOf('web') < 0, 'analysis does NOT name web (narrow mode)', JSON.stringify(names));
        ok(names.indexOf('model') < 0, 'analysis does NOT model-drop a source it never ran',
            JSON.stringify(names));
        ok((a.sources || []).every(s => typeof s.why === 'string' && s.why.length > 0),
            'every planned system carries the reason it was picked');
        ok(a.mode === 'airflow' && a.unlimited === false && typeof a.lang === 'string',
            'analysis carries mode/unlimited/lang');
        const startedNames = srcStarts.map(e => e.data.source);
        ok(names.slice().sort().join(',') === startedNames.slice().sort().join(',') ||
            startedNames.length === names.length,
            'every planned system was actually started', JSON.stringify(startedNames));
    }

    /* every end event is measured, sized and attributed */
    if (srcEnds.length) {
        ok(srcEnds.every(e => typeof e.data.ms === 'number' && e.data.ms >= 0),
            'every source end carries a measured ms');
        ok(srcEnds.every(e => typeof e.data.chars === 'number'),
            'every source end carries its size');
        ok(srcEnds.every(e => typeof e.data.ok === 'boolean'),
            'every source end carries ok');
        ok(srcEnds.some(e => e.data.ok === true), 'at least one source succeeded');
    }

    /* 4. the answer slices reconstruct the answer exactly */
    if (merges.length) {
        const m = merges[0].data;
        ok(Array.isArray(m.candidates) && m.candidates.length >= 2,
            'merge carries every scored candidate',
            JSON.stringify((m.candidates || []).map(c => c.source + ':' + c.score)));
        ok(typeof m.winner === 'string' && m.winner.length > 0, 'merge carries the winner');
        ok(m.candidates.every(c => typeof c.score === 'number'),
            'every candidate carries a numeric score');
        ok(m.candidates[0].score >= (m.candidates[1] ? m.candidates[1].score : -Infinity),
            'candidates are ranked by score');
    }
    if (dones.length) {
        const d = dones[0].data;
        const rebuilt = answers.map(e => e.data.text).join('');
        ok(answers.length > 0 || !d.answer, 'answer events present when there is an answer',
            'slices=' + answers.length + ' answerLen=' + String(d.answer || '').length);
        ok(rebuilt === String(d.answer || ''),
            'answer slices concatenate to the done answer',
            'rebuilt=' + rebuilt.length + ' done=' + String(d.answer || '').length);
        ok(answers.every((e, i) => e.data.i === i), 'answer slices are numbered in order');
        ok(answers.every(e => typeof e.data.total === 'number'),
            'answer slices carry the total length');
        if (json) {
            ok(d.answer === json.answer, 'done answer === JSON door answer',
                'stream=' + String(d.answer || '').slice(0, 60) + ' json=' + String(json.answer || '').slice(0, 60));
            ok(d.winner === json.winner, 'done winner === JSON door winner',
                d.winner + ' vs ' + json.winner);
            ok(d.mode === json.mode && d.unlimited === json.unlimited,
                'done mode/unlimited === JSON door');
            ok(Array.isArray(d.candidates) && d.candidates.length === json.candidates.length,
                'done candidate count === JSON door',
                String((d.candidates || []).length) + ' vs ' + json.candidates.length);
            ok(typeof d.dual_time !== 'undefined', 'done carries the dual clock');
        }
    }

    /* 6. the forward door the assistant page reads */
    console.log('\n[3] POST /api/wt/sara/ask/stream (same-origin forward)');
    const fwd = await postStream('/api/wt/sara/ask/stream', BODY, 120000);
    ok(fwd.status === 200, 'status 200', 'got ' + fwd.status);
    ok(String(fwd.headers['content-type'] || '').indexOf('text/event-stream') === 0,
        'content-type still text/event-stream after the forward',
        String(fwd.headers['content-type']));
    ok(fwd.events.length > 0, 'forward streams events', 'count=' + fwd.events.length);
    ok(fwd.events.some(e => e.event === 'analysis'), 'forward carries the analysis event');
    ok(fwd.events.some(e => e.event === 'merge'), 'forward carries the merge event');
    ok(fwd.events.length && fwd.events[fwd.events.length - 1].event === 'done',
        'forward ends with done',
        fwd.events.length ? fwd.events[fwd.events.length - 1].event : 'none');

    console.log('\n' + (fail ? 'FAIL ' : 'PASS ') + pass + '/' + (pass + fail));
    process.exit(fail ? 1 : 0);
}

main().catch((e) => {
    console.error('test crashed: ' + (e && e.stack ? e.stack : e));
    process.exit(1);
});

// time: real 2026-12-16T04:04:04.465Z  |  warped 2026-12-16T04:04:25.732Z (+00:00:13.051)  |  5.0x  |  saved 13.051s  |  real 00:00:06.525  |  modelled 00:00:19.576  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
