'use strict';

/* Drives the real /control buttons in a headless browser and proves the whole
   tool chain works from the page itself, not just from the JSON API:
     run -> run appears -> click run -> task instances -> click task -> log
     -> clear -> delete.
   Runs against celery_smoke_test, which is the DAG built for exactly this, and
   removes the run it created so the panel is left as it was found. */

const { chromium } = require('playwright');

const BASE = process.env.CONTROL_BASE || 'http://127.0.0.1';
const DAG = process.env.CONTROL_E2E_DAG || 'celery_smoke_test';

const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
    const browser = await chromium.launch({ channel: 'chrome' });
    const page = await browser.newPage();
    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', e => pageErrors.push(String(e.message || e)));
    page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    // clear/del both confirm(); one always-accept handler covers any number of them
    page.on('dialog', d => d.accept().catch(() => {}));

    const steps = [];
    const step = (name, ok, info) => { steps.push({ name, ok, info: info === undefined ? null : String(info) }); };
    let createdRun = null;

    try {
        // NOT networkidle: the page polls every 5s by design, so "no network for
        // 500ms" is never guaranteed. Wait for the thing we actually need.
        await page.goto(BASE + '/control', { waitUntil: 'domcontentloaded', timeout: 60000 });
        await page.waitForSelector('#dagbody tr', { timeout: 30000 });

        // 1) press the row "run" button
        const before = await page.$$eval('#dagbody tr', rows => rows.length);
        await page.fill('#q', DAG);
        // the auto-refresh re-renders the table every 5s, so wait for the filter
        // to actually show up instead of guessing a delay.
        // 2026-10-30: the filter is a substring match (indexOf by design), and the
        // watchdog generator has produced watchdog_celery_smoke_test and
        // watchdog_watchdog_celery_smoke_test -- so "exactly one row" is never true.
        // Wait for OUR row (data-id === DAG) to be present instead, and scope every
        // later click to that row so we never press a neighbour's button.
        await page.waitForFunction(d => {
            const rows = Array.from(document.querySelectorAll('#dagbody tr'));
            return rows.some(r => r.getAttribute('data-id') === d);
        }, DAG, { timeout: 30000 });
        const filtered = await page.$$eval('#dagbody tr', rows => rows.map(r => r.getAttribute('data-id')));
        step('filter finds ' + DAG, filtered.indexOf(DAG) !== -1, filtered.join(','));

        const rowSel = '#dagbody tr[data-id="' + DAG + '"]';
        await page.click(rowSel + ' button:has-text("run")');
        await page.waitForFunction(() => (document.querySelector('#notice') || {}).textContent
            && document.querySelector('#notice').textContent.indexOf('triggered') === 0, null, { timeout: 30000 });
        step('run button reported success', true, await page.textContent('#notice'));

        // 2) the new run shows up in the detail drawer
        await page.click(rowSel + ' button:has-text("runs")');
        await page.waitForFunction(() => {
            const el = document.querySelector('#detailbody .ri .id');
            return el && el.textContent.indexOf('manual__control_') === 0;
        }, null, { timeout: 30000 });
        createdRun = await page.textContent('#detailbody .ri .id');
        step('triggered run appears in drawer', !!createdRun, createdRun);

        // 3) wait for it to finish through the real executor
        // (state and id are read in one evaluate so a re-render cannot split them)
        let run = { state: '', id: '' };
        for (let i = 0; i < 30; i++) {
            run = await page.evaluate(() => {
                const ri = document.querySelector('#detailbody .ri');
                return {
                    state: ri ? ((ri.querySelector('.pill') || {}).textContent || '').trim() : '',
                    id: ri ? ((ri.querySelector('.id') || {}).textContent || '').trim() : ''
                };
            });
            if (run.id && run.id !== createdRun) createdRun = run.id;
            if (/^success/.test(run.state) || /^failed/.test(run.state)) break;
            await sleep(3000);
            await page.click(rowSel + ' button:has-text("runs")');
            await page.waitForTimeout(1500);
        }
        step('run reached a terminal state via the worker', /^success/.test(run.state), run.state + ' / ' + run.id);

        // 4) open the run -> task instances
        await page.click('#detailbody .ri:not(.ti)');
        await page.waitForSelector('#detailbody .ti', { timeout: 30000 });
        const ti = await page.$$eval('#detailbody .ti', els => els.length);
        step('task instances listed', ti > 0, ti + ' rows');

        // 5) open the log modal
        await page.click('#detailbody .ti');
        await page.waitForFunction(() => {
            const b = document.querySelector('#logbox');
            return b && b.textContent.trim().length > 200 && b.textContent.indexOf('loading') !== 0;
        }, null, { timeout: 60000 });
        const log = await page.evaluate(() => ({
            chars: ((document.querySelector('#logbox') || {}).textContent || '').trim().length,
            title: ((document.querySelector('#mtitle') || {}).textContent || '').trim()
        }));
        step('log viewer shows real output', log.chars > 200 && log.chars < 400000, log.title + ' / ' + log.chars + ' chars');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(500);

        // 6) clear the run from the UI
        await page.click(rowSel + ' button:has-text("runs")');
        await page.waitForTimeout(2000);
        await page.click('#detailbody .ri button:has-text("clear")');
        await page.waitForFunction(() => (document.querySelector('#notice') || {}).textContent
            && /clear/i.test(document.querySelector('#notice').textContent), null, { timeout: 30000 });
        step('clear button ran', !/failed/i.test(await page.textContent('#notice')), await page.textContent('#notice'));

        // 7) delete the run from the UI (and this is the cleanup)
        await page.click('#detailbody .ri button:has-text("del")');
        await page.waitForFunction(id => {
            const b = document.querySelector('#detailbody');
            return b && (b.textContent.indexOf('no runs yet') !== -1 || b.textContent.indexOf(id) === -1);
        }, createdRun, { timeout: 30000 });
        const left = await page.$eval('#detailbody', el => el.textContent);
        step('delete button removed the run', left.indexOf(createdRun) === -1,
            left.replace(/\s+/g, ' ').trim().slice(0, 80));
        createdRun = null;

        step('no uncaught page errors', pageErrors.length === 0, pageErrors.join(' | '));
        step('no console errors', consoleErrors.length === 0, consoleErrors.join(' | '));
        void before;
    } catch (e) {
        step('unexpected failure', false, e && e.message);
        if (page) {
            const dump = await page.evaluate(() => ({
                dtitle: ((document.querySelector('#dtitle') || {}).textContent || '').trim(),
                notice: ((document.querySelector('#notice') || {}).textContent || '').trim(),
                status: ((document.querySelector('#status') || {}).textContent || '').trim(),
                rows: Array.from(document.querySelectorAll('#detailbody .ri')).map(r => (r.className || '') + ' | ' + r.textContent.replace(/\s+/g, ' ').trim().slice(0, 60)),
                tis: document.querySelectorAll('#detailbody .ti').length
            })).catch(x => ({ error: String(x && x.message) }));
            console.error('detail dump: ' + JSON.stringify(dump, null, 2));
        }
    } finally {
        if (createdRun) {
            await fetch(BASE + '/api/control/dag/' + encodeURIComponent(DAG) + '/runs/' +
                encodeURIComponent(createdRun) + '/delete', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
                .catch(() => {});
        }
        await browser.close();
    }

    const failed = steps.filter(s => !s.ok);
    for (const s of steps) console.log((s.ok ? '  ok  ' : '  FAIL') + '  ' + s.name + (s.info ? '   [' + s.info + ']' : ''));
    console.log(failed.length ? '\n' + failed.length + ' step(s) failed' : '\nall ' + steps.length + ' steps ok');
    process.exit(failed.length ? 1 : 0);
})();

// time: real 2026-12-16T04:04:06.484Z  |  warped 2026-12-16T04:04:31.787Z (+00:00:17.087)  |  5.0x  |  saved 17.087s  |  real 00:00:08.544  |  modelled 00:00:25.631  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
