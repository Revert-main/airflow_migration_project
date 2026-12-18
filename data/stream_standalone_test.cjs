'use strict';

/* The composer streams: it POSTs /ask/stream and reads server-sent events. The dev
 * portal serves that through express, which has writeHead/write/end — but the program
 * the ISO installs is standalone.cjs, whose express-shaped shim used to expose only
 * json/send/redirect. The first writeHead in the stream handler threw, the catch's
 * write threw too, and the catch's end threw last: one hung request per question and
 * one FATAL line in the log, while the page spun forever.
 *
 * This drives the real route table (makeApp) with the real shim (makeRes) over a fake
 * socket, so the shape the product serves is the shape tested — a unit test against a
 * hand-written res would pass just as happily if the shim stayed broken, which is the
 * failure this file exists to catch. No network, no model, no index build beyond an
 * empty temp dir: the questions asked are the ones answered before any of those.
 *
 * Run: node data/cd_airflow.cjs -t 120 stream_standalone_test.cjs */

const fs = require('fs');
const os = require('os');
const path = require('path');

const MOD = path.join(__dirname, '..', 'chocolate_server', 'whatisthis');
const { makeApp, makeRes } = require(path.join(MOD, 'standalone.cjs'));
const { registerWhatIsThis, PREFIX, PAGE } = require(path.join(MOD, 'index.cjs'));
const { Root } = require(path.join(MOD, 'root.cjs'));

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  PASS  ' + l); }
    else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
};

/* A raw socket stand-in: records what the shim sends through. */
const makeRaw = () => {
    const raw = {
        head: null,
        chunks: [],
        ended: false,
        endArg: undefined,
        writeHead(code, headers) { raw.head = { code, headers }; },
        write(c) { raw.chunks.push(String(c)); },
        end(d) { raw.ended = true; raw.endArg = d; }
    };
    return raw;
};

const sseEvents = (raw) => {
    const frames = raw.chunks.join('').split('\n\n').filter(Boolean);
    const out = [];
    for (const f of frames) {
        const ev = (f.match(/^event: (.+)$/m) || [])[1];
        const dt = (f.match(/^data: (.+)$/m) || [])[1];
        if (!ev || dt === undefined) continue;
        try { out.push({ event: ev, data: JSON.parse(dt) }); }
        catch (e) { out.push({ event: ev, data: dt, broken: true }); }
    }
    return out;
};

/* Drives one request through the real table + the real shim. (Built inline per case
   below, because the raw socket is the thing asserted on.) */

