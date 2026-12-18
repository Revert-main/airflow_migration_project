'use strict';
/* thiscode — sessions.
 *
 * JSONL, one file per session, appended a line at a time.
 *
 * One JSON file per session would be simpler and is the wrong shape: a turn is written when
 * the model has already answered, and writing the whole file means rewriting everything that
 * came before to record one more line. Append is the operation that matches the transaction
 * — and if the process dies mid-write the loss is one truncated line rather than the entire
 * history, which is the difference between a gap and amnesia.
 *
 * Three things this does that a naive store does not:
 *
 *  - Cites are stored ALREADY CHECKED. references.check() runs at write time and the result
 *    is kept. Re-checking later would be checking a moving target: the file or section
 *    cited can change, so a citation that was true when the answer was given can resolve
 *    to nothing tomorrow, and you cannot tell which happened.
 *
 *  - Turns are capped, rotated on load. A JSONL file that only grows is a file that will
 *    eventually be read into memory in full, and the session that never ends is exactly the
 *    one nobody notices filling the disk.
 *
 *  - The id is generated, never accepted from the caller. An id from the request is a path
 *    traversal with extra steps, and `..` in a session id is not a filename any more.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const references = require('./references.cjs');

const DEFAULT_DIR = path.join(
    process.env.LOCALAPPDATA || path.join(require('os').homedir(), 'AppData', 'Local'),
    'whatisthis', 'thiscode', 'sessions'
);

/* Kept per session. 200 turns is roughly a long working day of questions; past that the
 * oldest go, because a history nobody reads to the end is a history that costs a full read
 * for nothing. */
const MAX_TURNS = 200;
/* A single turn that somehow contained the whole knowledge base is a bug, not a message.
 * Trimmed rather than rejected: the answer still happened and refusing to record it loses
 * more than a truncated line does. */
const MAX_TURN_CHARS = 40000;

function dir() {
    return process.env.WT_THISCODE_SESSIONS || DEFAULT_DIR;
}
function ensure() {
    const d = dir();
    if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
    return d;
}

/* Only hex, and only from us. A caller-supplied id never reaches the filesystem. */
function fileFor(id) {
    if (!/^[0-9a-f]{16,}$/.test(String(id || ''))) return null;
    return path.join(dir(), id + '.jsonl');
}

function newId() {
    return crypto.randomBytes(8).toString('hex');
}

function read(id) {
    const f = fileFor(id);
    if (!f || !fs.existsSync(f)) return null;
    let turns = [];
    try {
        turns = fs.readFileSync(f, 'utf8').split(/\r?\n/).filter(Boolean)
            .map(l => { try { return JSON.parse(l); } catch (e) { return null; } })
            .filter(Boolean);
    } catch (e) { return null; }
    /* Rotate on read. Doing it here rather than on write means a session that is only read
     * still gets trimmed, and the cap cannot be bypassed by not writing. */
    if (turns.length > MAX_TURNS) {
        turns = turns.slice(-MAX_TURNS);
        writeAll(id, turns);
    }
    return turns;
}

function writeAll(id, turns) {
    const f = fileFor(id);
    if (!f) return false;
    ensure();
    /* Built in memory and written whole, which is correct here because this path is the
     * rotation path — rare, and correctness of the trimmed file is worth more than append. */
    try {
        fs.writeFileSync(f, turns.map(t => JSON.stringify(t)).join('\n') + '\n', 'utf8');
        return true;
    } catch (e) { return false; }
}

function append(id, turn) {
    const f = fileFor(id);
    if (!f) return null;
    ensure();
    const text = String(turn.text || '');
    /* Checked once, here, and the verdict is part of what is stored. See the note above:
     * this cannot be re-derived later. */
    const cites = references.check(text);
    const rec = {
        at: Date.now(),
        role: turn.role === 'assistant' ? 'assistant' : 'user',
        text: text.length > MAX_TURN_CHARS ? text.slice(0, MAX_TURN_CHARS) + '\n[trimmed]' : text,
        model: turn.model || null,
        ms: Number(turn.ms) > 0 ? Number(turn.ms) : null,
        citations: cites.citations.map(c => ({
            citation: c.citation, ok: c.ok, file: c.file || null, chars: c.chars || null
        })),
        citationErrors: cites.broken.map(b => b.citation),
        uncited: cites.uncited
    };
    try {
        fs.appendFileSync(f, JSON.stringify(rec) + '\n', 'utf8');
    } catch (e) { return null; }
    return rec;
}

function list() {
    let names = [];
    try { names = fs.readdirSync(dir()).filter(n => n.endsWith('.jsonl')); }
    catch (e) { return []; }
    const out = [];
    for (const n of names) {
        const id = n.replace(/\.jsonl$/, '');
        const f = path.join(dir(), n);
        let turns = 0, last = null, first = null;
        try {
            const raw = fs.readFileSync(f, 'utf8').split(/\r?\n/).filter(Boolean);
            turns = raw.length;
            if (turns) {
                first = (JSON.parse(raw[0]) || {}).at || null;
                last = (JSON.parse(raw[raw.length - 1]) || {}).at || null;
            }
        } catch (e) { continue; }
        out.push({ id, turns, first, last, bytes: fs.statSync(f).size });
    }
    /* Most recent first, because the session you want is the one you just had. */
    out.sort((a, b) => (b.last || 0) - (a.last || 0));
    return out;
}

function create(meta) {
    const id = newId();
    ensure();
    const rec = {
        at: Date.now(),
        role: 'user',
        text: String((meta && meta.first) || '').slice(0, MAX_TURN_CHARS),
        model: (meta && meta.model) || null,
        ms: null, citations: [], citationErrors: [], uncited: true
    };
    writeAll(id, [rec]);
    return { id, turns: [rec] };
}

module.exports = { dir, newId, create, read, append, list, fileFor, MAX_TURNS, DEFAULT_DIR };

// time: real 2026-12-16T04:04:04.425Z  |  warped 2026-12-16T04:04:25.610Z (+00:00:12.969)  |  5.0x  |  saved 12.969s  |  real 00:00:06.485  |  modelled 00:00:19.454  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
