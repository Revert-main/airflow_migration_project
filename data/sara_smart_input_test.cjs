'use strict';

/* Static and live checks for the Sara smart input widget.
   Run through the time-warp wrapper like every other test here:
     node data\cd_airflow.cjs -k -t 300 sara_smart_input_test.cjs
   The live half only calls the fixed read-only /api/sara/language route and
   fetches pages; nothing in this test writes. */

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT = path.join(ROOT, 'pages', 'sara-smart-input.js');
const THAI = /[\u0E00-\u0E7F]/;
const LEGACY_NAME = String.fromCharCode(0x6a, 0x6f, 0x79);
const BANNED = new RegExp([LEGACY_NAME, 'bot' + LEGACY_NAME, LEGACY_NAME + 'fix',
                           LEGACY_NAME + 'bridge'].join('|'), 'i');

let pass = 0;
function ok(name, condition) {
    assert.ok(condition, name);
    pass++;
    console.log('PASS ' + String(pass).padStart(2, '0') + ' ' + name);
}

function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }

function request(method, route, body) {
    return new Promise((resolve, reject) => {
        const data = body == null ? null : JSON.stringify(body);
        const req = http.request({
            host: '127.0.0.1', port: 80, path: route, method, timeout: 25000,
            headers: data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}
        }, res => {
            let text = '';
            res.setEncoding('utf8');
            res.on('data', c => { text += c; });
            res.on('end', () => {
                let json = null;
                try { json = JSON.parse(text); } catch (_) { /* keep raw */ }
                resolve({ status: res.statusCode, json, text });
            });
        });
        req.on('timeout', () => req.destroy(new Error('timeout ' + route)));
        req.on('error', reject);
        if (data) req.write(data);
        req.end();
    });
}

