'use strict';
/* Watch the page's own request, end to end, and report where it stops.
 * The point is to see the page's answer() actually run — not a hand-rolled fetch, which
 * has already been shown to work twice and therefore proves nothing about the page. */
const { chromium } = require('playwright');

(async () => {
    const browser = await chromium.launch({ channel: 'chrome' });
    const ctx = await browser.newContext();
    const page = await ctx.newPage();

    page.on('console', m => console.log(`  [${m.type()}] ${m.text().slice(0, 260)}`));
    page.on('pageerror', e => console.log('  PAGEERROR: ' + (e.stack || e.message).slice(0, 700)));
    page.on('request', r => { if (/ask/.test(r.url())) console.log('  -> ' + r.method() + ' ' + r.url().replace('http://127.0.0.1:8788', '')); });
    page.on('response', async r => {
        if (!/ask/.test(r.url())) return;
        console.log('  <- ' + r.status() + ' ' + r.url().replace('http://127.0.0.1:8788', '') + '  ct=' + (r.headers()['content-type'] || '').slice(0, 40));
    });

    await page.goto('http://127.0.0.1:8788/assistant', { waitUntil: 'domcontentloaded' });

    /* Fill and submit the way a person does, then look at the composer state: a question
     * that never left the page and one that left but never came back look identical from
     * the outside, and this is the only way to tell them apart. */
    await page.fill('#q', 'play shape of you');
    const before = await page.evaluate(() => ({
        sendDisabled: document.querySelector('#send') ? document.querySelector('#send').disabled : 'no #send',
        composerButtons: [...document.querySelectorAll('button')].map(b => (b.id || '') + ':' + b.textContent.trim().slice(0, 10)).join(' | ')
    }));
    console.log('  before: ' + JSON.stringify(before));

    await page.press('#q', 'Enter');

    for (const wait of [4000, 8000, 15000]) {
        await page.waitForTimeout(wait);
        const s = await page.evaluate(() => {
            const turn = document.querySelector('.turn:last-child');
            return {
                turns: document.querySelectorAll('.turn').length,
                media: document.querySelectorAll('.media').length,
                trk: document.querySelectorAll('.trk').length,
                stage: (turn && turn.querySelector('[data-stage]') || {}).textContent,
                bodyLen: (turn && turn.querySelector('.body') || {}).innerHTML
                    ? turn.querySelector('.body').innerHTML.length : -1
            };
        });
        console.log(`  +${wait}ms  ${JSON.stringify(s)}`);
    }

    await browser.close();
})();

// time: real 2026-12-16T04:04:03.894Z  |  warped 2026-12-16T04:04:24.018Z (+00:00:11.908)  |  5.0x  |  saved 11.908s  |  real 00:00:05.954  |  modelled 00:00:17.862  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
