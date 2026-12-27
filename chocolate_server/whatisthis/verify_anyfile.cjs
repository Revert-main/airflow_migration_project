'use strict';
/* /anyfile page verification, headless (same pattern as verify_sara_wtui.cjs:
 * playwright-core + installed Chrome).
 *
 * What it proves on the live portal:
 *   1. /anyfile answers 200 and renders with NO page errors,
 *   2. the status banner reports the push plan's real state (blocked on
 *      2026-12-18 - the run fails if the banner never loads),
 *   3. every table is populated from GET /api/anyfile/status:
 *      18 push rows, 54 joined extensions, 27 portal-only, 3 missing,
 *   4. the API itself answers ok=true with the four cache counts.
 *
 * Run:  node chocolate_server\whatisthis\verify_anyfile.cjs
 * Exit: 0 = all assertions pass, 1 = something failed (named in the output). */
let pw;
try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }
const { chromium } = pw;

const BASE = process.env.WT_BASE || 'http://127.0.0.1';
const fails = [];
const ok = (label, cond, extra) => {
    console.log((cond ? '  ok   ' : '  FAIL ') + label + (extra ? '  [' + extra + ']' : ''));
    if (!cond) fails.push(label);
};

(async () => {
    const browser = await chromium.launch({ channel: 'chrome' });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

    const resp = await page.goto(BASE + '/anyfile', { waitUntil: 'load', timeout: 45000 });
    ok('/anyfile answers 200', resp && resp.status() === 200, 'status=' + (resp && resp.status()));

    // let the status fetch settle
    await page.waitForFunction(() => {
        const b = document.getElementById('banner');
        return b && !/loading/.test(b.textContent);
    }, { timeout: 20000 }).catch(() => {});

    const info = await page.evaluate(() => ({
        banner: (document.getElementById('banner') || {}).textContent || '',
        bannerClass: (document.getElementById('banner') || {}).className || '',
        cards: document.querySelectorAll('#cards .card').length,
        pushRows: document.querySelectorAll('#pushTable tbody tr').length,
        extRows: document.querySelectorAll('#extTable tbody tr').length,
        poRows: document.querySelectorAll('#poTable tbody tr').length,
        missRows: document.querySelectorAll('#missTable tbody tr').length
    }));

    ok('banner reports push state', /PUSH BLOCKED|PUSH STATE/.test(info.banner), info.banner.slice(0, 70));
    ok('six status cards rendered', info.cards === 6, 'cards=' + info.cards);
    ok('push plan has 18 rows', info.pushRows === 18, 'rows=' + info.pushRows);
    ok('extension join has 54 rows', info.extRows === 54, 'rows=' + info.extRows);
    ok('portal-only has 27 rows', info.poRows === 27, 'rows=' + info.poRows);
    ok('missing has 3 rows', info.missRows === 3, 'rows=' + info.missRows);
    ok('no page errors', errors.length === 0, errors.slice(0, 2).join(' | '));

    const api = await page.evaluate(async () => {
        const r = await fetch('/api/anyfile/status', { credentials: 'same-origin' });
        return await r.json();
    });
    ok('api ok=true', api.ok === true);
    ok('api counts 363/111/54/1',
        api.counts && api.counts.mime_types === 363 && api.counts.syntaxes === 111 &&
        api.counts.extensions === 54 && api.counts.settings === 1,
        api.counts && JSON.stringify(api.counts));
    ok('api push state known', api.push && ['blocked', 'ready', 'done'].indexOf(api.push.state) >= 0,
        api.push && api.push.state);

    await browser.close();
    console.log(fails.length ? 'FAILURES: ' + fails.length : 'ALL PASS');
    process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error('RUNNER ERROR: ' + e.message); process.exit(2); });

// time: real 2026-12-26T13:03:20.103Z  |  warped 2026-12-26T13:03:20.593Z (+00:00:00.311)  |  5.0x  |  saved 0.311s  |  real 00:00:00.155  |  modelled 00:00:00.466  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
