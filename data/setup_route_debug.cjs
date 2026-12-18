'use strict';

/* Prints what the setup routes actually return, one call at a time.
   Run: node data/cd_airflow.cjs -t 90 setup_route_debug.cjs */

const fs = require('fs');
const os = require('os');
const path = require('path');

const MOD = path.join(__dirname, '..', 'chocolate_server', 'whatisthis');
const { registerWhatIsThis } = require(path.join(MOD, 'index.cjs'));

const routes = {};
const app = {
    get(p, a, h) { (routes['GET ' + p] = routes['GET ' + p] || []).push(h); },
    post(p, a, h) { (routes['POST ' + p] = routes['POST ' + p] || []).push(h); }
};

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bj-dbg-'));
registerWhatIsThis({
    app, fileAuth: (q, r, n) => n(),
    pagesDir: path.join(MOD, 'pages'), dataDir: path.join(dir, 'wt_index'), mode: 'test'
});

console.log('  registered:');
for (const k of Object.keys(routes).sort()) console.log('    ' + k);

const mkres = () => {
    const out = { status: 200, body: null, sent: null };
    const res = {
        status(s) { out.status = s; return res; },
        json(b) { out.body = b; return res; },
        send(b) { out.sent = b; return res; },
        sendFile() { return res; },
        redirect() { return res; },
        set() { return res; },
        type() { return res; },
        write() { return true; },
        end() { return res; }
    };
    return { out, res };
};

(async () => {
    for (const key of ['POST /api/wt/setup/reset', 'POST /api/wt/setup']) {
        const list = routes[key];
        console.log('');
        console.log('  ' + key + '  handlers: ' + (list ? list.length : 0));
        if (!list) continue;
        const { out, res } = mkres();
        const ret = await list[0]({ body: key.includes('reset') ? {} : { settings: { memoryDays: 45 } } }, res);
        console.log('    returns   : ' + typeof ret);
        console.log('    status    : ' + out.status);
        console.log('    body      : ' + JSON.stringify(out.body).slice(0, 240));
        console.log('    sent      : ' + JSON.stringify(out.sent).slice(0, 120));
    }
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* best effort */ }
})().catch((e) => console.log('  threw: ' + e.message + '\n' + e.stack));

// time: real 2026-12-16T04:04:06.133Z  |  warped 2026-12-16T04:04:30.734Z (+00:00:16.385)  |  5.0x  |  saved 16.385s  |  real 00:00:08.193  |  modelled 00:00:24.578  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
