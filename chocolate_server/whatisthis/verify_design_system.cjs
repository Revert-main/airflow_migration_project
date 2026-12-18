'use strict';
/* Design-system verification, headless -- the shared desktop made manual
 * clicking unreliable, and this pattern (playwright + installed Chrome) is
 * already the box's standard (probe_page_flow.cjs, verify_music_player.cjs).
 *
 * What it proves, in order:
 *   1. the gallery renders on the live :8788 origin through PORTAL_ASSETS
 *      (it was 404 for every asset before 2026-12-16),
 *   2. every interaction works: popup menu, help popover, modal, drawer,
 *      Escape/backdrop close, filter, view toggle,
 *   3. /assistant serves the skin (document.styleSheets) and the new
 *      "Component coverage" card from assistant_shell_boot.html.
 *
 * Run:  node verify_design_system.cjs
 * Exit: 0 = all assertions pass, 1 = something failed (named in the output). */
/* The box has playwright-core@1.65.1 in the project root node_modules but no
 * full `playwright` package (the older scripts that require('playwright') do
 * not resolve from here -- measured MODULE_NOT_FOUND). playwright-core drives
 * the installed Chrome the same way through channel:'chrome'. */
let pw;
try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }
const { chromium } = pw;

const SHOTS = 'C:\\screensys\\storage';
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

    /* ---------------- 1 + 2: the gallery ---------------- */
    const GALLERY = 'http://127.0.0.1:8788/pages/design-system/components.html';
    const r = await page.goto(GALLERY, { waitUntil: 'load', timeout: 20000 });
    ok('gallery answers 200', r && r.status() === 200, 'status=' + (r && r.status()));

    const css = await page.evaluate(() =>
        [...document.styleSheets].map((s) => s.href || 'inline').filter((h) => h !== 'inline'));
    ok('tokens.css linked', css.some((h) => h.endsWith('/design-system/tokens.css')), css.join(', '));

    ok('top bar renders', await page.locator('.topbar h1').textContent() === 'Design System');
    ok('token chip renders', (await page.locator('.topbar .chip').first().textContent()).includes('tokens:'));

    /* popup menu */
    await page.click('#optBtn');
    ok('popup menu opens', await page.locator('#optMenu').isVisible());
    ok('menu aria-expanded=true', await page.getAttribute('#optBtn', 'aria-expanded') === 'true');
    await page.keyboard.press('Escape');
    ok('Escape closes the menu', !(await page.locator('#optMenu').isVisible()));

    /* help popover */
    await page.click('#helpBtn');
    ok('help popover opens', await page.locator('#helpPop').isVisible());
    await page.click('#helpBtn');
    ok('help popover toggles closed', !(await page.locator('#helpPop').isVisible()));

    /* modal window */
    await page.click('#modalBtn');
    ok('modal window opens', await page.locator('#modal').isVisible());
    const z = await page.evaluate(() => getComputedStyle(document.getElementById('modal')).zIndex);
    ok('modal sits on the z1020 token', z === '1020', 'z=' + z);
    await page.keyboard.press('Escape');
    ok('Escape closes the modal', !(await page.locator('#modal').isVisible()));

    /* slide panel (drawer) */
    await page.click('#drawerBtn');
    ok('slide panel opens', await page.locator('#drawer').isVisible());
    const dz = await page.evaluate(() => getComputedStyle(document.getElementById('drawer')).zIndex);
    ok('drawer sits on the z1000 token', dz === '1000', 'z=' + dz);
    await page.click('#backdrop', { position: { x: 40, y: 400 }, force: true });
    /* Not isVisible(): the drawer closes with transform only (translateX(103%)),
     * so Playwright still sees a bounding box. The .on class is the real state,
     * and the scroll-unlock assertion below independently proves closeTop ran. */
    ok('backdrop click closes the drawer',
        !(await page.getAttribute('#drawer', 'class') || '').includes('on'));
    ok('body scroll unlocked after close',
        await page.evaluate(() => document.body.style.overflow) === '');

    /* bottom sheet */
    await page.click('#sheetBtn');
    ok('bottom sheet opens', await page.locator('#sheet').isVisible());
    await page.keyboard.press('Escape');

    /* toast */
    await page.click('#toastBtn');
    ok('toast appears', await page.locator('.toast').first().isVisible());

    /* filter + view */
    await page.fill('#flt', 'sys');
    ok('filter narrows the object list', (await page.textContent('#fltCount')).trim() === '2 objects',
        (await page.textContent('#fltCount')).trim());
    await page.click('#vGrid');
    ok('grid view toggles on', (await page.getAttribute('#objs', 'class')).includes('grid'));
    await page.fill('#flt', '');
    ok('clearing the filter restores all', (await page.textContent('#fltCount')).trim() === '4 objects',
        (await page.textContent('#fltCount')).trim());

    await page.screenshot({ path: SHOTS + '\\design-system-gallery.png', fullPage: true });
    ok('gallery screenshot saved', true);

    /* ---------------- 3: /assistant ---------------- */
    const A = await page.goto('http://127.0.0.1:8788/assistant', { waitUntil: 'domcontentloaded', timeout: 30000 });
    ok('/assistant answers 200', A && A.status() === 200, 'status=' + (A && A.status()));

    /* the shell boot appends the design section once its boot loop finds <main> */
    await page.waitForSelector('#design', { timeout: 25000 }).catch(() => null);
    ok('design section present (#design)', await page.locator('#design').count() === 1);

    const card = await page.locator('#design').innerText().catch(() => '');
    ok('component coverage card rendered', card.includes('Component coverage (full set)'));
    ok('card links the portable kit', card.includes('/pages/design-system/components.html'));
    ok('card documents popup menu + slide panels',
        card.includes('#optMenu') && card.includes('#wtDrawer'));

    /* the skin must actually load -- this was the measured 404 before the fix */
    const sheets = await page.evaluate(() =>
        [...document.styleSheets].map((s) => s.href || '').filter(Boolean));
    ok('assistant-skin.css loaded on :8788', sheets.some((h) => h.endsWith('/pages/assistant-skin.css')),
        sheets.filter((h) => h.includes('assistant')).join(', ') || 'none');
    ok('skin sheet parses (no CSS error)', await page.evaluate(() => {
        try { return [...document.styleSheets].some((s) => s.href && s.href.endsWith('assistant-skin.css') && s.cssRules.length > 0); }
        catch (e) { return false; }
    }));

    ok('standard page bar on a panel', await page.locator('.wt-pagebar, .wt-panel-head').first().count() > 0);
    ok('sidebar toggle wired', await page.locator('[data-wt-sb-toggle]').first().count() > 0);

    /* The welcome popup owns a fresh headless load, so dismiss it and open the
     * design panel itself -- otherwise the record screenshot shows the dialog
     * and not the panel that was just asserted. */
    await page.evaluate(() => {
        const w = document.getElementById('welcome');
        if (w) w.classList.remove('on');
        try { window.show('design'); } catch (e) { /* panel still booting */ }
    });
    await page.waitForTimeout(600);
    await page.screenshot({ path: SHOTS + '\\assistant-design-panel.png', fullPage: false });
    ok('assistant screenshot saved', true);

    ok('no page errors in gallery/assistant', pageErrors.length === 0, pageErrors.join(' | ') || 'clean');

    await browser.close();

    console.log(fails.length ? '\nFAILED (' + fails.length + '): ' + fails.join(' ; ') : '\nALL PASS');
    process.exit(fails.length ? 1 : 0);
})().catch((e) => {
    console.error('RUNNER ERROR: ' + (e && e.stack ? e.stack : e));
    process.exit(2);
});

// time: real 2026-12-16T04:04:04.432Z  |  warped 2026-12-16T04:04:25.632Z (+00:00:12.984)  |  5.0x  |  saved 12.984s  |  real 00:00:06.492  |  modelled 00:00:19.476  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
