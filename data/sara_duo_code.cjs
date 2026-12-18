'use strict';

/* Duo paired code author — write code with duo, known by both sides at once.
 *
 * Owner order 2026-11-26 (Thai, translated): "Create a program. Write code
 * following duo so we know it together at the same time."
 *
 * One program, one shared journal. Duo authors a named code/note target through
 * the SAME guarded save route the modal uses; the write appends one record to
 * the shared action journal that the paired duo terminal tails. So the moment
 * duo writes code, the modal sees the identical record -- "received together".
 *
 * CONTROLLED (no second write surface):
 *   - named targets only; no caller path, URL or shell command
 *   - writes through /api/workfiles/save (backup + deny-list + root/syntax gate)
 *   - fixed snippets in this file; caller picks a name, never raw content
 *   - one credit line, never stripped on mirror/recall
 *
 * Usage (through time warp):
 *   node data/cd_airflow.cjs -t 300 sara_duo_code.cjs status
 *   node data/cd_airflow.cjs -t 300 sara_duo_code.cjs author duo-code
 *   node data/cd_airflow.cjs -t 300 sara_duo_code.cjs read duo-code
 */

const BASE = process.env.SARA_DUO_CODE_BASE || 'http://127.0.0.1:80';
const JOURNAL = 'C:/sara/memory/notes/sara_probe_actions.jsonl';
const VIEW_LOG = 'C:/sara/memory/notes/sara_duo_terminal_view.jsonl';
const CREDIT = 'Big Pickle (opencode/big-pickle)';

const TARGETS = Object.freeze({
    'duo-code': 'F:/Users/User/airflow_migration_project/infinity_memory/sara_duo_authored.cjs',
    'duo-note': 'C:/sara/memory/notes/sara_duo_authored_note.md'
});

/* Real, named code. Duo selects a name; the content is fixed here, so the
 * caller can never inject a path, command or secret into a write. */
const SNIPPETS = Object.freeze({
    'duo-code': [
        "'use strict';",
        '/* Authored by duo, paired with the /assistant modal, through the guarded',
        '   /api/workfiles/save route. Every write is copied to the shared journal. */',
        'function duoIdentity() {',
        "  return { author: 'duo', pairedWith: 'sara', credit: 'Big Pickle (opencode/big-pickle)' };",
        '}',
        'module.exports = { duoIdentity };',
        ''
    ].join('\n'),
    'duo-note': [
        '# Duo authored note',
        '',
        'Written by duo through the guarded workfiles route, paired with the modal.',
        'Both sides read the same action journal, so the write is known at once.',
        'Credit: ' + CREDIT + ', commissioned by owner THIS-DEKE.',
        ''
    ].join('\n')
});

const ACTIONS = Object.freeze(['status', 'targets', 'author', 'read', 'verify']);

async function getJSON(p, q, ms) {
    const u = BASE + p + (q ? '?' + new URLSearchParams(q).toString() : '');
    const r = await fetch(u, { signal: AbortSignal.timeout(ms || 30000) });
    const j = await r.json();
    if (!r.ok && !j.ok) throw new Error(p + ' HTTP ' + r.status);
    return j;
}
async function postJSON(p, body, ms) {
    const r = await fetch(BASE + p, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(ms || 30000)
    });
    return { http: r.status, json: await r.json() };
}

/* Both sides read this one journal. A record written here is the exact record
 * the paired duo terminal prints -- no second copy to drift out of sync. */
async function journalAppend(rec) {
    const cur = await getJSON('/api/workfiles/read',
        { path: JOURNAL, browse: '1' }, 60000);
    const lines = (cur.missing || !cur.ok) ? [] : String(cur.text || '').split('\n').filter(Boolean);
    if (lines.length >= 10000) return { ok: false, error: 'journal cap' };
    const line = JSON.stringify(Object.assign({
        at: new Date().toISOString(), actor: 'duo-code', credit: CREDIT
    }, rec));
    const w = await postJSON('/api/workfiles/save',
        { path: JOURNAL, content: lines.concat([line]).join('\n') + '\n', create: '1' }, 60000);
    return { ok: !!w.json.ok, http: w.http, error: w.json.error };
}

async function status() {
    let health = 'down';
    try {
        const r = await fetch(BASE + '/tools/health', { signal: AbortSignal.timeout(15000) });
        health = String(r.status);
    } catch (e) { health = 'ERR ' + e.message; }
    const s = await getJSON('/api/sara/workbench/settings');
    return { ok: true, action: 'status', health, language: s.settings.language,
        answer_mode: s.settings.answer_mode, owner_first: s.settings.owner_first,
        journal: JOURNAL, targets: Object.keys(TARGETS), at: new Date().toISOString() };
}

async function author(name) {
    if (!Object.prototype.hasOwnProperty.call(TARGETS, name)) {
        return { ok: false, error: 'unknown target (use: ' + Object.keys(TARGETS).join(', ') + ')' };
    }
    const content = SNIPPETS[name];
    const w = await postJSON('/api/workfiles/save',
        { path: TARGETS[name], content, create: '1' }, 60000);
    const out = {
        ok: !!w.json.ok, action: 'author', author: 'duo', target: name,
        path: TARGETS[name], http: w.http, bytes: Buffer.byteLength(content),
        guard: { ok: !!w.json.ok, backup: w.json.backup, created: w.json.created,
            backup_count: w.json.backup_count, error: w.json.error }
    };
    /* The instant the write lands, the paired modal/terminal sees this record. */
    out.shared = await journalAppend({ action: 'duo-author',
        target: name, ok: out.ok, bytes: out.bytes,
        note: 'written by duo, known by sara at the same time' });
    out.ok = out.ok && out.shared.ok;
    return out;
}

async function read(name) {
    if (!Object.prototype.hasOwnProperty.call(TARGETS, name)) {
        return { ok: false, error: 'unknown target' };
    }
    const j = await getJSON('/api/workfiles/read', { path: TARGETS[name], browse: '1' }, 60000);
    return { ok: !!j.ok, action: 'read', author: 'duo', target: name,
        lines: j.lines, has_identity: /Identity|authored note/i.test(j.text || ''),
        error: j.error || null };
}

async function verify(name) {
    const r = await read(name);
    const j = await getJSON('/api/sara/workbench/settings');
    return { ok: r.ok && !!j.ok, action: 'verify', target: name, file_ok: r.ok,
        language: j.settings.language, paired: true };
}

(async () => {
    const [action, a] = process.argv.slice(2);
    if (!action || !ACTIONS.includes(action)) {
        console.log('DUO_CODE ' + JSON.stringify({ ok: false,
            error: 'action required: ' + ACTIONS.join(', ') }));
        return;
    }
    let out;
    try {
        if (action === 'status') out = await status();
        else if (action === 'targets') out = { ok: true, action,
            targets: TARGETS, actions: ACTIONS, journal: JOURNAL, view_log: VIEW_LOG };
        else if (action === 'author') out = await author(a);
        else if (action === 'read') out = await read(a);
        else out = await verify(a);
    } catch (e) { out = { ok: false, action, error: String(e.message || e) }; }
    console.log('DUO_CODE ' + JSON.stringify(out));
})().catch((e) => { console.error('ERR ' + String(e.message || e)); process.exit(1); });

// time: real 2026-12-16T04:04:06.108Z  |  warped 2026-12-16T04:04:30.659Z (+00:00:16.335)  |  5.0x  |  saved 16.335s  |  real 00:00:08.168  |  modelled 00:00:24.503  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
