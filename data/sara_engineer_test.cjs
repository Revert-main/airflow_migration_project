'use strict';

/* Guards the /assistant/sara engineer redesign: an explicit default catalogue,
   a bounded measurement runner with fixed probe ids, and the live routes/page
   that actually use them. Run through the time warp:
     node data/cd_airflow.cjs -k -t 300 sara_engineer_test.cjs

   The unit half injects a fake fetcher so a slow dependency cannot decide
   whether the guard passes. The live half measures the real portal once. */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const defaults = require('../chocolate_server/sara_engineer_defaults.cjs');
const measure = require('../chocolate_server/sara_measure.cjs');

const ROOT = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
function ok(label, fn) {
    try { fn(); pass++; console.log('  PASS  ' + label); }
    catch (e) { fail++; console.log('  FAIL  ' + label + '  [' + e.message + ']'); }
}
async function okAsync(label, fn) {
    try { await fn(); pass++; console.log('  PASS  ' + label); }
    catch (e) { fail++; console.log('  FAIL  ' + label + '  [' + e.message + ']'); }
}

const cat = defaults.catalog();
const settings = require('../chocolate_server/sara_settings.cjs');

console.log('=== engineer default catalogue ===');
ok('catalogue reports a versioned profile and effective values', () => {
    assert.strictEqual(cat.ok, true);
    assert.ok(/^engineer-/.test(cat.profile.id));
    assert.ok(cat.count > 20);
    assert.strictEqual(Object.keys(cat.values).length, cat.entries.length);
});
ok('every assistant panel has a default', () => {
    for (const id of settings.PANEL_IDS) {
        assert.ok(cat.entries.some(e => e.id === 'panel_' + id), 'missing panel_' + id);
    }
});
ok('safety invariant cannot be turned off', () => {
    assert.strictEqual(cat.values.owner_first, true);
    assert.ok(cat.invariants.some(s => /owner_first is always true/.test(s)));
});
ok('no secret-looking key or value is served', () => {
    const p = /token|password|secret|api[_-]?key|credential/i;
    for (const e of cat.entries) {
        assert.ok(!p.test(e.id), 'key ' + e.id);
        assert.ok(!(typeof e.value === 'string' && p.test(e.value)), 'value of ' + e.id);
    }
});
ok('every entry carries a reason and a source', () => {
    for (const e of cat.entries) {
        assert.ok(e.why && e.why.length > 12, e.id + ' has no reason');
        assert.ok(e.source && e.source.length > 8, e.id + ' has no source');
    }
});

console.log('=== fixed measurement door ===');
ok('defaults are core / 8s / four workers / zero retries', () => {
    const v = measure.validate({});
    assert.deepStrictEqual([v.group, v.timeoutMs, v.concurrency], ['core', 8000, 4]);
    assert.strictEqual(defaults.ENGINEER.measure_retries, 0);
});
ok('a caller URL is never accepted as a probe id', () => {
    for (const bad of ['http://127.0.0.1:8193/health', '/api/sara/ask?x=1', 'C:\\sara']) {
        const v = measure.validate({ id: bad });
        assert.strictEqual(v.ok, undefined);
        assert.strictEqual(v.error, 'unknown probe id');
    }
});
ok('unknown groups, long timeouts and high worker counts are refused', () => {
    assert.strictEqual(measure.validate({ group: 'all' }).error, 'unknown group');
    assert.strictEqual(measure.validate({ timeoutMs: 120000 }).error, 'timeout must be 1000..60000 ms');
    assert.strictEqual(measure.validate({ concurrency: 99 }).error, 'concurrency must be 1..8');
});

function fakeResponse(url) {
    const body = {
        'http://127.0.0.1:80/tools/health': { ok: true, ports: [], health: { cpus: 8 } },
        'http://127.0.0.1:80/api/sara/settings': { ok: true, keys: [], settings: { owner_first: true } },
        'http://127.0.0.1:80/api/sara/workbench/tools': { ok: true, total: 42, catalogs: [] },
        'http://127.0.0.1:80/api/sara/workbench/models': { ok: true, sets: [], modelCount: 10, duplicateKeys: [] },
        'http://127.0.0.1:80/api/sara/workbench/memory': { ok: true, total: 3, stores: [] },
        'http://127.0.0.1:80/assistant/sara': null
    };
    if (!(url in body)) throw new Error('unexpected target ' + url);
    const text = url.endsWith('/assistant/sara')
        ? '<html>sara_engineer_workbench</html>' : JSON.stringify(body[url]);
    return { status: 200, text: async () => text };
}

