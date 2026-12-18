'use strict';

/* Every page declares a background, and every page works when opened from disk.
 *
 * Two failures that look the same on screen and have nothing to do with each other:
 *
 *   1. A page that sets no background of its own inherits whatever the OS paints, and
 *      inherits the foreground with it. Opened from a file on a machine in dark mode,
 *      light-theme pages became black text on a dark window — unreadable, and reported
 *      as "the display mode is set wrong". Twenty pages were like this, every one of
 *      them a guide.
 *   2. A page whose stylesheets are absolute (/pages/x.css) loads nothing at all over
 *      file://, so the same pages are unstyled even where the colours do exist. The
 *      stylesheet can only be fetched from the server, and the fix is a path that works
 *      in both places rather than a second copy of the page.
 *
 * So this drives Chrome twice per page: once over http, once over file, and checks what
 * was actually painted both times. A static check cannot see either failure — a page
 * that loads over http with a background still has none over file, and the CSS being
 * correct on disk says nothing about the browser fetching it.
 *
 * Run: node data/cd_airflow.cjs -t 600 page_background_test.cjs */

const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const PAGES = path.join(__dirname, '..', 'pages');
const PORT = Number(process.env.PORTAL_PORT || 80);

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  PASS  ' + l); }
    else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
};

/* Transparent, and "inherited from the OS" — the value a body with no background of
 * its own reports. Anything else means the page decided. */
const TRANSPARENT = /rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)/;

const files = fs.readdirSync(PAGES).filter(f => /\.html?$/i.test(f)).sort();

const probe = async (page, url) => {
    const errs = [];
    const onErr = e => errs.push(String(e.message || e).slice(0, 100));
    page.on('pageerror', onErr);
    try {
        await page.goto(url, { waitUntil: 'load', timeout: 25000 });
        await page.waitForTimeout(1200);
    } catch (e) {
        errs.push('goto: ' + e.message.slice(0, 70));
    }
    page.off('pageerror', onErr);
    const info = await page.evaluate(() => {
        const b = getComputedStyle(document.body);
        const h = getComputedStyle(document.documentElement);
        return {
            bgColor: b.backgroundColor,
            bgImage: b.backgroundImage,
            htmlBg: h.backgroundColor,
            htmlImage: h.backgroundImage,
            bodyColor: b.color,
            n: document.body.innerText.length
        };
    }).catch(() => ({ bgColor: '?', bgImage: '?', htmlBg: '?', htmlImage: '?', bodyColor: '?', n: 0 }));
    return { info, errs };
};

/* "Painted" means a colour OR an image, and those two need different tests.
 *
 * A colour is absent when it is transparent, and TRANSPARENT recognises that. An image is
 * absent only when it is literally "none" — the same regex must not be applied to it,
 * because a gradient legitimately contains transparent stops. whoisthis.html paints the
 * body with four radial gradients over a linear one, every one of them fading through
 * rgba(0,0,0,0), so the colour test declared a fully covered page unpainted and sent
 * someone to fix a page that was never broken.
 *
 * The OS background only shows through when the colour is transparent AND no image and no
 * html background covers it. */
const noColor = (v) => !v || v === 'transparent' || TRANSPARENT.test(v);
const noImage = (v) => !v || v === 'none';
const painted = (info) => !noColor(info.bgColor) || !noImage(info.bgImage) ||
    !noColor(info.htmlBg) || !noImage(info.htmlImage);

(async () => {
    const browser = await chromium.launch({ channel: 'chrome' });
    console.log('=== served over http ===');
    const noBg = [], noFg = [];
    for (const f of files) {
        const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
        const { info } = await probe(page, 'http://127.0.0.1:' + PORT + '/' + f);
        await page.close();
        if (!painted(info)) noBg.push(f);
        if (/rgb\(\s*0\s*,\s*0\s*,\s*0\s*\)/.test(info.bodyColor)) noFg.push(f);
    }
    ok('every page paints its own background (' + files.length + ' pages)', noBg.length === 0,
        noBg.slice(0, 8).join(', '));
    ok('and no page leaves the text at the OS default black', noFg.length === 0,
        noFg.slice(0, 8).join(', '));

    console.log('');
    console.log('=== opened straight from disk (file://) ===');
    const broken = [], noCss = [];
    for (const f of files) {
        const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
        const fileUrl = 'file:///' + path.join(PAGES, f).replace(/\\/g, '/');
        const { info } = await probe(page, fileUrl);
        /* did anything load? a page whose only stylesheets are absolute has no styling
           at all here, which is the second failure — and it shows as a mostly empty
           document even though the markup is fine */
        if (!painted(info)) broken.push(f);
        else if (/rgb\(\s*0\s*,\s*0\s*,\s*0\s*\)/.test(info.bodyColor)) noCss.push(f);
        await page.close();
    }
    ok('every page also paints a background from disk', broken.length === 0,
        broken.slice(0, 8).join(', '));
    ok('and no page becomes black-on-dark from disk', noCss.length === 0,
        noCss.slice(0, 8).join(', '));

    await browser.close();
    console.log('');
    console.log('  ' + pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})().catch((e) => {
    console.error('  threw: ' + (e && e.stack || e));
    process.exit(1);
});

// time: real 2026-12-16T04:04:06.020Z  |  warped 2026-12-16T04:04:30.395Z (+00:00:16.159)  |  5.0x  |  saved 16.159s  |  real 00:00:08.080  |  modelled 00:00:24.239  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