(async () => {
    console.log('');
    console.log('=== the shim speaks streaming ===');
    const raw0 = makeRaw();
    const shim = makeRes(raw0);
    ok('writeHead exists', typeof shim.writeHead === 'function');
    ok('write exists', typeof shim.write === 'function');
    ok('end exists', typeof shim.end === 'function');
    ok('they chain', shim.writeHead(200, { 'content-type': 'text/event-stream' }) === shim &&
        shim.write('event: x\n\n') === shim && shim.end() === shim);
    ok('writeHead reaches the socket', raw0.head && raw0.head.code === 200,
        JSON.stringify(raw0.head));
    ok('writes reach the socket', raw0.chunks.join('') === 'event: x\n\n',
        JSON.stringify(raw0.chunks));
    ok('end reaches the socket', raw0.ended === true);

    /* A shim that swallows a dead client rather than throwing into the handler: the
       handler already guards each write, and the guard is only real if these never
       throw. */
    const dead = { writeHead() { throw new Error('gone'); }, write() { throw new Error('gone'); }, end() { throw new Error('gone'); } };
    const shim2 = makeRes(dead);
    let threw = false;
    try { shim2.write('x'); shim2.end(); } catch (e) { threw = true; }
    ok('write/end on a dead socket do not throw', !threw);

    console.log('');
    console.log('=== the stream answers through the shim ===');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bj-stream-'));
    const dataDir = path.join(dir, 'wt_index');
    fs.mkdirSync(dataDir, { recursive: true });
    const app = makeApp();
    registerWhatIsThis({
        app,
        fileAuth: (req, res, next) => next(),
        pagesDir: path.join(MOD, 'pages'),
        dataDir,
        mode: 'test',
        root: new Root({ dataDir, env: {} })
    });

    const stream = async (prefix, body) => {
        const raw = makeRaw();
        const req = { method: 'POST', url: prefix + '/ask/stream', headers: { host: 'x' }, body };
        await app.handle(req, makeRes(raw));
        return raw;
    };

    /* Empty question and bad session are refused before the stream opens, as JSON —
       the same guards as the single-shot route, so one cannot drift from the other. */
    for (const prefix of [PREFIX, PAGE]) {
        const r1 = await stream(prefix, {});
        ok(prefix + ' stream refuses an empty question',
            r1.head && r1.head.code === 400, r1.head && r1.head.code);
        const r2 = await stream(prefix, { question: 'hi', attach: '../../boom' });
        ok(prefix + ' stream refuses a malformed attachment session',
            r2.head && r2.head.code === 400, r2.head && r2.head.code);
    }

    /* A question about the assistant itself: answered from the registry/meta path,
       no model, no web, no index dependence — and it is also where the persona lives,
       so the stream is asserted to carry the rabbit's name, not just any answer. */
    const r3 = await stream(PAGE, { question: 'คุณคือใคร', allowModel: false });
    const evs = sseEvents(r3);
    const kinds = evs.map(e => e.event);
    ok('a self question opens an event stream, not a hang', r3.head && r3.head.code === 200,
        r3.head && JSON.stringify(kinds));
    ok('it reports its sources first', kinds[0] === 'sources', kinds.join(','));
    const done = evs.filter(e => e.event === 'done')[0];
    ok('it ends with done', !!done, kinds.join(','));
    ok('the done comes from the meta path', !!done && done.data && done.data.from === 'meta',
        done && JSON.stringify(done.data).slice(0, 120));
    ok('and it introduces Bot-Photal', !!done && /Bot-Photal/.test(done.data.answer || ''),
        done && (done.data.answer || '').slice(0, 80));
    ok('every frame parses', evs.every(e => !e.broken), kinds.join(','));
    ok('the socket is ended', r3.ended === true);

    /* Pure noise: refused without the model, the web or the index. The noise is built
       at runtime from consonant soup, because the temp index is built from the real
       sources — any literal written in this file would be indexed and become a genuine
       hit, and the test would be asserting a refusal of something the machine knows. */
    const soup = () => {
        const c = 'bcdfgjklmnpqrstvwxz';
        let s = '';
        for (let i = 0; i < 14; i++) s += c[Math.floor(Math.random() * c.length)];
        return s;
    };
    const r4 = await stream(PAGE, { question: soup() + ' ' + soup(), allowModel: false });
    const evs4 = sseEvents(r4);
    const done4 = evs4.filter(e => e.event === 'done')[0];
    ok('noise ends with done', !!done4, evs4.map(e => e.event).join(','));
    ok('the done is the honest refusal', !!done4 && done4.data && done4.data.from === 'index-empty',
        done4 && JSON.stringify(done4.data).slice(0, 120));
    ok('the socket is ended', r4.ended === true);

    console.log('');
    console.log('=== the portal assets come through the shim ===');
    /* The assistant page asks the portal for five assets -- four stylesheets and
     * botphotal.js -- and the route fetched them with pipe(). The shim's res is a
     * plain object with writeHead/write/end and no `on`, so pipe() died on
     * "dest.on is not a function", the catch wrote a second set of headers, and
     * every asset 500d: the page rendered with no stylesheet and no botphotal.js
     * while the service reported healthy, because the fault was in the response
     * path and not in the listener.
     *
     * A stub portal stands in for the real one, so the test says something about
     * the route rather than about whether the portal happens to be up. */
    const http = require('http');
    const { registerPortalAssets } = require(path.join(MOD, 'standalone.cjs'));
    const stub = http.createServer((rq, rs) => {
        if (rq.url === '/pages/sara-theme.css') {
            rs.writeHead(200, { 'content-type': 'text/css' });
            rs.end('body{color:red}');
        } else {
            rs.writeHead(404, { 'content-type': 'text/plain' });
            rs.end('not here');
        }
    });
    await new Promise((r) => stub.listen(0, '127.0.0.1', r));
    const stubBase = 'http://127.0.0.1:' + stub.address().port;
    const assetApp = makeApp();
    registerPortalAssets(assetApp, stubBase);
    const rawAsset = makeRaw();
    assetApp.handle({ method: 'GET', url: '/pages/sara-theme.css', headers: { host: 'x' } },
        makeRes(rawAsset));
    /* The fetch is asynchronous, so the socket is polled rather than assumed. */
    for (let i = 0; i < 50 && !rawAsset.ended; i++) {
        await new Promise((r) => setTimeout(r, 20));
    }
    ok('the asset is served, not 500d', rawAsset.head && rawAsset.head.code === 200,
        rawAsset.head && rawAsset.head.code);
    ok('and its body arrives', rawAsset.chunks.join('') === 'body{color:red}',
        JSON.stringify(rawAsset.chunks));
    ok('and the content type is carried', rawAsset.head &&
        /text\/css/.test(rawAsset.head.headers['content-type'] || ''),
        rawAsset.head && JSON.stringify(rawAsset.head.headers));
    ok('and the socket is ended', rawAsset.ended === true);
    stub.close();

    console.log('');
    console.log('=== the hub answer lists doors, not files ===');
    /* The hub cards are links the index can never hold, so they are answered from the
       registry directly — no index state needed, which is why answer() is driven here
       instead of the stream. An empty hub falls through honestly instead of listing
       nothing. */
    const { answer } = require(path.join(MOD, 'answer.cjs'));
    const cards = [
        { id: 'hub:portal', label: 'portal', href: 'http://127.0.0.1/portal', group: 'portal', desc: 'หน้าหลัก' },
        { id: 'hub:setup', label: 'setup', route: '/setup', group: 'assistant', desc: 'ตั้งค่า' }
    ];
    const hubAnswer = await answer({
        question: 'hub มีการ์ดอะไรบ้าง', state: null, manifest: null,
        registry: { counts: {}, hub: { total: 2, groups: [], cards } }
    });
    ok('a hub question is answered from the registry',
        hubAnswer && hubAnswer.from === 'registry', hubAnswer && hubAnswer.from);
    ok('it names the cards', /portal/.test(hubAnswer.answer) && /setup/.test(hubAnswer.answer),
        (hubAnswer.answer || '').slice(0, 100));
    ok('it gives the doors, not just names',
        /127\.0\.0\.1\/portal/.test(hubAnswer.answer) && /\/setup/.test(hubAnswer.answer));
    const emptyHub = await answer({
        question: 'hub มีการ์ดอะไรบ้าง', state: null, manifest: null, allowModel: false,
        registry: { counts: {}, hub: { total: 0, groups: [], cards: [] } }
    });
    ok('an empty hub does not invent cards',
        !emptyHub || emptyHub.from !== 'registry' || !/portal/.test(emptyHub.answer || ''),
        emptyHub && emptyHub.from);

    console.log('');
    console.log('=== the params of the route that matched ===');
    /* They used to be bound inside parseUrl(), which runs BEFORE the match -- so
     * req.params carried the values of the PREVIOUS request, and on the first request
     * it carried none. A handler that reads req.params therefore answered with the
     * wrong thing whenever it mattered. The order is the whole assertion here: two
     * requests with different names, and each must get its own. */
    const paramApp = makeApp();
    paramApp.get('/thing/:id', (req, res) => {
        res.json({ id: (req.params || {}).id, q: (req.query || {}).q });
    });
    const call = async (url) => {
        const raw = makeRaw();
        await paramApp.handle({ method: 'GET', url, headers: { host: 'x' } }, makeRes(raw));
        /* The shim's json() ends the response with the body, so that is where it is. */
        const body = raw.endArg !== undefined ? String(raw.endArg) : raw.chunks.join('');
        try { return JSON.parse(body); } catch (e) { return null; }
    };
    const first = await call('/thing/alpha?q=1');
    ok('the first request already has its own param', first && first.id === 'alpha',
        JSON.stringify(first));
    const second = await call('/thing/beta?q=2');
    ok('and the next one is not the one before it', second && second.id === 'beta',
        JSON.stringify(second));
    ok('the query string is still parsed', second && second.q === '2', JSON.stringify(second));

    console.log('');
    console.log('  ' + pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})().catch((e) => {
    console.error('  threw: ' + (e && e.stack || e));
    process.exit(1);
});

// time: real 2026-12-16T04:04:06.151Z  |  warped 2026-12-16T04:04:30.789Z (+00:00:16.422)  |  5.0x  |  saved 16.422s  |  real 00:00:08.211  |  modelled 00:00:24.633  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