(async () => {
    console.log('=== measurement runner (injected fetcher) ===');
    let active = 0, peak = 0, calls = 0;
    const tracked = async (url) => {
        calls++; active++; peak = Math.max(peak, active);
        await new Promise(r => setImmediate(r));
        const r = fakeResponse(url); active--; return r;
    };
    await okAsync('core group runs six fixed probes with bounded workers', async () => {
        const out = await measure.run({ fetcher: tracked, concurrency: 2 });
        assert.strictEqual(out.accepted, true);
        assert.strictEqual(out.probes.length, 6);
        assert.ok(out.probes.every(p => p.ok));
        assert.ok(peak <= 2, 'peak ' + peak);
        assert.strictEqual(calls, 6);
        assert.strictEqual(out.summary.passed, 6);
        assert.strictEqual(out.summary.failed, 0);
        assert.ok(out.summary.wall_ms >= 0 && out.summary.p50_ms >= 0);
    });
    await okAsync('one probe by id does not run the others', async () => {
        const before = calls;
        const out = await measure.run({ id: 'sara-tools', fetcher: tracked });
        assert.strictEqual(out.probes.length, 1);
        assert.strictEqual(out.probes[0].id, 'sara-tools');
        assert.strictEqual(calls - before, 1);
        assert.deepStrictEqual(out.probes[0].detail, { total: 42, catalogs: 0 });
    });
    await okAsync('a broken payload is reported, not retried or hidden', async () => {
        const out = await measure.run({ id: 'sara-tools', fetcher: async () => ({
            status: 503, text: async () => 'gateway down' }) });
        assert.strictEqual(out.probes[0].ok, false);
        assert.strictEqual(out.probes[0].http, 503);
        assert.strictEqual(out.summary.failed, 1);
    });
    await okAsync('a thrown dependency error becomes one failed row', async () => {
        const out = await measure.run({ group: 'deps', fetcher: async () => {
            throw new Error('refused'); } });
        assert.strictEqual(out.ok, true);
        assert.strictEqual(out.probes.length, 4);
        assert.ok(out.probes.every(p => !p.ok && /refused/.test(p.detail.reason)));
    });
    await okAsync('full group covers core, deps and the heavy reads', async () => {
        const out = await measure.run({ group: 'full', fetcher: async (url) => {
            const base = fakeResponse(url);
            if (!base) return { status: 200, text: async () => '{"ok":true,"passed":1,"total":1}' };
            return base;
        } });
        assert.strictEqual(out.probes.length, measure.PROBES.length);
        assert.ok(out.probes.some(p => p.id === 'sara-doctor'));
        assert.ok(out.probes.some(p => p.id === 'opencode-gateway'));
    });

    console.log('=== server wiring ===');
    const server = fs.readFileSync(path.join(ROOT, 'chocolate_server', 'server.cjs'), 'utf8');
    const page = fs.readFileSync(path.join(ROOT, 'pages', 'sara_engineer_workbench.html'), 'utf8');
    ok('routes exist and never pass a caller URL into the runner', () => {
        assert.ok(server.includes("app.get('/api/sara/workbench/defaults'"));
        assert.ok(server.includes("app.get('/api/sara/workbench/measure'"));
        assert.ok(server.includes('saraMeasure.run({ group: q.group, id: q.id'));
        assert.ok(!/saraMeasure\.run\(\{[^}]*q\.url/.test(server));
    });
    ok('page reads defaults, applies them and runs measurement', () => {
        for (const needle of ['id="measurePanel"', '/api/sara/workbench/defaults',
            '/api/sara/workbench/measure', "id=\"msApply\"", 'applyEngineerDefaults(', 'runMeasurement()']) {
            assert.ok(page.includes(needle), 'missing ' + needle);
        }
    });
    ok('model test asks with the same field the ask route reads', () => {
        assert.ok(page.includes("{question:'Give one concrete design rule"));
        assert.ok(!page.includes("{q:'Give one concrete design rule"));
    });

    console.log('=== live portal ===');
    const live = async (url, timeout = 90000, headers) => {
        const r = await fetch(url, { headers: headers || undefined, signal: AbortSignal.timeout(timeout) });
        const text = await r.text();
        let j = null; try { j = JSON.parse(text); } catch (_) { /* html */ }
        return { status: r.status, text, json: j };
    };
    /* assistantGate (signin.cjs:59) holds every path under /assistant behind a
     * session or a real web token -- no loopback exemption, on purpose: those
     * POST routes run commands. A bare GET measured 200 + "Sign in - WhatisThis
     * workbench" (5146 B) on 2026-12-10, so the live page check reads an active
     * token from the store the server itself reads (pickMemRoot prefers
     * E:\sara_memory) and sends it as x-web-token -- the header door, never in
     * the URL, so it cannot land in a log line. The token value is not printed. */
    /* Drive letters swap between boots on this box (owner 2026-12-19), and the
     * portal picks ITS auth store by the newest sara_memory\users.json across
     * every drive (server.cjs resolveDataDir). A fixed E: copy therefore tested
     * a token the running server never loads -- measured 2026-12-19: the server
     * was on D:\sara_memory and 57 active E: tokens all answered the sign-in
     * page, while the first D: token opened /assistant/sara. Mirror the
     * server's rule instead of naming a letter. */
    const TOKEN_STORES = (() => {
        const found = [];
        for (const l of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
            const users = l + ':\\sara_memory\\users.json';
            try { found.push({ f: l + ':\\sara_memory\\web_tokens.json', m: fs.statSync(users).mtimeMs }); }
            catch (e) { /* no sara_memory on this letter */ }
        }
        found.sort((a, b) => b.m - a.m);
        const out = found.map(x => x.f);
        out.push(path.join(ROOT, 'infinity_memory', 'web_tokens.json'));
        return out;
    })();
    const webToken = () => {
        for (const f of TOKEN_STORES) {
            try {
                const list = JSON.parse(fs.readFileSync(f, 'utf8'));
                const arr = Array.isArray(list) ? list : [];
                const rec = arr.find(r => r && r.token && r.active);
                if (rec) return rec.token;
            } catch (e) { /* try the next store */ }
        }
        return '';
    };
    await okAsync('live defaults route answers with the catalogue', async () => {
        const r = await live('http://127.0.0.1/api/sara/workbench/defaults');
        assert.strictEqual(r.status, 200);
        assert.strictEqual(r.json.ok, true);
        assert.ok(r.json.count > 20);
        assert.strictEqual(r.json.values.owner_first, true);
    });
    await okAsync('live core measurement returns per-probe timings', async () => {
        const r = await live('http://127.0.0.1/api/sara/workbench/measure?group=core&timeout=15000&concurrency=4');
        assert.strictEqual(r.status, 200);
        assert.strictEqual(r.json.accepted, true);
        assert.strictEqual(r.json.probes.length, 6);
        assert.ok(r.json.probes.every(p => typeof p.ms === 'number' && typeof p.bytes === 'number'));
        assert.ok(r.json.summary.wall_ms > 0);
        assert.strictEqual(r.json.request.retries, 0);
        console.log('    measured ' + r.json.summary.passed + '/' + r.json.summary.total +
            ' probes in ' + r.json.summary.wall_ms + ' ms, p95 ' + r.json.summary.p95_ms + ' ms');
    });
    await okAsync('live page serves the new panels', async () => {
        const tok = webToken();
        assert.ok(tok, 'no active web token found in the stores the server reads');
        const r = await live('http://127.0.0.1/assistant/sara', 90000, { 'x-web-token': tok });
        assert.strictEqual(r.status, 200);
        assert.ok(r.text.includes('id="measurePanel"'));
        assert.ok(r.text.includes('id="msTable"'));
    });

    console.log('  ' + pass + ' passed, ' + fail + ' failed');
    process.exitCode = fail ? 1 : 0;
})().catch(e => {
    console.log('  FAIL  runner crashed  [' + (e && e.message ? e.message : String(e)) + ']');
    process.exitCode = 1;
});

// time: real 2026-12-26T13:03:20.364Z  |  warped 2026-12-26T13:03:21.376Z (+00:00:00.833)  |  5.0x  |  saved 0.833s  |  real 00:00:00.416  |  modelled 00:00:01.249  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
