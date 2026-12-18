'use strict';
/* What does the YouTube player itself report, for a real embed on this page?
 *
 * This is the authoritative answer, and it is the only one that can be had: oEmbed does
 * not know about embedding, the embed page ships no player state, and the innertube
 * player API rejects a tokenless request by claiming "Video unavailable" — the same
 * string the user sees, so a command-line probe can never distinguish "the owner forbids
 * embedding" from "the probe is not allowed to ask".
 *
 * So: drive the real IFrame Player API in a real browser and read the player's own error
 * codes. Those are the documented reasons an embed fails.
 *
 *   2    invalid parameter          5    HTML5 error (gone / broken)
 *   100  not found (removed/private) 101  owner does not allow embedding
 *   150  owner does not allow embedding
 *
 * Run: node probe_embed_api.cjs <videoId> [...]
 */
const { chromium } = require('playwright');

const PAGE = 'http://127.0.0.1:8788/assistant';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const MEANING = {
    2: 'invalid parameter',
    5: 'HTML5 player error — video gone or unplayable',
    100: 'not found — removed or private',
    101: 'OWNER DOES NOT ALLOW EMBEDDING',
    150: 'OWNER DOES NOT ALLOW EMBEDDING'
};

async function main() {
    const ids = process.argv.slice(2);
    if (!ids.length) { console.log('usage: node probe_embed_api.cjs <videoId> [...]'); return; }

    const browser = await chromium.launch({ channel: 'chrome' });
    const ctx = await browser.newContext({ userAgent: UA });
    const page = await ctx.newPage();
    await page.goto(PAGE, { waitUntil: 'domcontentloaded' });

    /* The API is loaded from the page, so the origin doing the embedding is the real one
     * the user is on — an origin YouTube may or may not accept. */
    const results = await page.evaluate(async (vids) => {
        await new Promise((resolve, reject) => {
            const prev = window.onYouTubeIframeAPIReady;
            window.onYouTubeIframeAPIReady = () => { if (prev) prev(); resolve(); };
            const s = document.createElement('script');
            s.src = 'https://www.youtube.com/iframe_api';
            s.onerror = () => reject(new Error('iframe_api did not load'));
            document.head.appendChild(s);
            setTimeout(() => reject(new Error('iframe_api timeout')), 20000);
        });

        const out = [];
        for (const vid of vids) {
            const host = document.createElement('div');
            host.id = 'probe-' + vid;
            document.body.appendChild(host);
            const r = await new Promise((resolve) => {
                let done = false;
                const finish = (v) => { if (!done) { done = true; resolve(v); } };
                let player;
                try {
                    player = new YT.Player('probe-' + vid, {
                        width: 480, height: 270,
                        videoId: vid,
                        events: {
                            onReady: (e) => finish({ ok: true, title: e.target.getVideoData().title }),
                            onError: (e) => finish({ ok: false, code: e.data })
                        }
                    });
                } catch (e) { finish({ ok: false, code: -1, thrown: e.message }); }
                setTimeout(() => finish({ ok: false, code: 0, timeout: true }), 15000);
                void player;
            });
            host.remove();
            out.push({ vid, ...r });
        }
        return out;
    }, ids);

    await browser.close();

    let bad = 0;
    for (const r of results) {
        if (r.ok) {
            console.log(`ok     ${r.vid}  ${(r.title || '').slice(0, 50)}`);
        } else {
            bad++;
            const why = r.timeout ? 'timed out — no ready, no error'
                : r.thrown ? 'threw: ' + r.thrown
                    : 'error ' + r.code + ' — ' + (MEANING[r.code] || 'unknown');
            console.log(`FAIL   ${r.vid}  ${why}`);
        }
    }
    console.log(`\n${results.length - bad}/${results.length} playable`);
}

main().catch(e => { console.error('probe failed: ' + e.message); process.exit(1); });

// time: real 2026-12-16T04:04:03.890Z  |  warped 2026-12-16T04:04:24.007Z (+00:00:11.901)  |  5.0x  |  saved 11.901s  |  real 00:00:05.950  |  modelled 00:00:17.851  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
