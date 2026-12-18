'use strict';

/* The registry report and the answer path have to agree about an alias.
 *
 * Run: node data/cd_airflow.cjs -t 120 preference_alias_test.cjs
 *
 * The stored preference is a NAME as often as it is an id: an alias
 * ("ThisAirflow/Thisaflow") or a set name ("ThisCode"). The save path resolves it,
 * the ask path resolves it, and the report used to compare it raw against a list of
 * model ids -- which an alias never is. So a preference that was working was
 * reported as neither honoured nor stale, the panel showed a red mark over a green
 * answer, and nothing said why.
 *
 * The fix is one rule in one place: resolve the name before comparing it. This
 * drives the real route with the real module and a stubbed gateway, so the assertion
 * is about the shipped behaviour and not about a copy of the logic. */

const fs = require('fs');
const os = require('os');
const path = require('path');

const MOD = path.join(__dirname, '..', 'chocolate_server', 'whatisthis');
const registry = require(path.join(MOD, 'registry.cjs'));
const brain = require(path.join(MOD, 'brain.cjs'));
const { registerWhatIsThis } = require(path.join(MOD, 'index.cjs'));

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  PASS  ' + l); }
    else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
};

const sets = registry.readModelSets();
const SET = sets['ThisCode'] || { models: [], default: null, aliases: {} };
/* The long name belongs to the FIRST set of this project, not to ThisCode.
 * model_sets_test.cjs:246-253 records the owner's 2026-11-16 order and refuses
 * the other reading, so this gate has to use that same default. */
const PROJECT_SET = Object.values(sets).find(s => s && s.project === SET.project) || SET;
const LONG_DEFAULT = PROJECT_SET.default;

/* A stub, not the gateway: the point is what the report does with a name, and a
 * live gateway would make the answer depend on which models are in quota this
 * minute. The stub is the set's own members plus the long name's target -- the ids
 * the report has to find. */
const served = SET.models.slice();
if (LONG_DEFAULT && served.indexOf(LONG_DEFAULT) === -1) served.push(LONG_DEFAULT);
brain.gatewayModels = async () => served.slice();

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
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bj-alias-'));
    const dataDir = path.join(dir, 'wt_index');
    fs.mkdirSync(dataDir, { recursive: true });
    /* The preference lives beside the memory, which lives beside the index -- the
     * same place index.cjs looks. */
    const prefDir = path.join(dir, 'memory');
    fs.mkdirSync(prefDir, { recursive: true });

    const { app, routes } = makeApp();
    registerWhatIsThis({
        app,
        fileAuth: (req, res, next) => next(),
        pagesDir: path.join(MOD, 'pages'),
        dataDir,
        mode: 'test'
    });

    const P = '/api/wt';
    ok('the registry route is registered', !!routes['GET ' + P + '/registry']);
    ok('the preference route is registered', !!routes['POST ' + P + '/registry/preference']);

    console.log('');
    console.log('=== a stored alias is honoured ===');
    registry.writePreference(prefDir, 'ThisAirflow/Thisaflow');
    const r = await call(routes, 'GET ' + P + '/registry', {});
    ok('the registry answers 200', r.status === 200, r.status);
    const pref = (r.body || {}).preference || {};
    ok('it reports the stored name as written',
        pref.modelId === 'ThisAirflow/Thisaflow', String(pref.modelId));
    ok('and says what the name resolves to',
        pref.resolvesTo === LONG_DEFAULT, String(pref.resolvesTo));
    ok('and reports it as honoured',
        pref.honoured === true, 'honoured ' + pref.honoured);
    ok('and not as stale',
        pref.stale === false, 'stale ' + pref.stale);
    ok('the model that will answer is the resolved one',
        pref.effective === LONG_DEFAULT, String(pref.effective));

    console.log('');
    console.log('=== a stored set name is honoured ===');
    registry.writePreference(prefDir, 'ThisCode');
    const r2 = await call(routes, 'GET ' + P + '/registry', {});
    const pref2 = (r2.body || {}).preference || {};
    ok('it resolves to the set default', pref2.resolvesTo === SET.default, String(pref2.resolvesTo));
    ok('and is honoured', pref2.honoured === true, 'honoured ' + pref2.honoured);
    ok('and is not stale', pref2.stale === false, 'stale ' + pref2.stale);

    console.log('');
    console.log('=== a plain model id still behaves ===');
    registry.writePreference(prefDir, served[0]);
    const r3 = await call(routes, 'GET ' + P + '/registry', {});
    const pref3 = (r3.body || {}).preference || {};
    ok('it resolves to itself', pref3.resolvesTo === served[0], String(pref3.resolvesTo));
    ok('and is honoured', pref3.honoured === true, 'honoured ' + pref3.honoured);

    console.log('');
    console.log('=== a name that names nothing is still stale ===');
    registry.writePreference(prefDir, 'opencode/not-a-model');
    const r4 = await call(routes, 'GET ' + P + '/registry', {});
    const pref4 = (r4.body || {}).preference || {};
    ok('it is not honoured', pref4.honoured === false, 'honoured ' + pref4.honoured);
    ok('it is stale', pref4.stale === true, 'stale ' + pref4.stale);

    console.log('');
    console.log('=== saving a name ===');
    const save = await call(routes, 'POST ' + P + '/registry/preference',
        { body: { modelId: 'ThisAirflow/Thisaflow' } });
    ok('the save answers 200', save.status === 200, JSON.stringify(save.body).slice(0, 160));
    ok('it is applied', save.body.applied === true, JSON.stringify(save.body).slice(0, 160));
    ok('and it says which model the name resolves to',
        save.body.resolvesTo === LONG_DEFAULT, String(save.body.resolvesTo));
    ok('the stored value stays the name, so the panel shows what was chosen',
        registry.readPreference(prefDir) === 'ThisAirflow/Thisaflow',
        String(registry.readPreference(prefDir)));

    /* A current member's alias, derived from the sets file instead of named: this
       block used to save ThisAirflow/beam-free, but beam-free left every set in
       the 2026-12-12 re-probe (provider.no-route -- model_sets_test.cjs asserts
       its absence), so no declaration exists for the resolver to tail-match and
       the refusal is correct behaviour, not the bug this test guards. Any live
       member named by its project tail exercises the same save path, and
       deriving it keeps the assertion true across the membership churn the
       sets file notes record every few weeks. */
    const MEMBER = SET.models[SET.models.length - 1];
    const MEMBER_ALIAS = String(SET.project) + '/' + String(MEMBER).split('/').pop();
    const saveMember = await call(routes, 'POST ' + P + '/registry/preference',
        { body: { modelId: MEMBER_ALIAS } });
    ok('an alias of a member is accepted too', saveMember.status === 200,
        JSON.stringify(saveMember.body).slice(0, 160));
    ok('and resolves to that member',
        saveMember.body.resolvesTo === MEMBER, String(saveMember.body.resolvesTo));

    const saveBad = await call(routes, 'POST ' + P + '/registry/preference',
        { body: { modelId: 'No Such/thing' } });
    ok('a name that names nothing is still refused', saveBad.status === 400, saveBad.status);

    console.log('');
    console.log('  ' + pass + ' passed, ' + fail + ' failed');
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* best effort */ }
    process.exit(fail ? 1 : 0);
})().catch((e) => {
    console.log('  the harness itself failed: ' + e.message);
    console.log(e.stack);
    process.exit(1);
});

// time: real 2026-12-16T04:04:06.040Z  |  warped 2026-12-16T04:04:30.457Z (+00:00:16.201)  |  5.0x  |  saved 16.201s  |  real 00:00:08.100  |  modelled 00:00:24.301  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
