'use strict';

/* Sara sessions — a usage ledger separate from OpenCode.
 *
 * The operator allowed sessions but required a system of their own, paired
 * with Sara and not tied to opencode session ids. This module keeps an
 * append-only ledger on the Sara drive. Each start/stop is one fixed record
 * written through /api/workfiles/save. No path, URL, command or script is
 * accepted from the caller, and every record carries the teacher credit. */

const fs = require('fs');
const path = require('path');

const ROOT = 'C:\\sara';
const FILE = path.join(ROOT, 'memory', 'notes', 'sara-sessions.jsonl');
const SAVE = 'http://127.0.0.1:80/api/workfiles/save';
const LABELS = Object.freeze(['workbench', 'chat', 'duo', 'verify', 'upgrade']);
const SECRET = /(?:password|passwd|api[_-]?key|secret|credential|bearer|token)\b.{0,45}[=:`]\s*\*{0,2}[A-Za-z0-9_+\-\/]{6,}|\bsk-[A-Za-z0-9_\-]{8,}|authorization\s*:/i;
const UNSAFE = /(?:https?:\/\/|[A-Za-z]:[\\\/]|(?:^|\s)\/[\w.-]+\/|\b(?:cmd|powershell|pwsh|bash|sh|wsl)\b\s+[^\s])/i;

function ensure() {
    try { fs.mkdirSync(path.dirname(FILE), { recursive: true }); }
    catch (_) { /* read still works when the folder cannot be created */ }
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

/* Latest record for an id is the live state; old records remain as history. */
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
        separate_from: 'opencode',
        paired_with: 'sara',
        labels: LABELS,
        usage: {
            totalSessions: items.length,
            open: items.filter(x => x.status === 'open').length,
            closed: items.filter(x => x.status === 'done').length,
            byLabel: LABELS.map(label => ({ label, count: items.filter(x => x.label === label).length }))
        },
        items: items.slice(-60),
        writer: '/api/workfiles/save',
        note: 'Own session ids SS-nnnn. No OpenCode session id, path, URL or command is stored.'
    };
}

async function guardedSave(content, create) {
    let res;
    try {
        res = await fetch(SAVE, {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ path: FILE, content, create: create ? '1' : undefined })
        });
    } catch (e) { return { ok: false, error: 'guarded save unreachable: ' + e.message }; }
    try { return Object.assign({ http_status: res.status }, await res.json()); }
    catch (_) { return { ok: false, http_status: res.status, error: 'non-JSON answer' }; }
}

async function append(rec) {
    ensure();
    let prior = '';
    try { prior = fs.readFileSync(FILE, 'utf8').replace(/\s*$/, ''); } catch (_) { /* first record */ }
    const content = (prior ? prior + '\n' : '') + JSON.stringify(rec);
    const saved = await guardedSave(content, !prior);
    return saved.ok ? { ok: true, entry: rec } : Object.assign({ ok: false }, saved);
}

function clean(value, max) {
    return String(value == null ? '' : value).replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
}

function credit(source) {
    return { source, teacher: 'Big Pickle (opencode/big-pickle)',
             commissioned_by: 'owner THIS-DEKE',
             policy: 'teacher name is permanent; never stripped on append, recall or sync' };
}

async function start(input) {
    input = input || {};
    const label = clean(input.label, 20) || 'workbench';
    const purpose = clean(input.purpose, 240) || 'sara work';
    const source = clean(input.source, 200) || 'sara-workbench';
    if (!LABELS.includes(label)) return { ok: false, error: 'label must be ' + LABELS.join(', '), blocked: true };
    const blob = label + ' ' + purpose + ' ' + source;
    if (SECRET.test(blob)) return { ok: false, error: 'credential-like session refused', blocked: true };
    if (UNSAFE.test(blob)) return { ok: false, error: 'no path, URL or command in a session', blocked: true };
    const items = current();
    const nums = items.map(x => Number(String(x.id).replace(/\D/g, '')) || 0);
    const rec = {
        id: 'SS-' + String(Math.max(0, ...nums) + 1).padStart(4, '0'),
        at: new Date().toISOString(), status: 'open', label, purpose, source,
        separate_from: 'opencode', paired_with: 'sara', credit: credit(source)
    };
    return append(rec);
}

async function stop(id) {
    const key = clean(id, 20);
    const found = current().find(x => x.id === key);
    if (!found) return { ok: false, error: 'unknown session id' };
    if (found.status === 'done') return { ok: true, duplicate: true, entry: found };
    const rec = Object.assign({}, found, {
        at: new Date().toISOString(), status: 'done',
        duration_ms: Date.now() - Date.parse(found.at)
    });
    return append(rec);
}

module.exports = { LABELS, read, start, stop, FILE };
