'use strict';

/* Regression for the /control mimo collaborator. The modal must use one fixed
 * measured route and one fixed requested model, must report the model that
 * actually answered, and must never accept a caller-supplied URL, path or
 * command. The live check proves the route still speaks, not just that the
 * page contains the right strings. */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const ROOT = path.resolve(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'pages', 'control.html'), 'utf8');
const start = page.indexOf('mimo collaborator');
const script = page.slice(start, page.indexOf('</script>', start));

let pass = 0;
function ok(label, cond) {
    assert.ok(cond, label);
    pass++;
    console.log('  ok    ' + label);
}
const LEGACY_NAME = String.fromCharCode(0x6a, 0x6f, 0x79);
const BANNED = new RegExp([LEGACY_NAME, 'bot' + LEGACY_NAME, LEGACY_NAME + 'fix',
                           LEGACY_NAME + 'bridge'].join('|'), 'i');

function post(body) {
    return new Promise(function (resolve, reject) {
        const data = JSON.stringify(body);
        const req = http.request({
            host: '127.0.0.1', port: 80, path: '/api/botphotal/chat',
            method: 'POST', timeout: 90000,
            headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) }
        }, function (res) {
            let raw = '';
            res.setEncoding('utf8');
            res.on('data', function (chunk) { raw += chunk; });
            res.on('end', function () {
                let json = null;
                try { json = JSON.parse(raw); } catch (e) { /* reported by the assertion */ }
                resolve({ status: res.statusCode, json: json });
            });
        });
        req.on('timeout', function () { req.destroy(new Error('request timeout')); });
        req.on('error', reject);
        req.write(data);
        req.end();
    });
}

ok('the modal has a fixed chat route', script.indexOf("const OC_ROUTE = '/api/botphotal/chat';") !== -1);
ok('the modal requests a fixed model', script.indexOf("const OC_MODEL = 'opencode/mimo-v2.6-flash-free';") !== -1);
ok('the hung gateway session path is gone',
   !/fetch\(\s*['"]\/opencode-api|prompt_async\(|setInterval\(/.test(script));
ok('a fallback is printed with its attempts',
   script.indexOf('[model fallback]') !== -1 && script.indexOf('data.attempts') !== -1);
ok('only question text is sent',
   /message: text, model: OC_MODEL, page: 'control'/.test(script) &&
   !/req\.query|body\.(url|path|command|cmd|script)/.test(script));
ok('a pending reply can be cancelled locally', /oc\.seq\+\+/.test(script) && /seq !== oc\.seq/.test(script));
ok('the page carries no banned name', !BANNED.test(page));

(async function () {
    const r = await post({ message: 'reply with exactly: pong',
                           model: 'opencode/mimo-v2.6-flash-free', page: 'control' });
    ok('the fixed route answers live', r.status === 200 && r.json && r.json.ok === true &&
       /pong/i.test(r.json.text || ''));
    ok('the reply keeps the fixed requested model and names the speaker',
       r.json.requested === 'opencode/mimo-v2.6-flash-free' &&
       typeof r.json.model === 'string' && r.json.model.length > 0);
    ok('a fallback says who spoke and why, instead of pretending mimo answered',
       r.json.fallback === false
           ? r.json.model === r.json.requested
           : r.json.model !== r.json.requested &&
             (r.json.attempts || []).some(function (a) {
                 return a.model === r.json.requested && /limit|error|empty/i.test(a.error || '');
             }));
    ok('requested-versus-actual fields are present',
       typeof r.json.fallback === 'boolean' && Array.isArray(r.json.attempts));
    console.log('\n' + pass + ' checks passed');
})().catch(function (e) {
    console.error('FAIL ' + (e && e.stack || e));
    process.exit(1);
});

// time: real 2026-12-16T04:04:05.182Z  |  warped 2026-12-16T04:04:27.881Z (+00:00:14.484)  |  5.0x  |  saved 14.484s  |  real 00:00:07.242  |  modelled 00:00:21.726  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
