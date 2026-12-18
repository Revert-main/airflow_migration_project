'use strict';

/* The gate in front of POST /api/localhost/run.
 *
 * That route spawns OS processes on this host, so it carries three walls:
 *   1. fileAuth        - internet callers need an active web token;
 *   2. localhostOperator - only the owner, or a browser running on this host;
 *   3. LOCALHOST_COMMANDS - the server owns the command table, the page only
 *      asks for service + action.
 *
 * The route used to have none of them: it was registered as a bare
 * `app.post('/api/localhost/run', (req, res) => ...)` and ran `req.body.cmd`
 * through child_process.exec. Anybody who could reach port 80 - a LAN guest, or
 * a visitor through the ngrok tunnel - could post a command and have it run
 * with the portal's rights.
 *
 * Two halves:
 *   - source assertions, always: the three walls must be present in the file;
 *   - live assertions, when the portal answers on 127.0.0.1:80: an arbitrary
 *     command and an unknown service must both be refused, and the probe file
 *     must not exist afterwards. The probe command is the one the old route
 *     would have executed, so the live half fails against a pre-fix build.
 *
 * Run: node data/cd_airflow.cjs -t 180 localhost_run_auth_test.cjs */

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SERVER = path.join(ROOT, 'chocolate_server', 'server.cjs');
const PAGE = path.join(ROOT, 'pages', 'localhost_control.html');

let pass = 0, fail = 0, skip = 0;
const ok = (label, cond, detail) => {
    if (cond) { pass++; console.log('  PASS  ' + label); }
    else { fail++; console.log('  FAIL  ' + label + (detail !== undefined ? '  [' + detail + ']' : '')); }
};
const skipped = (label, why) => { skip++; console.log('  SKIP  ' + label + '  (' + why + ')'); };

const src = fs.readFileSync(SERVER, 'utf8');
const page = fs.readFileSync(PAGE, 'utf8');

console.log('');
console.log('source assertions');

/* ---- the three walls ------------------------------------------------------ */

