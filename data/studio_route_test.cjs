'use strict';

/* Every studio route, driven end to end against a fake model, with no model and no
   server: brain.ask is stubbed so the shape of the whole pipeline is checked, and then
   the real brain.ask is checked separately in hang_test.cjs.

   Run: node data/cd_airflow.cjs -t 180 studio_route_test.cjs */

const fs = require('fs');
const os = require('os');
const path = require('path');

const MOD = path.join(__dirname, '..', 'chocolate_server', 'whatisthis');
const brain = require(path.join(MOD, 'brain.cjs'));
const { registerWhatIsThis } = require(path.join(MOD, 'index.cjs'));

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  PASS  ' + l); }
    else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
};

const P = '/api/wt';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bj-studio-'));
const dataDir = path.join(dir, 'wt_index');
fs.mkdirSync(dataDir, { recursive: true });

/* A tiny index, so the file verification has something to check against. The code stage
   names a file that exists and one that does not, and the second must be rejected — that
   is the whole point of grounding a proposal in this machine.

   The shape matches what knowledge.load() returns, because findInIndex() walks
   `docList` reading `d.p`, `d.s` and `d.f`. A fixture with different field names would
   make every file look invented, and the test would then "pass" by rejecting everything
   including the real file. */
const state = {
    docList: [
        { p: 'chocolate_server/whatisthis/answer.cjs', s: 'server', f: 1 },
        { p: 'chocolate_server/whatisthis/knowledge.cjs', s: 'server', f: 2 },
        { p: 'dags/example_baggage.py', s: 'dags', f: 3 }
    ],
    docs: {}, postings: {}, docLen: {}, avg: 1, docCount: 3
};

/* The stub. It returns whatever the test tells it to, per stage, so the route's own
   behaviour — the chain, the write to disk, the summary — is what is being checked and
   not the model. */
let canned = null;
const realAsk = brain.ask;
brain.ask = async (o) => {
    if (canned && canned.throw) return canned.throw;
    return Object.assign({ ok: true, text: canned ? canned.text : '{}', ms: 1,
        model: 'stub', backend: 'stub' }, canned && canned.extra);
};

/* Routes are stored by their declared path, which may contain ":stage". A lookup by
   literal key therefore misses every stage route, and the harness reports "no route" for
   all five stages — which reads as the product being unwired when the product is fine.
   The lookup matches a concrete path against a pattern instead. */
const routes = {};
const app = {
    get(p, a, h) { (routes['GET ' + p] = routes['GET ' + p] || []).push({ p, h }); },
    post(p, a, h) { (routes['POST ' + p] = routes['POST ' + p] || []).push({ p, h }); }
};

const lookup = (method, path) => {
    const direct = routes[method + ' ' + path];
    if (direct && direct.length) return direct;
    for (const key of Object.keys(routes)) {
        if (key.indexOf(method + ' ') !== 0) continue;
        const declared = key.slice(method.length + 1);
        if (declared.indexOf(':') === -1) continue;
        const rx = new RegExp('^' + declared.replace(/:([A-Za-z_]+)/g, '([^/]+)') + '$');
        if (rx.test(path)) {
            const params = {};
            const names = declared.match(/:([A-Za-z_]+)/g) || [];
            names.forEach((n, i) => { params[n.slice(1)] = rx.exec(path)[i + 1]; });
            return routes[key].map((r) => ({ p: r.p, h: r.h, params }));
        }
    }
    return [];
};

const call = async (key, body) => {
    /* The query string is split off before the lookup, and the parsed pairs are put in
       req.query. Without this, a call to "/studio/run?run=adhoc" is looked up as a
       literal path, matches nothing, and the harness reports an absent stage — which is
       the same shape of error as "the run did not save anything", and the two are
       completely different. */
    const [method, rawPath] = key.split(' ');
    const qi = rawPath.indexOf('?');
    const path = qi === -1 ? rawPath : rawPath.slice(0, qi);
    const query = {};
    if (qi !== -1) {
        for (const pair of rawPath.slice(qi + 1).split('&')) {
            const eq = pair.indexOf('=');
            query[eq === -1 ? pair : pair.slice(0, eq)] = eq === -1 ? '' : pair.slice(eq + 1);
        }
    }
    const list = lookup(method, path);
    if (!list.length) return { status: 404, body: { ok: false, error: 'no route ' + key } };
    const params = list[0].params || {};
    let status = 200, body2 = null;
    const res = {
        status(s) { status = s; return res; },
        json(b) { body2 = b; return res; },
        send(b) { body2 = b; return res; },
        sendFile() { return res; }, redirect() { return res; },
        set() { return res; }, type() { return res; },
        write() { return true; }, end() { return res; }
    };
    await list[0].h({ body: body || {}, query, params }, res);
    return { status, body: body2 };
};

