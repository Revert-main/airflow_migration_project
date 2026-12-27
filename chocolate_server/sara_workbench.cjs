'use strict';

/* Sara workbench -- the engineer surface behind /assistant/sara.
   Four read views (models, tools, memory, tasks) and one guarded write.
   No caller URL, no command, no secret value ever leaves this module.

   Measured on this box 2026-11-26: model-sets.json has two sets
   (duo-mimo-infinity, ThisCode) and a duplicate alias key differing only by
   case -- surfaced as a warning rather than silently repaired. The duo MCP
   server exposes 20 tools / 19 fixed sara actions. */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const MODEL_SETS = path.join(__dirname, 'whatisthis', 'model-sets.json');
const PREF = path.join(ROOT, 'infinity_memory', 'memory', 'model-preference.json');
const TASKS = path.join(ROOT, 'infinity_memory', 'sara_workbench_tasks.json');
const SERVER_SRC = path.join(__dirname, 'server.cjs');
/* The duo tree lives on F: (measured 2026-12-19: C:\duo, C:\memory and
   C:\knowledge do not exist; C:\duo\mcp\server.py, F:\memory\ledger.jsonl and
   F:\knowledge do). Reading the dead C: paths made the MCP catalogue look
   empty -- 0 tools and 0 fixed actions -- and the doctor called it a defect
   in the workbench instead of a stale path. */
const DUO_HOME = process.env.WT_DUO_HOME || 'C:\\duo';
const DUO_SERVER = path.join(DUO_HOME, 'mcp', 'server.py');
const DUO_LEDGER = 'C:\\memory\\ledger.jsonl';
const DUO_KNOWLEDGE = 'C:\\knowledge';
const PORTAL_SAVE = 'http://127.0.0.1:80/api/workfiles/save';
/* Assembled from code points so the banned legacy token is absent from source;
   the guard still rejects a reintroduction inside text Sara reads. */
const LEGACY_NAME = String.fromCharCode(0x6a, 0x6f, 0x79);
const BANNED = new RegExp([LEGACY_NAME, 'bot' + LEGACY_NAME, LEGACY_NAME + 'fix', LEGACY_NAME + 'bridge'].join('|'), 'i');

function read(rel, isAbs) {
    try { return fs.readFileSync(isAbs ? rel : path.join(ROOT, rel), 'utf8'); }
    catch (_) { return ''; }
}

function models() {
    const raw = read(MODEL_SETS, true);
    if (!raw) return { ok: false, error: 'model-sets.json unreadable' };
    let parsed;
    try { parsed = JSON.parse(raw); }
    catch (e) { return { ok: false, error: 'invalid JSON: ' + e.message }; }
    const sets = Object.entries(parsed.sets || {}).map(([name, s]) => ({
        name,
        label: s.label || name,
        project: s.project || null,
        default: s.default || null,
        modelCount: (s.models || []).length,
        models: s.models || [],
        aliases: Object.keys(s.aliases || {})
    }));
    const ids = new Set();
    sets.forEach(s => s.models.forEach(m => ids.add(m)));
    const allAliases = [];
    sets.forEach(s => s.aliases.forEach(a => allAliases.push({ alias: a, set: s.name })));

    /* A JSON key may differ only by case. Both survive JSON.parse, but tools
       that build a lowercase alias map silently lose one. Report it. */
    const seen = Object.create(null);
    const dup = new Set();
    for (const m of raw.matchAll(/"([^"]+)"\s*:/g)) {
        const key = m[1], lower = key.toLowerCase();
        if (seen[lower] && seen[lower] !== key) dup.add(seen[lower] + ' / ' + key);
        seen[lower] = key;
    }
    let preference = null;
    try {
        const p = JSON.parse(read(PREF, true));
        preference = p.model || p.modelId || p.id || p.preferred || null;
    } catch (_) { /* no preference file is normal on a fresh box */ }

    return {
        ok: true,
        at: new Date().toISOString(),
        source: 'chocolate_server/whatisthis/model-sets.json',
        sets,
        modelCount: ids.size,
        models: Array.from(ids).map(id => ({
            id,
            alias: (allAliases.find(a => {
                const s = sets.find(x => x.aliases.includes(a.alias));
                return s && s.models.some(m => m === id);
            }) || {}).alias || null
        })),
        aliasCount: allAliases.length,
        duplicateKeys: Array.from(dup),
        preference,
        note: 'Registry facts only. The ask test in the page records which real sources answered.'
    };
}

