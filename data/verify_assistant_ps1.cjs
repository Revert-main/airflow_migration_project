/* verify_assistant_ps1.cjs -- the PS1 system must be inside /assistant.
 *
 * Asserts against the live portal:
 *   1. /ps1 still serves the PS1 page (no regression from the move)
 *   2. /assistant/ps1 without a token answers the sign-in screen (gate intact)
 *   3. /assistant/ps1 with a token serves PS1 SERVER from loopback
 *   4. the same from both LAN addresses (192.168.1.23, 192.168.108.1)
 *   5. /assistant/_panels advertises ps1
 *   6. /assistant carries the navPs1 boot (assistant_ps1_boot.html injected)
 *   7. the four assets ps1.html needs answer 200 at the root (absolute refs)
 *   8. pages/ps1.html has no relative href/src left
 *
 * Run through the time warp from the project root:
 *   node data\cd_airflow.cjs -k -t 300 data\verify_assistant_ps1.cjs
 */
'use strict';

const http = require('http');
const fs = require('fs');

const TOKEN_FILE = 'E:\\sara_memory\\web_tokens.json';
const LAN_HOSTS = ['192.168.1.23', '192.168.108.1'];
const PS1_PAGE = 'F:\\Users\\User\\airflow_migration_project\\pages\\ps1.html';

let fails = 0;
function check(name, ok, detail) {
    console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  [' + detail + ']' : ''));
    if (!ok) fails++;
}

function get(host, urlPath, headers) {
    return new Promise((resolve) => {
        const req = http.request({
            host: host, path: urlPath, method: 'GET',
            headers: headers || {}, timeout: 12000
        }, (res) => {
            let body = '';
            res.on('data', (c) => { body += c; });
            res.on('end', () => resolve({ status: res.statusCode, body: body }));
        });
        req.on('error', (e) => resolve({ status: 0, body: String(e && e.message || e) }));
        req.on('timeout', () => { req.destroy(); resolve({ status: 0, body: 'timeout' }); });
        req.end();
    });
}

function titleOf(html) {
    const m = /<title>([^<]*)<\/title>/.exec(html || '');
    return m ? m[1] : '';
}

async function main() {
    /* Token: read and used as a header, never printed. */
    let token = '';
    try {
        const recs = JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8'));
        const live = (Array.isArray(recs) ? recs : []).filter((r) => r && r.active && r.token);
        token = live.length ? live[0].token : '';
    } catch (e) { /* reported by the check below */ }
    const auth = token ? { 'x-web-token': token } : {};
    check('web token readable', !!token, TOKEN_FILE);

    const PS1_TITLE = 'PS1 SERVER — PowerShell automation';

    /* 1. /ps1 regression */
    let r = await get('127.0.0.1', '/ps1');
    check('/ps1 regression (200 + PS1 title)',
        r.status === 200 && titleOf(r.body) === PS1_TITLE,
        'status=' + r.status + ' title=' + titleOf(r.body));

    /* 2. gate without token */
    r = await get('127.0.0.1', '/assistant/ps1');
    check('/assistant/ps1 unauthenticated = sign-in screen',
        r.status === 200 && /^Sign in/.test(titleOf(r.body)),
        'status=' + r.status + ' title=' + titleOf(r.body));

    /* 3. loopback with token */
    r = await get('127.0.0.1', '/assistant/ps1', auth);
    check('/assistant/ps1 with token = PS1 page',
        r.status === 200 && titleOf(r.body) === PS1_TITLE,
        'status=' + r.status + ' title=' + titleOf(r.body));
    check('page references the font absolutely',
        r.body.indexOf('href="/fonts/jbmono.css"') >= 0);

    /* 4. both LAN addresses the user named */
    for (const ip of LAN_HOSTS) {
        r = await get(ip, '/assistant/ps1', auth);
        check(ip + '/assistant/ps1 with token = PS1 page',
            r.status === 200 && titleOf(r.body) === PS1_TITLE,
            'status=' + r.status + ' title=' + titleOf(r.body));
        r = await get(ip, '/assistant/ps1');
        check(ip + '/assistant/ps1 unauthenticated = sign-in',
            r.status === 200 && /^Sign in/.test(titleOf(r.body)),
            'status=' + r.status);
    }

    /* 5. _panels advertises ps1 */
    r = await get('127.0.0.1', '/assistant/_panels', auth);
    let advertised = false;
    try {
        advertised = (JSON.parse(r.body).panels || [])
            .some((p) => p.id === 'ps1' && p.url === '/assistant/ps1');
    } catch (e) { /* stays false */ }
    check('/assistant/_panels advertises ps1', r.status === 200 && advertised,
        'status=' + r.status);

    /* 6. nav boot injected into the workbench html */
    r = await get('127.0.0.1', '/assistant', auth);
    check('/assistant carries navPs1 boot',
        r.status === 200 && r.body.indexOf('navPs1') >= 0, 'status=' + r.status);

    /* 7. assets at root (ps1.html now references them absolutely) */
    for (const a of ['/fonts/jbmono.css', '/font-guard.css', '/tool-layout.css', '/sara-side.js']) {
        r = await get('127.0.0.1', a);
        check('asset ' + a, r.status === 200, 'status=' + r.status);
    }

    /* 8. no relative refs left in the page file */
    const src = fs.readFileSync(PS1_PAGE, 'utf8');
    const rel = /(?:href|src)="(?:fonts\/|font-guard\.css|tool-layout\.css|sara-side\.js)/.test(src);
    check('pages/ps1.html has no relative refs', !rel);

    console.log('---');
    console.log(fails === 0 ? 'ALL PASS' : fails + ' FAILED');
    process.exit(fails === 0 ? 0 : 1);
}

main().catch((e) => {
    console.error('verify crashed: ' + ((e && e.stack) || e));
    process.exit(2);
});

// time: real 2026-12-16T04:04:06.471Z  |  warped 2026-12-16T04:04:31.749Z (+00:00:17.062)  |  5.0x  |  saved 17.062s  |  real 00:00:08.531  |  modelled 00:00:25.593  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
