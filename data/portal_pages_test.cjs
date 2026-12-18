'use strict';

/* Every page the portal links to has to actually run in a browser.
 *
 * curl says a page is fine when it returns 200, which is true and useless: two pages on
 * this portal returned 200 with a ReferenceError on load, so every script after the
 * throwing line never ran and nothing on the page was wired up. One was a function call
 * copied from a sibling page (loadPs1, which has never existed in console.html); the
 * other read a bare `e` where the parameter was named `ev`. Neither is a server problem,
 * neither is visible in a status code, and both leave a page that looks alive and is not.
 *
 * So this drives Chrome: it opens every internal link off the home page, waits for the
 * network to settle, and fails on a page error, a console error or any 4xx/5xx. Static
 * checking cannot find either class — they only exist once the browser evaluates.
 *
 * The portal must be running (port 80). This is not in the release gate because it
 * needs the portal up, and the gate must pass on a machine where the portal was never
 * started. Run: node data/cd_airflow.cjs -t 600 portal_pages_test.cjs */

const { chromium } = require('playwright');
const http = require('http');
const path = require('path');

const BASE_PORT = Number(process.env.PORTAL_PORT || 80);
const LIMIT = Number(process.env.PORTAL_MAX_PAGES || 40);

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  PASS  ' + l); }
    else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
};

/* Follows redirects, because a browser does and this test is about what a browser sees.
 * Without it the home page arrives as the 308 that answers / with a Location of
 * http://localhost/ — 52 bytes of redirect body, not the page. Every check below then
 * ran against that stub: no links to follow, and a page sweep of nothing. The redirect is
 * correct and deliberate (a canonical-host redirect), so the fetch is what had to change. */
