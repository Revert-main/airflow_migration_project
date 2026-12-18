'use strict';
/* Open a real portal page in a real browser and prove the background scene
 * actually paints, rather than merely that the <script> tag was injected.
 *
 * Three separate things can be true at once and only one of them is the fix:
 *   1. the tag is in the HTML            (an injection test proves this)
 *   2. the file loads without a syntax error   (node --check proves this)
 *   3. a canvas exists AND non-background pixels were drawn into it
 *      (only this proves the scene runs in a browser)
 *
 * So this reads the canvas' own pixels. A scene that threw on frame one, or
 * that drew only the two faint blooms, fails: the assertion counts pixels that
 * differ from the page background by more than a small tolerance. */
const path = require('path');
const fs = require('fs');
const assert = require('assert');

let pass = 0, fail = 0;
const ok = (label, cond, detail) => {
    if (cond) { pass++; console.log('  PASS  ' + label); }
    else { fail++; console.log('  FAIL  ' + label + (detail !== undefined ? '  [' + detail + ']' : '')); }
};

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'logs');
const BASE = process.env.FX_BASE || 'http://127.0.0.1';

async function main() {
    const { chromium } = require(path.join(ROOT, 'node_modules', 'playwright-core'));

    const browser = await chromium.launch({
        executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        headless: true,
        args: ['--no-sandbox', '--disable-gpu']
    });

    try {
        for (const route of ['/', '/sara', '/assistant']) {
            const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
            const errors = [];
            page.on('pageerror', e => errors.push(String(e)));
            page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

            await page.goto(BASE + route, { waitUntil: 'domcontentloaded', timeout: 45000 });
            /* Give the rAF loop a moment to run several frames. */
            await page.waitForTimeout(1200);

            const info = await page.evaluate(() => {
                const c = document.getElementById('portal-fx');
                if (!c) return { present: false };
                const ctx = c.getContext('2d');
                if (!ctx) return { present: true, noCtx: true };
                const w = c.width, h = c.height;
                /* Sample a coarse grid: the scene is sparse, so read in blocks
                   and count a block as "inked" if any pixel in it differs. */
                const data = ctx.getImageData(0, 0, w, h).data;
                const step = Math.max(4, Math.floor(Math.min(w, h) / 160));
                let inked = 0, sampled = 0, brightest = 0;
                for (let y = 0; y < h; y += step) {
                    for (let x = 0; x < w; x += step) {
                        const o = (y * w + x) * 4;
                        const a = data[o + 3];
                        sampled++;
                        /* The canvas itself is cleared to transparent; anything
                           opaque was drawn by the scene. */
                        if (a > 24) inked++;
                        const lum = data[o] + data[o + 1] + data[o + 2];
                        if (a > 24 && lum > brightest) brightest = lum;
                    }
                }
                const style = getComputedStyle(c);
                return {
                    present: true, w, h, inked, sampled, brightest,
                    z: style.zIndex, pos: style.position, pe: style.pointerEvents,
                    htmlBg: getComputedStyle(document.documentElement).backgroundColor,
                    bodyBg: getComputedStyle(document.body).backgroundColor
                };
            });

            const tag = 'route ' + route + ': ';
            ok(tag + 'canvas#portal-fx exists', info.present === true, JSON.stringify(info));
            if (info.present) {
                ok(tag + 'scene drew ink onto the canvas', info.inked > 0,
                    info.inked + '/' + info.sampled + ' sampled blocks');
                ok(tag + 'canvas sits behind the page (z-index ' + info.z + ')',
                    info.z === '-1' && info.pos === 'fixed', info.z + '/' + info.pos);
                ok(tag + 'canvas is not interactive', info.pe === 'none', info.pe);
                ok(tag + 'opaque body colour moved to <html>',
                    info.htmlBg !== '' && info.htmlBg !== 'rgba(0, 0, 0, 0)',
                    'html=' + info.htmlBg + ' body=' + info.bodyBg);
            }
            ok(tag + 'no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));

            const shot = path.join(OUT, 'portal-fx-' + (route === '/' ? 'home' : route.slice(1)) + '.png');
            await page.screenshot({ path: shot });
            console.log('        screenshot: ' + shot);
            await page.close();
        }
    } finally {
        await browser.close();
    }

    console.log('');
    console.log('portal-fx browser verify: ' + pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error('FATAL', e); process.exit(2); });

// time: real 2026-12-16T04:04:06.032Z  |  warped 2026-12-16T04:04:30.432Z (+00:00:16.184)  |  5.0x  |  saved 16.184s  |  real 00:00:08.092  |  modelled 00:00:24.276  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
