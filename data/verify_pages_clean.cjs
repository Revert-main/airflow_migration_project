'use strict';

/* Opens every page we touched and fails on anything a user would notice:
   a console error, a 4xx/5xx for our own assets, a hardcoded token, or a link
   that points at a route which is not actually served. */

/* This box has Chrome installed but not the full playwright package.
   playwright-core drives the same Chrome channel without downloading a browser,
   and is installed offline from the local npm cache. Prefer playwright when a
   fuller install exists so this verifier works on either machine. */
let chromium;
try {
    ({ chromium } = require('playwright'));
} catch (e) {
    ({ chromium } = require('playwright-core'));
}

const BASE = process.env.CONTROL_BASE || 'http://127.0.0.1';
const PAGES = process.argv.slice(2).length ? process.argv.slice(2) : ['/hub', '/', '/control'];

(async () => {
    const browser = await chromium.launch({ channel: 'chrome' });
    let failed = 0;

    for (const path of PAGES) {
        const page = await browser.newPage();
        const problems = [];
        page.on('pageerror', e => problems.push('pageerror: ' + e.message));
        page.on('console', m => { if (m.type() === 'error') problems.push('console.error: ' + m.text().slice(0, 200)); });
        page.on('response', r => {
            const u = r.url();
            if (u.indexOf(BASE) !== 0) return;                 // ignore third-party
            if (r.status() >= 400) problems.push('http ' + r.status() + ' ' + u.replace(BASE, ''));
        });

        await page.goto(BASE + path, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await page.waitForTimeout(6000);

        const info = await page.evaluate(() => {
            const links = Array.from(document.querySelectorAll('a[href^="/"]')).map(a => a.getAttribute('href'));
            return {
                title: document.title,
                cards: document.querySelectorAll('a.card, .panel').length,
                links: Array.from(new Set(links)),
                bodyChars: document.body.innerText.trim().length
            };
        });

        const html = await page.content();
        if (/sara-[0-9a-f]{6,}/i.test(html)) problems.push('hardcoded token still in markup');
        if (html.indexOf('id="tokPaste"') !== -1) problems.push('token paste box still present');
        if (info.bodyChars < 80) problems.push('page rendered almost no text (' + info.bodyChars + ' chars)');

        // every internal link must actually resolve
        const badLinks = [];
        for (const l of info.links.slice(0, 60)) {
            if (/^\/(api|token|airflow-ui)\b/i.test(l)) continue;   // not pages
            try {
                const r = await page.request.fetch(BASE + l, { method: 'GET', timeout: 20000 });
                if (r.status() >= 400) badLinks.push(l + ' -> ' + r.status());
            } catch (e) { badLinks.push(l + ' -> ' + e.message); }
        }
        if (badLinks.length) problems.push('dead internal links: ' + badLinks.slice(0, 8).join(', '));

        const uniq = problems.filter((v, i, a) => a.indexOf(v) === i);
        console.log((uniq.length ? '  FAIL  ' : '  ok    ') + path + '  cards=' + info.cards + ' links=' + info.links.length + ' chars=' + info.bodyChars);
        uniq.forEach(p => console.log('          - ' + p));
        if (uniq.length) failed++;
        await page.close();
    }

    await browser.close();
    console.log(failed ? '\n' + failed + ' page(s) with problems' : '\nall ' + PAGES.length + ' pages clean');
    process.exit(failed ? 1 : 0);
})();

// time: real 2026-12-16T04:04:06.553Z  |  warped 2026-12-16T04:04:31.996Z (+00:00:17.227)  |  5.0x  |  saved 17.227s  |  real 00:00:08.613  |  modelled 00:00:25.841  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
