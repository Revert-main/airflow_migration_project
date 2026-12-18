'use strict';

/* The assistant page has its own API: /api/page/*.
 *
 * /api/wt/* stays, because the installed service, the studio tests and anything already
 * bookmarked speak it, and both are registered from the same handler so there is only one
 * implementation to keep in sync. What this file checks is that they are two namespaces
 * rather than one name for the same thing:
 *
 *   - every route the page actually calls answers on both;
 *   - the setup wizard's routes do not leak into the page prefix — that is what stops
 *     "/api/page" meaning "everything under /api/wt with a new name";
 *   - the one brand-new route, /web, exists on exactly one side, which is the assertion
 *     that makes the prefix mean something at all;
 *   - and the route list is checked against the client's own fetch calls, so it cannot go
 *     stale the first time the page grows a call.
 *
 * Everything here runs without the network and without building an index: the handlers
 * that are driven are the ones that answer before they touch either, and the rest are
 * checked by registration rather than by invocation.
 *
 * Run: node data/cd_airflow.cjs -t 120 page_api_test.cjs */

const fs = require('fs');
const os = require('os');
const path = require('path');

const MOD = path.join(__dirname, '..', 'chocolate_server', 'whatisthis');
const { registerWhatIsThis, PREFIX, PAGE } = require(path.join(MOD, 'index.cjs'));
const { Root } = require(path.join(MOD, 'root.cjs'));

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  PASS  ' + l); }
    else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
};

/* A minimal express-shaped app, the same shape setup_route_test.cjs drives: register() is
   written against get/post with a path, a middleware and a handler, so a harness with
   those three exercises the code path the product does. */
const makeApp = () => {
    const routes = {};
    const app = {
        get(p, auth, h) { (routes['GET ' + p] = routes['GET ' + p] || []).push({ auth, h }); },
        post(p, auth, h) { (routes['POST ' + p] = routes['POST ' + p] || []).push({ auth, h }); }
    };
    return { app, routes };
};

const call = async (routes, key, req) => {
    const list = routes[key];
    if (!list || !list.length) return { status: 404, body: { ok: false, error: 'no route: ' + key } };
    let status = 200, body = null;
    const res = {
        status(s) { status = s; return res; },
        json(b) { body = b; return res; },
        send(b) { body = b; return res; },
        sendFile() { return res; },
        redirect() { return res; },
        set() { return res; },
        type() { return res; },
        write() { return true; },
        end() { return res; }
    };
    await list[0].h(req, res);
    return { status, body };
};

/* Every route the assistant page's own API exposes. */
const PAGE_ROUTES = [
    ['GET', '/health'],
    ['GET', '/sources'],
    ['GET', '/attach'],
    ['POST', '/attach'],
    ['POST', '/attach/clear'],
    ['GET', '/registry'],
    ['POST', '/registry/preference'],
    ['GET', '/status'],
    ['GET', '/status/scan'],
    ['POST', '/status/save'],
    ['POST', '/reindex'],
    ['GET', '/search'],
    ['POST', '/ask'],
    ['POST', '/ask/stream'],
    ['GET', '/memory'],
    ['POST', '/memory/forget'],
    ['POST', '/memory/prune'],
    ['POST', '/reset'],
    ['GET', '/studio/stages'],
    ['GET', '/studio/run'],
    ['POST', '/studio/:stage'],
    ['GET', '/opencode/models'],
    ['POST', '/opencode/run']
];

/* The setup wizard is a different page, and its API does not move with this one. */
const SETUP_ROUTES = [
    ['GET', '/setup'],
    ['POST', '/setup'],
    ['POST', '/setup/reset']
];

/* `tweak` adjusts the root before it is handed to register(), so a branch that only exists
   when a setting is off can be reached without touching the machine's real config. */
const register = (tweak) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bj-pageapi-'));
    const dataDir = path.join(dir, 'wt_index');
    fs.mkdirSync(dataDir, { recursive: true });
    const root = new Root({ dataDir, env: {} });
    if (tweak) tweak(root);
    const { app, routes } = makeApp();
    registerWhatIsThis({
        app,
        fileAuth: (req, res, next) => next(),
        pagesDir: path.join(MOD, 'pages'),
        dataDir,
        mode: 'test',
        root
    });
    return { routes, dataDir, dir };
};

