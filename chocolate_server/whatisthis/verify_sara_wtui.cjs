'use strict';
/* /sara standard-layers verification, headless (same pattern as
 * verify_design_system.cjs: playwright-core + installed Chrome).
 *
 * What it proves on the live portal:
 *   1. /sara loads pages/wt-ui.js and exposes window.wtUI,
 *   2. the Settings button opens the SHARED drawer (not a private fixed box):
 *      backdrop on, body scroll locked, Escape closes the top layer only,
 *      scroll unlocked, focus back on the opener,
 *   3. the Ctrl+K palette joins the same stack (one backdrop, one Escape),
 *   4. the Atlas tab embeds /hub/showcase/work_atlas,
 *   5. the Tools panel has ONE chat box with ONE Ask button,
 *   6. the main chat action is labelled Ask.
 *
 * Run:  node chocolate_server\whatisthis\verify_sara_wtui.cjs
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
    const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
    const page = await ctx.newPage();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e.message || e).slice(0, 200)));

    const r = await page.goto(BASE + '/sara', { waitUntil: 'load', timeout: 30000 });
    ok('/sara answers 200', r && r.status() === 200, 'status=' + (r && r.status()));

    ok('wtUI kit exposed', await page.evaluate(() =>
        !!(window.wtUI && typeof window.wtUI.openModal === 'function' &&
           typeof window.wtUI.openDrawer === 'function' && typeof window.wtUI.toast === 'function')));

    /* ---- settings drawer (shared layer) ---- */
    await page.waitForSelector('#sswBtn', { timeout: 15000 });
    ok('Settings button in the header row', await page.locator('#sswBtn').count() === 1);
    await page.click('#sswBtn');
    await page.waitForSelector('#wtDrawer.on', { timeout: 10000 });
    ok('settings opens the shared drawer', await page.locator('#wtDrawer.on').count() === 1);
    ok('backdrop is on', await page.evaluate(() =>
        (document.getElementById('wtBackdrop') || {}).className || '') === 'on z-drawer');
    ok('body scroll locked', await page.evaluate(() => document.body.style.overflow) === 'hidden');
    ok('no private fixed settings box', await page.evaluate(() => !document.getElementById('sswLegacy')));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(350);
    ok('Escape closes the drawer', await page.locator('#wtDrawer.on').count() === 0);
    ok('body scroll unlocked', await page.evaluate(() => document.body.style.overflow) === '');
    ok('focus returned to the opener', await page.evaluate(() => document.activeElement && document.activeElement.id) === 'sswBtn');

    /* ---- palette joins the same stack ---- */
    await page.keyboard.press('Control+k');
    await page.waitForTimeout(250);
    ok('Ctrl+K opens the palette', await page.locator('#palette.on').count() === 1);
    ok('palette paints above the shared backdrop', await page.evaluate(() => {
        const p = document.getElementById('palette');
        const q = document.getElementById('paletteQ');
        const r = (q || p).getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return !!(hit && (hit === q || p.contains(hit)));
    }));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    ok('Escape closes the palette', await page.locator('#palette.on').count() === 0);
    ok('backdrop cleared after both closes', await page.evaluate(() =>
        (document.getElementById('wtBackdrop') || {}).className || '') === '');

    /* ---- sara-kit's own modal + toast now join the shared stack on every
       injected page (wt-ui.js is injected before sara-kit) ---- */
    await page.goto(BASE + '/', { waitUntil: 'load', timeout: 60000 });
    await page.waitForTimeout(1500);
    ok('home page carries the wtUI kit', await page.evaluate(() => !!window.wtUI));
    ok('sara-kit modal opens as a standard layer', await page.evaluate(() => {
        const b = document.getElementById('fabTools');
        if (!b) return false;
        b.click();
        const m = document.getElementById('saraModal');
        const bd = document.getElementById('wtBackdrop');
        return !!(m && m.classList.contains('on') && bd && bd.classList.contains('on'));
    }));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    ok('Escape closes the sara-kit modal', await page.evaluate(() =>
        !document.getElementById('saraModal').classList.contains('on')));

    /* ---- back to /sara for the Atlas tab ---- */
    await page.goto(BASE + '/sara', { waitUntil: 'load', timeout: 30000 });

    /* ---- Atlas tab embeds the showcase page ---- */
    ok('Atlas tab exists', await page.locator('#saraRail button[data-tab="atlas"]').count() === 1);
    await page.click('#saraRail button[data-tab="atlas"]');
    await page.waitForTimeout(1500);
    const atlasMsg = (await page.textContent('#atlasMsg').catch(() => '')) || '';
    const atlasText = await page.frameLocator('#atlasFrame').locator('body').innerText({ timeout: 8000 }).catch(() => '');
    ok('Atlas tab loads /hub/showcase/work_atlas', atlasMsg.indexOf('/hub/showcase/work_atlas') !== -1, atlasMsg || 'none');
    const atlasFrame = page.frames().find((f) => f !== page.mainFrame() && f.url() === 'about:srcdoc');
    const atlasTitle = atlasFrame ? await atlasFrame.title().catch(() => '') : '';
    ok('Atlas frame renders the Work Atlas', atlasTitle.indexOf('Work Atlas') !== -1 && atlasText.length > 500,
        atlasTitle || ('text ' + atlasText.length));

    /* ---- Tools: one chat box, one Ask ---- */
    await page.click('#saraRail button[data-tab="tools"]');
    await page.waitForTimeout(250);
    ok('Tools chat box present', await page.locator('#toolsQ').count() === 1);
    ok('Tools has exactly one Ask button', await page.locator('#toolsAsk').count() === 1 &&
        (await page.textContent('#toolsAsk')).trim() === 'Ask');
    ok('no second send in the Tools chat bar', await page.evaluate(() => {
        const q = document.getElementById('toolsQ');
        const bar = q && q.parentElement;
        return !!bar && bar.querySelectorAll('button').length === 1;
    }));

    /* ---- main chat action label ---- */
    await page.click('#saraRail button[data-tab="ask"]');
    ok('main chat action is Ask', (await page.textContent('#send')).trim() === 'Ask');

    ok('no page errors', pageErrors.length === 0, pageErrors.join(' | ') || 'clean');

    /* ---- the same settings surface on /assistant uses the SHELL wtUI ---- */
    const A = await page.goto(BASE.replace(/:80$/, '') + ':8788/assistant', { waitUntil: 'domcontentloaded', timeout: 40000 });
    ok('/assistant answers 200', A && A.status() === 200, 'status=' + (A && A.status()));
    await page.waitForTimeout(3500);
    await page.evaluate(() => {
        const w = document.getElementById('welcome');
        if (w) w.classList.remove('on');
        try { window.show('chat'); } catch (e) {}
    });
    await page.waitForSelector('#sswBtn', { state: 'attached', timeout: 25000 }).catch(() => null);
    ok('assistant has the Settings button', await page.locator('#sswBtn').count() === 1);
    await page.evaluate(() => { const b = document.getElementById('sswBtn'); if (b) b.click(); });
    await page.waitForSelector('#wtDrawer.on', { timeout: 10000 }).catch(() => null);
    ok('assistant settings opens the shell drawer', await page.locator('#wtDrawer.on').count() === 1);
    ok('drawer holds the settings controls', await page.locator('#wtDrawer #sswSave').count() === 1);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    ok('Escape closes it on /assistant too', await page.locator('#wtDrawer.on').count() === 0);

    await browser.close();
    console.log(fails.length ? '\nFAILED (' + fails.length + '): ' + fails.join(' ; ') : '\nALL PASS');
    process.exit(fails.length ? 1 : 0);
})().catch((e) => {
    console.error('RUNNER ERROR: ' + (e && e.stack ? e.stack : e));
    process.exit(2);
});

// time: real 2026-12-26T13:03:20.106Z  |  warped 2026-12-26T13:03:20.601Z (+00:00:00.316)  |  5.0x  |  saved 0.316s  |  real 00:00:00.158  |  modelled 00:00:00.474  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