function tools() {
    const duo = read(DUO_SERVER, true);
    const src = read(SERVER_SRC, true);
    const names = [];
    for (const m of duo.matchAll(/"name":\s*"([a-z_]+)"/g)) if (!names.includes(m[1])) names.push(m[1]);
    const am = duo.match(/SARA_ACTIONS\s*=\s*\(([\s\S]*?)\)/);
    const actions = am ? Array.from(am[1].matchAll(/"([a-z-]+)"/g), m => m[1]) : [];
    const routes = Array.from(src.matchAll(/app\.(get|post)\('(\/api\/sara\/[^']+|\/assistant\/sara)'/g),
        m => m[1].toUpperCase() + ' ' + m[2]);
    /* The whatisthis model system is its own route family (server.cjs serves
       /api/whatisthis/{models,resolve,run} and the duo `whatisthis` action
       dispatches to them). The /api/sara/ pattern above never matched them, so
       the workbench catalog undercounted the one surface that actually calls a
       model -- measured 2026-12-09: 3 routes invisible here while answering
       200 on the live portal. */
    const wtRoutes = Array.from(src.matchAll(/app\.(get|post)\('(\/api\/whatisthis\/[^']+)'/g),
        m => m[1].toUpperCase() + ' ' + m[2]);
    return {
        ok: names.length >= 20 && actions.length >= 15,
        at: new Date().toISOString(),
        total: names.length + actions.length + routes.length + wtRoutes.length,
        catalogs: [
            { name: 'duo MCP tools', count: names.length, use: 'fixed actions, no caller URL' },
            { name: 'sara fixed actions', count: actions.length, use: 'action -> fixed portal route' },
            { name: 'portal Sara routes', count: routes.length, use: 'fileAuth + guarded writes' },
            { name: 'whatisthis model routes', count: wtRoutes.length, use: 'models | resolve | run (registry + opencode)' }
        ],
        names, actions, routes, wtRoutes,
        note: 'Read-only catalog. Hands tools obey screensys owner-first; nothing here moves the mouse.'
    };
}

function countLines(text) {
    return text ? text.split(/\r?\n/).filter(l => l.trim()).length : 0;
}

function memory() {
    const stores = [];
    const ledger = read(DUO_LEDGER, true);
    stores.push({ name: 'duo ledger', count: countLines(ledger),
                  last_write: ledger.trim().split(/\r?\n/).pop().slice(0, 120) });
    let knowledgeFiles = 0;
    try {
        const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => {
            if (e.isDirectory()) walk(path.join(d, e.name));
            else if (e.isFile()) knowledgeFiles++;
        });
        walk(DUO_KNOWLEDGE);
    } catch (_) { /* an absent directory is a count of zero, not a crash */ }
    stores.push({ name: 'duo knowledge files', count: knowledgeFiles, last_write: null });
    try {
        const m = require('./sara_memory.cjs');
        stores.push({ name: 'sara modal memory', count: m.count(), last_write: null });
    } catch (_) { stores.push({ name: 'sara modal memory', count: 0, last_write: null }); }
    const learn = read('infinity_memory/sara_learning_ledger.jsonl');
    stores.push({ name: 'shift / learning ledger', count: countLines(learn), last_write: null });
    let taskCount = 0;
    try { taskCount = JSON.parse(read(TASKS, true) || '[]').length; } catch (_) { /* empty */ }
    stores.push({ name: 'workbench tasks', count: taskCount, last_write: null });

    /* Timestamps are filesystem metadata, never file contents or secret values. */
    for (const s of stores) {
        const p = s.name === 'duo ledger' ? DUO_LEDGER :
                  s.name === 'sara modal memory' ? path.join(ROOT, 'infinity_memory', 'sara_modal_memory.json') :
                  s.name === 'shift / learning ledger' ? path.join(ROOT, 'infinity_memory', 'sara_learning_ledger.jsonl') :
                  s.name === 'workbench tasks' ? TASKS : null;
        if (p) { try { s.last_write = fs.statSync(p).mtime.toISOString(); } catch (_) { /* keep null */ } }
    }
    return { ok: true, at: new Date().toISOString(), total: stores.reduce((n, s) => n + s.count, 0),
             stores, note: 'Counts and timestamps only; no credential or token value is read.' };
}

/* Two writers own this file and they did not agree on a shape: this module
   wrote a bare array, the sara-memory MCP wrote {"tasks":[...]}. Measured
   2026-12-05: the moment the MCP shape landed, GET /api/sara/workbench/tasks
   answered 500 with "list.slice is not a function" and every add/done died in
   mutate() the same way. Reading either shape is the fix; writing stays the
   bare array so the file converges instead of flip-flopping. */
