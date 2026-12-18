'use strict';

/**
 * attach — files and folders attached to one conversation, for that conversation only.
 *
 * The rule this exists to keep: an attachment is never written into the machine's index.
 * The index is the product — it is the thing that makes every later answer cite a real
 * file and line — and letting a file dropped into a chat become part of it permanently
 * would mean the assistant could "remember" something that is not on the disk, and would
 * not be able to say where it is. So attachments live in a scratch directory under the
 * data dir, get their own small index, and are thrown away.
 *
 * The lifetime is deliberately boring:
 *   - gone when the process restarts (the directory is not read back from disk)
 *   - gone after TTL_SESSION_MS of nobody asking about them
 *   - gone on server start, so a crash cannot leave a pile of uploads behind forever
 *
 * Search reuses knowledge.cjs's own chunker and BM25 rather than a second implementation.
 * Two rankers would rank differently, and the answer would depend on which door the
 * question came in through.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const knowledge = require('./knowledge.cjs');

/* An attachment is a file the user handed over, so the size cap is generous compared with
   the index's 512 KB per-file rule — that cap exists to keep a 2.4 GB log out of a
   multi-gigabyte index, which is not the risk here. What is still refused is anything
   that is not text, because there is no way to answer a question about a binary blob and
   quoting one back as mojibake is worse than saying it was skipped. */
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_FILES = 400;
const MAX_TOTAL_BYTES = 64 * 1024 * 1024;
const TTL_SESSION_MS = 2 * 60 * 60 * 1000;   // 2 hours of silence
const TTL_SWEEP_MS = 10 * 60 * 1000;          // how often the sweep runs

/* sessionId -> { dir, createdAt, touchedAt, files: [{rel, bytes, reason?}], state } */
const sessions = new Map();

let SCRATCH = null;
let sweeper = null;

function init (dataDir) {
    SCRATCH = path.join(dataDir, 'scratch');
    try { fs.mkdirSync(SCRATCH, { recursive: true }); } catch (e) { /* reported on use */ }

    /* Wipe whatever a previous process left. The directory is never read back — a
       restart means every attachment is gone by design — so anything still in it is
       only taking up disk. */
    clearDirectory(SCRATCH);

    if (sweeper) return;
    sweeper = setInterval(sweep, TTL_SWEEP_MS);
    if (sweeper.unref) sweeper.unref();   // never hold the process open for a sweep
}

function clearDirectory (dir) {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const e of entries) {
        try { fs.rmSync(path.join(dir, e.name), { recursive: true, force: true }); } catch (err) { /* locked; swept next time */ }
    }
}

function sweep () {
    const now = Date.now();
    for (const [id, s] of [...sessions]) {
        if (now - s.touchedAt < TTL_SESSION_MS) continue;
        drop(id);
    }
    /* A directory with no live session is an orphan from a previous process. */
    let entries = [];
    try { entries = fs.readdirSync(SCRATCH || '', { withFileTypes: true }); } catch (e) { return; }
    for (const e of entries) {
        if (e.isDirectory() && !sessions.has(e.name)) {
            try { fs.rmSync(path.join(SCRATCH, e.name), { recursive: true, force: true }); } catch (err) { /* ignore */ }
        }
    }
}

function drop (sessionId) {
    const s = sessions.get(sessionId);
    sessions.delete(sessionId);
    if (!s) return;
    try { fs.rmSync(s.dir, { recursive: true, force: true }); } catch (e) { /* swept later */ }
}

/** Relative paths are sanitised before they touch the disk. A browser can be made to
 *  send "../../windows/system32/drivers/etc/hosts" as a file name, and a folder picker
 *  sends real relative paths that can contain "..". A resolve-and-check is the only
 *  thing that actually holds; rejecting the string by pattern is not enough. */
