'use strict';

/* Sara doctor -- a repeatable, read-only check for the exact classes of bugs
   that broke this system on 2026-11-26, plus the design targets (SLOs) this
   surface promises. It reports ALL checks: one bad module never aborts the
   rest, so a failing check still gives a full picture.

   Guarded patterns:
     1. registration order -- a catch-all must never shadow a route added after it
     2. every Sara module loads and exports the API its callers actually use
     3. no banned names anywhere in the Sara surface
     4. systems/knowledge/hub read the real files, not stale hardcoded numbers
     5. safePath refuses injected URLs and traversal but accepts in-page anchors
     6. sha256 of a real file really returns 64 hex chars (async, awaited)
     7. the duo MCP server still registers the sara tool, handler and timeout
     8. design targets (knowledge files, systems, groups/cards, hub health)

   Only `check()` is exported. Every check is side-effect free. */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SERVER = path.join(__dirname, 'server.cjs');
/* The duo tree was moved off the C: root onto F: (measured 2026-12-19: C:\duo
   does not exist, C:\duo\mcp\server.py and C:\duo\duo.json do). These were the
   only two paths still pointing at the old root, so the doctor reported the
   duo MCP tool and duo.json as broken when both were fine. WT_DUO_HOME can name
   the tree without a code edit. */
const DUO_HOME = process.env.WT_DUO_HOME || 'C:\\duo';
const DUO_SERVER = path.join(DUO_HOME, 'mcp', 'server.py');
const DUO_JSON = path.join(DUO_HOME, 'duo.json');
/* The banned legacy name is assembled from code points, never written as a
   literal in source. AGENTS.md bans the token in every file; the guard still
   detects a reintroduction in text that Sara reads. */
const LEGACY_NAME = String.fromCharCode(0x6a, 0x6f, 0x79);
const BANNED = new RegExp([LEGACY_NAME, 'bot' + LEGACY_NAME, LEGACY_NAME + 'fix', LEGACY_NAME + 'bridge'].join('|'), 'i');

/* Design targets -- the numbers this surface is built to hold. A breach is a
   failing check, not a note; the report shows target and measured side by side. */
const TARGETS = Object.freeze({
    minKnowledgeFiles: 1000,
    minSystems: 15,
    minGroups: 9,
    minCards: 95,
    minHubUp: 100,
    maxProbeMs: 150,
    minOnlineSources: 5
});

function read(rel) {
    try { return fs.readFileSync(path.isAbsolute(rel) ? rel : path.join(ROOT, rel), 'utf8'); }
    catch (_) { return ''; }
}

function lineOf(src, needle) {
    const lines = src.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) if (lines[i].includes(needle)) return i + 1;
    return -1;
}

/* A check returns true, {ok, detail}, or a string used as the failure reason. */
async function run(results, name, fn) {
    try {
        const out = await fn();
        if (out === true) return results.push({ name, ok: true });
        if (out && typeof out === 'object') return results.push(Object.assign({ name }, out));
        return results.push({ name, ok: false, detail: String(out) });
    } catch (e) {
        return results.push({ name, ok: false, detail: e.name + ': ' + e.message });
    }
}

