'use strict';
/* What font is the Thai text on the home page ACTUALLY rendered in?
 *
 * The stylesheet declares three families and the page shows ~1700 Thai characters. A
 * family without Thai glyphs silently falls through to the next one in the stack, so the
 * declared design and the rendered one can be entirely different and the stylesheet will
 * not say so. Measuring is the only way to know which is which.
 *
 * Measured per element by comparing rendered widths against the same text in each
 * candidate family: if two different fonts render identical widths for Thai, the browser
 * fell back and the element is not in the font it asked for.
 *
 * Run: node probe_home_fonts.cjs [url]
 */
const { chromium } = require('playwright');

const URL = process.argv[2] || 'http://127.0.0.1/';

(async () => {
    const browser = await chromium.launch({ channel: 'chrome' });
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    page.setDefaultNavigationTimeout(120000);
    await page.goto(URL, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(2500);

    const report = await page.evaluate(() => {
        /* The declared stacks, read from the page rather than hardcoded here. */
        const root = getComputedStyle(document.documentElement);
        const stacks = {
            ui: root.getPropertyValue('--font-ui').trim(),
            display: root.getPropertyValue('--font-display').trim(),
            mono: root.getPropertyValue('--font-mono').trim()
        };

        function measure(family, text) {
            const c = document.createElement('canvas').getContext('2d');
            c.font = '16px ' + family;
            return c.measureText(text).width;
        }

        /* Thai and Latin probes. A family that cannot tell them apart has no glyphs for
         * one of them, which is the whole question. */
        const THAI = 'กขคงจฉ';
        const LATIN = 'abcdefg';
        const probes = {};
        for (const [k, stack] of Object.entries(stacks)) {
            const first = stack.split(',')[0].replace(/^['"]|['"]$/g, '').trim();
            const fallback = stack.split(',').slice(1).join(',').replace(/^['"]|['"]$/g, '').trim();
            probes[k] = {
                first,
                thaiWidth: measure(stack, THAI),
                latinWidth: measure(stack, LATIN),
                thaiWidthFallbackOnly: measure(fallback, THAI)
            };
        }

        /* Which elements carry Thai, and what did they ask for. */
        const THAI_RE = /[\u0E00-\u0E7F]/;
        const thaiEls = [];
        const allEls = document.querySelectorAll('body *');
        for (const el of allEls) {
            if (thaiEls.length >= 400) break;
            const txt = (el.childNodes.length && Array.from(el.childNodes)
                .filter(n => n.nodeType === 3).map(n => n.textContent).join('')) || '';
            if (!THAI_RE.test(txt)) continue;
            const cs = getComputedStyle(el);
            const fam = cs.fontFamily.split(',')[0].replace(/^['"]|['"]$/g, '').trim();
            thaiEls.push({
                tag: el.tagName.toLowerCase(),
                cls: (el.className && el.className.baseVal !== undefined ? el.className.baseVal : String(el.className || '')).slice(0, 28),
                asksFor: fam,
                letterSpacing: cs.letterSpacing,
                textTransform: cs.textTransform,
                text: txt.replace(/\s+/g, ' ').trim().slice(0, 26)
            });
        }

        /* Does the browser actually have Thai glyphs in each declared family? */
        const hasThai = {};
        for (const [k, stack] of Object.entries(stacks)) {
            const first = stack.split(',')[0].replace(/^['"]|['"]$/g, '').trim();
            hasThai[k] = document.fonts.check('16px "' + first + '"', THAI);
        }

        return { stacks, probes, hasThai, thaiEls, total: thaiEls.length };
    });

    console.log('=== declared stacks ===');
    for (const [k, v] of Object.entries(report.stacks)) console.log(`  --font-${k.padEnd(8)} ${v}`);

    console.log('');
    console.log('=== does each declared family have Thai glyphs? ===');
    for (const [k, v] of Object.entries(report.probes)) {
        const same = Math.abs(v.thaiWidth - v.thaiWidthFallbackOnly) < 0.01;
        console.log(`  ${k.padEnd(9)} first="${v.first}"`);
        console.log(`             browser says it has Thai: ${report.hasThai[k]}`);
        console.log(`             Thai width with the whole stack: ${v.thaiWidth.toFixed(2)}`);
        console.log(`             Thai width with the fallback only: ${v.thaiWidthFallbackOnly.toFixed(2)}`);
        console.log(`             -> ${same ? 'NO THAI GLYPHS: falls through' : 'renders Thai itself'}`);
    }

    console.log('');
    console.log(`=== elements carrying Thai (${report.total}) ===`);
    /* The letterspacing one is the visible damage: Thai vowel and tone marks are placed
     * relative to the preceding consonant, and letter-spacing inserts space between them,
     * which pulls the marks off their base. */
    const spaced = report.thaiEls.filter(e => parseFloat(e.letterSpacing) > 0.4);
    const upper = report.thaiEls.filter(e => e.textTransform !== 'none');
    console.log(`  with letter-spacing > 0.4px : ${spaced.length}  <- breaks Thai mark placement`);
    console.log(`  with text-transform set    : ${upper.length}`);
    console.log('');
    for (const e of spaced.slice(0, 8)) {
        console.log(`   .${e.cls || e.tag}  spacing=${e.letterSpacing}  transform=${e.textTransform}  "${e.text}"`);
    }
    if (spaced.length) {
        console.log('');
        console.log('  families actually asked for by those:');
        console.log('   ' + [...new Set(spaced.map(e => e.asksFor))].join(', '));
    }

    await browser.close();
})();
