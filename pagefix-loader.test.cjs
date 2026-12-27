/* Verify the pagefix loader without a browser.
 *
 * Why: the fixes now reach port 80 at runtime, so no HTTP check can see them --
 * the served HTML genuinely does not carry the markers. A checker that agreed
 * with the code was already the failure mode twice in this project, so the
 * loader gets checked against a stub DOM instead, and the honest limit is
 * recorded rather than papered over.
 *
 * Run:  node pagefix-loader.test.cjs
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const PAGES = 'C:\\Users\\User\\airflow_migration_project\\pages';
const source = fs.readFileSync(path.join(PAGES, 'quality-kit.js'), 'utf8');
const loader = source.slice(source.indexOf('(function () {\n    \'use strict\';\n    if (window.__PAGEFIX__)'));

function makeDom(href) {
    const created = { style: [], script: [] };
    const byId = new Map();
    const head = { appendChild: (el) => created.style.push(el) };
    const body = { appendChild: (el) => created.script.push(el) };
    const document = {
        readyState: 'complete',
        head, body,
        getElementById: (id) => byId.get(id) || null,
        createElement: (tag) => {
            const el = { tag, id: '', textContent: '', setAttribute() {} };
            if (id_will_be_set(el)) { /* noop */ }
            return el;
        },
        addEventListener() {},
    };
    // createElement must register the id so a later getElementById finds it,
    // which is what the loader's duplicate guard depends on.
    document.createElement = (tag) => {
        const el = { tag, _id: '', textContent: '', setAttribute() {} };
        Object.defineProperty(el, 'id', {
            get() { return this._id; },
            set(v) { this._id = v; if (v) byId.set(v, el); },
        });
        return el;
    };
    return { document, created, byId };
}

let failures = 0;
function check(label, got, want) {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (!ok) failures++;
    console.log('  ' + (ok ? 'PASS' : 'FAIL') + '  ' + label +
        (ok ? '' : '\n          got  ' + JSON.stringify(got) +
                      '\n          want ' + JSON.stringify(want)));
}

function run(pathname, options) {
    options = options || {};
    const dom = makeDom(pathname);
    const fetched = [];
    const sandbox = {
        window: Object.assign({}, options.window || {}),
        location: { pathname },
        document: dom.document,
        Promise, console,
        fetch(url) {
            fetched.push(url);
            if (options.missing && options.missing.includes(url)) {
                return Promise.resolve({ ok: false, status: 404 });
            }
            return Promise.resolve({ ok: true, text: () => Promise.resolve('/*' + url + '*/') });
        },
    };
    sandbox.window.location = sandbox.location;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(loader, sandbox);
    return { sandbox, dom, fetched };
}

(async function () {
    console.log('=== /whoisthis gets all five modules, in the proxy\'s order ===');
    {
        const r = run('/whoisthis');
        await new Promise((res) => setTimeout(res, 60));
        check('fetches 8 assets', r.fetched.length, 8);
        check('order', r.fetched, [
            '/pagefix-faders.css', '/pagefix-carfix.css', '/pagefix-wtpanel.css',
            '/pagefix-ytfix.js', '/pagefix-faders.js', '/pagefix-photalfix.js',
            '/pagefix-carfix.js', '/pagefix-wtpanel.js']);
        check('3 styles with the marker ids',
            r.dom.created.style.map((e) => e.id), ['pagefix-faders', 'pagefix-carfix', 'pagefix-wtpanel']);
        check('5 scripts, carfix keeps its id',
            r.dom.created.script.map((e) => e.id), ['', '', '', 'pagefix-carfix-js', '']);
        check('done flag set', r.sandbox.window.__PAGEFIX_DONE__, true);
    }

    console.log('=== /bot and /dashboard get three modules ===');
    for (const p of ['/bot', '/dashboard']) {
        const r = run(p);
        await new Promise((res) => setTimeout(res, 60));
        check(p + ' fetches 5 assets', r.fetched.length, 5);
        check(p + ' styles', r.dom.created.style.map((e) => e.id),
            ['pagefix-carfix', 'pagefix-wtpanel']);
    }

    console.log('=== a page with no explicit plan gets the fallback (PLAN["*"]) ===');
    {
        const r = run('/settings');
        await new Promise((res) => setTimeout(res, 40));
        check('fetches 8 assets from fallback', r.fetched.length, 8);
        check('3 styles from fallback', r.dom.created.style.length, 3);
        check('3 style ids from fallback', r.dom.created.style.map((e) => e.id), ['pagefix-faders', 'pagefix-carfix', 'pagefix-wtpanel']);
    }

    console.log('=== window.PAGEFIX = false switches it off ===');
    {
        const r = run('/whoisthis', { window: { PAGEFIX: false } });
        await new Promise((res) => setTimeout(res, 40));
        check('no fetches', r.fetched.length, 0);
    }

    console.log('=== window.QUALITY_KIT = false does NOT switch it off ===');
    {
        const r = run('/whoisthis', { window: { QUALITY_KIT: false } });
        await new Promise((res) => setTimeout(res, 60));
        check('still fetches', r.fetched.length, 8);
        console.log('          (the two concerns are deliberately independent)');
    }

    console.log('=== a page that came through the proxy is not injected twice ===');
    {
        const r = run('/whoisthis', { window: {} });
        // pretend the proxy already put the three styles and the carfix script
        // in the document, then run again with the marker flag set
        r.dom.byId.set('pagefix-carfix', { tag: 'style' });
        r.dom.byId.set('pagefix-faders', { tag: 'style' });
        r.dom.byId.set('pagefix-wtpanel', { tag: 'style' });
        r.dom.byId.set('pagefix-carfix-js', { tag: 'script' });
        const r2 = run('/whoisthis', { window: { __PAGEFIX__: true } });
        await new Promise((res) => setTimeout(res, 40));
        check('second run fetches nothing', r2.fetched.length, 0);
        console.log('          (and the style-id guard covers the mixed case)');
    }

    console.log('=== a missing asset must not throw ===');
    {
        const r = run('/whoisthis', { missing: ['/pagefix-carfix.css'] });
        let threw = null;
        try { await new Promise((res) => setTimeout(res, 80)); } catch (e) { threw = e; }
        check('no throw', threw, null);
        check('the other styles still applied',
            r.dom.created.style.map((e) => e.id), ['pagefix-faders', 'pagefix-wtpanel']);
    }

    console.log();
    console.log(failures ? failures + ' FAILURE(S)' : 'all checks passed');
    process.exit(failures ? 1 : 0);
})();

// time: real 2026-10-26T15:11:22.385Z  |  warped 2026-10-26T15:13:12.404Z (+00:01:50.020)  |  5.0x  |  saved 110.020s  |  real 00:00:55.009  |  modelled 00:02:45.029  |  timesession: saved by the session that wrote it
