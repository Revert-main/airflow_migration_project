'use strict';
/* Screenshots the pages and reports computed colours, so a "red screen" can be located
 * rather than described. Reads what the browser actually painted: body background, the
 * main surface colour, and whether any element is covered by a full-viewport red. */
const { chromium } = require('playwright');
const path = require('path');

const PAGES = process.argv.slice(2).length ? process.argv.slice(2)
    : ['/', '/guide', '/hub', '/console', '/bot', '/dev', '/opencode', '/chat', '/files'];

(async () => {
    const browser = await chromium.launch({ channel: 'chrome' });
    for (const p of PAGES) {
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        try {
            await page.goto('http://127.0.0.1' + p, { waitUntil: 'load', timeout: 30000 });
            await page.waitForTimeout(2500);
        } catch (e) {
            console.log(p + '  goto failed: ' + e.message.slice(0, 80));
            await page.close();
            continue;
        }
        const info = await page.evaluate(() => {
            const cs = (el) => el ? getComputedStyle(el) : null;
            const b = cs(document.body);
            const h = cs(document.documentElement);
            /* what is actually behind the text: the first opaque full-screen surface */
            let cover = null;
            for (const el of document.querySelectorAll('body *')) {
                const s = getComputedStyle(el);
                const r = el.getBoundingClientRect();
                if (r.width >= innerWidth * 0.9 && r.height >= innerHeight * 0.7 &&
                    s.backgroundColor && s.backgroundColor !== 'rgba(0, 0, 0, 0)' &&
                    s.display !== 'none' && s.visibility !== 'hidden') {
                    cover = (el.tagName + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.split(/\s+/).slice(0, 2).join('.') : '')) + ' -> ' + s.backgroundColor;
                    break;
                }
            }
            return {
                bodyBg: b.backgroundColor,
                bodyColor: b.color,
                htmlBg: h.backgroundColor,
                htmlFilter: h.filter,
                bodyFilter: b.filter,
                cover,
                colorScheme: b.colorScheme,
                forced: window.matchMedia('(forced-colors: active)').matches,
                dark: window.matchMedia('(prefers-color-scheme: dark)').matches,
                metaScheme: (document.querySelector('meta[name="color-scheme"]') || {}).content || null
            };
        });
        const out = path.join('F:\\Users\\User\\AppData\\Local\\Temp\\opencode\\shot-' +
            (p.replace(/[^a-z0-9]/gi, '_') || 'root') + '.png');
        await page.screenshot({ path: out, fullPage: false });
        console.log('\n== ' + p + '  -> ' + out);
        console.log('   bodyBg=' + info.bodyBg + '  bodyColor=' + info.bodyColor);
        console.log('   htmlBg=' + info.htmlBg + '  filter=' + (info.htmlFilter || 'none') + '/' + (info.bodyFilter || 'none'));
        console.log('   cover=' + (info.cover || 'none'));
        console.log('   colorScheme=' + info.colorScheme + '  forcedColors=' + info.forced +
            '  prefersDark=' + info.dark + '  meta=' + (info.metaScheme || 'none'));
        await page.close();
    }
    await browser.close();
})();
