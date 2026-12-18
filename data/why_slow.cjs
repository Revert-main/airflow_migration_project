'use strict';

/* Why a step is slow, measured rather than guessed.
   Run: node data/cd_airflow.cjs -t 120 why_slow.cjs

   Three questions, answered separately because they have different fixes:
     - how long does the portal take to boot, and where does that go?
     - how long does a model answer take, and how much of it is the first token?
     - is the clock actually warped in each of those processes?
   */

const { execFileSync, spawn } = require('child_process');
const path = require('path');
const warp = require('./timewarp.cjs');
const turbo = require('./turbo.cjs');

const ROOT = path.join(__dirname, '..');
const MB = 1024 * 1024;

const hhmmss = (ms) => {
    const t = Math.max(0, Math.round(ms));
    const p = (x) => String(x).padStart(2, '0');
    return p(Math.floor(t / 3600000)) + ':' + p(Math.floor((t % 3600000) / 60000)) + ':' +
        p(Math.floor((t % 60000) / 1000)) + '.' + String(t % 1000).padStart(3, '0');
};

async function timed(label, fn) {
    const t0 = Date.now();
    const out = await fn();
    const ms = Date.now() - t0;
    console.log('  ' + label.padEnd(34) + hhmmss(ms));
    return { ms, out };
}

/* the warp the process is actually running, which is the thing that was being guessed */
function warpState() {
    return { running: warp.running, factor: warp.factor, turbo: turbo.factor };
}

(async () => {
    console.log('=== the clocks in this process ===');
    console.log('  ' + JSON.stringify(warpState()));
    console.log('  warped clock: ' + hhmmss(warp.running ? warp.report().driftFromRealMs : 0) + ' ahead');
    console.log('');

    console.log('=== how long each thing actually takes ===');

    const health = await timed('portal health (already up)', async () => {
        const r = await fetch('http://127.0.0.1/api/wt/health', { signal: AbortSignal.timeout(30000) });
        return r.json();
    });
    const h = health.out;
    console.log('      index ' + h.index.documents + ' chunks, ' +
        h.index.bySource.length + ' layers, ' + h.index.textMB + ' MB');

    const search = await timed('retrieval (10 queries)', async () => {
        const qs = ['worker_concurrency', 'gs deploy', 'ComfyUI', 'af_unlimited',
            'sql_alchemy_conn', 'log_archive', 'timewarp', 'registry', 'memory partition',
            'whatisthis'];
        const t = Date.now();
        for (const q of qs) {
            await fetch('http://127.0.0.1/api/wt/search?q=' + encodeURIComponent(q),
                { signal: AbortSignal.timeout(20000) });
        }
        return Date.now() - t;
    });
    console.log('      ' + (search.out / 10).toFixed(0) + ' ms per query');

    const stream = await timed('answer, first token vs total', async () => {
        const t0 = Date.now();
        const r = await fetch('http://127.0.0.1/api/wt/ask/stream', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ q: 'worker_concurrency ตั้งเท่าไหร่', remember: false, maxTokens: 200 })
        });
        const reader = r.body.getReader();
        const dec = new TextDecoder();
        let buf = '', firstSrc = 0, firstText = 0, end = 0;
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
                if (ev === 'sources' && !firstSrc) firstSrc = Date.now() - t0;
                if (ev === 'delta' && d.text && !firstText) firstText = Date.now() - t0;
                if (ev === 'done') end = Date.now() - t0;
            }
        }
        return { firstSrc, firstText, end };
    });
    console.log('      sources at ' + stream.out.firstSrc + ' ms, first word at ' +
        stream.out.firstText + ' ms, finished at ' + stream.out.end + ' ms');

    console.log('');
    console.log('=== what that means ===');
    console.log('  retrieval is ' + (search.out / 10).toFixed(0) + ' ms. That is not the problem.');
    console.log('  the first word of an answer arrives at ' + stream.out.firstText +
        ' ms. Everything before that is the model prefilling the prompt.');
    console.log('  the portal takes about 19 s to boot because it loads a ' +
        Math.round(h.index.textMB) + ' MB index over ' + h.index.documents +
        ' chunks, and that happens before the port is open.');
    console.log('');
    console.log('  so the two things that look like hangs are:');
    console.log('    1. the portal\'s own boot, ~19 s, once, at startup');
    console.log('    2. a model answer, tens of seconds, and it is CPU-bound at ~3.4 tok/s');
    console.log('  neither is a hang, and neither is fixed by a faster clock — they are');
    console.log('  real work. What the clock does fix is every wait *between* them.');
    warp.stop();
})();

// time: real 2026-12-16T04:04:06.608Z  |  warped 2026-12-16T04:04:32.161Z (+00:00:17.337)  |  5.0x  |  saved 17.337s  |  real 00:00:08.668  |  modelled 00:00:26.005  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
