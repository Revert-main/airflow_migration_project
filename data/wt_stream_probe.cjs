'use strict';

/* Measures the streaming answer route: when does the user see something?
   Run: node data/wt_stream_probe.cjs [base] [question] */

const BASE = process.argv[2] || 'http://127.0.0.1';
const Q = process.argv[3] || 'worker_concurrency อยู่ไฟล์ไหน';

(async () => {
    const t0 = Date.now();
    const r = await fetch(BASE + '/api/wt/ask/stream', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ q: Q, remember: false })
    });
    console.log('  http          : ' + r.status + '  ' + (r.headers.get('content-type') || ''));

    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    let firstSrc = 0, firstDelta = 0, deltas = 0, doneAt = 0, final = null;

    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
            const raw = buf.slice(0, i);
            buf = buf.slice(i + 2);
            const ev = (raw.match(/^event: (.+)$/m) || [])[1];
            const dt = (raw.match(/^data: (.+)$/m) || [])[1];
            if (!ev || !dt) continue;
            const d = JSON.parse(dt);
            if (ev === 'sources' && !firstSrc) {
                firstSrc = Date.now() - t0;
                console.log('  sources shown : ' + firstSrc + ' ms  (' + d.hits.length + ' files, ' + d.memory + ' remembered)');
            }
            if (ev === 'delta' && d.text) {
                deltas++;
                if (!firstDelta) {
                    firstDelta = Date.now() - t0;
                    console.log('  FIRST WORD    : ' + firstDelta + ' ms   -> ' + JSON.stringify(String(d.text).slice(0, 60)));
                }
            }
            if (ev === 'done') {
                doneAt = Date.now() - t0;
                final = d;
                console.log('  finished      : ' + doneAt + ' ms  from=' + d.from + '  citations=' + d.citations.length);
            }
            if (ev === 'error') console.log('  ERROR         : ' + d.error);
        }
    }

    console.log('');
    console.log('  streamed chunks : ' + deltas);
    if (firstDelta) {
        const rate = (Date.now() - t0 - firstDelta) / 1000;
        console.log('  decode phase    : ' + rate.toFixed(1) + ' s after the first word appeared');
        console.log('  -> the user was not staring at nothing for that long');
    } else {
        console.log('  no text streamed (the index-only path answers whole)');
    }
    if (final) {
        console.log('');
        console.log('  answer: ' + String(final.answer).replace(/\s+/g, ' ').slice(0, 150));
    }
})().catch((e) => { console.error('probe failed: ' + e.message); process.exit(2); });

// time: real 2026-12-16T04:04:06.616Z  |  warped 2026-12-16T04:04:32.186Z (+00:00:17.354)  |  5.0x  |  saved 17.354s  |  real 00:00:08.676  |  modelled 00:00:26.030  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
