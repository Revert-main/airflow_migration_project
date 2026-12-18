'use strict';

/* Does the browser actually see text appear before the answer is finished?
   Run: node data/wt_stream_ui.cjs [base] [question] */

const { chromium } = require('F:/Users/User/airflow_migration_project/node_modules/playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:80';
const Q = process.argv[3] || 'worker_concurrency อยู่ไฟล์ไหน';

(async () => {
    const browser = await chromium.launch({ args: ['--no-sandbox'] });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message.slice(0, 140)));

    await page.goto(BASE + '/assistant', { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForSelector('#layers .layer', { timeout: 60000 });
    await page.fill('#q', Q);
    await page.click('#go');

    const t0 = Date.now();
    let firstText = 0, firstSources = 0, lastLen = 0, growth = 0, done = 0;

    for (;;) {
        const s = await page.evaluate(() => {
            const n = document.querySelector('#log .turn:last-child');
            const stage = (n && n.querySelector('[data-stage]') || {}).textContent || '';
            const body = (n && n.querySelector('.body') || {}).textContent || '';
            const thinking = !!(n && n.querySelector('.thinking'));
            return { stage, len: body.length, thinking };
        });
        if (s.len > 20 && !s.thinking && !firstText) firstText = Date.now() - t0;
        if (/พบ \d+ ไฟล์/.test(s.stage) && !firstSources) firstSources = Date.now() - t0;
        if (s.len > lastLen + 20) { lastLen = s.len; growth++; }
        if (/โมเดล:|ตอบจากดัชนี|registry|ความจำ|สถิติ/.test(s.stage) && s.len > 20) { done = Date.now() - t0; break; }
        if (Date.now() - t0 > 240000) { console.log('  timed out waiting'); break; }
        await page.waitForTimeout(250);
    }

    const text = await page.evaluate(() => {
        const n = document.querySelector('#log .turn:last-child');
        return { stage: (n.querySelector('[data-stage]') || {}).textContent || '', body: (n.querySelector('.body') || {}).textContent || '' };
    });

    console.log('  sources shown at : ' + firstSources + ' ms');
    console.log('  first text at    : ' + firstText + ' ms');
    console.log('  growth updates   : ' + growth + ' (text visibly lengthening)');
    console.log('  finished at      : ' + done + ' ms');
    console.log('  final label      : ' + text.stage);
    console.log('  answer length    : ' + text.body.length + ' chars');
    console.log('  page errors      : ' + (errors.length ? errors.join(' | ') : 'none'));
    console.log('');
    if (firstText && done) {
        console.log('  the user watched text for ' + (done - firstText) + ' ms instead of waiting ' + done + ' ms');
    }

    await browser.close();
})().catch(e => { console.error('failed: ' + e.message); process.exit(2); });

// time: real 2026-12-16T04:04:06.617Z  |  warped 2026-12-16T04:04:32.187Z (+00:00:17.354)  |  5.0x  |  saved 17.354s  |  real 00:00:08.677  |  modelled 00:00:26.031  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
