'use strict';
/* Is one YouTube host throttled while the other is fine?
 * Run: node probe_oembed_hosts.cjs <videoId>
 */
const https = require('https');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36';

function get(url) {
    return new Promise((resolve) => {
        const t0 = Date.now();
        const req = https.get(url, { headers: { 'user-agent': UA, 'accept-language': 'en,th;q=0.5' } }, (res) => {
            let n = 0;
            res.on('data', d => { n += d.length; });
            res.on('end', () => resolve({ host: new URL(url).host, s: res.statusCode, ms: Date.now() - t0, n }));
        });
        req.on('error', e => resolve({ host: new URL(url).host, s: 0, ms: Date.now() - t0, err: e.message }));
        req.setTimeout(20000, () => { req.destroy(); resolve({ host: new URL(url).host, s: 0, ms: Date.now() - t0, err: 'timeout' }); });
    });
}

(async () => {
    const id = process.argv[2] || 'JGwWNGJdvx8';
    for (let round = 1; round <= 3; round++) {
        for (const host of ['www.youtube.com', 'www.youtube-nocookie.com']) {
            const url = `https://${host}/oembed?format=json&url=` +
                encodeURIComponent('https://www.youtube.com/watch?v=' + id);
            const r = await get(url);
            console.log(`  round ${round}  ${r.host.padEnd(26)} ${String(r.s).padEnd(4)} ${String(r.ms).padStart(6)}ms  ${r.err || (r.n + ' bytes')}`);
        }
    }
})();

// time: real 2026-12-16T04:04:03.893Z  |  warped 2026-12-16T04:04:24.016Z (+00:00:11.907)  |  5.0x  |  saved 11.907s  |  real 00:00:05.953  |  modelled 00:00:17.860  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
