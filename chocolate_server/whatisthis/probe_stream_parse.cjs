'use strict';
/* Replay the page's own stream reading, in the page, to find where it stops.
 * Written to a file rather than passed with -e because the SSE parsing depends on
 * regular expressions containing `$`, and every shell in the way eats or mangles that.
 */
const { chromium } = require('playwright');

const FRAME_EVENT = /^event: (.+)$/m;
const FRAME_DATA = /^data: (.+)$/m;

(async () => {
    const browser = await chromium.launch({ channel: 'chrome' });
    const page = await (await browser.newContext()).newPage();
    page.on('console', m => { if (m.type() !== 'log') console.log(`  [${m.type()}] ${m.text().slice(0, 300)}`); });
    page.on('pageerror', e => console.log('  PAGEERROR: ' + (e.stack || e.message).slice(0, 600)));

    await page.goto('http://127.0.0.1:8788/assistant', { waitUntil: 'domcontentloaded' });

    const out = await page.evaluate(async ({ evRe, dtRe }) => {
        const EV = new RegExp(evRe, 'm');
        const DT = new RegExp(dtRe, 'm');
        const res = await fetch('/api/page/ask/stream', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
            body: JSON.stringify({ question: 'play shape of you', useWeb: true })
        });
        const log = [];
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = '';
        const t0 = Date.now();
        while (Date.now() - t0 < 40000) {
            const r = await reader.read();
            if (r.done) { log.push('READER-DONE'); break; }
            buf += dec.decode(r.value, { stream: true });
            let i;
            while ((i = buf.indexOf('\n\n')) >= 0) {
                const raw = buf.slice(0, i);
                buf = buf.slice(i + 2);
                const ev = (raw.match(EV) || [])[1];
                const dt = (raw.match(DT) || [])[1];
                log.push(`FRAME ev=${ev} dataLen=${dt ? dt.length : 0}`);
            }
        }
        return log;
    }, { evRe: FRAME_EVENT.source, dtRe: FRAME_DATA.source });

    out.forEach(l => console.log('  ' + l));
    await browser.close();
})();

// time: real 2026-12-16T04:04:03.894Z  |  warped 2026-12-16T04:04:24.020Z (+00:00:11.910)  |  5.0x  |  saved 11.910s  |  real 00:00:05.954  |  modelled 00:00:17.864  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
