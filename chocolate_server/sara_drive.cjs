'use strict';

/* Sara drive - the durable memory store on C:\sara.
 *
 * The operator asked for Sara's state to live on Sara's own drive, not only in
 * a project folder that can be moved or checked out. This module is the READER
 * for that drive: one route returns the folders, files, status snapshot,
 * capability records, settings and portable skills in a single JSON answer.
 *
 * Writes never happen here directly. sync() sends bytes to
 * /api/workfiles/save, which takes a backup, applies the secret deny-list,
 * checks the drive root and renames atomically. Nothing is trimmed or pruned. */

const fs = require('fs');
const path = require('path');

const ROOT = 'C:\\sara';
const DIRS = [
    '', 'memory', 'memory/status', 'memory/capabilities', 'memory/notes',
    'settings', 'skills', 'backups'
];
const SAVE = 'http://127.0.0.1:80/api/workfiles/save';
const MAX_LIST = 120;
const MAX_FILE_BYTES = 16 * 1024 * 1024;
const SECRET_KEY = /token|password|passwd|secret|api[_-]?key|credential|authorization/i;
const SECRET_TEXT = /(?:password|passwd|api[_-]?key|secret|credential|bearer|token)\b.{0,45}[=:`]\s*\*{0,2}[A-Za-z0-9_+\-\/]{6,}|\bsk-[A-Za-z0-9_\-]{8,}|authorization\s*:/i;

function ensure() {
    for (const d of DIRS) {
        try { fs.mkdirSync(path.join(ROOT, d), { recursive: true }); }
        catch (e) { /* readAll still reports the folder as missing if it cannot exist */ }
    }
}

function abs(...parts) { return path.join(ROOT, ...parts); }

function readText(file) {
    try {
        const st = fs.statSync(file);
        if (!st.isFile() || st.size > MAX_FILE_BYTES) return null;
        return fs.readFileSync(file, 'utf8');
    } catch (_) { return null; }
}

/* Never echo a credential, even if somebody placed one in a file on this drive.
   Keys are dropped; values that look like credentials become a labelled marker. */
function safe(value, depth) {
    depth = depth || 0;
    if (depth > 6) return '[depth-limit]';
    if (value == null || typeof value === 'boolean' || typeof value === 'number') return value;
    if (typeof value === 'string') {
        return SECRET_TEXT.test(value) ? '[redacted: credential-like value]' :
            (value.length > 2000 ? value.slice(0, 2000) + ' [truncated]' : value);
    }
    if (Array.isArray(value)) return value.slice(0, MAX_LIST).map(v => safe(v, depth + 1));
    if (typeof value !== 'object') return String(value);
    const out = {};
    for (const k of Object.keys(value)) {
        if (SECRET_KEY.test(k)) continue;
        out[k] = safe(value[k], depth + 1);
    }
    return out;
}

function parseJson(file, fallback) {
    const text = readText(file);
    if (!text) return fallback;
    try { return JSON.parse(text); } catch (_) { return fallback; }
}

function inventory() {
    const folders = [];
    const files = [];
    for (const d of DIRS) {
        const dir = abs(d);
        let exists = false, count = 0, bytes = 0;
        try {
            exists = fs.statSync(dir).isDirectory();
            if (exists) {
                for (const n of fs.readdirSync(dir)) {
                    const p = path.join(dir, n);
                    try {
                        const st = fs.statSync(p);
                        if (st.isFile()) { count += 1; bytes += st.size; }
                    } catch (_) { /* a disappearing file is not fatal to a read */ }
                }
            }
        } catch (_) { /* missing folder is reported as exists:false */ }
        folders.push({ name: d || '.', path: dir.replace(/\\/g, '/'), exists, files: count, bytes });
    }
    function walk(dir) {
        let names = [];
        try { names = fs.readdirSync(dir); } catch (_) { return; }
        for (const n of names) {
            if (files.length >= MAX_LIST) return;
            const p = path.join(dir, n);
            try {
                const st = fs.statSync(p);
                if (st.isDirectory()) { walk(p); continue; }
                if (!st.isFile()) continue;
                files.push({
                    path: p.replace(/\\/g, '/'), bytes: st.size, mtime: st.mtime.toISOString(),
                    backup: /\.bak-\d{8}-\d{6}/.test(n)
                });
            } catch (_) { /* skip one unreadable entry */ }
        }
    }
    walk(ROOT);
    return { folders, files, fileLimit: MAX_LIST, truncated: files.length >= MAX_LIST };
}

function capabilityRecords(limit) {
    const dir = abs('memory', 'capabilities');
    const cap = Math.min(Math.max(Number(limit) || 60, 1), 400);
    let names = [];
    try { names = fs.readdirSync(dir).filter(n => /\.jsonl$/.test(n)).sort(); }
    catch (_) { return { count: 0, items: [], parts: [] }; }
    const items = [];
    let total = 0;
    for (const n of names) {
        const text = readText(path.join(dir, n));
        if (!text) continue;
        for (const line of text.split(/\r?\n/)) {
            if (!line.trim()) continue;
            let rec;
            try { rec = JSON.parse(line); } catch (_) { continue; }
            total += 1;
            if (items.length < cap) items.push(safe(rec));
        }
    }
    return { count: total, items, parts: names, shown: items.length };
}

function readAll(limit) {
    ensure();
    const settings = parseJson(abs('settings', 'sara_workbench_settings.json'), null);
    const status = parseJson(abs('memory', 'status', 'sara_status.json'), null);
    const skillDir = abs('skills');
    const skills = [];
    try {
        for (const n of fs.readdirSync(skillDir)) {
            const file = path.join(skillDir, n, 'SKILL.md');
            if (fs.existsSync(file)) {
                skills.push({ name: n, path: file.replace(/\\/g, '/'), bytes: fs.statSync(file).size });
            }
        }
    } catch (_) { /* empty skills folder is a valid fresh drive */ }
    const notesDir = abs('memory', 'notes');
    let noteFiles = [];
    try { noteFiles = fs.readdirSync(notesDir).filter(n => /\.(jsonl|md)$/.test(n)); }
    catch (_) { /* fresh drive */ }
    return {
        ok: true,
        at: new Date().toISOString(),
        root: ROOT.replace(/\\/g, '/'),
        inventory: inventory(),
        status: safe(status),
        capabilities: capabilityRecords(limit),
        settings: safe(settings),
        skills,
        notes: { files: noteFiles, count: noteFiles.length },
        writer: '/api/workfiles/save',
        note: 'Read-only view. Every write goes through the guarded save route with a backup and secret deny-list.'
    };
}

async function guardedSave(file, content, create) {
    let res;
    try {
        res = await fetch(SAVE, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: file, content, create: create ? '1' : undefined }),
            signal: AbortSignal.timeout(20000)
        });
    } catch (e) { return { ok: false, error: 'guarded save unreachable: ' + e.message }; }
    try { return Object.assign({ http_status: res.status }, await res.json()); }
    catch (_) { return { ok: false, http_status: res.status, error: 'non-JSON answer' }; }
}

/* Copy the live state onto the drive. payload.status is the measured snapshot,
   payload.settingsText is the exact live settings text, and payload.parts are
   the primary ledger part paths. Old parts are never overwritten: a part is
   copied only when the drive does not already have a file of that name. */
async function sync(payload) {
    ensure();
    payload = payload || {};
    const results = [];
    const status = payload.status || { at: new Date().toISOString(), note: 'empty snapshot' };
    results.push(Object.assign({ target: 'memory/status/sara_status.json' },
        await guardedSave(abs('memory', 'status', 'sara_status.json'),
            JSON.stringify(status, null, 2) + '\n', true)));

    if (typeof payload.settingsText === 'string') {
        const target = abs('settings', 'sara_workbench_settings.json');
        const already = readText(target);
        if (already === payload.settingsText) {
            results.push({ ok: true, target: 'settings/sara_workbench_settings.json', unchanged: true });
        } else {
            results.push(Object.assign({ target: 'settings/sara_workbench_settings.json' },
                await guardedSave(target, payload.settingsText, !already)));
        }
    }

    const parts = Array.isArray(payload.parts) ? payload.parts : [];
    for (const p of parts) {
        const name = path.basename(p);
        const target = abs('memory', 'capabilities', name);
        const text = readText(p);
        if (!text) { results.push({ ok: false, target: 'memory/capabilities/' + name, error: 'source unreadable' }); continue; }
        const already = readText(target);
        if (already === text) {
            results.push({ ok: true, target: 'memory/capabilities/' + name, unchanged: true });
            continue;
        }
        results.push(Object.assign({ target: 'memory/capabilities/' + name },
            await guardedSave(target, text, !already)));
    }
    return {
        ok: results.every(r => !!r.ok),
        at: new Date().toISOString(),
        root: ROOT.replace(/\\/g, '/'),
        results,
        note: 'No file is deleted or trimmed. Backups are kept by the guarded route.'
    };
}

module.exports = { ensure, readAll, sync, ROOT, DIRS };