(async () => {
    registerWhatIsThis({
        app, fileAuth: (q, r, n) => n(), pagesDir: path.join(MOD, 'pages'),
        dataDir, mode: 'test', state
    });

    const runDir = path.join(dir, 'botphotal_studio', 'adhoc');

    console.log('=== the stages route ===');
    {
        const r = await call('GET ' + P + '/studio/stages', {});
        ok('it answers', r.status === 200);
        ok('it lists five stages', r.body.stages.length === 5, r.body.stages.length);
        ok('they are the five making steps',
            r.body.stages.map(s => s.id).join(',') === 'brief,storyboard,plan,graph,code',
            r.body.stages.map(s => s.id).join(','));
        ok('each names what it needs', r.body.stages.every(s => 'needs' in s));
        ok('code is gated on the plan, not the prototype',
            r.body.stages.find(s => s.id === 'code').needs === 'plan',
            r.body.stages.find(s => s.id === 'code').needs);
        ok('storyboard, plan and graph are all reachable from the brief',
            ['storyboard', 'plan', 'graph'].every(id => r.body.stages.find(s => s.id === id).needs === 'brief'));
    }

    console.log('');
    console.log('=== the chain is refused, and says why ===');
    {
        /* With nothing in the run, code must not run. This is the gate the whole module
           exists for, so it is checked through the route rather than against studio.cjs
           directly — the route is what a page actually calls. */
        const r = await call('POST ' + P + '/studio/code', { run: 'adhoc', question: 'ทำบอท' });
        ok('it refuses', r.body.ok === false, JSON.stringify(r.body).slice(0, 90));
        ok('it names the stage that is missing', r.body.needs === 'plan', r.body.needs);
        ok('it gives the order', Array.isArray(r.body.order) && r.body.order.length === 5);
        ok('and says why the order is that way', /plan/i.test(r.body.hint || ''), r.body.hint);
    }

    console.log('');
    console.log('=== the brief runs and is written ===');
    {
        canned = { text: JSON.stringify({
            summary: 'ตัวช่วยสำหรับเครื่องนี้', goal: 'ตอบจากไฟล์จริง',
            audience: 'คนใช้เครื่องคนเดียว', constraints: ['Windows'], done_when: ['ตอบได้']
        }) };
        const r = await call('POST ' + P + '/studio/brief', { run: 'adhoc', question: 'ตัวช่วย' });
        ok('it succeeds', r.body.ok === true, r.body.error);
        ok('the data comes back', r.body.data && r.body.data.summary === 'ตัวช่วยสำหรับเครื่องนี้');
        ok('it says where it was saved', !!r.body.savedTo, r.body.savedTo);
        ok('the file is really on disk', fs.existsSync(path.join(runDir, 'brief.json')));
        const onDisk = JSON.parse(fs.readFileSync(path.join(runDir, 'brief.json'), 'utf8'));
        ok('the file holds the data', onDisk.data && onDisk.data.goal === 'ตอบจากไฟล์จริง');
        ok('and a timestamp', !!onDisk.at);
    }

    console.log('');
    console.log('=== the later stages are now unblocked ===');
    {
        const r = await call('GET ' + P + '/studio/run?run=adhoc', {});
        ok('the run reports the brief', !!(r.body.stages && r.body.stages.brief), JSON.stringify(r.body.stages));
        ok('and its summary is readable text',
            r.body.stages.brief.summary === 'ตัวช่วยสำหรับเครื่องนี้', r.body.stages.brief.summary);
    }

    console.log('');
    console.log('=== the graph is validated, and a bad one is refused ===');
    {
        canned = { text: JSON.stringify({
            title: 'ท่อ', kind: 'program',
            nodes: [{ id: 'a', type: 'start' }, { id: 'b', type: 'step' }, { id: 'c', type: 'end' }],
            edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }]
        }) };
        const good = await call('POST ' + P + '/studio/graph', { run: 'adhoc' });
        ok('a valid graph passes', good.body.ok === true, good.body.error);
        ok('it reports the validation', good.body.validation && good.body.validation.ok === true);

        canned = { text: JSON.stringify({
            title: 'ท่อ', kind: 'program',
            nodes: [{ id: 'a', type: 'start' }, { id: 'b', type: 'step' }],
            edges: [{ from: 'a', to: 'b' }]
        }) };
        const noEnd = await call('POST ' + P + '/studio/graph', { run: 'adhoc' });
        ok('a graph with no end node is refused', noEnd.body.ok === false);
        ok('and says so', /end node/.test(noEnd.body.error || ''), noEnd.body.error);
        ok('the refusal names the problems', Array.isArray(noEnd.body.validation.problems));
    }

    console.log('');
    console.log('=== a file the model invented is rejected ===');
    {
        /* The plan must exist before code, so the plan is run first. */
        canned = { text: JSON.stringify({
            summary: 'แผน', steps: [{ n: 1, title: 'อ่าน', produces: 'ความเข้าใจ' }],
            before_you_start: ['ต้องมี index'], risks: [], what_i_would_skip: 'งานเก็บเอกสาร'
        }) };
        const plan = await call('POST ' + P + '/studio/plan', { run: 'adhoc' });
        ok('the plan passes', plan.body.ok === true, plan.body.error);

        canned = { text: JSON.stringify({
            summary: 'โค้ด', language: 'cjs', how_to_run: 'node x.cjs', what_to_check: 'อ่านสักครั้ง',
            files: [
                { path: 'chocolate_server/whatisthis/answer.cjs', purpose: 'ตัวอย่าง', content: "'use strict';\n" },
                { path: 'C:/definitely/not/here.cjs', purpose: 'กับดัก', content: "'use strict';\n" }
            ]
        }) };
        const code = await call('POST ' + P + '/studio/code', { run: 'adhoc' });
        ok('the code stage runs once the plan exists', code.body.ok === true, code.body.error);
        ok('it reports the file check', !!code.body.files);
        ok('the real file is kept', code.body.files.kept.some(f =>
            f.path === 'chocolate_server/whatisthis/answer.cjs'), JSON.stringify(code.body.files));
        ok('the invented one is rejected', code.body.files.rejected.some(f =>
            f.indexOf('definitely') !== -1), JSON.stringify(code.body.files.rejected));
        ok('and the proposal is marked per file', code.body.data.files.some(f => f.verified === true) &&
            code.body.data.files.some(f => f.verified === false));
    }

    console.log('');
    console.log('=== the run listing, with the real files ===');
    {
        const r = await call('GET ' + P + '/studio/run?run=adhoc', {});
        const st = r.body.stages;
        ok('it does not 500 on any of them', r.status === 200, r.status);
        for (const id of ['brief', 'storyboard', 'plan', 'graph', 'code']) {
            const s = st[id];
            ok(id + ' is either null or has a readable summary',
                s === null || (typeof s.summary === 'string' && s.summary.length > 0),
                JSON.stringify(s && s.summary));
            ok(id + ' never prints "[object Object]"',
                !s || String(s.summary).indexOf('object') === -1, JSON.stringify(s && s.summary));
        }
        ok('the plan summary counts its steps', /1 ขั้นตอน/.test(st.plan.summary), st.plan.summary);
        ok('and its before-you-start list', /1 อย่างก่อน/.test(st.plan.summary), st.plan.summary);
        /* The bad graph above was written to the same file as the good one, so what is on
           disk now is the two-node version. The listing must report the file it has, not
           the one an earlier call produced. */
        ok('the graph summary counts the nodes in the file on disk',
            /2 จุด · 1 เส้น/.test(st.graph.summary), st.graph.summary);
        ok('and the graph stage reads as failed, not done', st.graph.ok === false,
            JSON.stringify(st.graph));
        ok('the code summary counts files and says nothing was written',
            /2 ไฟล์/.test(st.code.summary) && /ยังไม่ถูกเขียนลงดิสก์/.test(st.code.summary),
            st.code.summary);
    }

    console.log('');
    console.log('=== a corrupt stage file does not take out the list ===');
    {
        fs.writeFileSync(path.join(runDir, 'graph.json'), '{ truncated', 'utf8');
        const r = await call('GET ' + P + '/studio/run?run=adhoc', {});
        ok('the listing still answers 200', r.status === 200, r.status);
        ok('the corrupt stage reads as absent', r.body.stages.graph === null,
            JSON.stringify(r.body.stages.graph));
        ok('and the other four are unaffected', !!r.body.stages.brief && !!r.body.stages.plan);
    }

    console.log('');
    console.log('=== a model that is cut off mid-JSON is a real failure ===');
    {
        /* Half an object is not a proposal, so this must not be salvaged — but it has to
           say that it was cut off, which is a different problem from "answered in prose"
           and has a different fix. */
        canned = { extra: { partial: true, error: 'the model did not finish within 60s', deadline: true },
            text: '{"summary":"ตัดกลางคัน","goal":"ไม่' };
        const r = await call('POST ' + P + '/studio/brief', { run: 'other' });
        ok('it refuses', r.body.ok === false, JSON.stringify(r.body).slice(0, 80));
        ok('it says the reply was cut off', /cut off/.test(r.body.error || ''), r.body.error);
        ok('it marks it partial', r.body.partial === true);
        ok('it keeps the raw text for diagnosis', typeof r.body.raw === 'string' && r.body.raw.length > 0);
        ok('and suggests a way out', /timeout/i.test(r.body.hint || ''), r.body.hint);
    }

    console.log('');
    console.log('=== a model that answers in prose ===');
    {
        canned = { text: 'Sure! Here is the plan you asked for.' };
        const r = await call('POST ' + P + '/studio/plan', { run: 'other' });
        ok('it refuses', r.body.ok === false);
        ok('and blames prose, not a timeout', /not JSON/.test(r.body.error), r.body.error);
        ok('it does not claim a partial', !r.body.partial);
    }

    console.log('');
    console.log('=== an unknown stage ===');
    {
        const r = await call('POST ' + P + '/studio/nonsense', {});
        ok('it is a 400', r.status === 400, r.status);
        ok('and says which stage', /nonsense/.test(r.body.error || ''), r.body.error);
    }

    console.log('');
    console.log('=== the stage budget comes from root, not a literal ===');
    {
        const index = fs.readFileSync(path.join(MOD, 'index.cjs'), 'utf8');
        /* The derivation is three lines apart, not two, and matching on a character count
           from the setting to the use is a check that fails the moment anyone reformats
           a line — which is how a check ends up commented out. Both halves are asserted
           on their own instead. */
        ok('the route reads the setting', /settings\.askTimeoutSec/.test(index));
        ok('and derives the stage budget from it', /stageMs\s*=\s*Math\.max\(askMs/.test(index));
        ok('and passes that budget to the stage', /totalMs:\s*stageMs/.test(index));
        ok('studio.cjs has no 120000 of its own',
            !/totalMs: 1[0-9]{5}/.test(fs.readFileSync(path.join(MOD, 'studio.cjs'), 'utf8')));
        /* 2026-10-22: the route passes the RESOLVED preference, and that is the
         * better shape. The stored preference can be a NAME -- an alias
         * ("ThisAirflow/Thisaflow") or a set name ("ThisCode") -- and the studio
         * hands the value straight to the model call, which wants a model id.
         * Passed as typed, every studio stage asked for a model called
         * "ThisAirflow/Thisaflow" and got nothing back. The old assertion
         * demanded `root.get('modelId')`; what it was really asserting is that
         * the preference reaches the stage at all, and the value it carries has
         * to be a model. Both are asserted now, and the second one is the one
         * that catches a name being passed through unresolved. */
        ok('the route passes the model preference through, resolved to a model id',
            /preferModel:\s*registry\.resolvePreference\(prefDir\)/.test(index));
        ok('and the value it passes is a model id, not the name that was stored',
            !/preferModel:\s*root\.get\('modelId'\)/.test(index),
            'a name passed as typed is a model the gateway does not serve');
    }

    brain.ask = realAsk;
    console.log('');
    console.log('  ' + pass + ' passed, ' + fail + ' failed');
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* best effort */ }
    process.exit(fail ? 1 : 0);
})().catch((e) => {
    brain.ask = realAsk;
    console.log('  the harness itself failed: ' + e.message);
    console.log(e.stack);
    process.exit(1);
});

// time: real 2026-12-16T04:04:06.153Z  |  warped 2026-12-16T04:04:30.795Z (+00:00:16.426)  |  5.0x  |  saved 16.426s  |  real 00:00:08.213  |  modelled 00:00:24.639  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
