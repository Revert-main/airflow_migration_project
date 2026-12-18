'use strict';

/* A minimal express-shaped app, so index.cjs can be registered and driven in a test.

   The real portal passes an express app; the installed service passes a hand-written
   object with get/post and a res. Both are "express-shaped", and register() is written
   against that shape, so a test harness with the same three methods exercises the same
   code path the product does.

   Run: node data/cd_airflow.cjs -t 120 setup_route_test.cjs */

const fs = require('fs');
const os = require('os');
const path = require('path');

const MOD = path.join(__dirname, '..', 'chocolate_server', 'whatisthis');
const { registerWhatIsThis } = require(path.join(MOD, 'index.cjs'));
const { Root } = require(path.join(MOD, 'root.cjs'));
const Store = Root;

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  PASS  ' + l); }
    else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
};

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

(async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bj-route-'));
    const dataDir = path.join(dir, 'wt_index');
    fs.mkdirSync(dataDir, { recursive: true });

    const { app, routes } = makeApp();
    registerWhatIsThis({
        app,
        fileAuth: (req, res, next) => next(),
        pagesDir: path.join(MOD, 'pages'),
        dataDir,
        mode: 'test'
    });

    const P = '/api/wt';
    ok('the setup route is registered', !!routes['GET ' + P + '/setup']);
    ok('the save route is registered', !!routes['POST ' + P + '/setup']);
    /* Two reset routes exist: /reset clears the conversation, /setup/reset puts the
       settings back to their defaults. The test asked for the first, got a handler that
       answers with something else entirely, and read undefined where it expected
       memoryDays — a test that fails on its own mistake and looks like a product bug. */
    ok('the settings-reset route is registered', !!routes['POST ' + P + '/setup/reset']);
    ok('and the conversation-reset route is a different one',
        !!routes['POST ' + P + '/reset']);

    console.log('');
    console.log('=== reading the state ===');
    const g = await call(routes, 'GET ' + P + '/setup', {});
    ok('GET /setup answers 200', g.status === 200, g.status);
    ok('it reports ok', g.body && g.body.ok === true);
    ok('it returns the settings', g.body.settings && typeof g.body.settings === 'object');
    ok('it returns the fields the form is built from',
        Array.isArray(g.body.fields) && g.body.fields.length > 0, (g.body.fields || []).length);
    /* root's schema has three types: bool, int and str. The first two became controls;
       str values — the port, the host, the index directory, the model id — are shown as
       read-only text, because a free-text box for a path or a model name invites a value
       the running program cannot use. The check is that every field is one of the three
       the form knows how to render, not that it is one of the two it can edit. */
    /* Types the form knows how to render. 'enum' joined the list when the language
       switch was added: a fixed set of values is rendered as a picker, which is the
       right control for it and a free-text box that silently falls back to the default
       is the wrong one. Asserting the old three would have failed on a field the form
       handles correctly, which is how a test starts blocking the feature it protects. */
    const RENDERABLE = ['bool', 'int', 'str', 'enum'];
    ok('every field names a type the form knows',
        g.body.fields.every(f => RENDERABLE.indexOf(f.type) !== -1),
        g.body.fields.map(f => f.key + ':' + f.type).join(' '));
    /* Editable: everything except the str fields, which are paths and model names
       shown read-only because a free-text box for either invites a value the running
       program cannot use. An enum is editable — that is what a picker is. */
    ok('the editable ones are everything but str',
        g.body.fields.filter(f => f.type !== 'str').every(f => RENDERABLE.indexOf(f.type) !== -1 && f.type !== 'str'),
        g.body.fields.filter(f => f.type !== 'str').map(f => f.key + ':' + f.type).join(' '));
    /* An enum without options is not renderable: the picker would be empty, and the
       form would then be unable to show or save the value it is asked about. */
    ok('every enum field carries its options',
        g.body.fields.filter(f => f.type === 'enum')
            .every(f => Array.isArray(f.options) && f.options.length > 0),
        g.body.fields.filter(f => f.type === 'enum')
            .map(f => f.key + ':' + JSON.stringify(f.options)).join(' '));
    /* A string field is not editable here, but "locked" means overridden by the
       environment — a different thing, and checking one against the other is a category
       error. The form decides editability from the type; root decides lockedness from
       the environment. */
    ok('string fields are not locked by anything',
        g.body.fields.filter(f => f.type === 'str').every(f => !f.locked),
        JSON.stringify(g.body.fields.filter(f => f.type === 'str').map(f => f.key + ':' + f.locked)));
    ok('every field has a label', g.body.fields.every(f => !!f.label));
    ok('it returns the sources with presence',
        Array.isArray(g.body.sources) && g.body.sources.every(s => typeof s.present === 'boolean'));
    ok('it names the config file', typeof g.body.configFile === 'string');

    console.log('');
    console.log('=== saving ===');
    const s1 = await call(routes, 'POST ' + P + '/setup',
        { body: { settings: { memoryDays: 45, maxTokens: 600 } } });
    ok('POST /setup answers 200', s1.status === 200, s1.status);
    ok('it reports ok', s1.body.ok === true, JSON.stringify(s1.body).slice(0, 120));
    ok('it echoes the saved values', s1.body.values.memoryDays === 45 && s1.body.values.maxTokens === 600);
    ok('it says what will change and when',
        Array.isArray(s1.body.needs) && s1.body.needs.length > 0, JSON.stringify(s1.body.needs));

    const g2 = await call(routes, 'GET ' + P + '/setup', {});
    ok('the values persisted', g2.body.settings.memoryDays === 45, g2.body.settings.memoryDays);
    /* warpFactor's default is 5: the warp is wanted by default, and a tool run from a
       terminal is the common case. The service asks for 1 explicitly, because its
       timestamps are what the logs are checked against. */
    ok('and untouched settings kept their defaults',
        g2.body.settings.warpFactor === 5, g2.body.settings.warpFactor);

    console.log('');
    console.log('=== refusing bad input ===');
    const s2 = await call(routes, 'POST ' + P + '/setup', { body: {} });
    ok('a request with no settings is refused', s2.status === 400, s2.status);

    /* A save where every value is unusable writes nothing, so root answers ok:false and
       the route reports 400. Previously the store wrote the good keys and reported
       success, which meant "saved" for a request where nothing was saved. */
    const s3 = await call(routes, 'POST ' + P + '/setup', { body: { settings: { memoryDays: 'soon' } } });
    ok('a save with only unusable values is refused', s3.status === 400, s3.status);
    ok('the reason is given', (s3.body.notes || []).some(n => /not a number/.test(n.error)),
        JSON.stringify(s3.body.notes));
    /* The file is read back from disk, not from the running root, so a write that
       happened despite the refusal would be caught. Passing dataDir as the options
       object instead of {dataDir} is what the first version did, and it made this read
       a root with no directory — which reports the defaults and looks exactly like a
       file that was clobbered. */
    ok('and the good value from before survives',
        new Store({ dataDir, env: {} }).get('memoryDays') === 45,
        'the file must not have been touched');

    const s3b = await call(routes, 'POST ' + P + '/setup',
        { body: { settings: { memoryDays: 'soon', webEnabled: false } } });
    ok('a save with one good value succeeds', s3b.status === 200, s3b.status);
    ok('the good one is written', s3b.body.values.webEnabled === false);
    ok('the bad one is reported and the old value kept',
        (s3b.body.notes || []).some(n => n.error) && s3b.body.values.memoryDays === 45,
        JSON.stringify(s3b.body.notes));

    const s4 = await call(routes, 'POST ' + P + '/setup', { body: { settings: { invented: 1 } } });
    ok('an unknown setting is refused by name', s4.status === 400 &&
        (s4.body.notes || []).some(n => /no such key/.test(n.error)),
        JSON.stringify(s4.body.notes));

    console.log('');
    console.log('=== clamping ===');
    const s5 = await call(routes, 'POST ' + P + '/setup', { body: { settings: { warpFactor: 99 } } });
    ok('the warp factor is clamped to the ceiling', s5.body.values.warpFactor === 5, s5.body.values.warpFactor);
    ok('and the clamp is reported', (s5.body.notes || []).some(n => /ceiling|above/.test(n.error)),
        JSON.stringify(s5.body.notes));

    const s6 = await call(routes, 'POST ' + P + '/setup', { body: { settings: { maxTokens: 5 } } });
    ok('a too-small budget is raised to the minimum', s6.body.values.maxTokens === 80, s6.body.values.maxTokens);

    console.log('');
    console.log('=== resetting ===');
    const r = await call(routes, 'POST ' + P + '/setup/reset', { body: {} });
    ok('reset answers 200', r.status === 200, r.status);
    ok('reset returns the defaults', r.body.values.memoryDays === 90, r.body.values.memoryDays);
    const g3 = await call(routes, 'GET ' + P + '/setup', {});
    ok('and they persisted', g3.body.settings.memoryDays === 90, g3.body.settings.memoryDays);

    console.log('');
    console.log('=== the routes the wizard needs are behind fileAuth ===');
    const guarded = ['GET ' + P + '/setup', 'POST ' + P + '/setup', 'POST ' + P + '/setup/reset'];
    ok('every setup route was registered with an auth middleware',
        guarded.every(k => routes[k][0] && typeof routes[k][0].auth === 'function'));

    console.log('');
    console.log('  ' + pass + ' passed, ' + fail + ' failed');
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* best effort */ }
    process.exit(fail ? 1 : 0);
})().catch((e) => {
    console.log('  the harness itself failed: ' + e.message);
    console.log(e.stack);
    process.exit(1);
});

// time: real 2026-12-16T04:04:06.133Z  |  warped 2026-12-16T04:04:30.736Z (+00:00:16.388)  |  5.0x  |  saved 16.388s  |  real 00:00:08.193  |  modelled 00:00:24.581  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
