'use strict';

/* Opens the real /control page in a headless browser and fails on anything the
   user would see as broken: a console error, a failed request, an unhandled
   rejection, or a section that never painted. Kept as a script (not a test
   file) because the project has no test runner wired up. */

const { chromium } = require('playwright');

const BASE = process.env.CONTROL_BASE || 'http://127.0.0.1';
const URL = BASE + '/control';

(async () => {
    const browser = await chromium.launch({ channel: 'chrome' });
    const page = await browser.newPage();

    const consoleErrors = [];
    const pageErrors = [];
    const failedRequests = [];
    const apiCalls = [];

    page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', e => pageErrors.push(String(e && e.message || e)));
    page.on('requestfailed', r => failedRequests.push(r.method() + ' ' + r.url() + ' -> ' + ((r.failure() || {}).errorText || '?')));
    page.on('response', async r => {
        if (r.url().indexOf('/api/control/') === -1) return;
        apiCalls.push(r.request().method() + ' ' + r.url().replace(BASE, '') + ' -> ' + r.status());
    });

    // not networkidle — the page auto-refreshes every 5s, so that never settles
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('#dagbody tr', { timeout: 30000 });
    // let the first auto-refresh tick land so the table is drawn from live data
    await page.waitForTimeout(9000);

    const probe = await page.evaluate(() => {
        const txt = s => (document.querySelector(s) || {}).textContent || '';
        return {
            title: document.title,
            statTiles: document.querySelectorAll('#stats > *').length,
            dagRows: document.querySelectorAll('#dagbody tr').length,
            poolRows: document.querySelectorAll('#pooltbl tbody tr').length,
            errorRows: document.querySelectorAll('#errlist > *').length,
            statsText: txt('#stats').replace(/\s+/g, ' ').trim().slice(0, 220),
            firstDagRow: (document.querySelector('#dagbody tr') || {}).textContent || ''
        };
    });

    // click into the first DAG to prove the detail drawer + run list work
    let detail = { opened: false, runs: 0, error: null };
    const link = await page.$('#dagbody tr [data-dag], #dagbody tr a, #dagbody tr .dagname');
    if (link) {
        try {
            await link.click();
            await page.waitForTimeout(4000);
            detail = await page.evaluate(() => ({
                opened: true,
                detailChars: ((document.querySelector('#detailbody') || {}).textContent || '').trim().length,
                title: ((document.querySelector('#dtitle') || {}).textContent || '').trim()
            }));
        } catch (e) { detail = { opened: false, runs: 0, error: String(e.message) }; }
    }

    await browser.close();

    const problems = [];
    pageErrors.forEach(e => problems.push('pageerror: ' + e));
    consoleErrors.forEach(e => problems.push('console.error: ' + e));
    failedRequests.forEach(e => { if (e.indexOf('youtube.com') === -1) problems.push('requestfailed: ' + e); });
    if (probe.dagRows === 0) problems.push('DAG table rendered no rows');
    if (probe.poolRows === 0) problems.push('pool table rendered no rows');
    if (detail.opened && !detail.detailChars) problems.push('detail panel empty after opening a DAG');
    const overviewCalls = apiCalls.filter(c => c.indexOf('GET /api/control/overview') === 0).length;
    if (overviewCalls < 2) problems.push('auto-refresh did not fire (overview called ' + overviewCalls + 'x in 13s)');

    console.log(JSON.stringify({ probe, detail, apiCalls, problems }, null, 2));
    if (problems.length) { console.error('\nFAIL'); process.exit(1); }
    console.error('\nOK');
})().catch(e => { console.error('fatal: ' + (e && e.stack || e)); process.exit(2); });

// time: real 2026-10-07T10:36:26.161Z  |  warped 2026-10-07T10:36:26.639Z (+00:00:00.390)  |  5.0x  |  saved 0.390s  |  real 00:00:00.196  |  modelled 00:00:00.586  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
