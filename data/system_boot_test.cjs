'use strict';

/* Regression for the ordered boot console: static guards plus live routes.
   The chain must never accept a caller URL, path, command or timeout; only a
   fixed step id can be rechecked. The page lives at /assistant/boot. */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const ROOT = path.resolve(__dirname, '..');
const boot = require(path.join(ROOT, 'chocolate_server', 'system_boot.cjs'));

let pass = 0;
function ok(label, cond) {
    assert.ok(cond, label);
    pass++;
    console.log('  ok    ' + label);
}
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }
const LEGACY_NAME = String.fromCharCode(0x6a, 0x6f, 0x79);

function request(method, route, body) {
    return new Promise(function (resolve, reject) {
        const data = body == null ? null : JSON.stringify(body);
        const req = http.request({
            host: '127.0.0.1', port: 80, path: route, method, timeout: 60000,
            headers: data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}
        }, function (res) {
            let text = '';
            res.setEncoding('utf8');
            res.on('data', function (c) { text += c; });
            res.on('end', function () {
                let json = null;
                try { json = JSON.parse(text); } catch (_) { /* keep raw */ }
                resolve({ status: res.statusCode, json: json, text: text });
            });
        });
        req.on('timeout', function () { req.destroy(new Error('timeout ' + route)); });
        req.on('error', reject);
        if (data) req.write(data);
        req.end();
    });
}

/* ---- static: frozen, ordered, local-only ---------------------------------- */
ok('steps are frozen', Object.isFrozen(boot.STEPS));
ok('the chain has thirteen fixed steps', boot.STEPS.length === 13);
ok('the chain starts with the portal', boot.STEPS[0].id === 'portal');
ok('critical steps come first', boot.STEPS.slice(0, 5).every(function (s) { return s.critical; }));
ok('control snapshot is checked after Airflow',
   boot.IDS.indexOf('control-overview') > boot.IDS.indexOf('airflow-api'));
ok('Sara is checked before adjunct services',
   boot.IDS.indexOf('sara-status') < boot.IDS.indexOf('whatisthis'));
ok('page assets are checked last', boot.IDS[boot.IDS.length - 1] === 'page-assets');
ok('every target is a fixed loopback url', boot.STEPS.every(function (s) {
    return /^http:\/\/127\.0\.0\.1(:\d+)?\//.test(s.url);
}));
ok('every step has a fixed repair hint', boot.STEPS.every(function (s) {
    return typeof s.fix === 'string' && s.fix.length > 20;
}));
ok('the module never reads query values', !/req\.query/.test(read('chocolate_server/system_boot.cjs')));
ok('the module only reads the step id', /req\.body && req\.body\.id/.test(read('chocolate_server/system_boot.cjs')));
ok('the module carries no banned name', read('chocolate_server/system_boot.cjs').toLowerCase().indexOf(LEGACY_NAME) === -1);

/* ---- static: page and wiring --------------------------------------------- */
const page = read('pages/boot.html');
ok('the boot page is English only', !/[\u0E00-\u0E7F]/.test(page));
ok('the page has one fixed status route', (page.match(/\/api\/boot\/status/g) || []).length >= 1 &&
   page.indexOf('/api/boot/recheck') !== -1);
ok('the page replays steps one by one', /await sleep\(140\)/.test(page));
ok('the page shows the usage order', page.indexOf('Order of use') !== -1);
const server = read('chocolate_server/server.cjs');
ok('boot routes are wired before the generic panel',
   server.indexOf("app.get('/assistant/boot'") < server.indexOf('registerWhatIsThis({'));
ok('recheck stays behind the owner guard',
   read('chocolate_server/system_boot.cjs').indexOf("app.post('/api/boot/recheck', fileAuth, ownerOnly") !== -1 &&
   server.indexOf('systemBoot.registerBootApi({ app, fileAuth, ownerOnly: workfilesOwnerOnly })') !== -1);
const registry = read('chocolate_server/sara_toolregistry.cjs');
ok('Sara can call the boot chain by id', registry.indexOf("target: '/api/boot/status'") !== -1);

/* ---- live: the running portal must serve the chain ----------------------- */
(async function () {
    const pageRes = await request('GET', '/assistant/boot');
    ok('GET /assistant/boot is 200 html', pageRes.status === 200 && /<!doctype html>/i.test(pageRes.text));
    const live = await request('GET', '/api/boot/status');
    ok('GET /api/boot/status is 200', live.status === 200 && live.json && live.json.ok !== undefined);
    ok('live step ids match the frozen catalog', live.json && live.json.steps &&
       live.json.steps.length === boot.STEPS.length &&
       live.json.steps.every(function (s, i) { return s.id === boot.IDS[i]; }));
    ok('live chain reports a summary', live.json && live.json.summary &&
       live.json.summary.total === boot.STEPS.length &&
       typeof live.json.summary.ready === 'boolean');
    const rec = await request('POST', '/api/boot/recheck', { id: 'portal' });
    ok('a fixed id can be rechecked', rec.status === 200 && rec.json && rec.json.id === 'portal' &&
       rec.json.result && rec.json.result.status === 'ok');
    const bad = await request('POST', '/api/boot/recheck', { id: '../etc/passwd' });
    ok('an unknown id is refused', bad.json && bad.json.ok === false && /unknown/.test(bad.json.error || ''));
    console.log('\n' + pass + ' checks passed');
})().catch(function (e) {
    console.error('FAIL ' + e.message);
    process.exitCode = 1;
});