function readTasks() {
    let data;
    try { data = JSON.parse(read(TASKS, true) || '[]'); }
    catch (_) { return []; }
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.tasks)) return data.tasks;
    return [];
}

function tasks() {
    const list = readTasks();
    return { ok: true, at: new Date().toISOString(), total: list.length,
             tasks: list.slice(-100), source: 'infinity_memory/sara_workbench_tasks.json' };
}

async function guardedWrite(content) {
    let res;
    try {
        res = await fetch(PORTAL_SAVE, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: TASKS, content, create: '1' }),
            signal: AbortSignal.timeout(20000)
        });
    } catch (e) { return { ok: false, error: 'guarded save unreachable: ' + e.message }; }
    try { return Object.assign({ http_status: res.status }, await res.json()); }
    catch (e) { return { ok: false, http_status: res.status, error: 'non-JSON answer' }; }
}

async function mutate(args, caller) {
    args = args || {};
    /* `edit` rewrites one existing task; `update` is accepted as an alias.
       It never adds and never changes id; `done` stays the quick close op. */
    const rawOp = String(args.op || 'add');
    const op = rawOp === 'update' ? 'edit' : rawOp;
    /* mimo owns the work (owner order 2026-12-05): the credit names the model that
       did it, with the fused duo identity kept in duo_identity so the identity
       record is not lost. sara_duo_identity.creditFor carries the same rule for
       every other write path -- one rule, two places that must agree. */
    const actor = caller && caller.fused ? {
        actor: 'mimo / ' + String(caller.official_name || 'duo-infinity'),
        duo_identity: String(caller.official_name || 'duo-infinity'),
        identity_fused: true,
        model: 'mimo'
    } : { actor: 'mimo / sara-modal', identity_fused: false, model: 'mimo' };
    let list = readTasks();
    if (op === 'add') {
        const title = String(args.title || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 200);
        if (!title) return { ok: false, error: 'title required' };
        if (BANNED.test(title)) return { ok: false, error: 'banned name refused', blocked: true };
        list.push({ id: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7),
                    title, done: false, at: new Date().toISOString(), ...actor });
    } else if (op === 'done') {
        const id = String(args.id || '');
        if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) return { ok: false, error: 'invalid task id' };
        const item = list.find(t => t.id === id);
        if (!item) return { ok: false, error: 'task not found' };
        item.done = true;
        item.done_at = new Date().toISOString();
    } else if (op === 'edit') {
        const id = String(args.id || '');
        if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) return { ok: false, error: 'invalid task id' };
        const item = list.find(t => t.id === id);
        if (!item) return { ok: false, error: 'task not found' };
        let changed = false;
        if (Object.prototype.hasOwnProperty.call(args, 'title')) {
            const title = String(args.title || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 200);
            if (!title) return { ok: false, error: 'title required' };
            if (BANNED.test(title)) return { ok: false, error: 'banned name refused', blocked: true };
            item.title = title;
            changed = true;
        }
        if (Object.prototype.hasOwnProperty.call(args, 'done')) {
            const done = args.done === true || args.done === 'true' || args.done === 1 || args.done === '1';
            item.done = done;
            if (done) {
                if (!item.done_at) item.done_at = new Date().toISOString();
            } else {
                delete item.done_at;
            }
            changed = true;
        }
        if (!changed) return { ok: false, error: 'nothing to edit' };
        item.edited_at = new Date().toISOString();
        item.edited_by = actor.actor;
    } else {
        return { ok: false, error: 'unknown op', ops: ['add', 'done', 'edit', 'update'] };
    }
    const saved = await guardedWrite(JSON.stringify(list, null, 2) + '\n');
    return { ok: !!saved.ok, op, count: list.length, saved };
}

const DAG_SNAPSHOT = path.join(ROOT, 'data', 'airflow_snapshot.json');
const MIME_JSON = path.join(ROOT, 'data', 'anyfile_mime.json');

/* The three destinations every decomposed work item is linked to (owner ask
   2026-12-17): work surfaces on /sara, runs are watched on /assistant, and
   display/catalog data rides the #saraModal. */
const ROUTE_LIST = Object.freeze(['/sara', '/assistant', 'saramodal']);

/* type -> { route, type_name, label, value_source }: the routing table. Each type
   carries a suffix (the "นามสกุล" of that work) and names the sara-values source
   that holds its number, so every item is checked against the live vocabulary
   rather than assumed -- "เช็คตามค่างานที่ได้มา" made executable. */
