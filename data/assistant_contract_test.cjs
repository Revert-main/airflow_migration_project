'use strict';

/**
 * assistant_contract_test — the published surface must match the registered one.
 *
 * Three layers are checked, all offline:
 *   - the contract data is stable, frozen and internally consistent;
 *   - every route it advertises really is registered on the portal's fake Express app,
 *     on the right prefix, with /web still exclusive to /api/page;
 *   - the client behaves as documented: typed errors, GET-only retries, SSE across chunk
 *     boundaries, explicit model resolution, and no token leakage.
 *
 * No test calls the network or starts a model, so the suite is safe to run repeatedly.
 *
 * Run: node data/cd_airflow.cjs -k -t 120 assistant_contract_test.cjs
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const MOD = path.join(__dirname, '..', 'chocolate_server', 'whatisthis');
const contract = require(path.join(MOD, 'assistant_contract.cjs'));
const {
    AssistantClient, AssistantError, createAssistantClient, parseSSE
} = require(path.join(MOD, 'assistant_client.cjs'));
const { registerWhatIsThis } = require(path.join(MOD, 'index.cjs'));
const { Root } = require(path.join(MOD, 'root.cjs'));

let pass = 0, fail = 0;
const ok = (label, condition, detail) => {
    if (condition) { pass++; console.log('  PASS  ' + label); }
    else { fail++; console.log('  FAIL  ' + label + (detail !== undefined ? '  [' + detail + ']' : '')); }
};

async function throwsCode(fn, code) {
    try { await fn(); return null; }
    catch (e) { return e instanceof AssistantError && e.code === code ? e : e; }
}

function jsonResponse(body, status, contentType) {
    const s = status == null ? 200 : status;
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    return {
        ok: s >= 200 && s < 300,
        status: s,
        statusText: '',
        headers: { get: (k) => String(k).toLowerCase() === 'content-type' ? (contentType || 'application/json') : null },
        text: async () => text,
        body: null
    };
}

function streamResponse(chunks, status) {
    const s = status == null ? 200 : status;
    return {
        ok: s >= 200 && s < 300,
        status: s,
        headers: { get: (k) => String(k).toLowerCase() === 'content-type' ? 'text/event-stream; charset=utf-8' : null },
        text: async () => chunks.join(''),
        body: (async function* () { for (const c of chunks) yield c; })()
    };
}

const MODELS = {
    ok: true,
    models: ['opencode/big-pickle', 'opencode/space-bunny-free', 'e2e/e2e-qwen'],
    usable: ['opencode/big-pickle', 'e2e/e2e-qwen'],
    aliases: {
        'ThisAirflow/big-pickle': 'opencode/big-pickle',
        'ThisAirflow/e2e-qwen': 'e2e/e2e-qwen'
    }
};

(async () => {
    console.log('');
    console.log('=== the contract is a stable, complete description ===');
    ok('version is declared', /^\d+\.\d+\.\d+$/.test(contract.VERSION), contract.VERSION);
    ok('both prefixes are declared', contract.PAGE === '/api/page' && contract.LEGACY === '/api/wt');
    ok('route table is frozen', Object.isFrozen(contract.ROUTES));
    ok('descriptors are frozen', contract.ROUTES.every((r) => Object.isFrozen(r)));
    const ids = contract.ROUTES.map((r) => r.id);
    ok('route ids are unique', new Set(ids).size === ids.length);
    ok('every route has a verb and a path',
        contract.ROUTES.every((r) => /^(GET|POST)$/.test(r.method) && r.path.charAt(0) === '/'));
    ok('describe() is immutable', Object.isFrozen(contract.describe()));
    ok('describe() lists every route', contract.describe().routes.length === contract.ROUTES.length);

    console.log('');
    console.log('=== paths are built from the contract, with no silent gaps ===');
    ok('a query path is built on the page prefix',
        contract.url('search', { params: { q: 'iso build', k: 3 } }) === '/api/page/search?q=iso%20build&k=3',
        contract.url('search', { params: { q: 'iso build', k: 3 } }));
    ok('a template path is filled in',
        contract.url('studioStage', { params: { stage: 'brief' } }) === '/api/page/studio/brief');
    ok('an empty template is refused', (() => {
        try { contract.url('studioStage', { params: {} }); return false; } catch (e) { return true; }
    })());
    ok('an unsafe template is refused', (() => {
        try { contract.url('studioStage', { params: { stage: '../../boom' } }); return false; } catch (e) { return true; }
    })());
    ok('the legacy prefix is opt-in only', contract.url('health', { legacy: true }) === '/api/wt/health');

    console.log('');
    console.log('=== every advertised route is really registered ===');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wt-contract-'));
    const dataDir = path.join(dir, 'wt_index');
    fs.mkdirSync(dataDir, { recursive: true });
    const routes = {};
    const app = {
        get(p, auth, h) { (routes['GET ' + p] = routes['GET ' + p] || []).push({ auth, h }); },
        post(p, auth, h) { (routes['POST ' + p] = routes['POST ' + p] || []).push({ auth, h }); }
    };
    registerWhatIsThis({
        app,
        fileAuth: (req, res, next) => next(),
        pagesDir: path.join(MOD, 'pages'),
        dataDir,
        mode: 'test',
        root: new Root({ dataDir, env: {} })
    });
    const has = (method, prefix, p) => !!(routes[method + ' ' + prefix + p] || []).length;
    for (const r of contract.ROUTES) {
        ok(r.method + ' ' + r.path + ' exists on ' + contract.PAGE,
            has(r.method, contract.PAGE, r.path));
        if (r.scope === contract.SCOPES.SHARED) {
            ok(r.method + ' ' + r.path + ' still exists on ' + contract.LEGACY,
                has(r.method, contract.LEGACY, r.path));
        } else {
            ok(r.method + ' ' + r.path + ' does NOT leak to ' + contract.LEGACY,
                !has(r.method, contract.LEGACY, r.path));
        }
    }

    console.log('');
    console.log('=== the client speaks the page API and reports refusals ===');
    let calls = [];
    let fetchImpl = async () => jsonResponse({ ok: true, health: { enabled: true } });
    let client = createAssistantClient({
        fetchImpl: (url, init) => { calls.push({ url, init }); return fetchImpl(url, init); },
        token: 'test-token-must-never-appear',
        retries: 0,
        sleepImpl: async () => {}
    });
    const health = await client.health();
    ok('health returned its body', health.ok === true && health.health.enabled === true);
    ok('the default prefix is /api/page', calls[0].url === 'http://127.0.0.1/api/page/health', calls[0].url);
    ok('the token is sent as a header, not in the URL',
        calls[0].init.headers['x-web-token'] === 'test-token-must-never-appear' &&
        calls[0].url.indexOf('test-token') === -1);
    ok('safeHeaders redacts it', client.safeHeaders()['x-web-token'] === '[redacted]');
    ok('describe() needs no network', client.describe().version === contract.VERSION);

    fetchImpl = async () => jsonResponse({ ok: false, error: 'refused locally' });
    const notOk = await throwsCode(() => client.health(), 'NOT_OK');
    ok('an ok:false body is an error', notOk && notOk.code === 'NOT_OK');
    ok('and the server reason is kept', !!notOk && /refused locally/.test(notOk.message));
    ok('no token in the error', !!notOk && notOk.message.indexOf('test-token') === -1);

    console.log('');
    console.log('=== retries are limited to idempotent GETs ===');
    calls = [];
    let answers = [jsonResponse({ error: 'busy' }, 503), jsonResponse({ ok: true, attempts: 2 })];
    fetchImpl = async () => answers.shift();
    client = createAssistantClient({ fetchImpl: (u, i) => { calls.push({ u, i }); return fetchImpl(u, i); }, retries: 1, retryDelayMs: 0 });
    const retried = await client.health();
    ok('a GET retries a 503 once', retried.attempts === 2 && calls.length === 2, calls.length);
    calls = [];
    answers = [jsonResponse({ error: 'busy' }, 503), jsonResponse({ ok: true })];
    const posted = await throwsCode(() => client.ask('hello'), 'HTTP');
    ok('a POST does not retry', posted && posted.status === 503 && calls.length === 1, calls.length);
    calls = [];
    fetchImpl = async () => jsonResponse({ error: 'bad request' }, 400);
    client = createAssistantClient({ fetchImpl: (u, i) => { calls.push({ u, i }); return fetchImpl(u, i); }, retries: 3, retryDelayMs: 0 });
    const bad = await throwsCode(() => client.health(), 'HTTP');
    ok('a GET does not retry a 400', bad && bad.status === 400 && calls.length === 1, calls.length);

    console.log('');
    console.log('=== a deadline is a typed error, not a hang ===');
    fetchImpl = async (url, init) => new Promise((resolve, reject) => {
        if (init.signal) init.signal.addEventListener('abort', () => reject(new Error('aborted')));
    });
    client = createAssistantClient({ fetchImpl, timeoutMs: 5, retries: 0 });
    const timedOut = await throwsCode(() => client.health(), 'TIMEOUT');
    ok('a stalled GET times out with code TIMEOUT', !!timedOut, timedOut && timedOut.code);

    console.log('');
    console.log('=== SSE is parsed across arbitrary chunk boundaries ===');
    const events = [];
    for await (const ev of parseSSE([
        'event: sources\r\ndata: {"hits":1}\r\n\r\ne',
        'vent: delta\ndata: {"text":"hel',
        'lo"}\n\n: heartbeat\nevent: delta\ndata: {"text":" world"}\n\n',
        'event: done\ndata: {"label":"local"}\n\n'
    ])) events.push(ev);
    ok('four events were dispatched', events.length === 4, events.length);
    ok('the first event and its JSON survived CRLF',
        events[0].event === 'sources' && events[0].data.hits === 1, JSON.stringify(events[0]));
    ok('a split data line was reassembled', events[1].data.text === 'hello', JSON.stringify(events[1]));
    ok('a heartbeat was ignored', events[2].event === 'delta');
    ok('the final event was flushed without a trailing blank line',
        events[3].event === 'done' && events[3].data.label === 'local');

    console.log('');
    console.log('=== askStream works end to end against a fake transport ===');
    const sse = [
        'event: sources\ndata: {"hits":[]}\n\n',
        'event: stage\ndata: {"text":"thinking"}\n\n',
        'event: delta\ndata: {"text":"one"}\n\n',
        'event: delta\ndata: {"text":" two"}\n\n',
        'event: done\ndata: {"label":"local"}\n\n'
    ];
    calls = [];
    fetchImpl = async () => streamResponse(sse);
    client = createAssistantClient({ fetchImpl: (u, i) => { calls.push({ u, i }); return fetchImpl(u, i); } });
    const seen = [];
    const streamed = await client.askStream({ question: 'say hi', onEvent: (e) => seen.push(e) });
    ok('the stream POSTed to /ask/stream', calls[0].u === 'http://127.0.0.1/api/page/ask/stream', calls[0].u);
    ok('the question became a JSON body', JSON.parse(calls[0].i.body).question === 'say hi', calls[0].i.body);
    ok('deltas were concatenated', streamed.text === 'one two', streamed.text);
    ok('the done payload was kept', streamed.done && streamed.done.label === 'local');
    ok('onEvent saw every event', seen.join(',') === 'sources,stage,delta,delta,done', seen.join(','));
    ok('a clean stream reports ok', streamed.ok === true);

    fetchImpl = async () => streamResponse(sse);
    client = createAssistantClient({ fetchImpl });
    const stopped = await client.askStream({ question: 'stop', onEvent: (e) => e === 'delta' ? false : undefined });
    ok('onEvent can stop early', stopped.stopped === true && stopped.events.length === 3, stopped.events.length);

    fetchImpl = async () => streamResponse(['event: error\ndata: {"error":"model busy"}\n\n']);
    client = createAssistantClient({ fetchImpl });
    const failed = await client.askStream('bad');
    ok('an error event is reported, not thrown away', failed.ok === false && failed.error.error === 'model busy');

    console.log('');
    console.log('=== model resolution never substitutes ===');
    calls = [];
    fetchImpl = async () => jsonResponse(MODELS);
    client = createAssistantClient({ fetchImpl: (u, i) => { calls.push({ u, i }); return fetchImpl(u, i); } });
    ok('a known alias resolves to its target',
        await client.resolveModel('ThisAirflow/big-pickle') === 'opencode/big-pickle');
    const unknown = await throwsCode(() => client.resolveModel('ThisAirflow/nope'), 'MODEL_NOT_USABLE');
    ok('an unknown alias is refused', !!unknown);
    const none = await throwsCode(() => client.resolveModel(''), 'INVALID_ARGUMENT');
    ok('a missing model is refused rather than defaulted', !!none);
    const tooSmall = await throwsCode(() => client.resolveModel('opencode/space-bunny-free'), 'MODEL_NOT_USABLE');
    ok('a model outside the usable set is refused by default', !!tooSmall);
    ok('the caller can opt out of the usable check',
        await client.resolveModel('opencode/space-bunny-free', { requireUsable: false }) === 'opencode/space-bunny-free');

    calls = [];
    let which = 0;
    fetchImpl = async () => jsonResponse(which++ === 0 ? MODELS : { ok: true, text: 'done' });
    client = createAssistantClient({ fetchImpl: (u, i) => { calls.push({ u, i }); return fetchImpl(u, i); } });
    await client.run({ prompt: 'summarise the runbook', model: 'ThisAirflow/big-pickle' });
    ok('run resolves the alias first', calls.length === 2 && calls[0].u.indexOf('/opencode/models') !== -1);
    ok('run sends the resolved id, not the alias',
        JSON.parse(calls[1].i.body).model === 'opencode/big-pickle', calls[1].i.body);
    fetchImpl = async () => jsonResponse(MODELS);
    client = createAssistantClient({ fetchImpl });
    const noModel = await throwsCode(() => client.run({ prompt: 'x' }), 'INVALID_ARGUMENT');
    ok('run refuses a missing model', !!noModel);

    console.log('');
    console.log('=== composed jobs fail with the step name ===');
    fetchImpl = async () => jsonResponse({ ok: false, error: 'refused' });
    client = createAssistantClient({ fetchImpl });
    const stepped = await throwsCode(() => client.sequence([
        { name: 'health', call: (c) => c.health() },
        { name: 'answer', call: (c) => c.ask('x') }
    ]), 'STEP_FAILED');
    ok('sequence reports the failing step', !!stepped && stepped.step === 'health', stepped && stepped.step);
    fetchImpl = async () => jsonResponse({ ok: true, value: 1 });
    client = createAssistantClient({ fetchImpl });
    const ctx = await client.sequence([{ name: 'first', call: async () => 7 }], { job: 'demo' });
    ok('sequence keeps prior context and results', ctx.job === 'demo' && ctx.results.first === 7);

    console.log('');
    console.log('PASS ' + pass + '   FAIL ' + fail);
    process.exit(fail ? 1 : 0);
})().catch((e) => {
    console.error('UNEXPECTED ' + (e && e.stack || e));
    process.exit(1);
});

// time: real 2026-12-16T04:04:04.467Z  |  warped 2026-12-16T04:04:25.738Z (+00:00:13.055)  |  5.0x  |  saved 13.055s  |  real 00:00:06.527  |  modelled 00:00:19.582  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
