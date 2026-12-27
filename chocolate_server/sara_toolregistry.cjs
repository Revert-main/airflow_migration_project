'use strict';

/* Sara self-service tool registry.
 *
 * A bot may ask for a tool BY ID only. The catalog below is frozen in source:
 * no caller supplies a URL, a path, a command, a script or a file name. Read
 * tools hit fixed portal routes with an allowlisted query shape; write tools
 * accept only fixed fields and are refused while disabled. Every enable and
 * call is appended to C:\sara\memory\notes\tool-usage.jsonl through the same
 * guarded /api/workfiles/save used by the capability and upgrade ledgers.
 *
 * Enabling a tool is preview by default and needs apply:true. The final
 * elevated install remains data/deploy_installed.ps1, operator-run only. */

const fs = require('fs');
const path = require('path');
const saraSettings = require('./sara_settings.cjs');
const saraUpgrade = require('./sara_upgrade.cjs');

const ROOT = path.resolve(__dirname, '..');
const STATE = 'C:\\sara\\memory\\tool-registry-state.json';
const USAGE = 'C:\\sara\\memory\\notes\\tool-usage.jsonl';
const SAVE = 'http://127.0.0.1:80/api/workfiles/save';
const PORTAL = 'http://127.0.0.1:80';
const MAX_RECORDS = 2000;
const LEGACY_NAME = String.fromCharCode(0x6a, 0x6f, 0x79);
const BANNED = new RegExp([LEGACY_NAME, 'bot' + LEGACY_NAME, LEGACY_NAME + 'fix',
                           LEGACY_NAME + 'bridge'].join('|'), 'i');
