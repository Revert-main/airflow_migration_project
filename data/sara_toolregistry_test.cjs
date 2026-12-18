'use strict';

/* Regression for Sara's fixed tool registry: static guards plus live portal
   calls. A caller only ever names a tool id. No URL, path, command or secret
   crosses the route, and write tools stay off until an explicit apply. */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const ROOT = path.resolve(__dirname, '..');
const reg = require(path.join(ROOT, 'chocolate_server', 'sara_toolregistry.cjs'));

let pass = 0;
function ok(label, cond) {
    assert.ok(cond, label);
    pass++;
    console.log('  ok    ' + label);
}
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }
const LEGACY_NAME = String.fromCharCode(0x6a, 0x6f, 0x79);
const BANNED = new RegExp([LEGACY_NAME, 'bot' + LEGACY_NAME, LEGACY_NAME + 'fix',
                           LEGACY_NAME + 'bridge'].join('|'), 'i');
function noBanned(text) { return !BANNED.test(text); }

function request(method, route, body) {
    return new Promise(function (resolve, reject) {
        const data = body == null ? null : JSON.stringify(body);
        const req = http.request({
            host: '127.0.0.1', port: 80, path: route, method, timeout: 30000,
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

/* ---- static: frozen catalog, no caller-controlled destination ------------- */
ok('catalog is frozen', Object.isFrozen(reg.TOOLS));
ok('catalog has nineteen fixed tools', reg.TOOLS.length === 19);
ok('the boot chain is a fixed read tool', reg.TOOL_IDS.indexOf('boot') !== -1 &&
   reg.TOOLS.find(function (t) { return t.id === 'boot'; }).target === '/api/boot/status');
ok('boot repair is a fixed write tool, off by default', (function () {
    var t = reg.TOOLS.find(function (x) { return x.id === 'boot-repair'; });
    return t && t.target === '/api/boot/repair' && t.method === 'POST' && t.enabled === false &&
           JSON.stringify(t.body) === JSON.stringify(['id', 'apply', 'confirmation_nonce']);
})());
ok('every tool id is unique', new Set(reg.TOOL_IDS).size === reg.TOOLS.length);
ok('every target is a fixed portal route', reg.TOOLS.every(function (t) {
    return typeof t.target === 'string' && /^\/api\//.test(t.target);
}));
ok('every body-based tool is marked POST', reg.TOOLS.every(function (t) {
    return !t.body || t.method === 'POST';
}));
ok('write tools are off by default', reg.TOOLS.filter(function (t) {
    return t.access === 'write';
}).every(function (t) { return t.enabled === false; }));
ok('read tools cover status, values and memory', ['status', 'values', 'memory', 'selfupdate'].every(function (id) {
    return reg.TOOL_IDS.indexOf(id) !== -1;
}));
ok('metrics is a fixed read tool with no caller input', (function () {
    var t = reg.TOOLS.find(function (x) { return x.id === 'metrics'; });
    return t && t.target === '/api/sara/metrics' && t.access === 'read' &&
           t.enabled === true && Array.isArray(t.query) && t.query.length === 0;
})());

const src = read('chocolate_server/sara_toolregistry.cjs');
ok('registry spawns no shell', !/child_process|execSync|spawn\(/.test(src));
ok('registry reads no request object', !/req\s*\.\s*(body|query|params|headers)/.test(src));
ok('registry takes no caller URL, path, command or file', !/\b[bi]\.(url|path|command|cmd|file)\b/.test(src));
ok('registry carries no banned name', noBanned(src));
ok('registry attaches the permanent teacher credit', /Big Pickle \(opencode\/big-pickle\)/.test(src) &&
   /owner THIS-DEKE/.test(src));
ok('registry writes only through the guarded save route', src.indexOf('http://127.0.0.1:80/api/workfiles/save') !== -1);

const s = reg.status();
ok('status is ok', s.ok === true);
ok('status counts match the catalog', s.counts.total === reg.TOOLS.length &&
   s.counts.enabled === reg.TOOLS.filter(function (t) { return t.enabled; }).length);
ok('status shows live values', s.values.language && s.values.answer_mode && s.values.owner_first === true);
ok('status resolves the stored model preference', typeof s.values.model === 'string' && s.values.model.length > 0);
ok('status reports the usage ledger', /tool-usage\.jsonl/.test(s.usage_file));
ok('status leaks no credential', !/(?:password|api[_-]?key|bearer|sk-)[=:`]/.test(JSON.stringify(s.values)));

const wjs = read('pages/sara-tool-status.js');
ok('widget has exactly one fixed fetch route', (wjs.match(/fetch\(ROUTE/g) || []).length === 1 &&
   wjs.indexOf("var ROUTE = '/api/sara/toolregistry'") !== -1);
ok('widget never writes or changes settings', !/\/api\/sara\/(settings|learn|upgrade|write)/.test(wjs) &&
   !/method\s*:\s*['"]POST['"]/.test(wjs));
ok('widget parses', (function () { try { new Function(wjs); return true; } catch (_) { return false; } })());
ok('widget carries no banned name', noBanned(wjs));
ok('widget is English only', !/[\u0E00-\u0E7F]/.test(wjs));

const srv = read('chocolate_server/server.cjs');
ok('registry module is required', srv.indexOf("require('./sara_toolregistry.cjs')") !== -1);
ok('registry read route keeps fileAuth', srv.indexOf("app.get('/api/sara/toolregistry', fileAuth") !== -1);
ok('registry write route keeps both guards',
   srv.indexOf("app.post('/api/sara/toolregistry', fileAuth, workfilesOwnerOnly") !== -1);
ok('registry route accepts enable, disable and call', /op must be enable, disable or call/.test(srv));
ok('metrics read route keeps fileAuth and the publish route keeps both guards',
   srv.indexOf("app.get('/api/sara/metrics', fileAuth") !== -1 &&
   srv.indexOf("app.post('/api/sara/metrics', fileAuth, workfilesOwnerOnly") !== -1);

const surfaces = [
    'pages/sara.html', 'pages/sara_copycode.html', 'pages/sara_dual_modal.html',
    'pages/sara_engineer_workbench.html', 'chocolate_server/templates/engineer-workbench.html',
    'chocolate_server/whatisthis/assistant_ok_boot.html',
    'chocolate_server/whatisthis/assistant_duo_boot.html'
];
surfaces.forEach(function (rel) {
    ok('tool status included in ' + rel, read(rel).indexOf('/pages/sara-tool-status.js') !== -1);
});

console.log('  static PASS ' + pass);

/* ---- local guards: an id is required and destinations cannot be smuggled --- */
(async function () {
    const unknown = await reg.call('nonsense', {});
    ok('an unknown tool id is blocked locally', unknown.ok === false && unknown.blocked === true);
    const off = await reg.call('note', { text: 'fixed verification text' });
    ok('a disabled write tool is blocked locally', off.ok === false && off.blocked === true);
    const offRepair = await reg.call('boot-repair', { id: 'sara-status', apply: true });
    ok('boot repair stays blocked until an owner enables it', offRepair.ok === false && offRepair.blocked === true);
    const smuggle = await reg.call('language', { text: 'see http://example.invalid/path' });
    ok('a URL in a payload is refused', smuggle.ok === false && smuggle.blocked === true);
    const secret = await reg.call('language', { text: 'api_key: abcdefghijklmnop' });
    ok('a credential-like payload is refused', secret.ok === false && secret.blocked === true);
    const badEnable = await reg.enable({ ids: ['nonsense'], apply: true });
    ok('an unknown enable id is blocked', badEnable.ok === false && badEnable.blocked === true);
    const preview = await reg.enable({ ids: ['upgrade'] });
    ok('enable previews by default', preview.ok === true && preview.dry_run === true &&
       Array.isArray(preview.would_enable));

    /* ---- live: the running portal answers with real values ---------------- */
    const statusRes = await request('GET', '/api/sara/toolregistry');
    ok('live registry status is 200', statusRes.status === 200 && statusRes.json && statusRes.json.ok === true);
    const live = statusRes.json;
    ok('live tool count matches disk', live.counts.total === reg.TOOLS.length &&
       live.counts.enabled === live.tools.filter(function (t) { return t.enabled; }).length);
    ok('live values are populated', !!live.values.language && live.values.owner_first === true &&
       typeof live.values.upgrade_open === 'number');

    const callStatus = await request('POST', '/api/sara/toolregistry', { op: 'call', id: 'status' });
    ok('a read tool can be called live', callStatus.status === 200 && callStatus.json.ok === true &&
       callStatus.json.id === 'status' && callStatus.json.json.ok === true);

    const callMetrics = await request('POST', '/api/sara/toolregistry', { op: 'call', id: 'metrics' });
    ok('metrics tool returns all six live values through the registry', callMetrics.status === 200 &&
       callMetrics.json.ok === true && callMetrics.json.id === 'metrics' &&
       callMetrics.json.json && callMetrics.json.json.ok === true &&
       ['fps', 'ping', 'loop', 'cpu', 'mem', 'model'].every(function (k) {
           return Object.prototype.hasOwnProperty.call(callMetrics.json.json.values, k);
       }));

    const callLang = await request('POST', '/api/sara/toolregistry', {
        op: 'call', id: 'language', input: { text: 'SELECT 1;' }
    });
    ok('language detection runs through the registry', callLang.status === 200 &&
       callLang.json.json.languages.code.indexOf('sql') !== -1);

    const blockedLive = await request('POST', '/api/sara/toolregistry', {
        op: 'call', id: 'note', input: { text: 'fixed verification text' }
    });
    ok('live disabled write tool is refused', blockedLive.status === 400 && blockedLive.json.blocked === true);

    const unknownLive = await request('POST', '/api/sara/toolregistry', { op: 'enable', ids: ['nonsense'] });
    ok('live unknown enable id is refused', unknownLive.status === 400 && unknownLive.json.blocked === true);

    let restored = true;
    try {
        const on = await request('POST', '/api/sara/toolregistry', {
            op: 'enable', ids: ['upgrade'], apply: true
        });
        ok('a write tool can be enabled live', on.status === 200 && on.json.ok === true &&
           (on.json.enabled || []).indexOf('upgrade') !== -1);
        const wrote = await request('POST', '/api/sara/toolregistry', {
            op: 'call', id: 'upgrade', input: {
                title: 'Tool registry write verification',
                area: 'tools',
                detail: 'Fixed tool registry write path verification.'
            }
        });
        ok('a write tool can append through the guarded queue', wrote.status === 200 && wrote.json.ok === true);
        const after = await request('GET', '/api/sara/toolregistry');
        ok('usage counter grew after real calls', after.json.counts.calls > live.counts.calls);
    } finally {
        const offLive = await request('POST', '/api/sara/toolregistry', {
            op: 'disable', ids: ['upgrade'], apply: true
        });
        restored = offLive.status === 200 && offLive.json.ok === true &&
                   (offLive.json.disabled || []).indexOf('upgrade') !== -1;
    }
    ok('the write tool was disabled again', restored);
    const finalStatus = await request('GET', '/api/sara/toolregistry');
    const upgradeRow = finalStatus.json.tools.find(function (t) { return t.id === 'upgrade'; });
    ok('write tool is back to its default-off state', upgradeRow && upgradeRow.enabled === false);

    console.log('  PASS ' + pass);
})().catch(function (e) {
    console.error('  FAIL tool registry test: ' + (e && e.message ? e.message : e));
    process.exitCode = 1;
});

// time: real 2026-12-16T04:04:06.115Z  |  warped 2026-12-16T04:04:30.682Z (+00:00:16.351)  |  5.0x  |  saved 16.351s  |  real 00:00:08.175  |  modelled 00:00:24.526  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