function safeRel (rel) {
    const norm = String(rel || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (!norm) return null;
    if (norm.includes('\0')) return null;
    if (/^[a-zA-Z]:/.test(norm)) return null;         // an absolute Windows path
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(norm)) return null;  // any URI scheme
    const parts = [];
    for (const p of norm.split('/')) {
        if (!p || p === '.') continue;
        if (p === '..') return null;                   // refuse rather than clamp
        if (/[<>:"|?*]/.test(p)) return null;
        parts.push(p.slice(0, 120));
        if (parts.length > 24) return null;
    }
    return parts.length ? parts.join('/') : null;
}

/** Session ids are minted by the page — 24 hex characters. Anything else that arrives
 *  is refused rather than cleaned up, because cleaning is what broke the pair: `add`
 *  used to strip the illegal characters while `list`/`search`/`clear` looked the raw
 *  string up, so "../../boom" created a session called "boom" and then every later read
 *  of "../../boom" found nothing. The caller would have been attaching to one session
 *  and asking another. Refusing means an invalid id can never match a real session. */
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
function goodId (sessionId) {
    const s = String(sessionId || '');
    return !s || ID_RE.test(s);
}

/** The session a caller is allowed to touch, or null for a missing/invalid one.
 *  Used by every read path so they cannot disagree with `add` about what an id is. */
function ownSession (sessionId) {
    if (!goodId(sessionId)) return null;
    return sessions.get(String(sessionId || '')) || null;
}

/**
 * Stores a batch and returns a summary. Never throws for a single bad file — one
 * unreadable attachment must not fail the whole drop, because the user's next reaction
 * would be to assume none of it worked.
 */
function add (sessionId, incoming) {
    if (!SCRATCH) throw new Error('attach.init() was never called');
    if (!goodId(sessionId)) throw new Error('session id ไม่ถูกต้อง');
    const id = String(sessionId || '') ||
        crypto.randomBytes(8).toString('hex');

    const now = Date.now();
    let s = sessions.get(id);
    if (!s) {
        const dir = path.join(SCRATCH, id);
        s = { dir, session: id, createdAt: now, touchedAt: now, files: [], state: null, stateAt: 0 };
        sessions.set(id, s);
    }
    s.touchedAt = now;

    const added = [];
    const refused = [];
    let totalBytes = 0;
    for (const f of s.files) totalBytes += f.bytes;

    for (const item of (incoming || [])) {
        if (s.files.length >= MAX_FILES) { refused.push({ name: item.name, reason: 'too many files (max ' + MAX_FILES + ')' }); continue; }
        const rel = safeRel(item.rel || item.name);
        if (!rel) { refused.push({ name: String(item.name || '').slice(0, 80), reason: 'unsafe or unusable path' }); continue; }

        const buf = Buffer.isBuffer(item.data) ? item.data : Buffer.from(String(item.data || ''), 'utf8');
        if (buf.length === 0) { refused.push({ name: rel, reason: 'empty' }); continue; }
        if (buf.length > MAX_FILE_BYTES) {
            refused.push({ name: rel, reason: 'too large (' + Math.round(buf.length / 1048576) + ' MB, max 8 MB)' });
            continue;
        }
        if (totalBytes + buf.length > MAX_TOTAL_BYTES) {
            refused.push({ name: rel, reason: 'this conversation already holds 64 MB' });
            continue;
        }

        const dest = path.join(s.dir, rel);
        /* Belt and braces: safeRel has already refused anything that could climb out,
           but the resolved path is re-checked because this is the one place where a
           mistake writes outside the scratch directory. */
        if (path.relative(s.dir, dest).startsWith('..')) {
            refused.push({ name: rel, reason: 'path escapes the attachment area' });
            continue;
        }
        try {
            fs.mkdirSync(path.dirname(dest), { recursive: true });
            fs.writeFileSync(dest, buf);
        } catch (e) {
            refused.push({ name: rel, reason: 'could not store: ' + e.code });
            continue;
        }

        const text = knowledge.decode ? knowledge.decode(buf) : buf.toString('utf8');
        if (text === null || text === undefined) {
            fs.rmSync(dest, { force: true });
            refused.push({ name: rel, reason: 'binary — nothing to read' });
            continue;
        }

        totalBytes += buf.length;
        added.push({ rel, bytes: buf.length });
        s.files.push({ rel, bytes: buf.length });
    }

    s.state = null;   // rebuilt lazily on the next question
    return {
        session: id,
        added,
        refused,
        files: s.files.map(f => ({ rel: f.rel, bytes: f.bytes })),
        totalBytes
    };
}

function list (sessionId) {
    const s = ownSession(sessionId);
    if (!s) return { session: String(sessionId || ''), files: [], totalBytes: 0 };
    s.touchedAt = Date.now();
    return {
        session: String(sessionId || ''),
        files: s.files.map(f => ({ rel: f.rel, bytes: f.bytes })),
        totalBytes: s.files.reduce((a, f) => a + f.bytes, 0)
    };
}

function clear (sessionId) {
    if (!goodId(sessionId)) return { ok: false, session: String(sessionId || ''), error: 'session id ไม่ถูกต้อง' };
    drop(String(sessionId || ''));
    return { ok: true, session: String(sessionId || '') };
}

/** A search over just this conversation's attachments, or null if there are none. */
function search (sessionId, q, k) {
    const s = ownSession(sessionId);
    if (!s || !s.files.length || !q) return null;
    s.touchedAt = Date.now();
    const state = index(s);
    if (!state) return null;
    /* knowledge.search returns { terms, hits } — an object, not an array. Treating it as
       an array gives `hits.length === undefined`, which is falsy, so the function below
       quietly reported "no results" for every single query. The bug was invisible because
       the answer it produced — falling back to the machine index — is a perfectly
       reasonable answer to most questions. */
    const r = knowledge.search(state, q, k || 4);
    const hits = r && Array.isArray(r.hits) ? r.hits : [];
    /* Tagged so the answer and the UI can tell an attachment from a file on the disk.
       Two different things need two different follow-ups: an attachment can be opened
       from the scratch directory, and a real file can be peeked at. Without the tag both
       render as a path, and "open this" then points somewhere the file is not. */
    for (const h of hits) { h.source = 'attach'; h.attach = s.session; }
    return { hits, terms: (r && r.terms) || [], state };
}

function chunks (sessionId) {
    const s = ownSession(sessionId);
    if (!s) return [];
    const state = index(s);
    return state ? (state.docList || []) : [];
}

/** Builds (once) the small index for a session, from the files already on disk.
 *
 *  One build for the whole session, not one per file. The obvious loop — read a file,
 *  build, read the next — re-walks the entire scratch directory on every iteration, so
 *  dropping a folder of fifty files did fifty walks. knowledge.build() already takes a
 *  root and walks it, which is exactly the shape wanted here.
 */
function index (s) {
    if (s.state) return s.state;
    try {
        const built = knowledge.build(
            [{ id: 'attach', label: 'แนบมา', root: s.dir }],
            { maxDepth: 24, maxFiles: MAX_FILES }
        );
        if (built && built.state && built.docs && built.docs.length) {
            s.state = built.state;
            s.skipped = built.manifest.skipped || {};
            return s.state;
        }
        s.skipped = (built && built.manifest && built.manifest.skipped) || {};
    } catch (e) {
        /* An attachment that cannot be indexed must not take the question down with it;
           the answer falls back to the machine index, which is the normal path anyway. */
        s.state = null;
        s.skipped = { error: String(e && e.message) };
        return null;
    }
    s.state = { postings: {}, docLen: new Float64Array(0), avg: 0, docs: 0, docList: [] };
    return s.state;
}

function stats () {
    let files = 0;
    let bytes = 0;
    for (const s of sessions.values()) { files += s.files.length; bytes += s.files.reduce((a, f) => a + f.bytes, 0); }
    return { sessions: sessions.size, files, bytes, scratch: SCRATCH, ttlMs: TTL_SESSION_MS };
}

module.exports = { init, add, list, clear, search, chunks, stats, safeRel, goodId, drop, sweep, MAX_FILES, MAX_FILE_BYTES, TTL_SESSION_MS };

// time: real 2026-12-16T04:04:03.221Z  |  warped 2026-12-16T04:04:21.998Z (+00:00:10.561)  |  5.0x  |  saved 10.561s  |  real 00:00:05.281  |  modelled 00:00:15.842  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