const SECRET = /(?:password|passwd|api[_-]?key|secret|credential|bearer|token)\b.{0,45}[=:`]\s*\*{0,2}[A-Za-z0-9_+\-\/]{6,}|\bsk-[A-Za-z0-9_\-]{8,}|authorization\s*:/i;
const UNSAFE = /(?:https?:\/\/|[A-Za-z]:[\\\/]|(?:^|\s)\/[\w.-]+\/|\b(?:cmd|powershell|pwsh|bash|sh|wsl)\b\s+[^\s])/i;
const CREDIT = { source: 'sara-toolregistry', teacher: 'Big Pickle (opencode/big-pickle)',
                 commissioned_by: 'owner THIS-DEKE' };

/* access: read | write. query/body are the ONLY payload keys a caller may set. */
const TOOLS = Object.freeze([
    Object.freeze({ id: 'status', label: 'Service status', family: 'portal', access: 'read',
        target: '/api/sara/status', query: [], enabled: true, use: 'Live service and capability status.' }),
    Object.freeze({ id: 'boot', label: 'Boot chain', family: 'portal', access: 'read',
        target: '/api/boot/status', query: [], enabled: true, use: 'Ordered step-by-step boot measurement of this box.' }),
    Object.freeze({ id: 'boot-repair', label: 'Boot repair', family: 'portal', access: 'write',
        target: '/api/boot/repair', method: 'POST', body: ['id', 'apply', 'confirmation_nonce'], enabled: false,
        use: 'Preview a fixed repair by step id; apply only with the one-time server nonce.' }),
    Object.freeze({ id: 'settings', label: 'Settings mirror', family: 'portal', access: 'read',
        target: '/api/sara/settings', query: [], enabled: true, use: 'Fixed settings keys and live values.' }),
    Object.freeze({ id: 'values', label: 'Live values', family: 'portal', access: 'read',
        target: '/api/sara/values', query: ['sources'], enabled: true, use: 'Measured box numbers.' }),
    Object.freeze({ id: 'metrics', label: 'Chat metrics', family: 'portal', access: 'read',
        target: '/api/sara/metrics', query: [], enabled: true,
        use: 'Live fps/ping/loop/cpu/mem/model. Four probed on the server, fps from the last browser snapshot.' }),
    Object.freeze({ id: 'systems', label: 'Systems', family: 'portal', access: 'read',
        target: '/api/sara/systems', query: [], enabled: true, use: 'Known local systems and ports.' }),
    Object.freeze({ id: 'observe', label: 'Observation', family: 'portal', access: 'read',
        target: '/api/sara/observe', query: [], enabled: true, use: 'Recent changes and logs.' }),
    Object.freeze({ id: 'doctor', label: 'Doctor', family: 'portal', access: 'read',
        target: '/api/sara/doctor', query: ['deep'], enabled: false, use: 'Deep consistency check.' }),
    Object.freeze({ id: 'tools', label: 'Tool catalog', family: 'portal', access: 'read',
        target: '/api/sara/workbench/tools', query: [], enabled: true, use: 'Measured fixed tool inventory.' }),
    Object.freeze({ id: 'drive', label: 'Sara drive', family: 'portal', access: 'read',
        target: '/api/sara/drive', query: [], enabled: true, use: 'Folders, skills and settings on C:/sara.' }),
    Object.freeze({ id: 'memory', label: 'Memory recall', family: 'portal', access: 'read',
        target: '/api/sara/memory', query: ['q', 'limit'], enabled: true, use: 'Recall a stored value by keyword.' }),
    Object.freeze({ id: 'learn-recall', label: 'Learned recall', family: 'portal', access: 'read',
        target: '/api/sara/learn', query: ['q', 'limit'], enabled: true, use: 'Recall a learned note by keyword.' }),
    Object.freeze({ id: 'knowledge', label: 'Knowledge search', family: 'portal', access: 'read',
        target: '/api/sara/knowledge', query: ['q', 'limit', 'unlimited'], enabled: true, use: 'Search the knowledge base.' }),
    Object.freeze({ id: 'language', label: 'Language detector', family: 'portal', access: 'read',
        target: '/api/sara/language', method: 'POST', body: ['text'], enabled: true,
        use: 'Speech script and code detection on typed text.' }),
    Object.freeze({ id: 'selfupdate', label: 'Self-update preview', family: 'portal', access: 'read',
        target: '/api/sara/selfupdate', query: [], enabled: true, use: 'Staged manifest and version.' }),
    Object.freeze({ id: 'note', label: 'Shift log write', family: 'ledger', access: 'write',
        target: '/api/truth/note', method: 'POST', body: ['kind', 'text'], enabled: false,
        use: 'Append one fixed work note through the shift-log route.' }),
    Object.freeze({ id: 'learn', label: 'Learned memory write', family: 'ledger', access: 'write',
        target: '/api/sara/learn', method: 'POST', body: ['kind', 'title', 'text', 'tags'], enabled: false,
        use: 'Append one guarded learned note with permanent teacher credit.' }),
    Object.freeze({ id: 'upgrade', label: 'Upgrade queue write', family: 'ledger', access: 'write',
        target: '/api/sara/upgrade', method: 'POST', body: ['op', 'title', 'area', 'detail'], enabled: false,
        use: 'Append one upgrade task through the guarded queue.' }),
    /* ---- work-surface expansion (2026-12-21): fixed routes already live in server.cjs ---- */
    Object.freeze({ id: 'plan', label: 'Plan overview', family: 'portal', access: 'read',
        target: '/api/sara/plan', query: [], enabled: true, use: 'Plan records, next step and open tasks.' }),
    Object.freeze({ id: 'plan-next', label: 'Next plan step', family: 'portal', access: 'read',
        target: '/api/sara/plan/next', query: [], enabled: true, use: 'The single next step from the active plan.' }),
    Object.freeze({ id: 'plan-recall', label: 'Plan recall', family: 'portal', access: 'read',
        target: '/api/sara/plan/recall', query: ['q', 'limit'], enabled: true, use: 'Search plan records by keyword.' }),
    Object.freeze({ id: 'tasks', label: 'Workbench tasks', family: 'portal', access: 'read',
        target: '/api/sara/workbench/tasks', query: [], enabled: true, use: 'Open and done workbench tasks.' }),
    Object.freeze({ id: 'session', label: 'Session info', family: 'portal', access: 'read',
        target: '/api/sara/session', query: [], enabled: true, use: 'Current session identity and state.' }),
    Object.freeze({ id: 'credits', label: 'Credit balance', family: 'portal', access: 'read',
        target: '/api/sara/credits', query: [], enabled: true, use: 'Model credit balance and limits.' }),
    Object.freeze({ id: 'providers', label: 'Online providers', family: 'portal', access: 'read',
        target: '/api/sara/online/providers', query: [], enabled: true, use: 'Configured online model providers.' }),
    Object.freeze({ id: 'find', label: 'System find', family: 'portal', access: 'read',
        target: '/api/sara/find', query: ['q', 'unlimited'], enabled: true,
        use: 'Search knowledge, memory, systems and plan records by keyword.' }),
    Object.freeze({ id: 'sense', label: 'Sense snapshot', family: 'portal', access: 'read',
        target: '/api/sara/sense', query: ['q'], enabled: true, use: 'Quick environment sense by keyword.' }),
    Object.freeze({ id: 'mime', label: 'MIME detect', family: 'portal', access: 'read',
        target: '/api/sara/mime', query: ['name'], enabled: true, use: 'Detect MIME type from a file name.' }),
    Object.freeze({ id: 'fuzzy', label: 'Fuzzy resolve', family: 'portal', access: 'read',
        target: '/api/sara/fuzzy', query: ['q', 'domain'], enabled: true,
        use: 'Resolve a typed name to a fixed candidate (values, models, design).' }),
    Object.freeze({ id: 'forum', label: 'Model forum', family: 'portal', access: 'read',
        target: '/api/sara/forum', query: [], enabled: true, use: 'Model forum status and recent posts.' }),
    Object.freeze({ id: 'graphics', label: 'Graphics tools', family: 'portal', access: 'read',
        target: '/api/sara/graphics/tools', query: [], enabled: true,
        use: 'Installed graphics applications and their paths.' }),
    Object.freeze({ id: 'defaults', label: 'Engineer defaults', family: 'portal', access: 'read',
        target: '/api/sara/workbench/defaults', query: [], enabled: true,
        use: 'Engineer default settings and preferences.' }),
    Object.freeze({ id: 'capabilities', label: 'Capability records', family: 'portal', access: 'read',
        target: '/api/sara/capabilities', query: [], enabled: true, use: 'All stored capability records.' }),
    Object.freeze({ id: 'capabilities-recall', label: 'Capability recall', family: 'portal', access: 'read',
        target: '/api/sara/capabilities/recall', query: ['q', 'limit'], enabled: true,
        use: 'Search capability records by keyword.' }),
    Object.freeze({ id: 'plan-write', label: 'Plan write', family: 'ledger', access: 'write',
        target: '/api/sara/plan', method: 'POST', body: ['kind', 'goal', 'text', 'steps', 'tags'],
        requireText: false, enabled: false,
        use: 'Append one plan, memory-plan or next-step record with source credit.' }),
    Object.freeze({ id: 'task-add', label: 'Task add', family: 'ledger', access: 'write',
        target: '/api/sara/workbench/tasks', method: 'POST', body: ['title'], enabled: false,
        use: 'Add one workbench task (op forced to add).' }),
    Object.freeze({ id: 'task-done', label: 'Task done', family: 'ledger', access: 'write',
        target: '/api/sara/workbench/tasks', method: 'POST', body: ['id'], enabled: false,
        use: 'Mark one workbench task done by id (op forced to done).' }),
    Object.freeze({ id: 'capability-add', label: 'Capability add', family: 'ledger', access: 'write',
        target: '/api/sara/capabilities', method: 'POST', body: ['kind', 'skill', 'text', 'tags'],
        enabled: false,
        use: 'Append one capability record with permanent teacher credit.' })
]);

function clean(value, max) {
    return String(value == null ? '' : value).replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
}

function readJson(file) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8') || '{}'); }
    catch (_) { return {}; }
}

function readState() {
    const s = readJson(STATE);
    return s && typeof s === 'object' && !Array.isArray(s) ? s : {};
}

function readUsage() {
    let text = '';
    try { text = fs.readFileSync(USAGE, 'utf8'); } catch (_) { return []; }
    const out = [];
    for (const line of text.split(/\r?\n/)) {
        if (!line.trim()) continue;
        try { out.push(JSON.parse(line)); } catch (_) { /* torn line skipped */ }
    }
    return out;
}

function isEnabled(tool, state) {
    return state[tool.id] === true || (state[tool.id] === undefined && tool.enabled === true);
}

function preference() {
    try {
        const p = readJson(path.join(ROOT, 'infinity_memory', 'memory', 'model-preference.json'));
        return p.model || p.modelId || p.id || p.preferred || null;
    } catch (_) { return null; }
}

function status() {
    const state = readState();
    const usage = readUsage();
    const s = saraSettings.settings().settings || {};
    const up = saraUpgrade.read();
    const last = Object.create(null);
    const calls = Object.create(null);
    for (const u of usage) {
        if (!u || !u.id) continue;
        calls[u.id] = (calls[u.id] || 0) + 1;
        last[u.id] = { at: u.at || null, ok: u.ok === true };
    }
    const tools = TOOLS.map(function (t) {
        return Object.assign({}, t, {
            enabled: isEnabled(t, state),
            calls: calls[t.id] || 0,
            last_call: last[t.id] || null
        });
    });
    const enabled = tools.filter(function (t) { return t.enabled; });
    return {
        ok: true, at: new Date().toISOString(),
        values: {
            language: s.language, answer_mode: s.answer_mode,
            probe_timeout_ms: s.probe_timeout_ms, deep_doctor: s.deep_doctor,
            owner_first: s.owner_first, model: preference(),
            upgrade_open: up.counts.open, upgrade_done: up.counts.done
        },
        counts: {
            total: tools.length, enabled: enabled.length,
            read: enabled.filter(function (t) { return t.access === 'read'; }).length,
            write: enabled.filter(function (t) { return t.access === 'write'; }).length,
            calls: usage.length,
            ok: usage.filter(function (u) { return u && u.ok === true; }).length
        },
        tools: tools,
        state_file: STATE.replace(/\\/g, '/'), usage_file: USAGE.replace(/\\/g, '/'),
        note: 'Fixed catalog by id only. No caller URL, path, command or secret. Enabling previews by default.'
    };
}

async function guardedSave(abs, content, create) {
    let res;
    try {
        res = await fetch(SAVE, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: abs, content, create: create ? '1' : undefined }),
            signal: AbortSignal.timeout(20000)
        });
    } catch (e) { return { ok: false, error: 'guarded save unreachable: ' + e.message }; }
    try { return Object.assign({ http_status: res.status }, await res.json()); }
    catch (_) { return { ok: false, http_status: res.status, error: 'non-JSON answer' }; }
}

async function record(entry) {
    try {
        fs.mkdirSync(path.dirname(USAGE), { recursive: true });
        let prior = '';
        try { prior = fs.readFileSync(USAGE, 'utf8').replace(/\s*$/, ''); } catch (_) { /* first record */ }
        const line = JSON.stringify(Object.assign({ at: new Date().toISOString(), credit: CREDIT }, entry)) + '\n';
        const recs = readUsage();
        if (recs.length >= MAX_RECORDS) return { ok: false, error: 'usage ledger full' };
        return await guardedSave(USAGE, (prior ? prior + '\n' : '') + line, !prior);
    } catch (e) { return { ok: false, error: e.message }; }
}

async function enable(input) {
    const b = input || {};
    const ids = Array.isArray(b.ids) ? b.ids.map(function (x) { return String(x); }) : [];
    if (!ids.length) return { ok: false, error: 'ids required' };
    const unknown = ids.filter(function (id) { return !TOOLS.some(function (t) { return t.id === id; }); });
    if (unknown.length) return { ok: false, blocked: true, error: 'unknown tool id' };
    const blob = ids.join(' ');
    if (SECRET.test(blob) || BANNED.test(blob) || UNSAFE.test(blob)) {
        return { ok: false, blocked: true, error: 'tool id failed the guard' };
    }
    const state = readState();
    const already = ids.filter(function (id) { return state[id] === true; });
    const would = ids.filter(function (id) { return state[id] !== true; });
    const preview = { ok: true, dry_run: true, would_enable: would, already: already,
                      catalog: TOOLS.map(function (t) { return t.id; }) };
    if (b.apply !== true) return preview;
    if (!would.length) return Object.assign({}, preview, { dry_run: false, duplicate: true });
    const next = Object.assign({}, state);
    would.forEach(function (id) { next[id] = true; });
    let saved;
    try {
        fs.mkdirSync(path.dirname(STATE), { recursive: true });
        saved = await guardedSave(STATE, JSON.stringify(next, null, 2) + '\n', !fs.existsSync(STATE));
    } catch (e) { saved = { ok: false, error: e.message }; }
    if (!saved.ok) return Object.assign({ ok: false }, saved);
    await record({ id: 'tool-enable', action: 'enable', ids: would, ok: true });
    let upgraded = false;
    try {
        const r = await saraUpgrade.add({
            title: 'Tool registry enablement', area: 'tools',
            detail: 'Enabled fixed tool ids: ' + would.join(','),
            source: 'sara-toolregistry'
        });
        upgraded = r.ok === true;
    } catch (_) { /* a queue failure never undoes an enable */ }
    return { ok: true, dry_run: false, enabled: would, state: next, upgrade_recorded: upgraded };
}

async function disable(input) {
    const b = input || {};
    const ids = Array.isArray(b.ids) ? b.ids.map(function (x) { return String(x); }) : [];
    if (!ids.length) return { ok: false, error: 'ids required' };
    const unknown = ids.filter(function (id) { return !TOOLS.some(function (t) { return t.id === id; }); });
    if (unknown.length) return { ok: false, blocked: true, error: 'unknown tool id' };
    const state = readState();
    const would = ids.filter(function (id) { return state[id] !== false && isEnabled(TOOLS.find(function (t) { return t.id === id; }), state); });
    const preview = { ok: true, dry_run: true, would_disable: would,
                      already_off: ids.filter(function (id) { return would.indexOf(id) === -1; }) };
    if (b.apply !== true) return preview;
    if (!would.length) return Object.assign({}, preview, { dry_run: false, duplicate: true });
    const next = Object.assign({}, state);
    would.forEach(function (id) { next[id] = false; });
    let saved;
    try {
        fs.mkdirSync(path.dirname(STATE), { recursive: true });
        saved = await guardedSave(STATE, JSON.stringify(next, null, 2) + '\n', !fs.existsSync(STATE));
    } catch (e) { saved = { ok: false, error: e.message }; }
    if (!saved.ok) return Object.assign({ ok: false }, saved);
    await record({ id: 'tool-disable', action: 'disable', ids: would, ok: true });
    return { ok: true, dry_run: false, disabled: would, state: next };
}

function payloadOf(tool, input) {
    const b = input || {};
    const out = {};
    if (tool.method === 'POST') {
        for (const key of (tool.body || [])) {
            if (b[key] === undefined) continue;
            if (Array.isArray(b[key])) {
                /* steps: up to 20 items, 400 chars each; tags: up to 12, 40 chars each.
                   Arrays pass through element-wise so sara_plan.write / sara_capabilities.add
                   receive real arrays instead of a comma-joined string. */
                const cap = key === 'steps' ? 400 : 40;
                const maxItems = key === 'steps' ? 20 : 12;
                out[key] = b[key].map(function (v) { return clean(v, cap); }).filter(Boolean).slice(0, maxItems);
            } else {
                out[key] = clean(b[key], key === 'text' ? 4000 : 300);
            }
        }
        if (tool.body.includes('text') && tool.requireText !== false && !out.text) return { error: 'text required' };
    } else {
        for (const key of (tool.query || [])) {
            if (b[key] === undefined) continue;
            out[key] = clean(b[key], key === 'q' ? 300 : 100);
        }
    }
    const blob = JSON.stringify(out);
    if (SECRET.test(blob)) return { error: 'credential-like payload refused' };
    if (BANNED.test(blob) || UNSAFE.test(blob)) return { error: 'no path, URL or command in a tool payload' };
    if (tool.access === 'write') {
        if (tool.id === 'note' || tool.id === 'upgrade') {
            if (!out.text && !out.title) return { error: 'text or title required' };
        }
        if (tool.id === 'learn' && !out.text) return { error: 'text required' };
        if (tool.id === 'plan-write' && !out.goal && !out.text) return { error: 'goal or text required' };
        if (tool.id === 'task-add' && !out.title) return { error: 'title required' };
        if (tool.id === 'task-done' && !out.id) return { error: 'id required' };
        if (tool.id === 'capability-add' && !out.skill) return { error: 'skill required' };
    }
    return { data: out };
}

async function request(tool, data) {
    const isPost = tool.method === 'POST';
    let url = PORTAL + tool.target;
    const opts = { method: isPost ? 'POST' : 'GET', signal: AbortSignal.timeout(25000) };
    if (isPost) {
        const body = Object.assign({}, data);
        if (tool.id === 'note') body.source = 'sara-toolregistry';
        if (tool.id === 'learn') {
            body.source = 'sara-toolregistry';
            /* tags arrive as a cleaned string; sara_learn stores an array. */
            if (typeof body.tags === 'string' && body.tags) {
                body.tags = body.tags.split(',').map(function (t) { return clean(t, 40); }).filter(Boolean).slice(0, 12);
            }
        }
        if (tool.id === 'upgrade') {
            body.op = 'add';
            body.source = 'sara-toolregistry';
        }
        if (tool.id === 'plan-write') body.source = 'sara-toolregistry';
        if (tool.id === 'capability-add') body.source = 'sara-toolregistry';
        if (tool.id === 'task-add') body.op = 'add';
        if (tool.id === 'task-done') body.op = 'done';
        opts.headers = { 'Content-Type': 'application/json' };
        opts.body = JSON.stringify(body);
    } else {
        const keys = Object.keys(data);
        if (keys.length) url += '?' + new URLSearchParams(data).toString();
    }
    let res, text;
    try {
        res = await fetch(url, opts);
        text = await res.text();
    } catch (e) { return { ok: false, error: 'fixed route unreachable: ' + e.message }; }
    let json = null;
    try { json = JSON.parse(text); } catch (_) { /* keep raw answer */ }
    return { ok: res.status >= 200 && res.status < 300 && !(json && json.ok === false),
             http_status: res.status, json: json, text: text.slice(0, 20000) };
}

async function call(id, input) {
    const key = String(id || '');
    const tool = TOOLS.find(function (t) { return t.id === key; });
    if (!tool) return { ok: false, blocked: true, error: 'unknown tool id' };
    if (!isEnabled(tool, readState())) {
        return { ok: false, blocked: true, error: 'tool is not enabled; preview enable first' };
    }
    const p = payloadOf(tool, input);
    if (p.error) return { ok: false, blocked: true, error: p.error };
    const out = await request(tool, p.data);
    await record({ id: tool.id, action: 'call', ok: out.ok, target: tool.target });
    return { ok: out.ok, id: tool.id, label: tool.label, access: tool.access,
             at: new Date().toISOString(), http_status: out.http_status,
             json: out.json, text: out.text, error: out.error || null };
}

module.exports = { TOOLS, STATE, USAGE, status, enable, disable, call,
                   TOOL_IDS: TOOLS.map(function (t) { return t.id; }), CREDIT };
