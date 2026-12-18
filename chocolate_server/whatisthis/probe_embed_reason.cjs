'use strict';
/* Why does an embed show "Video unavailable"?
 *
 * oEmbed only proves a video exists and is public. It says nothing about whether the
 * owner allows embedding, which is the thing that actually decides whether the iframe on
 * /assistant renders a player or an error box. There is no keyless way to read that from
 * the embed page — YouTube fetches the player's state client-side — so this asks the
 * player API directly, using the same public innertube key that ships inside every
 * YouTube page, and reports the real reason per video.
 *
 * Run: node probe_embed_reason.cjs <videoId> [...]
 */
const https = require('https');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36';

/* The public web client key. Not a secret and not an account: it is the constant every
   youtube.com page carries, which is why the portal's scrape works without any key. */
const INNERTUBE_KEY = 'AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8';
const CLIENT = { clientName: 'WEB', clientVersion: '2.20240304.00.00', hl: 'en' };

function post(url, body) {
    return new Promise((resolve) => {
        const data = JSON.stringify(body);
        const req = https.request(url, {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                'content-length': Buffer.byteLength(data),
                'user-agent': UA,
                'origin': 'https://www.youtube.com',
                'accept-language': 'en,th;q=0.5'
            }
        }, (res) => {
            let b = '';
            res.on('data', d => { b += d; });
            res.on('end', () => {
                try { resolve(JSON.parse(b)); } catch (e) { resolve({ error: 'bad json: ' + e.message, raw: b.slice(0, 200) }); }
            });
        });
        req.on('error', e => resolve({ error: e.message }));
        req.setTimeout(15000, () => { req.destroy(); resolve({ error: 'timeout' }); });
        req.write(data);
        req.end();
    });
}

async function reasonFor(id) {
    const url = `https://www.youtube.com/youtubei/v1/player?key=${INNERTUBE_KEY}`;
    const r = await post(url, { videoId: id, context: { client: CLIENT }, contentCheckOk: true, racyCheckOk: true });
    if (r.error) return { id, verdict: 'NETWORK', detail: r.error };
    const ps = r.playabilityStatus || {};
    const st = ps.status || '?';
    const det = r.videoDetails || {};
    /* playabilityStatus.reason is where YouTube says why. embeddable is its own flag and
       is the one this page actually needs: status OK with embeddable false is a video
       that plays on youtube.com and refuses to play anywhere else. */
    return {
        id,
        verdict: st,
        embeddable: r.videoDetails ? (r.microformat && r.microformat.playerMicroformatRenderer
            ? r.microformat.playerMicroformatRenderer
            : null) : null,
        playableInFrame: (typeof r.playabilityStatus !== 'undefined') ? (r.playabilityStatus.playableInEmbed !== false) : null,
        reason: (ps.reason && ps.reason.simpleText) || (ps.errorScreen && ps.errorScreen.playerErrorMessageRenderer && ps.errorScreen.playerErrorMessageRenderer.reason && ps.errorScreen.playerErrorMessageRenderer.reason.simpleText) || '',
        title: det.title || '',
        author: det.author || ''
    };
}

(async () => {
    const ids = process.argv.slice(2);
    if (!ids.length) { console.log('usage: node probe_embed_reason.cjs <videoId> [...]'); return; }
    for (const id of ids) {
        const r = await reasonFor(id);
        const sub = r.error || r.reason || (r.playableInFrame === false ? 'embedding disabled' : '');
        console.log(`${String(r.verdict).padEnd(12)} embed=${String(r.playableInFrame).padEnd(5)} ${id}  ${(r.title || '').slice(0, 42).padEnd(44)} ${sub}`);
    }
})();

// time: real 2026-12-16T04:04:03.892Z  |  warped 2026-12-16T04:04:24.012Z (+00:00:11.904)  |  5.0x  |  saved 11.904s  |  real 00:00:05.952  |  modelled 00:00:17.856  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