/* The route must be registered behind fileAuth, not bare. */
ok('the route is registered behind fileAuth',
    /app\.post\('\/api\/localhost\/run',\s*fileAuth\b/.test(src));
/* And the bare registration (the hole) must be gone. */
ok('no bare registration of the route is left',
    !/app\.post\('\/api\/localhost\/run',\s*\(req/.test(src));

/* The operator check: owner, or this host -- and never a forwarded request. */
ok('the operator check exists', /function localhostOperator\s*\(req\)/.test(src));
ok('the operator check accepts the owner', /localhostOperator[\s\S]{0,400}ROLE_OWNER/.test(src));
ok('the operator check accepts only this host',
    /localhostOperator[\s\S]{0,400}_isLocalTrustedPeer/.test(src) &&
    /localhostOperator[\s\S]{0,400}cameForwarded/.test(src));

/* The command table: the server owns what may run. */
const table = src.match(/const LOCALHOST_COMMANDS\s*=\s*\{([\s\S]*?)\n\};/);
ok('the command table exists', !!table);
if (table) {
    const keys = (table[1].match(/'([^']+?)'\s*:/g) || []).map(s => s.replace(/'/g, '').replace(/\s*:$/, ''));
    const want = ['chocolate:start', 'chocolate:stop', 'airflow:start', 'airflow:stop',
        'amd-llm:start', 'amd-llm:stop'];
    want.forEach(k => ok('the table has ' + k, keys.indexOf(k) !== -1, keys.join(',')));
    /* Nothing in the table may chain a second command. */
    const bodies = table[1].split('\n').map(l => l.split(':').slice(1).join(':')).join('\n');
    ok('no table entry chains another command',
        !/[;&|`]|\$\(/.test(bodies.replace(/\\"/g, '')));
}

/* The command that reaches child_process must be the resolved one. */
ok('exec runs the resolved command', /exec\(command,/.test(src));
ok('exec never runs the raw request body', !/exec\(cmd,/.test(src));

/* The route is server-affecting, so member accounts are refused by fileAuth. */
const affectingBlock = (src.match(/const SERVER_AFFECTING\s*=\s*\[([\s\S]*?)\n\];/) || ['', ''])[1];
ok('the route is listed as server-affecting', /\/api\\\/localhost/.test(affectingBlock));

console.log('');
console.log('client assertions');

ok('the page sends service and action', /service\s*:\s*svc\.id/.test(page) && /action\s*:\s*action/.test(page));
ok('the page sends a web token when it has one', /x-web-token/.test(page));
ok('the page reports a refusal instead of a crash', /refused/.test(page));

/* ---- live half ------------------------------------------------------------ */

const PROBE = path.join(os.tmpdir(), 'localhost_run_probe.txt');

/* The portal under test. The live portal owns port 80; a second instance can be
   started on another port (PORT=8099 node chocolate_server/server.cjs) to test
   the current working tree without touching the running service. */
const PORT_ARG = (() => {
    const i = process.argv.indexOf('--port');
    if (i !== -1 && process.argv[i + 1]) return Number(process.argv[i + 1]);
    return Number(process.env.WT_PORT || 80);
})();

function post(body, extraHeaders) {
    return new Promise((resolve) => {
        const data = JSON.stringify(body);
        const req = http.request({
            host: '127.0.0.1', port: PORT_ARG, method: 'POST', path: '/api/localhost/run',
            headers: Object.assign({
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(data)
            }, extraHeaders || {}),
            timeout: 8000
        }, (res) => {
            let raw = '';
            res.on('data', c => { raw += c; });
            res.on('end', () => {
                let json = null;
                try { json = JSON.parse(raw); } catch (e) { /* html or empty */ }
                resolve({ status: res.statusCode, json, raw });
            });
        });
        req.on('timeout', () => { req.destroy(); resolve({ status: 0, json: null, raw: '' }); });
        req.on('error', (e) => resolve({ status: 0, json: null, raw: '', error: e.message }));
        req.end(data);
    });
}

function portalIsUp() {
    /* Any answer means the portal is listening. It answers slowly while it loads
       the mail gateway and the sync index, so this waits rather than assumes. */
    return new Promise((resolve) => {
        const req = http.request({
            host: '127.0.0.1', port: PORT_ARG, method: 'GET', path: '/tools/health', timeout: 45000
        }, (res) => {
            res.resume();
            resolve(true);
        });
        req.on('timeout', () => { req.destroy(); resolve(false); });
        req.on('error', () => resolve(false));
        req.end();
    });
}

(async () => {
    console.log('');
    console.log('live assertions');

    if (!await portalIsUp()) {
        skipped('the portal is not answering on 127.0.0.1:' + PORT_ARG,
            'start one: PORT=8099 node chocolate_server/server.cjs');
    } else {
        try { fs.unlinkSync(PROBE); } catch (e) { /* not there */ }

        /* 1. an arbitrary command must be refused and must not run. */
        const r1 = await post({ cmd: 'echo pwned > "' + PROBE + '"', service: 'probe', action: 'start' });
        ok('an arbitrary command is refused', r1.status >= 400, 'status ' + r1.status);
        ok('the arbitrary command did not run', !fs.existsSync(PROBE));

        /* 2. an unknown service must be refused, even from this host. */
        const r2 = await post({ service: 'probe', action: 'start' });
        ok('an unknown service is refused', r2.status >= 400, 'status ' + r2.status);

        /* 3. a forwarded (internet-shaped) caller must not reach the command. */
        const r3 = await post(
            { service: 'chocolate', action: 'start' },
            { 'X-Forwarded-For': '8.8.8.8' });
        ok('a forwarded caller is refused', r3.status >= 400, 'status ' + r3.status);

        /* 4. a known service must not be executed by the test either -- only the
              refusal path is asserted here; the start path is the operator's. */
        ok('the refusal names the approved table',
            !!(r2.json && r2.json.approved && r2.json.approved.length),
            r2.json ? JSON.stringify(r2.json).slice(0, 120) : r2.raw.slice(0, 120));

        try { fs.unlinkSync(PROBE); } catch (e) { /* nothing was created */ }
    }

    console.log('');
    console.log('  ' + pass + ' passed, ' + fail + ' failed, ' + skip + ' skipped');
    process.exit(fail ? 1 : 0);
})().catch((e) => {
    console.log('  the harness itself failed: ' + e.message);
    console.log(e.stack);
    process.exit(1);
});

// time: real 2026-12-16T04:04:05.979Z  |  warped 2026-12-16T04:04:30.273Z (+00:00:16.078)  |  5.0x  |  saved 16.078s  |  real 00:00:08.039  |  modelled 00:00:24.117  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