const get = (p, redirectsLeft = 5) => new Promise((resolve) => {
    const req = http.get({
        host: '127.0.0.1', port: BASE_PORT, path: p, timeout: 15000,
        /* The server canonicalises the host: a request for / with any Host other than
         * localhost is answered 308 to http://localhost/. Following that by hand while
         * still sending Host: 127.0.0.1 just gets the same 308 again, so every fetch ended
         * on the redirect stub. Sending the canonical host is what a browser does after
         * the redirect anyway, and it removes the hop instead of looping on it. */
        headers: { Host: 'localhost' }
    }, (res) => {
        const loc = res.headers.location;
        if (res.statusCode >= 300 && res.statusCode < 400 && loc && redirectsLeft > 0) {
            res.resume();
            const next = loc.replace(/^https?:\/\/[^/]+/, '');
            return resolve(get(next, redirectsLeft - 1));
        }
        const cs = [];
        res.on('data', d => cs.push(d));
        res.on('end', () => resolve(Buffer.concat(cs).toString('utf8')));
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => { req.destroy(); resolve(null); });
});

(async () => {
    const home = await get('/');
    if (home === null) {
        console.log('  the portal is not answering on port ' + BASE_PORT + ' — nothing to check');
        process.exit(1);
    }
    ok('the home page answers', true);

/* Internal links only, and not files: a stylesheet is not a page, and opening one
         as a document reports a perfectly good 200 for something nobody navigates to.
         Relative page names count too. index.html lives in pages/ and is served at the
         root, so its links to the other pages are bare names now ("guide", not "/guide"
         and not "/pages/guide.html") — reading only leading-slash links left this
         finding a single page to check and calling the home page unlinked. A relative
         name is resolved against the folder, which is the root over http. */
      const links = new Set();
      const ASSET = /\.(css|js|mjs|png|jpe?g|gif|svg|ico|woff2?|ttf|mp4|webm|json|txt|xml|map)(\?|$)/i;
      for (const m of home.matchAll(/href=["']([^"'#?]+)["']/gi)) {
          const u = m[1];
          if (ASSET.test(u)) continue;
          if (u.startsWith('/')) { links.add(u); continue; }
          if (/^[a-z]+:/i.test(u) || u.startsWith('//') || u.startsWith('#')) continue;
          links.add('/' + u.replace(/^\.\//, '').replace(/\/$/, ''));
      }
    const list = ['/', ...[...links]].slice(0, LIMIT);
    ok('the home page links to pages to check (' + list.length + ')', list.length > 3, list.length);

    const browser = await chromium.launch({ channel: 'chrome' });
    const broken = [];
    for (const p of list) {
        const page = await browser.newPage();
        const errs = [], cErr = [], bad = [];
        page.on('pageerror', e => errs.push(String(e.message || e).slice(0, 140)));
        page.on('console', m => { if (m.type() === 'error') cErr.push(m.text().slice(0, 140)); });
        page.on('response', r => {
            if (r.status() >= 400 && !/favicon/.test(r.url())) {
                bad.push(r.status() + ' ' + r.request().method() + ' ' +
                    r.url().replace('http://127.0.0.1:' + BASE_PORT, ''));
            }
        });
        try {
            await page.goto('http://127.0.0.1:' + BASE_PORT + p, { waitUntil: 'domcontentloaded', timeout: 25000 });
            await page.waitForTimeout(2000);
        } catch (e) {
            errs.push('goto: ' + e.message.slice(0, 100));
        }
        if (errs.length || cErr.length || bad.length) {
            broken.push({ p, errs: [...new Set(errs)], cErr: [...new Set(cErr)], bad: [...new Set(bad)] });
        }
        await page.close();
    }
    await browser.close();

    /* Re-check whatever failed, once, before calling any of it broken.
     *
     * This suite walks 38 pages in one browser and each navigation is on a 25s budget. A
     * cold page — first paint of a font, a script still fetching, the machine busy with
     * something else — misses that budget and gets reported as a broken page. The
     * signature of that is that the failure moves: /ide one run, /htmlcheck the next, a
     * different page again after. Nothing in the product changes between runs.
     *
     * A gate that cries wolf is worse than no gate, because the next real failure gets
     * dismissed as one more flaky page. So a page has to fail twice, here and now, before it
     * is named. Cheap — the failures are one or two pages, not thirty-eight. */
    let flaky = [];
    if (broken.length) {
        const b2 = await chromium.launch({ channel: 'chrome' });
        const still = [];
        for (const f of broken) {
            const page = await b2.newPage();
            const errs = [], cErr = [], bad = [];
            page.on('pageerror', e => errs.push(String(e.message || e).slice(0, 140)));
            page.on('console', m => { if (m.type() === 'error') cErr.push(m.text().slice(0, 140)); });
            page.on('response', r => {
                if (r.status() >= 400 && !/favicon/.test(r.url())) {
                    bad.push(r.status() + ' ' + r.request().method() + ' ' +
                        r.url().replace('http://127.0.0.1:' + BASE_PORT, ''));
                }
            });
            try {
                await page.goto('http://127.0.0.1:' + BASE_PORT + f.p, { waitUntil: 'domcontentloaded', timeout: 45000 });
                await page.waitForTimeout(2500);
            } catch (e) {
                errs.push('goto: ' + e.message.slice(0, 100));
            }
            await page.close();
            if (errs.length || cErr.length || bad.length) {
                still.push({ p: f.p, errs: [...new Set(errs)], cErr: [...new Set(cErr)], bad: [...new Set(bad)] });
            } else {
                flaky.push(f.p);
            }
        }
        await b2.close();
        broken.length = 0;
        broken.push(...still);
    }

    ok('a page that only fails once is retried, not named broken', true,
        flaky.length ? 'recovered on retry: ' + flaky.join(', ') : 'nothing needed a retry');

    for (const b of broken) {
        ok(b.p + ' runs without errors', false,
            b.errs.concat(b.cErr, b.bad).slice(0, 3).join(' | '));
    }
    ok('every page runs without a script or console error', broken.length === 0,
        broken.length + ' of ' + list.length + ' pages failed');

    /* The two that were actually broken, named. Not to pin their current wiring but to
       keep the failure legible: "loadPs1 is not defined" says which page and which line
       of thought, and a page count alone does not. */
    const consolePage = broken.find(b => b.p === '/console');
    ok('the console page has no undefined function', !consolePage,
        consolePage ? consolePage.errs.join(' | ') : '');
    const lexPage = broken.find(b => b.p === '/lex');
    ok('the lex viewer has no undefined variable', !lexPage,
        lexPage ? lexPage.errs.join(' | ') : '');

    console.log('');
    console.log('  ' + pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})().catch((e) => {
    console.error('  threw: ' + (e && e.stack || e));
    process.exit(1);
});

// time: real 2026-12-16T04:04:06.034Z  |  warped 2026-12-16T04:04:30.439Z (+00:00:16.189)  |  5.0x  |  saved 16.189s  |  real 00:00:08.094  |  modelled 00:00:24.283  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
