'use strict';
/* What does a real browser actually show for these embeds?
 *
 * The server-side probes could not answer this: oEmbed says nothing about embedding, the
 * embed page ships no player state, and the innertube player API rejects a request with
 * no visitor token by claiming "Video unavailable" — which is the same string the user
 * sees, so probing from the command line can prove nothing either way. The only honest
 * source is a browser that loads the real page.
 *
 * Run: node probe_embed_browser.cjs <videoId> [...]
 */
const { chromium } = require('playwright');

const PAGE = 'http://127.0.0.1:8788/assistant';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

async function main() {
    const ids = process.argv.slice(2);
    if (!ids.length) { console.log('usage: node probe_embed_browser.cjs <videoId> [...]'); return; }

    const browser = await chromium.launch({
        channel: 'chrome',
        args: ['--autoplay-policy=no-user-gesture-required']
    });
    const ctx = await browser.newContext({ userAgent: UA });
    const page = await ctx.newPage();

    /* What the iframe reports about itself, and what the player said, are the two things
     * that distinguish "this owner forbids embedding" from "this video is gone". */
    const seen = [];
    page.on('console', m => { if (m.type() === 'error') seen.push('console: ' + m.text().slice(0, 90)); });
    page.on('requestfailed', r => {
        if (/youtube|ytimg|google/.test(r.url())) seen.push('failed: ' + r.url().slice(0, 70));
    });

    await page.goto(PAGE, { waitUntil: 'domcontentloaded' });

    for (const id of ids) {
        seen.length = 0;
        const verdict = await page.evaluate(async (vid) => {
            const f = document.createElement('iframe');
            f.src = 'https://www.youtube-nocookie.com/embed/' + vid + '?autoplay=0&rel=0';
            f.width = 480; f.height = 270;
            document.body.appendChild(f);
            await new Promise(r => setTimeout(r, 4500));
            let inner = 'unreachable';
            try {
                const d = f.contentDocument;
                if (d) inner = (d.body && d.body.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 120) || '(empty body)';
            } catch (e) { inner = 'cross-origin (expected): ' + e.message.slice(0, 40); }
            /* The player sets a global once it has booted, even when it will not play. */
            let booted = 'no';
            try {
                const w = f.contentWindow;
                if (w && (w.yt || w.YT || w.onYouTubeIframeAPIReady)) booted = 'yes';
            } catch (e) { booted = 'cross-origin'; }
            f.remove();
            return { inner, booted };
        }, id);
        console.log(`${id}  booted=${verdict.booted}`);
        console.log(`    ${verdict.inner}`);
        if (seen.length) seen.forEach(s => console.log('    ' + s));
    }

    await browser.close();
}

main().catch(e => { console.error('FAILED: ' + e.message); process.exit(1); });

// time: real 2026-12-16T04:04:03.891Z  |  warped 2026-12-16T04:04:24.009Z (+00:00:11.902)  |  5.0x  |  saved 11.902s  |  real 00:00:05.951  |  modelled 00:00:17.854  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
