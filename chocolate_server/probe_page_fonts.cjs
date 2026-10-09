'use strict';
/* Which of the home page's web fonts actually carry Thai glyphs?
 *
 * The page loads three Google fonts and shows 1695 Thai characters. A Google Fonts
 * response only includes a `thai` subset for families that have Thai glyphs, so the
 * stylesheet itself answers whether the fallback chain is doing the work.
 *
 * Run: node probe_page_fonts.cjs
 */
const https = require('https');

const CSS_URL = 'https://fonts.googleapis.com/css2' +
    '?family=Chakra+Petch:wght@400;500;600;700' +
    '&family=Orbitron:wght@700;800;900' +
    '&family=Share+Tech+Mono&display=swap';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

https.get(CSS_URL, { headers: { 'user-agent': UA } }, (res) => {
    let body = '';
    res.on('data', d => { body += d; });
    res.on('end', () => {
        const blocks = body.match(/\/\* ([a-z-]+) \*\/\s*@font-face\{([^}]+)\}/g) || [];
        const byFamily = {};
        for (const b of blocks) {
            const subset = /\/\* ([a-z-]+) \*\//.exec(b)[1];
            const family = /font-family:\s*'([^']+)'/.exec(b);
            if (!family) continue;
            (byFamily[family[1]] = byFamily[family[1]] || new Set()).add(subset);
        }
        for (const [fam, subs] of Object.entries(byFamily)) {
            const has = subs.has('thai');
            console.log(`  ${fam.padEnd(16)} hasThai=${String(has).padEnd(5)} subsets: ${[...subs].join(', ')}`);
        }
        console.log('');
        console.log('  A family with hasThai=false falls through to the next in the stack for every');
        console.log('  Thai character, so its distinctive look is Latin-only and Thai renders in');
        console.log('  whatever follows it — which is why one page can look like two designs.');
    });
}).on('error', e => { console.error('probe failed: ' + e.message); process.exit(1); });
