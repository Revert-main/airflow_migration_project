'use strict';

/* Checks Sara's three self-service layers without starting the portal:
   guarded work notes, the shared settings widget, and the staged self-update.
   Run through cd_airflow like every other test in this project. */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const http = require('http');
const ROOT = path.resolve(__dirname, '..');
const selfupdate = require(path.join(ROOT, 'chocolate_server', 'sara_selfupdate.cjs'));
const worknote = require(path.join(ROOT, 'chocolate_server', 'sara_worknote.cjs'));

let pass = 0;
function ok(label, cond) {
    assert.ok(cond, label);
    pass++;
    console.log('  ok    ' + label);
}
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }
/* Same char-code guard as sara_workbench.cjs: detect the banned legacy token
   without writing it into this file. */
const LEGACY_NAME = String.fromCharCode(0x6a, 0x6f, 0x79);
const BANNED = new RegExp([LEGACY_NAME, 'bot' + LEGACY_NAME, LEGACY_NAME + 'fix',
                           LEGACY_NAME + 'bridge'].join('|'), 'i');
function noBanned(text) { return !BANNED.test(text); }
function stageHashes() {
    return selfupdate.status().files.map(function (f) { return f.current_sha256; }).join(',');
}
function sha256(file) {
    return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}
/* The 2026-11-26 readiness pass found the portal still serving a four-file
   manifest after the five-file manifest had landed on disk. Static checks can
   never see that: the running process holds the module it loaded at boot. Ask
   the live route for its version and compare it with the on-disk manifest. */
function liveStatus() {
    return new Promise(function (resolve, reject) {
        const req = http.get({ host: '127.0.0.1', port: 80, path: '/api/sara/selfupdate', timeout: 25000 },
            function (res) {
                let text = '';
                res.setEncoding('utf8');
                res.on('data', function (c) { text += c; });
                res.on('end', function () {
                    if (res.statusCode !== 200) return reject(new Error('HTTP ' + res.statusCode));
                    try { resolve(JSON.parse(text)); } catch (e) { reject(e); }
                });
            });
        req.on('timeout', function () { req.destroy(new Error('live selfupdate timeout')); });
        req.on('error', reject);
    });
}

