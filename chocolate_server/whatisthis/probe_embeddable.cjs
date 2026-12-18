'use strict';
/* Can an embeddability check be done without a key?
 *
 * oEmbed proves a video exists and is public. It does NOT prove the owner allows
 * embedding, and the difference shows up as an iframe that renders "Video unavailable"
 * — which is the exact symptom this whole fix was for. So: probe the nocookie embed
 * page and read playabilityStatus out of the JSON it ships.
 *
 * Run: node probe_embeddable.cjs <videoId> [...]
 */
const https = require('https');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36';

function get(url) {
    return new Promise((resolve) => {
        const req = https.get(url, { headers: { 'user-agent': UA, 'accept-language': 'en,th;q=0.5' } }, (res) => {
            let b = '';
            res.on('data', d => { b += d; if (b.length > 400000) req.destroy(); });
            res.on('end', () => resolve({ status: res.statusCode, body: b }));
        });
        req.on('error', e => resolve({ status: 0, error: e.message }));
        req.setTimeout(15000, () => { req.destroy(); resolve({ status: 0, error: 'timeout' }); });
    });
}

async function embeddable(id) {
    const r = await get('https://www.youtube-nocookie.com/embed/' + id);
    if (r.status !== 200) return { id, ok: false, why: 'http ' + r.status };
    /* The embed page ships the player's initial state as JSON. */
    const status = /"playabilityStatus":\{"status":"([A-Z_]+)"/.exec(r.body);
    if (status) return { id, ok: status[1] === 'OK', why: status[1] };
    const loose = /"status":"([A-Z_]+)"/.exec(r.body);
    if (loose) return { id, ok: loose[1] === 'OK', why: loose[1] };
    return { id, ok: null, why: 'no playabilityStatus in the page' };
}

(async () => {
    const ids = process.argv.slice(2);
    if (!ids.length) {
        console.log('usage: node probe_embeddable.cjs <videoId> [...]');
        return;
    }
    for (const id of ids) {
        const r = await embeddable(id);
        console.log(`${r.ok === true ? 'ok  ' : r.ok === null ? '??  ' : 'NO  '}${id}  ${r.why}`);
    }
})();

// time: real 2026-12-16T04:04:03.889Z  |  warped 2026-12-16T04:04:24.004Z (+00:00:11.899)  |  5.0x  |  saved 11.899s  |  real 00:00:05.949  |  modelled 00:00:17.849  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
