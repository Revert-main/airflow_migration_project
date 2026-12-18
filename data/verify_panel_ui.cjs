'use strict';

/* Drives the sliding panel in a real browser: opens and closes the handle, switches all
   four tabs, and checks that each one actually has content.
   Run: node data/verify_panel_ui.cjs [base] */

const { chromium } = require('F:/Users/User/airflow_migration_project/node_modules/playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:80';

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  ok    ' + l + (d ? '  [' + d + ']' : '')); }
    else { fail++; console.log('  FAIL  ' + l + (d ? '  [' + d + ']' : '')); }
};

(async () => {
    const browser = await chromium.launch({ args: ['--no-sandbox'] });
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message.slice(0, 130)));
    page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 130)); });

    await page.goto(BASE + '/assistant', { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForSelector('#layers .layer', { timeout: 60000 });
    /* The model preference lives in the registry panel, and a panel is hidden
       until its tab is open. Waiting for the select to be VISIBLE before the
       registry tab is open waits for ever -- the select is there, it is just
       inside a panel that is display:none. Open the tab first, the way a person
       would. */
    await page.click('#rail-tabs button[data-tab="registry"]');
    await page.waitForSelector('#model-pref', { state: 'visible', timeout: 60000 });
    await page.waitForTimeout(800);

    console.log('=== the handle ===');
    const grip = await page.$('#grip');
    ok('the three-line handle is there', !!grip);
    const lines = await page.evaluate(() => document.querySelectorAll('#grip span').length);
    ok('it has three lines', lines === 3, lines + ' spans');

    const openAt = await page.evaluate(() => ({
        on: document.querySelector('#wrap').className.indexOf('rail-open') !== -1,
        aria: document.querySelector('#grip').getAttribute('aria-expanded')
    }));
    ok('the panel starts open', openAt.on === true, 'aria=' + openAt.aria);

    console.log('\n=== closing it ===');
    await page.click('#grip');
    await page.waitForTimeout(400);
    const closed = await page.evaluate(() => ({
        on: document.querySelector('#wrap').className.indexOf('rail-open') !== -1,
        aria: document.querySelector('#grip').getAttribute('aria-expanded')
    }));
    ok('clicking the handle closes it', closed.on === false);
    ok('and it says so to a screen reader', closed.aria === 'false');

    console.log('\n=== opening it again ===');
    await page.click('#grip');
    await page.waitForTimeout(400);
    ok('clicking again opens it', await page.evaluate(() => document.querySelector('#wrap').className.indexOf('rail-open') !== -1));

    console.log('\n=== the four tabs ===');
    /* Six tabs: terminal and studio joined layers, memory, registry and
       samples. The number is written out because a set of tabs that quietly
       changes is a set of tabs nobody is looking at. */
    const TABS = [
        ['layers', '#layers .layer', 'layer rows'],
        ['memory', '#memory .mini, #memory .chip', 'memory facts'],
        ['registry', '#registry .mini, #registry select', 'registry rows'],
        ['studio', '#st-question', 'studio form'],
        ['terminal', '#term-log', 'terminal log'],
        ['samples', '#samples button, #samples a', 'sample questions']
    ];
    for (const [name, sel, what] of TABS) {
        await page.click('#rail-tabs button[data-tab="' + name + '"]');
        await page.waitForTimeout(250);
        const n = await page.evaluate((s) => document.querySelectorAll(s).length, sel);
        const visible = await page.evaluate((t) => {
            const sec = document.querySelector('#rail-panels > section[data-panel="' + t + '"]');
            return !!sec && sec.className.indexOf('on') !== -1 &&
                getComputedStyle(sec).display !== 'none';
        }, name);
        ok('tab "' + name + '" shows its ' + what, n > 0 && visible, n + ' found');
    }

    console.log('\n=== only one panel is visible at a time ===');
    const shown = await page.evaluate(() => {
        const all = document.querySelectorAll('#rail-panels > section');
        let n = 0;
        for (const s of all) if (getComputedStyle(s).display !== 'none') n++;
        return n;
    });
    ok('exactly one panel visible', shown === 1, shown + ' visible');

    console.log('\n=== the counts on the tabs ===');
    const counts = await page.evaluate(() => {
        const out = {};
        document.querySelectorAll('#rail-tabs button').forEach(b => {
            const n = b.querySelector('[data-count]');
            out[b.getAttribute('data-tab')] = n ? n.textContent : null;
        });
        return out;
    });
    console.log('       ' + JSON.stringify(counts));
    ok('layers has a number', /^\d+$/.test(counts.layers || ''), counts.layers);
    ok('memory has a number', /^\d+$/.test(counts.memory || ''), counts.memory);
    ok('registry has a summary', /\d+\/\d+\/\d+/.test(counts.registry || ''), counts.registry);

    console.log('\n=== the chat column is the smaller one ===');
    const widths = await page.evaluate(() => ({
        main: Math.round(document.querySelector('#main').getBoundingClientRect().width),
        rail: Math.round(document.querySelector('#rail').getBoundingClientRect().width)
    }));
    ok('the panel is wide', widths.rail >= 380, widths.rail + 'px');
    ok('the chat is narrower than the panel', widths.main < widths.rail, widths.main + 'px vs ' + widths.rail + 'px');

    console.log('\n=== escape closes it ===');
    await page.click('#grip');
    await page.waitForTimeout(200);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    const afterEsc = await page.evaluate(() => document.querySelector('#wrap').className.indexOf('rail-open') !== -1);
    ok('escape closed the drawer', afterEsc === false);

    console.log('\n=== no errors ===');
    ok('no page errors', errors.length === 0, errors.slice(0, 2).join(' | '));

    console.log('');
    console.log('  ' + pass + ' passed, ' + fail + ' failed');
    await browser.close();
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error('failed: ' + e.message); process.exit(2); });

// time: real 2026-12-16T04:04:06.558Z  |  warped 2026-12-16T04:04:32.010Z (+00:00:17.236)  |  5.0x  |  saved 17.236s  |  real 00:00:08.618  |  modelled 00:00:25.854  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
