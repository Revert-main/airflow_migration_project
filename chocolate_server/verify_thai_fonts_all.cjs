'use strict';
/* Is the Thai fix actually applied on every page, not just the home page?
 *
 * The home page was measured by hand and came out clean. The other pages were not
 * measured at all, and "the one I looked at is fine" is how a fix ends up applied to a
 * tenth of the pages it was written for.
 *
 * Run: node verify_thai_fonts_all.cjs [url ...]
 */
const { chromium } = require('playwright');

const PAGES = process.argv.slice(2).length ? process.argv.slice(2) : [
    'http://127.0.0.1/',
    'http://127.0.0.1/hub',
    'http://127.0.0.1/control',
    'http://127.0.0.1/whoisthis',
    'http://127.0.0.1/ytmusic',
    'http://127.0.0.1/apidb',
    'http://127.0.0.1/portal',
    'http://127.0.0.1/console',
    'http://127.0.0.1/tools',
    'http://127.0.0.1/memory',
    'http://127.0.0.1/ms',
    'http://127.0.0.1/mode-chat',
    'http://127.0.0.1:8788/assistant'
];

(async () => {
    let pass = 0, fail = 0;
    const browser = await chromium.launch({ channel: 'chrome' });
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    page.setDefaultNavigationTimeout(120000);
    page.setDefaultTimeout(60000);

    console.log('  page                          thai  spaced  marked  script');
    for (const url of PAGES) {
        let r;
        try {
            await page.goto(url, { waitUntil: 'domcontentloaded' });
            await page.evaluate(() => document.fonts.ready);
            await page.waitForTimeout(1200);
            r = await page.evaluate(() => {
                const THAI = /[\u0E00-\u0E7F]/;
                let thai = 0, spaced = 0, marked = 0;
                const worst = [];
                for (const el of document.querySelectorAll('body *')) {
                    let own = '';
                    for (const n of el.childNodes) if (n.nodeType === 3) own += n.nodeValue;
                    if (!THAI.test(own)) continue;
                    thai++;
                    if (el.classList.contains('has-thai')) marked++;
                    /* Measured in em, not px. An absolute 0.4px threshold flags the fix
                     * itself on large text -- 0.02em at a 24px heading computes to 0.48px
                     * -- so a page could come out "still spaced" while being exactly
                     * right. The damage starts above about 0.05em; the fix sits at 0.02em,
                     * so anything past 0.05 is a rule that never reached the element. */
                    const cs = getComputedStyle(el);
                    const em = (parseFloat(cs.letterSpacing) || 0) / (parseFloat(cs.fontSize) || 16);
                    if (em > 0.05) {
                        spaced++;
                        if (worst.length < 3) {
                            worst.push('.' + String(el.className || el.tagName).slice(0, 22) +
                                ' ' + em.toFixed(3) + 'em');
                        }
                    }
                }
                return { thai, spaced, marked, worst, ran: !!document.documentElement.getAttribute('data-thai-fixed') };
            });
        } catch (e) {
            fail++;
            console.log(`  ${url.replace('http://127.0.0.1', '').padEnd(28)} ERROR  ${e.message.slice(0, 40)}`);
            continue;
        }
        const path = url.replace('http://127.0.0.1', '') || '/';
        const bad = r.spaced > 0 || !r.ran;
        if (bad) fail++; else pass++;
        console.log(`  ${path.padEnd(28)} ${String(r.thai).padStart(5)}  ${String(r.spaced).padStart(6)}  ${String(r.marked).padStart(6)}  ${r.ran ? 'ran' : 'DID NOT RUN'}${r.spaced ? '   <-- ' + (r.worst || []).join(', ') : ''}`);
    }

    await browser.close();
    console.log('');
    console.log(`  ${pass} pages clean, ${fail} not`);
    process.exit(fail ? 1 : 0);
})();
