'use strict';

/* Sara upgrade work system — one fixed, append-only record per change.
 *
 * The operator asked for three things in one place: teach Sara what every
 * console panel is for, keep a queue of upgrade work, and save each memory
 * separately. This module is the storage half. It has no route to a shell, a
 * path, a URL or a script: the caller sends only a title, an area, a detail and
 * a source. Every record is appended to C:\sara\memory\notes\upgrade-tasks.jsonl
 * through /api/workfiles/save, so it gets the same backup, secret deny-list and
 * atomic rename as the capability ledger. Closing a task appends a new record
 * with the same id; nothing is ever edited or deleted. */

const fs = require('fs');
const path = require('path');

const ROOT = 'C:\\sara';
const FILE = path.join(ROOT, 'memory', 'notes', 'upgrade-tasks.jsonl');
const SAVE = 'http://127.0.0.1:80/api/workfiles/save';
const MAX_RECORDS = 4000;
const SECRET = /(?:password|passwd|api[_-]?key|secret|credential|bearer|token)\b.{0,45}[=:`]\s*\*{0,2}[A-Za-z0-9_+\-\/]{6,}|\bsk-[A-Za-z0-9_\-]{8,}|authorization\s*:/i;
/* Fixed-field rule: a caller may name an area, never a path, URL or command. */
const UNSAFE = /(?:https?:\/\/|[A-Za-z]:[\\\/]|(?:^|\s)\/[\w.-]+\/|\b(?:cmd|powershell|pwsh|bash|sh|wsl)\b\s+[^\s])/i;

/* What each zone on the console screen does. Measured from the live render at
   1920x1080 on 2026-11-26, not inferred from the source. */
const ZONES = Object.freeze([
    { id: 'header', label: 'Header', use: 'Page title, live state chip and language switch; sticky at the top, 122px tall before the skin pass.' },
    { id: 'nav', label: 'Navigation rail', use: 'One deep link per panel. Click a row or open /assistant/<id> directly; no state is lost between panels.' },
    { id: 'chat', label: 'Chat room', use: 'Type a question in #input and press Send. POST /modechat/api/chat on :8022 answers; "help" lists the commands.' },
    { id: 'prompt', label: 'Prompt bar', use: 'One-line status and shortcuts under the chat. Keep it below the chat fold and above the taskbar.' },
    { id: 'taskbar', label: 'Taskbar', use: 'Fixed 48px bottom strip: start, open panels, terminal. Never let it cover the focused control.' },
    { id: 'terminal', label: 'Terminal', use: '>_ Terminal opens the VSCode-style console through fileAuth-gated /api/exec; modes command, ps1, wsl, mint.' },
    { id: 'workbench', label: 'Sara workbench', use: '/assistant/sara is the forged console: live capability, doctor, drive, settings and this upgrade queue.' },
    { id: 'memory', label: 'Memory reader', use: 'Panel 13c reads every value on C:/sara; 13d reads and appends this queue. Each record is one saved memory.' }
]);

/* The 24 stable panel addresses, read live from /assistant/_panels. */
const PANELS = Object.freeze([
    ['chat', 'Ask the assistant; the only panel that sends a chat turn.'],
    ['runtime', 'Live process and service state on this host.'],
    ['models', 'OpenCode model list and the active model preference.'],
    ['studio', 'Prompt and response studio for repeated work.'],
    ['airflow', 'WSL Airflow 3.3.1 on port 8091: DAGs and component health.'],
    ['control', 'Airflow control surface through /api/control/*.'],
    ['deploy', 'Deployment steps and their measured result.'],
    ['profile', 'Operator profile and answer preferences.'],
    ['case', 'Case file: one problem, its evidence and its fix.'],
    ['aflowui', 'Airflow UI proxied through the portal.'],
    ['shifts', 'Shift record written to /api/truth/note.'],
    ['bot', 'Bot-Photal orb state and its gateway brain.'],
    ['duo', 'Duo hands and screen status; explicit opt-in only.'],
    ['plan', 'Plan -> memory plan -> next step, one line per step.'],
    ['guide', 'Short usage guide for the whole console.'],
    ['tools', 'Measured tool inventory; never a guessed capability.'],
    ['skills', 'Portable skills, including sara-memory.'],
    ['plugins', 'Plugin inventory and load state.'],
    ['extensions', 'Extensions inventory and load state.'],
    ['calc', 'Calculator and quick arithmetic.'],
    ['resources', 'Live CPU, memory and disk numbers.'],
    ['files', 'Guarded file read and save through /api/workfiles/save.'],
    ['settings', 'Fixed settings keys; no secret is accepted.'],
    ['sara', 'Sara workbench, including this upgrade queue.']
].map(([id, use]) => ({ id, label: id, use, url: '/assistant/' + id })));

function ensure() {
    try { fs.mkdirSync(path.dirname(FILE), { recursive: true }); }
    catch (_) { /* read still reports an empty queue if the folder cannot exist */ }
}

function lines() {
    let text = '';
    try { text = fs.readFileSync(FILE, 'utf8'); } catch (_) { return []; }
    const out = [];
    for (const line of text.split(/\r?\n/)) {
        if (!line.trim()) continue;
        try { out.push(JSON.parse(line)); } catch (_) { /* torn line skipped */ }
    }
    return out;
}

/* Latest record per id wins; earlier records stay on disk as history. */
function current() {
    const byId = new Map();
    for (const rec of lines()) if (rec && rec.id) byId.set(rec.id, rec);
    return [...byId.values()].sort((a, b) => String(a.id).localeCompare(String(b.id)));
}

function read() {
    ensure();
    const items = current();
    return {
        ok: true, at: new Date().toISOString(),
        file: FILE.replace(/\\/g, '/'),
        zones: ZONES, panels: PANELS,
        counts: {
            totalRecords: lines().length,
            open: items.filter(x => x.status === 'open').length,
            done: items.filter(x => x.status === 'done').length,
            areas: new Set(items.map(x => x.area)).size
        },
        items: items.slice(-MAX_RECORDS),
        writer: '/api/workfiles/save',
        note: 'Append-only. The caller sends title/area/detail/source only; no path, URL, command or secret.'
    };
}

async function guardedSave(content, create) {
    let res;
    try {
        res = await fetch(SAVE, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: FILE, content, create: create ? '1' : undefined }),
            signal: AbortSignal.timeout(20000)
        });
    } catch (e) { return { ok: false, error: 'guarded save unreachable: ' + e.message }; }
    try { return Object.assign({ http_status: res.status }, await res.json()); }
    catch (_) { return { ok: false, http_status: res.status, error: 'non-JSON answer' }; }
}

async function append(rec) {
    ensure();
    const line = JSON.stringify(rec) + '\n';
    let prior = '';
    try { prior = fs.readFileSync(FILE, 'utf8').replace(/\s*$/, ''); } catch (_) { /* first record */ }
    const saved = await guardedSave((prior ? prior + '\n' : '') + line, !prior);
    return saved.ok ? { ok: true, entry: rec } : Object.assign({ ok: false }, saved);
}

function clean(value, max) {
    return String(value == null ? '' : value).replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
}

async function add(input) {
    input = input || {};
    const title = clean(input.title, 160);
    const area = clean(input.area, 60);
    const detail = clean(input.detail, 1200);
    const source = clean(input.source, 240) || 'measured';
    if (!title) return { ok: false, error: 'title required' };
    if (!area) return { ok: false, error: 'area required' };
    const blob = title + ' ' + area + ' ' + detail + ' ' + source;
    if (SECRET.test(blob)) return { ok: false, error: 'credential-like upgrade record refused', blocked: true };
    if (UNSAFE.test(blob)) return { ok: false, error: 'no path, URL or command in an upgrade record', blocked: true };

    const items = current();
    if (items.some(x => x.title === title && x.area === area && x.detail === detail)) {
        return { ok: true, duplicate: true, entry: items.find(x => x.title === title && x.area === area && x.detail === detail) };
    }
    const nums = items.map(x => Number(String(x.id).replace(/\D/g, '')) || 0);
    const rec = {
        id: 'UP-' + String(Math.max(0, ...nums) + 1).padStart(4, '0'),
        at: new Date().toISOString(), status: 'open', title, area, detail, source,
        credit: { source, model: 'Big Pickle (opencode/big-pickle)',
                  teacher: 'Big Pickle (opencode/big-pickle)',
                  commissioned_by: 'owner THIS-DEKE',
                  policy: 'teacher name is permanent; never stripped on append, recall or sync' }
    };
    return append(rec);
}

async function done(id) {
    const key = clean(id, 20);
    const found = current().find(x => x.id === key);
    if (!found) return { ok: false, error: 'unknown task id' };
    if (found.status === 'done') return { ok: true, duplicate: true, entry: found };
    const rec = Object.assign({}, found, { at: new Date().toISOString(), status: 'done' });
    return append(rec);
}

module.exports = { ZONES, PANELS, read, add, done, FILE };