(async () => {
    const { routes } = register();

    console.log('');
    console.log('=== the page API exists beside the original one ===');
    const missingBoth = [];
    const missingPage = [];
    const missingWt = [];
    for (const [method, p] of PAGE_ROUTES) {
        const onWt = !!(routes[method + ' ' + PREFIX + p] || []).length;
        const onPage = !!(routes[method + ' ' + PAGE + p] || []).length;
        if (!onWt) missingWt.push(method + ' ' + p);
        if (!onPage) missingPage.push(method + ' ' + p);
        if (!onWt || !onPage) missingBoth.push(method + ' ' + p);
    }
    ok('every route the page uses is on ' + PAGE, missingPage.length === 0, missingPage.join(', '));
    ok('and still on ' + PREFIX + ', so old callers keep working', missingWt.length === 0, missingWt.join(', '));
    ok(PAGE + ' and ' + PREFIX + ' carry the same ' + PAGE_ROUTES.length + ' routes',
        missingBoth.length === 0, missingBoth.join(', '));

    console.log('');
    console.log('=== the prefix is scoped, not a blanket alias ===');
    for (const [method, p] of SETUP_ROUTES) {
        ok(method + ' ' + p + ' stays off ' + PAGE,
            !(routes[method + ' ' + PAGE + p] || []).length,
            'the setup wizard leaked into the page API');
        ok(method + ' ' + p + ' is still on ' + PREFIX,
            !!(routes[method + ' ' + PREFIX + p] || []).length);
    }

    console.log('');
    console.log('=== the one route that is new, is only on one side ===');
    ok('GET ' + PAGE + '/web is registered', !!(routes['GET ' + PAGE + '/web'] || []).length);
    /* The check that gives the prefix its meaning. If /api/wt/web ever appears, /api/page
       has become a second name for the same set and there is no page API, only a mirror. */
    ok('GET ' + PREFIX + '/web is not', !(routes['GET ' + PREFIX + '/web'] || []).length,
        'the new route leaked back into the old prefix');

    console.log('');
    console.log('=== the client speaks the page API ===');
    const client = fs.readFileSync(path.join(MOD, 'whatisthis.js'), 'utf8');
    const studioClient = fs.readFileSync(path.join(MOD, 'studio.js'), 'utf8');
    ok('whatisthis.js calls ' + PAGE, /var API = '\/api\/page';/.test(client));
    ok('studio.js calls ' + PAGE, /var API = '\/api\/page';/.test(studioClient));
    ok('neither still names the old prefix',
        !/\/api\/wt/.test(client) && !/\/api\/wt/.test(studioClient));

    /* Drift check: the table above is written by hand, so it is checked against the
       client's own call sites. A route the page grows tomorrow would otherwise be
       registered nowhere in this file and quietly untested. studio.js builds its stage
       path by concatenation, so only whatisthis.js can be read mechanically. */
    const called = [];
    const re = /API \+ '([^']*)'/g;
    let m;
    while ((m = re.exec(client))) called.push(m[1]);
    const known = PAGE_ROUTES.map(r => r[1]);
    const untested = [...new Set(called)].filter(p => known.indexOf(p) === -1);
    ok('every path the client fetches is covered by the table',
        untested.length === 0, untested.join(', '));

    console.log('');
    console.log('=== the terminal only runs opencode, and only with a listed model ===');
    /* The guards fire before anything spawns: an empty prompt or a malformed model
       name must come back 400 without a child process ever existing. */
    const noPrompt = await call(routes, 'POST ' + PAGE + '/opencode/run', { body: {} });
    ok('POST ' + PAGE + '/opencode/run answers 400 for an empty prompt',
        noPrompt.status === 400, noPrompt.status);
    ok('in her voice',
        /พิมพ์คำสั่ง/.test((noPrompt.body && noPrompt.body.error) || ''),
        JSON.stringify(noPrompt.body));
    const badModel = await call(routes, 'POST ' + PAGE + '/opencode/run',
        { body: { prompt: 'hi', model: 'not a model; rm -rf' } });
    ok('POST ' + PAGE + '/opencode/run answers 400 for a malformed model name',
        badModel.status === 400, badModel.status);
    const longPrompt = await call(routes, 'POST ' + PAGE + '/opencode/run',
        { body: { prompt: new Array(5000).join('x'), model: 'opencode/space-bunny-free' } });
    ok('POST ' + PAGE + '/opencode/run answers 400 for an overlong prompt',
        longPrompt.status === 400, longPrompt.status);
    /* A well-formed name that the gateway does not serve has to come back as a
       refusal (400), not as a crash (500). This is the line that decides it, and
       the line once read `registry.resolveModelName(asked)` against a `const model`
       twelve lines above it: the file parsed, the gate was green, and every run of
       the terminal tab died at runtime with a ReferenceError. The name here matches
       no alias, so nothing is spawned -- the request stops at the membership check
       -- and the difference between a refusal and a crash is the whole point. */
    const unknownModel = await call(routes, 'POST ' + PAGE + '/opencode/run',
        { body: { prompt: 'hi', model: 'ThisAirflow/no-such-model' } });
    ok('POST ' + PAGE + '/opencode/run refuses a model it does not have, and does not crash',
        unknownModel.status === 400, unknownModel.status + ' ' + JSON.stringify(unknownModel.body));

    /* The helpers behind the routes, without spawning anything. */
    const term = require(path.join(MOD, 'terminal.cjs'));
    ok('a provider/model name is accepted',
        term.validModelShape('opencode/space-bunny-free') === true);
    ok('a shell metacharacter is not',
        term.validModelShape('x; rm -rf /') === false);
    ok('a bare name with no provider is not',
        term.validModelShape('space-bunny-free') === false);
    ok('the working directory is the project root, fixed and stated',
        term.WORKDIR === path.join(MOD, '..', '..'),
        term.WORKDIR);
    const parsed = term.parseOutput(
        '{"type":"step_start","sessionID":"ses_1"}\n' +
        '{"type":"text","sessionID":"ses_1","part":{"text":"ok"}}\n' +
        '{"type":"step_finish","sessionID":"ses_1","part":{"reason":"stop","tokens":{"total":5,"input":4,"output":1},"cost":0}}\n' +
        'not json\n');
    ok('the agent transcript is extracted', parsed.text === 'ok', JSON.stringify(parsed.text));
    ok('the session id is kept', parsed.sessionId === 'ses_1', parsed.sessionId);
    ok('the usage is kept', parsed.usage && parsed.usage.tokens === 5 && parsed.usage.cost === 0,
        JSON.stringify(parsed.usage));
    ok('the binary resolves on this machine', !!term.resolveBin(), term.resolveBin() || 'none');
    /* The installed service runs as SYSTEM, whose profile never has opencode. The
       installing user's copy must be found by profile scan, config first. */
    const found = term.userInstall();
    ok('the installing user install is found', !!found && !!found.bin, JSON.stringify(found));
    ok('and it is the real exe, not a shim',
        /opencode\.exe$/.test(found && found.bin || ''), found && found.bin);

    console.log('');
    console.log('=== the new route answers ===');
    const noQuery = await call(routes, 'GET ' + PAGE + '/web', { query: {} });
    ok('it refuses a missing question', noQuery.status === 400, noQuery.status);
    ok('with a reason the page can show',
        !!(noQuery.body && noQuery.body.error), JSON.stringify(noQuery.body));

    /* webEnabled false — the same guard /setup writes, checked without touching the
       network. The default is true, so this is the only way to reach the branch. */
    const off = register(r => r.save({ webEnabled: false }));
    const blocked = await call(off.routes, 'GET ' + PAGE + '/web', { query: { q: 'crdt' } });
    ok('it honours the web switch in /setup', blocked.status === 403, blocked.status);
    ok('and says where the switch lives',
        /\/setup/.test((blocked.body && blocked.body.error) || ''),
        JSON.stringify(blocked.body));

    console.log('');
    console.log('=== the page answers on its own prefix ===');
    const noQ = await call(routes, 'POST ' + PAGE + '/ask', { body: {} });
    ok('POST ' + PAGE + '/ask answers 400 for an empty question', noQ.status === 400, noQ.status);
    const badSession = await call(routes, 'POST ' + PAGE + '/ask',
        { body: { question: 'hi', attach: '../../boom' } });
    ok('POST ' + PAGE + '/ask answers 400 for a malformed attachment session',
        badSession.status === 400, badSession.status);
    ok('rather than answering without the file it was given',
        /session/.test((badSession.body && badSession.body.error) || ''),
        JSON.stringify(badSession.body));

    console.log('');
    console.log('=== everything online is decided in one place ===');
    const answer = fs.readFileSync(path.join(MOD, 'answer.cjs'), 'utf8');
    const websearch = fs.readFileSync(path.join(MOD, 'websearch.cjs'), 'utf8');
    const indexSrc = fs.readFileSync(path.join(MOD, 'index.cjs'), 'utf8');

    ok('a local-looking question no longer switches the web off',
        !/if \(LOCAL_HINT\.test\(t\)\) return false;/.test(answer),
        'LOCAL_HINT is for labelling the prompt, not for deciding whether to look');
    ok('one expression decides, so it cannot drift between branches',
        /const webOn = wantsWeb\(q, o\) && confident;/.test(answer));
    ok('the model path and the empty path both read it',
        (answer.match(/\bwebOn\b/g) || []).length >= 4, (answer.match(/\bwebOn\b/g) || []).length);
    ok('a nonsense query is still not sent to a search engine',
        /const confident = isConfident\(found, o\.state\);/.test(answer));
    ok('the search has a total budget, not just a per-request timeout',
        /const BUDGET_MS = \d+/.test(websearch) && /\bover\(\)/.test(websearch));
    ok('an offline machine backs off instead of timing out every question',
        /offlineUntil/.test(websearch) && /OFFLINE_BACKOFF_MS/.test(websearch));
    ok('the stream forwards what kind of answer it was',
        /web: r\.web \|\| null/.test(indexSrc) && /localCount: r\.localCount \|\| 0/.test(indexSrc));

    console.log('');
    console.log('=== the greeting says the one thing that is true ===');
    const welcome = fs.readFileSync(path.join(MOD, 'pages', 'wt-welcome.html'), 'utf8');
    const assistantPage = fs.readFileSync(path.join(MOD, 'pages', 'wt-assistant.html'), 'utf8');
    const asksAny = /ถามอะไรก็ได้/;

    ok('the welcome page says ask anything except itself', asksAny.test(welcome));
    ok('and says why', /รู้ทุกเรื่อง/.test(welcome));
    ok('the assistant greets the same way', asksAny.test(client) && /รู้ทุกเรื่อง/.test(client));
    ok('the greeting is long enough to be a scope statement, not a slogan',
        (client.match(/ถามอะไรก็ได้[^\n]*/) || [''])[0].length > 40,
        (client.match(/ถามอะไรก็ได้[^\n]*/) || [''])[0]);

    /* The web is on by default now, so three claims the page used to make are no longer
       true and had to be replaced rather than merely reworded. If any of them comes back,
       the page is lying about where the question goes. */
    ok('the welcome page no longer claims the question never leaves',
        !/ไม่มีการส่งคำถามออกไปข้างนอก/.test(welcome));
    ok('no longer claims no data goes out at all',
        !/ไม่มีการส่งข้อมูลออกไปไหน/.test(welcome));
    ok('and no longer calls the web an occasional fallback',
        !/เปิดไว้เฉพาะตอนที่ไฟล์ในเครื่องไม่มีคำตอบ/.test(welcome));
    ok('it does disclose what goes out and how to stop it',
        /ข้อความคำถาม/.test(welcome) && /ปิด/.test(welcome));
    ok('the composer note agrees',
        /ค้น(<[^>]+>)?ทั้งในไฟล์ของเครื่องนี้และบนเว็บพร้อมกัน/.test(assistantPage));
    ok('the switch explains itself both ways',
        /ทุกคำถามถูกค้นบนเว็บด้วย/.test(assistantPage) && /ไม่มีอินเทอร์เน็ต/.test(assistantPage));

    console.log('');
    console.log('=== the answer label cannot fall through to "from the index" ===');
    /* Every online answer used to land in the final `else` and display as
       "ตอบจากดัชนี" — the exact opposite of where it came from. Now that most answers
       are online, that fallback would mislabel most of the page. */
    ok('the client has a label for a web answer', /from === 'web' \?/.test(client));
    ok('it names the engines it used', /j\.web\.engines\.join/.test(client));
    ok('and how many local files backed it', /j\.localCount/.test(client));

    console.log('');
    console.log('  ' + pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})().catch((e) => {
    console.error('  threw: ' + (e && e.stack || e));
    process.exit(1);
});

// time: real 2026-12-16T04:04:06.019Z  |  warped 2026-12-16T04:04:30.392Z (+00:00:16.157)  |  5.0x  |  saved 16.157s  |  real 00:00:08.079  |  modelled 00:00:24.237  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