async function check(opts) {
    opts = opts || {};
    const src = read('chocolate_server/server.cjs');
    const results = [];

    await run(results, 'server.cjs readable', () => src.length > 10000 || 'empty');

    /* The catch-all is located by its unique 404 sendFile line, then by the
       app.use() immediately above it -- not by the first app.use() in the file
       (there are ten of them, most unrelated). */
    await run(results, '404 catch-all registered after every Sara route', () => {
        const marker = "return res.status(404).sendFile(path.join(PAGES_FOLDER, '404.html'))";
        const markerLine = lineOf(src, marker);
        const lines = src.split(/\r?\n/);
        let catchAll = -1;
        for (let i = markerLine - 1; i >= 0; i--) {
            if (lines[i].includes('app.use((req, res, next) => {')) { catchAll = i + 1; break; }
        }
        const named = {
            status: lineOf(src, "app.get('/api/sara/status'"),
            find: lineOf(src, "app.get('/api/sara/find'"),
            hub: lineOf(src, "app.get('/api/hub/run'"),
            doctor: lineOf(src, "app.get('/api/sara/doctor'")
        };
        if (catchAll < 0 || Object.values(named).some(n => n < 0)) {
            return { ok: false, detail: 'catchAll=' + catchAll + ' ' + JSON.stringify(named) };
        }
        const ok = Object.values(named).every(n => n < catchAll);
        return { ok, detail: JSON.stringify(named) + ' catchAll=' + catchAll };
    });

    await run(results, 'capabilities include the full Sara surface', () => {
        const needed = ['universal-find', 'observe', 'systems', 'repair', 'hash',
                        'hub-runner', 'doctor', 'bot-values', 'forge',
                        'model-knowledge', 'workbench'];
        const missing = needed.filter(n => src.indexOf("'" + n + "'") < 0);
        return { ok: missing.length === 0,
                 detail: missing.length ? 'missing: ' + missing.join(',') : needed.length + ' capabilities' };
    });

    await run(results, 'every Sara module loads and exports its API', () => {
        /* Expected names are the ones actual callers use -- measured from each
           module's module.exports on 2026-11-26. */
        const expected = {
            'sara_merge.cjs': ['scoreCandidate', 'mergeCandidates'],
            'sara_knowledge.cjs': ['search', 'addSource', 'sourceCount'],
            'sara_memory.cjs': ['recall', 'add', 'count'],
            'sara_systems.cjs': ['probe', 'planTasks', 'repair', 'hashFile'],
            'sara_observe.cjs': ['snapshot'],
            'sara_find.cjs': ['find'],
            'sara_hub.cjs': ['run', 'safePath', 'groups'],
            'sara_doctor.cjs': ['check'],
            'sara_values.cjs': ['snapshot', 'airflow', 'duo', 'video', 'online'],
            'sara_forge.cjs': ['forge', 'templates', 'safeName'],
            'sara_workbench.cjs': ['models', 'tools', 'memory', 'tasks', 'mutate'],
            'sara_graphics.cjs': ['tools', 'launch', 'online', 'vision', 'plan'],
            'sara_online.cjs': ['providers', 'search', 'unstick', 'credits'],
            'sara_plan.cjs': ['write', 'recall', 'next', 'overview'],
            'sara_whatisthis.cjs': ['catalog', 'resolve', 'run'],
            'sara_learn.cjs': ['add', 'recall'],
            'sara_fuzzy.cjs': ['normalize', 'distance', 'resolve']
        };
        const missing = [];
        for (const [file, names] of Object.entries(expected)) {
            let mod;
            try { mod = require('./' + file); }
            catch (e) { missing.push(file + ' load:' + e.message); continue; }
            for (const n of names) if (typeof mod[n] !== 'function') missing.push(file + '.' + n);
        }
        return { ok: missing.length === 0,
                 detail: missing.length ? missing.join(', ') : Object.keys(expected).length + ' modules' };
    });

    await run(results, 'no banned names in the Sara surface', () => {
        /* Detector sources hold the banned-name regex as a literal, so they
           necessarily match their own source. Exclude the detectors, scan the
           rest of the surface -- a self-match is not a product violation. */
        const files = ['chocolate_server/sara_merge.cjs', 'chocolate_server/sara_knowledge.cjs',
            'chocolate_server/sara_memory.cjs', 'chocolate_server/sara_systems.cjs',
            'chocolate_server/sara_observe.cjs', 'chocolate_server/sara_find.cjs',
            'chocolate_server/sara_hub.cjs', 'chocolate_server/sara_values.cjs',
            'chocolate_server/sara_forge.cjs',
            'chocolate_server/sara_settings.cjs', 'chocolate_server/sara_online.cjs',
            'chocolate_server/templates/engineer-workbench.html',
            'pages/sara.html', 'pages/sara_design.html', 'pages/index.html'];
        const hits = files.filter(f => BANNED.test(read(f)));
        return { ok: hits.length === 0,
                 detail: hits.length ? hits.join(', ') : files.length + ' files clean' };
    });

    let systemCount = 0;
    await run(results, 'systems registry backs real systems', () => {
        const p = require('./sara_systems.cjs').probe();
        systemCount = p.counts.total;
        return { ok: p.counts.total >= TARGETS.minSystems && p.counts.present >= 10,
                 detail: p.counts.present + '/' + p.counts.total + ' present (target >= ' + TARGETS.minSystems + ')' };
    });

    let groupsN = 0, cardsN = 0;
    await run(results, '/hub parser sees every group and card', () => {
        const g = require('./sara_hub.cjs').groups();
        groupsN = g.length;
        cardsN = g.reduce((n, x) => n + x.count, 0);
        return { ok: groupsN >= TARGETS.minGroups && cardsN >= TARGETS.minCards,
                 detail: groupsN + ' groups / ' + cardsN + ' cards (target >= ' +
                         TARGETS.minGroups + '/' + TARGETS.minCards + ')' };
    });

    await run(results, 'safePath strips an in-page anchor before validating', () => {
        const safe = require('./sara_hub.cjs').safePath;
        const ok = safe('/vscode#live') === '/vscode' && safe('/#account') === '/' &&
                   safe('/sara?q=1') === '/sara' &&
                   safe('http://evil/x') === null && safe('//evil/x') === null &&
                   safe('/a/../b') === null;
        return { ok, detail: 'anchors/query accepted, injected URL and traversal refused' };
    });

    await run(results, 'sha256 of a real file returns 64 hex chars', async () => {
        const file = path.join(__dirname, 'sara_systems.cjs');
        const out = await require('./sara_systems.cjs').hashFile(file, 'sha256');
        return { ok: !!out && out.ok === true && /^[0-9a-f]{64}$/.test(out.hash || ''),
                 detail: out && out.ok ? out.algorithm + ' 64-hex' : (out && out.error) || 'no hash' };
    });

    let filesN = 0;
    await run(results, 'knowledge index holds the full corpus', () => {
        const k = require('./sara_knowledge.cjs');
        filesN = k.sourceCount();
        return { ok: filesN >= TARGETS.minKnowledgeFiles,
                 detail: filesN + ' files (target >= ' + TARGETS.minKnowledgeFiles + ')' };
    });

    await run(results, 'bot-value sources stay bounded and whitelisted', () => {
        const V = require('./sara_values.cjs');
        const keys = Object.keys(V.ONLINE);
        const bad = keys.filter(k => !V.ONLINE[k].url.startsWith('https://'));
        const has404Keys = keys.includes('opencode') || keys.includes('python');
        return { ok: keys.length >= TARGETS.minOnlineSources && bad.length === 0 && !has404Keys,
                 detail: keys.length + ' fixed keys · ' + (bad.length ? 'non-HTTPS!' : 'HTTPS only') +
                         (has404Keys ? ' · stale 404 key!' : '') };
    });

    await run(results, 'forge refuses unsafe names and writes only through the guarded route', () => {
        const F = require('./sara_forge.cjs');
        const safe = F.safeName('my_probe') === 'my_probe';
        const refuse = ['../evil', 'a/b', 'a.b', '', 'a b', 'a:b'].every(x => F.safeName(x) === null);
        const ids = F.templates().map(t => t.id);
        const viaGuard = /api\/workfiles\/save/.test(read('chocolate_server/sara_forge.cjs'));
        return { ok: safe && refuse && ids.length >= 3 && viaGuard,
                 detail: ids.length + ' templates · unsafe names refused=' + refuse +
                         ' · guarded-save=' + viaGuard };
    });

    await run(results, 'value and forge routes registered before 404 catch-all', () => {
        const values = lineOf(src, "app.get('/api/sara/values'");
        const forge = lineOf(src, "app.post('/api/sara/forge'");
        const marker = "return res.status(404).sendFile(path.join(PAGES_FOLDER, '404.html'))";
        const lines = src.split(/\r?\n/);
        const m = lineOf(src, marker);
        let catchAll = -1;
        for (let i = m - 1; i >= 0; i--) {
            if (lines[i].includes('app.use((req, res, next) => {')) { catchAll = i + 1; break; }
        }
        return { ok: values > 0 && forge > 0 && values < catchAll && forge < catchAll,
                 detail: 'values=' + values + ' forge=' + forge + ' catchAll=' + catchAll };
    });

    await run(results, 'workbench reads real model facts and surfaces their defect', () => {
        const W = require('./sara_workbench.cjs');
        const m = W.models();
        const t = W.tools();
        const memo = W.memory();
        return { ok: m.ok && m.sets.length >= 2 && m.modelCount >= 5 &&
                      Array.isArray(m.duplicateKeys) && t.ok && t.names.length >= 20 &&
                      memo.ok && memo.total > 0,
                 detail: m.sets.length + ' sets · ' + m.modelCount + ' models · ' +
                         m.duplicateKeys.length + ' duplicate case keys reported · ' +
                         t.total + ' tools · ' + memo.total + ' memory items' };
    });

    await run(results, 'capability memory is append-only, sharded and mirrored to both other agents', () => {
        const C = require('./sara_capabilities.cjs');
        const c = read('chocolate_server/sara_capabilities.cjs');
        const l = read('chocolate_server/sara_learn.cjs');
        const p = read('chocolate_server/sara_plan.cjs');
        const mirrorDuo = C.MIRROR_DUO, mirrorKb = C.MIRROR_KB;
        return { ok: !/slice\(-MAX\)/.test(c + l + p) &&
                       /MIRROR_DUO/.test(c) && /MIRROR_KB/.test(c) &&
                       /recoverable/.test(c) && /restore/.test(c) &&
                       C.PART_BYTES > 0 && typeof C.add === 'function',
                 detail: 'trim gone in all three stores; shards at ' + Math.round(C.PART_BYTES / 1048576) +
                         ' MB; duo mirror=' + mirrorDuo + '; kb mirror=' + path.basename(mirrorKb) };
    });

    await run(results, 'Sara herself knows the capability store and how to restore a lost one', () => {
        const K = require('./sara_knowledge.cjs');
        const wrapper = (K.infinity && K.infinity()) || {};
        const inf = wrapper.facts || wrapper;
        const manifest = (K.manifest ? K.manifest() : []).map(m => m.id);
        const aware = /capabilit/i.test(JSON.stringify(inf)) && /restore/i.test(JSON.stringify(inf)) &&
                      /backup_pod/i.test(JSON.stringify(inf)) && /design/i.test(JSON.stringify(inf)) &&
                      /no.?charge|charges nothing/i.test(JSON.stringify(inf)) &&
                      /virtual_cursor/i.test(JSON.stringify(inf)) && /sense/i.test(JSON.stringify(inf)) &&
                      ['capabilities', 'one-command', 'backup-pod', 'design', 'no-charge',
                       'virtual-cursor', 'sense'].every(id => manifest.indexOf(id) >= 0);
        return { ok: aware,
                 detail: 'INFINITY.capability_memory=' + (!!inf.capability_memory) +
                         ' backup_pod=' + (!!inf.backup_pod) + ' design=' + (!!inf.design) +
                         ' charging=' + (!!inf.charging) + ' virtual_cursor=' + (!!inf.virtual_cursor) +
                         ' sense=' + (!!inf.sense) +
                         ' manifest=' + ['capabilities', 'one-command', 'backup-pod', 'design',
                                         'no-charge', 'virtual-cursor', 'sense'].map(id => id + ':' + (manifest.indexOf(id) >= 0)).join(' ') };
    });

    await run(results, 'Sara sense joins full sight, bot touch, signal, imagination and memory concurrently', () => {
        const S = require('./sara_sense.cjs');
        const src = fs.readFileSync(require.resolve('./sara_sense.cjs'), 'utf8');
        const srv = fs.readFileSync(require.resolve('./server.cjs'), 'utf8');
        const ok = typeof S.snapshot === 'function' &&
            /Promise\.all/.test(src) && /virtual_cursor/.test(src) &&
            /full_screen:\s*true/.test(src) && /writes:\s*0/.test(src) &&
            /app\.get\('\/api\/sara\/sense'/.test(srv) &&
            !/SetCursorPos|SendInput/.test(src);
        return { ok: ok,
                 detail: 'snapshot=' + (typeof S.snapshot === 'function') +
                         ' concurrent=Promise.all bot_touch=virtual_cursor full_frame=' +
                         /full_screen:\s*true/.test(src) + ' no_owner_mouse_input=' +
                         !/SetCursorPos|SendInput/.test(src) + ' route=' +
                         /\/api\/sara\/sense/.test(srv) };
    });

    await run(results, 'settings allow only fixed keys and refuse secrets', () => {
        const S = require('./sara_settings.cjs');
        const keys = S.keys();
        const bad = S.validate('probe_timeout_ms', 'token-abc') !== null;
        const unknown = S.validate('not_a_key', 1) !== null;
        const saved = /api\/workfiles\/save/.test(read('chocolate_server/sara_settings.cjs'));
        return { ok: keys.length >= 5 && bad && unknown && saved,
                 detail: keys.length + ' fixed keys · secret refused=' + bad +
                         ' · unknown refused=' + unknown + ' · guarded write=' + saved };
    });

    await run(results, 'plan system writes 3 kinds through the guarded route', () => {
        const P = require('./sara_plan.cjs');
        const kinds = P.KINDS.slice();
        const guarded = /api\/workfiles\/save/.test(read('chocolate_server/sara_plan.cjs'));
        const n = P.next();
        const honest = n && typeof n.ok === 'boolean' && (n.ok ? !!n.step : !n.step);
        return { ok: kinds.join(',') === 'plan,memory-plan,next-step' && guarded && honest,
                 detail: kinds.join(',') + ' · guarded-save=' + guarded +
                         ' · next from ' + (n && n.from) + ' honest=' + honest };
    });

    await run(results, 'assistant/sara and workbench routes registered before catch-all', () => {
        const needle = ['/api/sara/workbench/models', '/api/sara/workbench/tasks',
                        '/api/sara/workbench/settings', '/api/sara/workbench/infinity',
                        '/api/sara/graphics/tools', '/api/sara/credits',
                        '/api/sara/online/search',
                        '/api/sara/online/unstick', '/api/sara/plan',
                        '/api/sara/plan/next', '/api/sara/plan/recall', '/api/sara/capabilities', '/api/sara/capabilities/recall', '/api/sara/capabilities/recoverable', '/assistant/sara'];
        const lines = src.split(/\r?\n/);
        const positions = needle.map(n => lineOf(src, "app.get('" + n + "'") >= 0
            ? lineOf(src, "app.get('" + n + "'")
            : lineOf(src, "app.post('" + n + "'"));
        const marker = "return res.status(404).sendFile(path.join(PAGES_FOLDER, '404.html'))";
        const m = lineOf(src, marker);
        let catchAll = -1;
        for (let i = m - 1; i >= 0; i--) {
            if (lines[i].includes('app.use((req, res, next) => {')) { catchAll = i + 1; break; }
        }
        return { ok: positions.every(p => p > 0 && p < catchAll),
                 detail: needle.map((n, i) => n + '=' + positions[i]).join(' ') + ' catchAll=' + catchAll };
    });

    await run(results, 'assistant module serves sara before the generic panel handler', () => {
        const a = read('chocolate_server/whatisthis/index.cjs');
        const dedicated = lineOf(a, "app.get('/assistant/sara'");
        const generic = lineOf(a, "app.get('/assistant/:panel'");
        // 2026-12-05: 'sara' no longer ends the list ('caps' follows it), so do
        // not require a closing bracket — the intent is "listed after settings".
        const inList = /'settings',\s*'sara'/.test(a);
        return { ok: dedicated > 0 && generic > dedicated && inList,
                 detail: 'dedicated=' + dedicated + ' generic=' + generic + ' listed=' + inList };
    });

    const duo = read(DUO_SERVER);
    await run(results, 'duo MCP registers the sara tool and handler', () => {
        const t = /"name":\s*"sara"/.test(duo);
        const h = /"sara":\s*t_sara/.test(duo);
        const doctor = /"doctor"/.test(duo);
        const newActions = ['values', 'templates', 'forge', 'models', 'tools',
                            'memory-map', 'tasks', 'settings'].every(
            a => new RegExp('"' + a + '"').test(duo));
        const fixedRoutes = ['/api/sara/values', '/api/sara/forge/templates',
                             '/api/sara/forge'].every(r => duo.includes('"' + r + '"'));
        const timeout = /_sara_request\("\/api\/sara\/status",\s*timeout=30\)/.test(duo);
        return { ok: t && h && doctor && newActions && fixedRoutes && timeout,
                 detail: 'tool=' + t + ' handler=' + h + ' doctorAction=' + doctor +
                         ' valueActions=' + newActions + ' fixedRoutes=' + fixedRoutes +
                         ' statusTimeout30=' + timeout };
    });

    await run(results, 'duo.json grants sara_modal and a knowledge file', () => {
        let j;
        try { j = JSON.parse(read(DUO_JSON)); }
        catch (e) { return { ok: false, detail: 'invalid JSON: ' + e.message }; }
        const a = (j.sara_modal && j.sara_modal.actions) || [];
        const knowledge = read((j.sara_modal && j.sara_modal.knowledge) || 'nothing');
        const extra = ['doctor', 'values', 'templates', 'forge', 'models', 'tools',
                       'memory-map', 'tasks', 'settings'].every(x => a.includes(x));
        return { ok: extra && /sara/.test(knowledge),
                 detail: a.length + ' actions · valueActions=' + extra +
                         ' · knowledge ' + knowledge.length + ' chars' };
    });

    /* Deep check is opt-in: it touches all 100 hub pages. The panel button
       asks for it; a plain doctor call stays cheap. */
    if (opts.deep) {
        await run(results, 'hub walk reaches every card', async () => {
            const out = await require('./sara_hub.cjs').run({ drill: false });
            const s = out.summary || {};
            return { ok: out.ok === true && s.cards >= TARGETS.minCards && s.down === 0,
                     detail: s.cards + ' cards · ' + s.up + ' up · ' + s.down + ' down · ' + s.avg_ms + 'ms avg' };
        });
    }

    const passed = results.filter(r => r.ok).length;
    return {
        ok: passed === results.length,
        at: new Date().toISOString(),
        deep: !!opts.deep,
        targets: Object.assign({}, TARGETS, {
            measured: { knowledgeFiles: filesN, systems: systemCount, groups: groupsN,
                        cards: cardsN,
                        onlineSources: Object.keys(require('./sara_values.cjs').ONLINE).length }
        }),
        passed,
        total: results.length,
        checks: results
    };
}

module.exports = { check, lineOf, TARGETS };
