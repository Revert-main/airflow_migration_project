'use strict';
/* Browser check of /ops: does the page actually build the Airflow tools?
 *
 * The API endpoints already existed, so the risk is not that they are missing -- it is
 * that the page silently renders an empty section, which looks the same as "no DAGs".
 * Asserted on the rendered DOM, in a browser, not on the JSON.
 *
 * Run: node verify_ops_page.cjs [url]
 */
const { chromium } = require('playwright');

const URL = process.argv[2] || 'http://127.0.0.1/ops';

(async () => {
    let pass = 0, fail = 0;
    const ok = (l, c, d) => {
        if (c) { pass++; console.log('  ok    ' + l); }
        else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
    };

    const browser = await chromium.launch({ channel: 'chrome' });
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 1200 } });
    const page = await ctx.newPage();
    page.setDefaultNavigationTimeout(120000);
    page.setDefaultTimeout(120000);

    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message.slice(0, 110)));
    page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 110)); });

    await page.goto(URL, { waitUntil: 'domcontentloaded' });

    console.log('=== the page builds ===');
    await page.waitForSelector('#tools .tool', { timeout: 120000 });
    ok('the tool buttons rendered', await page.locator('#tools .tool').count() > 0);

    console.log('');
    console.log('=== the Airflow tools are present, not just the API behind them ===');
    /* The DAG rows come from /api/control/overview. An empty list here would be
       indistinguishable from "Airflow has no DAGs", so the count is compared with what
       the API actually reports rather than against a fixed number. */
    await page.waitForSelector('#dags .dag', { timeout: 120000 });
    const shown = await page.locator('#dags .dag').count();
    const api = await page.evaluate(async () => {
        const r = await fetch('/api/control/overview', { credentials: 'same-origin' });
        const j = await r.json();
        return (j.dags || []).length;
    });
    ok('every DAG the API reports has a row', shown === api, `page ${shown} vs api ${api}`);
    ok('each DAG has pause and trigger controls', await page.locator('#dags .dag button').count() >= api * 2,
        await page.locator('#dags .dag button').count() + ' buttons');

    const pools = await page.locator('#pools .pool').count();
    ok('pools are listed with an editable slot count', pools > 0, pools);
    ok('each pool has a save button', await page.locator('#pools .pool button').count() === pools);

    console.log('');
    console.log('=== the API page is linked, as asked ===');
    ok('links to /api-docs', await page.locator('a[href="/api-docs"]').count() > 0);
    ok('links to the /api index', await page.locator('a[href="/api"]').count() > 0);
    const eps = await page.locator('#endpoints .ep').count();
    ok('lists endpoints with a copy action', eps > 0 && await page.locator('#endpoints .copy').count() === eps, eps);

    console.log('');
    console.log('=== the machine panels ===');
    ok('services listed', await page.locator('#services .row').count() > 0);
    ok('WSL units listed', await page.locator('#wsl .row').count() > 0);
    ok('memory meters rendered', await page.locator('#mem .metric').count() > 0);
    const verdict = (await page.locator('#verdict-text').textContent() || '').trim();
    ok('a verdict is shown', verdict.length > 0 && verdict !== 'กำลังตรวจ…', verdict);

    console.log('');
    console.log('=== Thai text is not broken on this page either ===');
    ok('the Thai fix ran here too',
        await page.evaluate(() => !!document.documentElement.getAttribute('data-thai-fixed')));

    console.log('');
    console.log('=== no page errors ===');
    const real = errors.filter(e => !/favicon/i.test(e));
    ok('no console or page errors', real.length === 0, real.join(' | '));

    await browser.close();
    console.log('');
    console.log('  ' + pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})();
