'use strict';

/* sara_chat -- the ask surface's conversation memory (owner order 2026-12-24).
 *
 * The owner's advanced-conversation order: unlimited turns between asks, a
 * real voice that carries across turns (referents, follow-up questions,
 * suggestions), and a self-reload system so the client never EXITS a
 * conversation -- a closed modal, a page reload or a dead stream re-reads
 * this thread and resumes it.
 *
 * One JSON file next to the other sara-owned state (MEM_ROOT), atomic write
 * (tmp + rename on one volume). Caps are generous but finite -- 40 threads x
 * 200 messages x 8 KB -- so a runaway client cannot fill the drive while a
 * real conversation never reaches the ceiling. This file is NOT the sara
 * session ledger (sara_session.cjs = start/stop work credits): that records
 * that work happened, this remembers what was said. */

const fs = require('fs');
const path = require('path');

const MEM_ROOT = (() => {
    try {
        const env = process.env.SARA_MEM_ROOT;
        if (env) { fs.mkdirSync(env, { recursive: true }); fs.accessSync(env, fs.constants.W_OK); return env; }
    } catch (_) { /* fall through */ }
    return 'E:\\sara_memory';
})();
const FILE = path.join(MEM_ROOT, 'sara_chat.json');

const MAX_THREADS = 40;
const MAX_MESSAGES = 200;         // per thread: ~100 turns -- no practical limit
const MAX_STORED_CHARS = 8000;    // per stored message (the ask itself caps at 4 KB)
const HISTORY_FOR_PROMPT = 12;    // newest messages handed to the answerers
const HISTORY_MSG_CHARS = 1500;   // each of those, truncated for the prompt

let cache = null;                 // { threads: { id: thread } } | null

function load() {
    if (cache) return cache;
    let data = { threads: {} };
    try {
        const parsed = JSON.parse(fs.readFileSync(FILE, 'utf8'));
        if (parsed && parsed.threads && typeof parsed.threads === 'object') data = parsed;
    } catch (_) { /* missing or torn file: start empty, first save creates it */ }
    cache = data;
    return cache;
}

function save() {
    const data = load();
    /* Oldest-updated threads beyond the cap fall off, so the file stays
       bounded without ever touching the threads a live client is using. */
    const ids = Object.keys(data.threads)
        .sort((a, b) => (Date.parse(data.threads[b].updated) || 0) - (Date.parse(data.threads[a].updated) || 0));
    for (let i = MAX_THREADS; i < ids.length; i++) delete data.threads[ids[i]];
    try {
        fs.mkdirSync(path.dirname(FILE), { recursive: true });
        const tmp = FILE + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(data), 'utf8');
        fs.renameSync(tmp, FILE);
    } catch (_) { /* in-memory state still serves this process */ }
}

function newId() {
    return 'chat_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}

function summary(t) {
    return {
        id: t.id, title: t.title || '', source: t.source || null,
        created: t.created, updated: t.updated, messages: (t.messages || []).length,
    };
}

function create(opts) {
    const data = load();
    const now = new Date().toISOString();
    const t = {
        id: newId(), created: now, updated: now,
        title: String((opts && opts.title) || '').slice(0, 120),
        source: String((opts && opts.source) || 'ask').slice(0, 40),
        messages: [],
    };
    data.threads[t.id] = t;
    save();
    return { ok: true, thread: summary(t) };
}

function get(id) {
    return load().threads[String(id || '')] || null;
}

function append(id, role, content) {
    const data = load();
    let t = data.threads[String(id || '')];
    if (!t) {
        /* A client that lost its thread self-heals: the id it sends becomes
           the thread, so the conversation never dies over a missing file. */
        const now = new Date().toISOString();
        t = { id: String(id || newId()), created: now, updated: now, title: '', source: 'ask', messages: [] };
        data.threads[t.id] = t;
    }
    const text = String(content || '').slice(0, MAX_STORED_CHARS);
    if (!text) return { ok: false, error: 'empty message' };
    t.messages.push({
        role: role === 'assistant' ? 'assistant' : 'user',
        content: text,
        at: new Date().toISOString(),
    });
    if (t.messages.length > MAX_MESSAGES) t.messages.splice(0, t.messages.length - MAX_MESSAGES);
    t.updated = new Date().toISOString();
    if (!t.title && t.messages[0] && t.messages[0].role === 'user') {
        t.title = t.messages[0].content.slice(0, 60);
    }
    save();
    return { ok: true, id: t.id, messages: t.messages.length };
}

/* The turns the answerers see: newest first-in-order, each bounded. */
function history(id, limit) {
    const t = get(id);
    if (!t) return [];
    const n = Math.min(Math.max(Number(limit) || HISTORY_FOR_PROMPT, 0), MAX_MESSAGES);
    return t.messages.slice(-n).map(m => ({
        role: m.role,
        content: m.content.slice(0, HISTORY_MSG_CHARS),
    }));
}

function list() {
    return Object.values(load().threads)
        .map(summary)
        .sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || '')));
}

function remove(id) {
    const data = load();
    const key = String(id || '');
    if (!data.threads[key]) return { ok: false, error: 'no such thread' };
    delete data.threads[key];
    save();
    return { ok: true, removed: key };
}

module.exports = {
    create, get, append, history, list, remove, FILE,
    MAX_THREADS, MAX_MESSAGES, HISTORY_FOR_PROMPT,
};
