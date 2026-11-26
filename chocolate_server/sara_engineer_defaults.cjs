'use strict';

/* Engineer-level defaults for /assistant/sara.
 *
 * A default in this file is a decision with a reason and a source, not a magic
 * value buried in a page. The page asks for the effective catalogue on load, so
 * the HTML cannot drift away from the server: changing a control here changes
 * what the operator sees without editing markup.
 *
 * Measured on this box 2026-11-27: the six core workbench routes answered in
 * 2-68 ms warm, the portal cold start can take ~40 s, and free RAM was under
 * 1 GB. Hence a bounded 8 s probe timeout and a concurrency of 4: enough
 * headroom for a cold read, small enough that six probes cannot exhaust the box.
 *
 * Nothing here writes a file and nothing here holds a secret. Values that an
 * operator already persisted in sara_settings still win; this catalogue only
 * supplies the starting point and the reason for it. */

const settings = require('./sara_settings.cjs');

const PROFILE = Object.freeze({
    id: 'engineer-2026-11-27',
    title: 'Sara engineer workbench defaults',
    applied_by: '/assistant/sara',
    source: 'chocolate_server/sara_engineer_defaults.cjs'
});

/* UI-only controls. They are deliberately NOT added to sara_settings: their
   values never need a guarded write, and keeping them out of that file means a
   UI change cannot force a settings-file migration. */
const ENGINEER = Object.freeze({
    chat_mode: 'auto',
    online_provider: 'bing',
    graphics_key: 'figma',
    plan_source: 'sara-workbench',
    task_area: 'workbench',
    learn_kind: 'lesson',
    session_label: 'workbench',
    measure_group: 'core',
    measure_timeout_ms: 8000,
    measure_concurrency: 4,
    measure_retries: 0,
    measure_deep: false,
    code_path_placeholder: 'data/name.cjs',
    teacher: 'Big Pickle (opencode/big-pickle)',
    commissioned_by: 'owner THIS-DEKE',
    credit_policy: 'teacher name is permanent; never stripped on append, recall or sync'
});

const SECRETISH = /token|password|secret|api[_-]?key|credential/i;

/* One short "why" per value. A reader should be able to answer "why is this
   the default?" without opening three modules. */
const REASONS = Object.freeze({
    language: ['th', 'The operator writes Thai; files and code stay English.', 'chocolate_server/sara_settings.cjs:29'],
    answer_mode: ['unlimited', 'Unlimited is help scope, not a quota claim; commands still win.', 'chocolate_server/sara_settings.cjs:30'],
    probe_timeout_ms: [20000, 'Matches the portal cold-start budget and the duo read timeout.', 'chocolate_server/sara_settings.cjs:34'],
    deep_doctor: [true, 'A full check is cheap next to a wrong green answer.', 'chocolate_server/sara_settings.cjs:35'],
    owner_first: [true, 'Safety invariant: a caller cannot switch owner hands off.', 'chocolate_server/sara_settings.cjs:73'],
    chat_mode: ['auto', 'Commands resolve first, named narrow modes stay available.', 'pages/sara_engineer_workbench.html:66'],
    online_provider: ['bing', 'First fixed provider in the measured order [bing, wiki].', 'chocolate_server/sara_online.cjs'],
    graphics_key: ['figma', 'First fixed design reference key; no caller URL is accepted.', 'chocolate_server/sara_graphics.cjs:42'],
    plan_source: ['sara-workbench', 'Every plan record carries a stable, non-secret source.', 'chocolate_server/sara_plan.cjs'],
    task_area: ['workbench', 'Tasks opened from this panel are tagged with their origin.', 'pages/sara_engineer_workbench.html:227'],
    learn_kind: ['lesson', 'A lesson is recallable as knowledge, not a one-off note.', 'pages/sara_engineer_workbench.html:160'],
    session_label: ['workbench', 'Sara session ids are separate from OpenCode session ids.', 'chocolate_server/sara_session.cjs'],
    measure_group: ['core', 'Core is the six fast local routes; deps and full are opt-in.', 'chocolate_server/sara_measure.cjs'],
    measure_timeout_ms: [8000, 'Core routes measured 2-68 ms warm; 8 s bounds a hung dependency.', 'chocolate_server/sara_measure.cjs'],
    measure_concurrency: [4, 'Four workers cap load on a box measured below 1 GB free RAM.', 'chocolate_server/sara_measure.cjs'],
    measure_retries: [0, 'An immediate retry hides a flaky service; re-run explicitly instead.', 'chocolate_server/sara_measure.cjs'],
    measure_deep: [false, 'Deep checks are operator-triggered, never part of a page load.', 'chocolate_server/sara_measure.cjs'],
    code_path_placeholder: ['data/name.cjs', 'The guarded save owns the real path; the page only suggests a name.', 'chocolate_server/server.cjs /api/workfiles/save'],
    teacher: ['Big Pickle (opencode/big-pickle)', 'Permanent credit; never stripped on append, recall or sync.', 'C:/sara/memory/notes/upgrade-tasks.jsonl'],
    commissioned_by: ['owner THIS-DEKE', 'Permanent credit; the owner commissioned this work.', 'C:/sara/memory/notes/upgrade-tasks.jsonl'],
    credit_policy: ['teacher name is permanent; never stripped on append, recall or sync', 'Guard against credit loss in future append and sync paths.', 'C:/sara/memory/notes/upgrade-tasks.jsonl']
});

