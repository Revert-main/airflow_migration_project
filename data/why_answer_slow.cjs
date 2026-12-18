'use strict';

/* Why the answer route is slow, isolated from everything else.
   Run: node data/cd_airflow.cjs -t 200 why_answer_slow.cjs

   The previous run timed out on this step while everything around it was fast, which
   pointed at one of three things: the model taking its time, the route not streaming, or
   a stalled socket. This measures each separately with a per-stage deadline, so a stall
   is reported as a stall instead of as a timeout with no information.
   */

const warp = require('./timewarp.cjs');
const lm = require('./lm_info.cjs');

const hhmmss = (ms) => {
    const t = Math.max(0, Math.round(ms));
    const p = (x) => String(x).padStart(2, '0');
    return p(Math.floor(t / 3600000)) + ':' + p(Math.floor((t % 3600000) / 60000)) + ':' +
        p(Math.floor((t % 60000) / 1000)) + '.' + String(t % 1000).padStart(3, '0');
};

const BASE = 'http://127.0.0.1';

(async () => {
    console.log('=== is the model even loaded? ===');
    {
        const t0 = Date.now();
        const i = lm.info();
        console.log('  running : ' + i.running);
        console.log('  port    : ' + i.port);
        console.log('  model   : ' + (i.model ? i.model.split(/[\\/]/).pop() : '(none)'));
        console.log('  took    : ' + (Date.now() - t0) + ' ms');
    }

    console.log('');
    console.log('=== /ask with the model turned OFF (retrieval + memory only) ===');
    {
        const t0 = Date.now();
        try {
            const r = await fetch(BASE + '/api/wt/ask', {
                method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ q: 'worker_concurrency ตั้งเท่าไหร่', allowModel: false, remember: false }),
                signal: AbortSignal.timeout(60000)
            });
            const j = await r.json();
            console.log('  ' + hhmmss(Date.now() - t0) + '  from=' + j.from + '  cites=' +
                (j.citations || []).length);
        } catch (e) { console.log('  FAILED after ' + hhmmss(Date.now() - t0) + ': ' + e.message.slice(0, 70)); }
    }

    console.log('');
    console.log('=== /ask/stream, with a hard 90 s ceiling ===');
    {
        const t0 = Date.now();
        const marks = { open: 0, sources: 0, firstText: 0, end: 0 };
        try {
            const r = await fetch(BASE + '/api/wt/ask/stream', {
                method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ q: 'worker_concurrency ตั้งเท่าไหร่', remember: false, maxTokens: 200 })
            });
            marks.open = Date.now() - t0;
            const reader = r.body.getReader();
            const dec = new TextDecoder();
            let buf = '';
            const pump = (async () => {
                for (;;) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    buf += dec.decode(value, { stream: true });
                    let i;
                    while ((i = buf.indexOf('\n\n')) >= 0) {
                        const raw = buf.slice(0, i); buf = buf.slice(i + 2);
                        const ev = (raw.match(/^event: (.+)$/m) || [])[1];
                        const dt = (raw.match(/^data: (.+)$/m) || [])[1];
                        if (!ev || !dt) continue;
                        const d = JSON.parse(dt);
                        if (ev === 'sources' && !marks.sources) marks.sources = Date.now() - t0;
                        if (ev === 'delta' && d.text && !marks.firstText) marks.firstText = Date.now() - t0;
                        if (ev === 'done') marks.end = Date.now() - t0;
                    }
                }
            })();
            await Promise.race([pump, new Promise((r2) => setTimeout(r2, 90000))]);
        } catch (e) {
            console.log('  the stream failed after ' + hhmmss(Date.now() - t0) + ': ' + e.message.slice(0, 70));
        }
        console.log('  response headers at : ' + hhmmss(marks.open));
        console.log('  sources event at   : ' + (marks.sources ? hhmmss(marks.sources) : 'never'));
        console.log('  first word at      : ' + (marks.firstText ? hhmmss(marks.firstText) : 'never'));
        console.log('  done at            : ' + (marks.end ? hhmmss(marks.end) : 'never'));
    }

    console.log('');
    console.log('=== the model, on its own ===');
    {
        const i = lm.info();
        if (!i.running || !i.port) {
            console.log('  no llama-server process: brain.cjs falls through to the index');
            console.log('  after probing, and the probe has its own timeout.');
        } else {
            const H = { authorization: 'Bearer ' + (i.apiKey || '') };
            let t0 = Date.now();
            try {
                const r = await fetch('http://127.0.0.1:' + i.port + '/v1/models',
                    { headers: H, signal: AbortSignal.timeout(20000) });
                await r.json();
                console.log('  /v1/models        : ' + (Date.now() - t0) + ' ms');
            } catch (e) {
                console.log('  /v1/models FAILED  : ' + e.message.slice(0, 60));
            }
            t0 = Date.now();
            try {
                const r = await fetch('http://127.0.0.1:' + i.port + '/v1/chat/completions', {
                    method: 'POST',
                    headers: Object.assign({ 'content-type': 'application/json' }, H),
                    body: JSON.stringify({
                        model: (i.model || 'gemma').split(/[\\/]/).pop(),
                        messages: [{ role: 'user', content: 'ตอบว่า ok' }],
                        max_tokens: 30, stream: false
                    }),
                    signal: AbortSignal.timeout(120000)
                });
                const j = await r.json();
                const tok = (j.usage && j.usage.completion_tokens) || 0;
                const took = Date.now() - t0;
                console.log('  30 tokens         : ' + took + ' ms = ' +
                    (took ? (tok / (took / 1000)).toFixed(1) : '?') + ' tok/s');
            } catch (e) {
                console.log('  the model FAILED   : ' + e.message.slice(0, 60));
            }
        }
    }

    warp.stop();
})();

// time: real 2026-12-16T04:04:06.607Z  |  warped 2026-12-16T04:04:32.157Z (+00:00:17.334)  |  5.0x  |  saved 17.334s  |  real 00:00:08.667  |  modelled 00:00:26.001  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