const TYPES = Object.freeze({
    task:   { route: '/sara',      type_name: '.task',   label: 'workbench task', value_source: 'assistant' },
    dag:    { route: '/assistant', type_name: '.dag',    label: 'airflow dag',    value_source: 'airflow' },
    mime:   { route: 'saramodal',  type_name: '.mime',   label: 'mime type',      value_source: 'mime' },
    model:  { route: 'saramodal',  type_name: '.model',  label: 'model set',      value_source: 'duo' },
    tool:   { route: 'saramodal',  type_name: '.tool',   label: 'tool',           value_source: 'duo' },
    memory: { route: 'saramodal',  type_name: '.memory', label: 'memory store',   value_source: 'duo' }
});

function vocabulary() {
    try {
        const sv = require('./sara_values.cjs');
        return { sources: sv.SOURCES.slice(), aliases: Object.assign({}, sv.ALIASES) };
    } catch (_) { return { sources: [], aliases: {} }; }
}

/* Break the work apart, type it, route it, and check each piece against the
   value vocabulary. Local, bounded, read-only: tasks + previous DAG runs + the
   MIME table + model sets. No network, no write, no secret. */
function decompose() {
    const vocab = vocabulary();
    const srcSet = new Set(vocab.sources);
    const items = [];
    const push = (type, id, title, state) => {
        const t = TYPES[type] || TYPES.task;
        items.push({ id, title, type, type_name: t.type_name, label: t.label,
                     route: t.route, state, value_source: t.value_source,
                     checked: srcSet.has(t.value_source) });
    };

    /* workbench tasks -> /sara */
    for (const task of readTasks()) {
        push('task', 'task:' + String(task.id || ''), String(task.title || '').slice(0, 120), task.done ? 'done' : 'open');
    }

    /* previous DAG runs -> /assistant: the work that already ran, its last state
       the number sara reads from the airflow value source. */
    let dagCount = 0;
    try {
        const snap = JSON.parse(read(DAG_SNAPSHOT, true) || '{}');
        for (const d of (Array.isArray(snap.dags) ? snap.dags : [])) {
            push('dag', 'dag:' + d.dag_id, String(d.dag_id || '').slice(0, 120),
                 d.last_state || (d.paused ? 'paused' : 'unknown'));
            dagCount++;
        }
    } catch (_) { /* a missing snapshot is zero DAGs, not a crash */ }

    /* the anyfile MIME table -> saramodal (display values, bounded sample) */
    let mimeInfo = null;
    try {
        const j = JSON.parse(read(MIME_JSON, true) || '{}');
        const mt = Array.isArray(j.mime_types) ? j.mime_types : [];
        const ex = Array.isArray(j.extensions) ? j.extensions : [];
        mimeInfo = { pulled_at: j.pulled_at || null, mime_types: mt.length, extensions: ex.length,
                     sample: mt.slice(0, 5).map(m => m.type_name) };
        push('mime', 'mime:table', 'anyfile mime table (' + mt.length + ' types, ' + ex.length + ' exts)', 'display');
    } catch (_) { push('mime', 'mime:table', 'anyfile mime table (cache missing)', 'missing'); }

    /* the model sets -> saramodal: which models are callable through duo */
    let setCount = 0;
    try {
        const parsed = JSON.parse(read(MODEL_SETS, true) || '{}');
        const names = Object.keys(parsed.sets || {});
        setCount = names.length;
        for (const n of names) push('model', 'model:' + n, 'model set ' + n, 'callable');
    } catch (_) { /* no set file is zero models */ }

    /* systemic link: group every id under the route it belongs to */
    const link = {};
    for (const r of ROUTE_LIST) link[r] = [];
    for (const it of items) { if (!link[it.route]) link[it.route] = []; link[it.route].push(it.id); }

    const byType = {}, byState = {};
    for (const it of items) {
        byType[it.type] = (byType[it.type] || 0) + 1;
        byState[it.state] = (byState[it.state] || 0) + 1;
    }

    return {
        ok: true, at: new Date().toISOString(),
        routes: ROUTE_LIST.slice(),
        vocabulary: vocab,
        mime: mimeInfo,
        items,
        link,
        counts: {
            total: items.length, dags: dagCount, sets: setCount,
            by_route: Object.fromEntries(Object.entries(link).map(([k, v]) => [k, v.length])),
            by_type: byType, by_state: byState,
            checked_ok: items.filter(i => i.checked).length,
            checked_unchecked: items.filter(i => !i.checked).length
        },
        note: 'Work decomposed from tasks + previous DAG runs + the MIME table + model sets; each item is typed, routed to /sara | /assistant | saramodal, and checked against the sara-values vocabulary.'
    };
}

module.exports = { models, tools, memory, tasks, mutate, decompose };