function keyReason(key, value) {
    const r = REASONS[key];
    if (r) return { why: r[1], source: r[2] };
    if (/^panel_/.test(key)) {
        return { why: 'Every assistant panel is visible until the operator turns it off.',
                 source: 'chocolate_server/sara_settings.cjs:21' };
    }
    return { why: 'Fixed key validated before it reaches the guarded save.',
             source: 'chocolate_server/sara_settings.cjs:51' };
}

function effective() {
    let stored = {};
    try { stored = settings.settings().settings || {}; }
    catch (_) { /* the settings route supplies defaults on a fresh box */ }
    const values = Object.assign({}, ENGINEER, stored);
    /* The invariant is re-asserted here as well as in sara_settings: a stored
       file that predates the guard must not weaken the served defaults. */
    values.owner_first = true;
    return values;
}

function catalog() {
    const values = effective();
    const entries = Object.keys(values).sort().map(key => {
        const reason = keyReason(key, values[key]);
        return {
            id: key,
            kind: /^panel_/.test(key) ? 'panel' : (key.indexOf('measure_') === 0 ? 'measurement' : 'control'),
            object: /^panel_/.test(key) ? 'assistant panel' :
                    (key.indexOf('measure_') === 0 ? 'measurement runner' : 'workbench control'),
            value: values[key],
            why: reason.why,
            source: reason.source
        };
    });
    /* A secret-like key must never be served, even if a stale settings file
       happens to carry one. The settings route strips three names only; this
       pattern is wider and is applied to both keys and string values. */
    const clean = entries.filter(e => !SECRETISH.test(e.id) &&
        !(typeof e.value === 'string' && SECRETISH.test(e.value)));
    /* Serve the same filtered set as the catalogue rows. A stale key in the
       settings file must not reappear through the values map beside the rows. */
    const cleanValues = clean.reduce(function (o, e) { o[e.id] = e.value; return o; }, {});
    return {
        ok: true,
        at: new Date().toISOString(),
        profile: PROFILE,
        values: cleanValues,
        entries: clean,
        count: clean.length,
        invariants: Object.freeze([
            'owner_first is always true',
            'measurement accepts fixed probe ids only, never a caller URL',
            'every write goes through /api/workfiles/save',
            'no secret value is served or persisted by this catalogue'
        ]),
        note: 'Effective values: persisted fixed settings win, this catalogue supplies the rest.'
    };
}

module.exports = { PROFILE, ENGINEER, effective, catalog };