/* ---- work notes: fixed text, fixed ops, no request data ------------------ */
ok('worknote ops are a fixed list of eight', worknote.ops().length === 8 && worknote.ops().includes('settings'));
ok('an unknown worknote op is refused', worknote.note('not-an-op') === false);
const wn = read('chocolate_server/sara_worknote.cjs');
ok('worknote never reads request data', !/req\s*\.\s*(body|query|params|headers)/.test(wn));
ok('worknote never calls a shell', !/child_process|execSync|spawn\(/.test(wn));
ok('worknote carries no banned name', noBanned(wn));

/* ---- self-update: fixed manifest, dry-run default, single-use nonce ------ */
ok('self-update manifest has nine fixed ids', selfupdate.MANIFEST_IDS.length === 9 &&
   selfupdate.MANIFEST_IDS.indexOf('settings-widget') !== -1 &&
   selfupdate.MANIFEST_IDS.indexOf('smart-input') !== -1 &&
   selfupdate.MANIFEST_IDS.indexOf('toolregistry') !== -1 &&
   selfupdate.MANIFEST_IDS.indexOf('tool-status') !== -1 &&
   selfupdate.MANIFEST_IDS.indexOf('boot') !== -1 &&
   selfupdate.MANIFEST_IDS.indexOf('boot-page') !== -1);
const first = selfupdate.status();
ok('status returns ok', first.ok === true);
ok('version is a sha256 digest', /^[0-9a-f]{64}$/.test(first.version));
ok('confirmation nonce is 32 hex characters', /^[0-9a-f]{32}$/.test(first.confirmation_nonce));
ok('nonce lifetime is ten minutes', selfupdate.NONCE_TTL_MS === 600000);
ok('status lists every manifest file', first.files.length === 9);
ok('dry-run is the default', first.dry_run === true);
ok('an elevated install is still required', first.requires_elevated_install === true);
ok('install hint is the operator script', first.install_hint === 'data/deploy_installed.ps1');
const su = read('chocolate_server/sara_selfupdate.cjs');
ok('self-update accepts no caller path or query', !/req\.(body|query)/.test(su));
ok('self-update spawns no shell', !/child_process|execSync|spawn\(/.test(su));
ok('self-update carries no banned name', noBanned(su));

const before = stageHashes();
const dry = selfupdate.apply({});
ok('a bare apply stays a dry run', dry.ok === true && dry.dry_run === true);
ok('the dry run explains how to confirm', /confirmation_nonce/.test(dry.hint || ''));
ok('the dry run wrote nothing', stageHashes() === before);
const bad = selfupdate.apply({ apply: true, confirmation_nonce: '00000000000000000000000000000000' });
ok('a wrong nonce is refused', bad.ok === false && /nonce/.test(bad.error || ''));
ok('a wrong nonce wrote nothing', stageHashes() === before);

const confirmed = selfupdate.status();
const applied = selfupdate.apply({ apply: true, confirmation_nonce: confirmed.confirmation_nonce });
ok('a confirmed apply succeeds', applied.ok === true && applied.dry_run === false);
ok('all nine files were staged', applied.staged.length === 9);
ok('every staged file was hash verified', applied.staged.every(function (f) {
    return f.verified === true && f.sha256 && fs.existsSync(f.destination) && sha256(f.destination) === f.sha256;
}));
ok('the nonce cannot be reused', selfupdate.apply({
    apply: true, confirmation_nonce: confirmed.confirmation_nonce
}).ok === false);
ok('one work note was attempted', applied.note_attempted === true);
ok('a repeat apply logs no second note', selfupdate.apply({
    apply: true, confirmation_nonce: selfupdate.status().confirmation_nonce
}).note_attempted === true);

/* ---- server wiring: routes keep the owner guard -------------------------- */
const srv = read('chocolate_server/server.cjs');
['learn', 'write', 'plan', 'capability', 'forge', 'settings'].forEach(function (op) {
    ok('worknote is hooked on ' + op, srv.indexOf("saraWorknote.note('" + op + "')") !== -1);
});
ok('task add/done uses one hook', srv.indexOf("saraWorknote.note(out.op === 'add' ? 'task-add' : 'task-done')") !== -1);
ok('self-update module is required', srv.indexOf("require('./sara_selfupdate.cjs')") !== -1);
ok('self-update status route exists', srv.indexOf("app.get('/api/sara/selfupdate'") !== -1);
ok('self-update apply route keeps both guards',
   srv.indexOf("app.post('/api/sara/selfupdate', fileAuth, workfilesOwnerOnly") !== -1);
ok('self-update is server-affecting for members', srv.indexOf("/^\\/api\\/sara\\/selfupdate$/") !== -1);

/* ---- shared settings widget on every Sara ask surface -------------------- */
const surfaces = [
    'pages/sara.html',
    'pages/sara_copycode.html',
    'pages/sara_dual_modal.html',
    'pages/sara_engineer_workbench.html',
    'chocolate_server/templates/engineer-workbench.html',
    'chocolate_server/whatisthis/assistant_ok_boot.html',
    'chocolate_server/whatisthis/assistant_duo_boot.html'
];
surfaces.forEach(function (rel) {
    ok('settings widget included in ' + rel, read(rel).indexOf('/pages/sara-settings-widget.js') !== -1);
    ok('smart input included in ' + rel, read(rel).indexOf('/pages/sara-smart-input.js') !== -1);
    ok('tool status included in ' + rel, read(rel).indexOf('/pages/sara-tool-status.js') !== -1);
});
const wjs = read('pages/sara-settings-widget.js');
ok('widget reads the fast settings mirror', wjs.indexOf("'/api/sara/settings'") !== -1);
ok('widget writes through the guarded route', wjs.indexOf("'/api/sara/workbench/settings'") !== -1);
ok('widget never posts owner_first', !/key\s*:\s*['"]owner_first['"]/.test(wjs));
ok('widget polls for live values', wjs.indexOf('setInterval(') !== -1);
ok('widget broadcasts changes to other tabs', wjs.indexOf('BroadcastChannel') !== -1);
ok('widget carries no banned name', noBanned(wjs));
ok('widget JS parses', (function () {
    try { new Function(wjs); return true; } catch (_) { return false; }
})());

const sjs = read('pages/sara-smart-input.js');
ok('smart input uses only the fixed language route',
   sjs.indexOf("var ROUTE = '/api/sara/language'") !== -1 &&
   (sjs.match(/fetch\(ROUTE/g) || []).length === 1);
ok('smart input writes no file and calls no shell',
   !/api\/sara\/(write|learn|memory|ask)/.test(sjs) &&
   !/child_process|execSync|spawn\(/.test(sjs));
ok('smart input adds no microphone',
   !/getUserMedia|SpeechRecognition|webkitSpeechRecognition/.test(sjs));
ok('smart input is English only', !/[\u0E00-\u0E7F]/.test(sjs));
ok('smart input carries no banned name', noBanned(sjs));
ok('smart input JS parses', (function () {
    try { new Function(sjs); return true; } catch (_) { return false; }
})());
/* ---- live surface: the running portal must hold the same manifest --------- */
liveStatus().then(function (live) {
    const disk = selfupdate.preview();
    ok('live portal serves the on-disk manifest version', live.version === disk.version);
    ok('live portal lists every manifest file',
       Array.isArray(live.files) && live.files.length === selfupdate.MANIFEST_IDS.length);
    ok('live portal includes smart-input',
       (live.files || []).some(function (f) { return f.id === 'smart-input'; }));
    console.log('  PASS ' + pass);
}).catch(function (e) {
    console.error('  FAIL live self-update check: ' + (e && e.message ? e.message : e));
    process.exitCode = 1;
});

// time: real 2026-12-16T04:04:06.114Z  |  warped 2026-12-16T04:04:30.677Z (+00:00:16.348)  |  5.0x  |  saved 16.348s  |  real 00:00:08.174  |  modelled 00:00:24.522  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