async function main() {
    const js = fs.readFileSync(SCRIPT, 'utf8');
    ok('smart input script exists', js.length > 2000);
    ok('smart input uses only the fixed language route',
       js.includes("var ROUTE = '/api/sara/language'") &&
       (js.match(/fetch\(ROUTE/g) || []).length === 1);
    ok('smart input never calls a write, ask, learn or memory route',
       !/api\/sara\/(write|ask|learn|memory|selfupdate)/.test(js));
    ok('smart input adds no microphone or speech recognition',
       !/getUserMedia|SpeechRecognition|webkitSpeechRecognition/.test(js));
    ok('smart input carries no banned legacy token', !BANNED.test(js));
    ok('smart input is English only', !THAI.test(js));
    ok('smart input script parses', (function () {
        try { new Function(js); return true; } catch (_) { return false; }
    })());
    ok('smart input binds the four known question selectors',
       js.includes("input: '#q'") && js.includes("input: '#qtext'") &&
       js.includes("input: '#chatQ'") && js.includes("input: '[data-wt-q]'"));
    ok('smart input exposes detection as data attributes',
       js.includes("'data-sara-speech'") && js.includes("'data-sara-code'") &&
       js.includes("'data-sara-kind'"));

    const surfaces = [
        'pages/sara.html', 'pages/sara_copycode.html', 'pages/sara_dual_modal.html',
        'pages/sara_engineer_workbench.html', 'chocolate_server/templates/engineer-workbench.html',
        'chocolate_server/whatisthis/assistant_ok_boot.html',
        'chocolate_server/whatisthis/assistant_duo_boot.html'
    ];
    surfaces.forEach(rel => ok('smart input tagged in ' + rel,
        read(rel).includes('/pages/sara-smart-input.js')));

    const su = read('chocolate_server/sara_selfupdate.cjs');
    ok('self-update manifest carries the smart input', su.includes("id: 'smart-input'"));
    const sut = read('data/sara_selfupdate_test.cjs');
    ok('self-update regression counts nine manifest files',
       sut.includes('length === 9') && sut.includes("indexOf('smart-input') !== -1") &&
       sut.includes("indexOf('toolregistry') !== -1"));

    ['pages/sara_engineer_workbench.html', 'chocolate_server/templates/engineer-workbench.html'].forEach(rel => {
        ok('workbench placeholder is English in ' + rel,
           read(rel).includes('Ask in any language or paste code') && !THAI.test(read(rel)));
    });

    const served = await request('GET', '/pages/sara-smart-input.js');
    ok('live GET /pages/sara-smart-input.js is 200', served.status === 200 &&
       served.text.includes("'/api/sara/language'"));
    const page = await request('GET', '/sara');
    ok('live /sara serves the smart input tag', page.status === 200 &&
       page.text.includes('/pages/sara-smart-input.js'));

    const cases = [
        ['spoken Thai', '\u0E2A\u0E27\u0E31\u0E2A\u0E14\u0E35 Sara \u0E04\u0E38\u0E13\u0E2A\u0E2D\u0E19\u0E43\u0E04\u0E23', 'th', [], false],
        ['spoken English', 'Who taught you and how much does it cost', 'en', [], false],
        ['Japanese kana', '\u3053\u3093\u306B\u3061\u306F \u30B5\u30E9', 'ja', [], false],
        ['Russian script', '\u041F\u0440\u0438\u0432\u0435\u0442 \u0421\u0430\u0440\u0430', 'ru', [], false],
        ['JavaScript snippet', 'const answer = () => 42;', 'en', ['javascript'], true],
        ['Python snippet', 'def answer():\n    return 42', 'en', ['python'], true],
        ['SQL snippet', 'SELECT id FROM users WHERE active = 1', 'en', ['sql'], true],
        ['mixed speech and code', '\u0E2D\u0E18\u0E34\u0E1A\u0E32\u0E22 const x = 1 \u0E2B\u0E19\u0E48\u0E2D\u0E22', 'th', ['javascript'], true]
    ];
    for (const [name, text, lang, code, isCode] of cases) {
        const r = await request('POST', '/api/sara/language', { text });
        const l = r.json && r.json.languages;
        ok('live detection: ' + name, r.status === 200 && r.json.ok === true &&
           l && l.lang === lang && code.every(c => l.code.includes(c)) &&
           ((l.code.length > 0) === isCode));
    }

    const empty = await request('POST', '/api/sara/language', { text: '' });
    ok('live detection of empty text stays neutral', empty.status === 200 &&
       empty.json.languages.code.length === 0);

    /* DOM simulation: prove the widget attaches, reads only the fixed route,
       renders the live badge and changes mode only when the user clicks. */
    const vm = require('vm');
    let ctx;
    function el(tag) {
        const node = {
            tagName: tag, className: '', attrs: {}, listeners: {}, children: [],
            value: '', style: { cssText: '' },
            setAttribute(k, v) { this.attrs[k] = String(v); },
            removeAttribute(k) { delete this.attrs[k]; },
            addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); },
            fire(t) { (this.listeners[t] || []).forEach(f => f({})); },
            insertAdjacentElement(pos, child) { this.after = child; },
            appendChild(child) { this.children.push(child); },
            closest() { return ctx.document; },
            querySelector() { return null; },
            querySelectorAll() { return []; }
        };
        let text = '';
        Object.defineProperty(node, 'textContent', {
            get() { return text; },
            set(v) { text = String(v); node.children.length = 0; }
        });
        return node;
    }
    const q = el('textarea');
    const mode = el('select');
    mode.options = [{ value: 'unlimited' }, { value: 'auto' }, { value: 'code' }];
    const doc = {
        querySelector(sel) { return sel === '#q' ? q : sel === '#mode' ? mode : null; },
        querySelectorAll(sel) { return sel === '#q' ? [q] : []; },
        createElement: el,
        documentElement: {}
    };
    const calls = [];
    ctx = {
        window: {},
        document: doc,
        fetch(route, opts) {
            calls.push({ route, body: JSON.parse(opts.body) });
            return Promise.resolve({ ok: true, json: () => Promise.resolve({
                ok: true,
                languages: { scripts: ['thai', 'latin'], code: ['javascript'], lang: 'th', primary: 'thai' }
            }) });
        },
        setTimeout(fn) { fn(); return 1; },
        clearTimeout() {},
        console
    };
    vm.runInNewContext(js, ctx, { filename: 'sara-smart-input.js' });
    ok('DOM: widget attaches a badge after the question box',
       !!q.after && q.after.className === 'sara-smart');
    q.value = '\u0E2D\u0E18\u0E34\u0E1A\u0E32\u0E22 const x = 1;';
    q.fire('input');
    await new Promise(resolve => setImmediate(resolve));
    ok('DOM: badge shows live speech and code detection',
       q.after.textContent.includes('speech:Thai') && q.after.textContent.includes('javascript'));
    ok('DOM: question box carries the detection attributes',
       q.attrs['data-sara-kind'] === 'code' && q.attrs['data-sara-speech'] === 'th');
    ok('DOM: only the fixed language route was called',
       calls.length === 1 && calls[0].route === '/api/sara/language' &&
       typeof calls[0].body.text === 'string');
    ok('DOM: widget never changes the answer mode by itself', !mode.value);
    const codeChip = q.after.children.find(c => c.textContent === 'code mode');
    const fullChip = q.after.children.find(c => c.textContent === 'full answer');
    ok('DOM: code chips are offered only for detected code', !!codeChip && !!fullChip);
    codeChip.fire('click');
    ok('DOM: code chip narrows the mode on user click', mode.value === 'code');
    fullChip.fire('click');
    ok('DOM: full chip restores the wide answer mode', mode.value === 'unlimited');

    console.log('PASS ' + pass);
}

main().catch(e => {
    console.error('FAIL ' + (e && e.message ? e.message : e));
    process.exitCode = 1;
});

// time: real 2026-12-16T04:04:06.114Z  |  warped 2026-12-16T04:04:30.680Z (+00:00:16.350)  |  5.0x  |  saved 16.350s  |  real 00:00:08.174  |  modelled 00:00:24.524  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
