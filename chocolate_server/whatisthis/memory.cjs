'use strict';

/**
 * whatisthis — the bot's own memory.
 *
 * The version this replaces kept conversation history in a `Map` in the module scope
 * of index.cjs, keyed by IP, holding the last 8 messages, dying with the process. That
 * is not a memory, it is a scratch buffer. Nothing the user said yesterday survived
 * tonight, which meant the assistant could never accumulate anything.
 *
 * So memory here is a real store on disk, and the decision the user made shapes the
 * whole design: **one shared pool, not one per person**. Every conversation lands in
 * the same place and the assistant can answer from what was said before, whoever said
 * it. The alternative — a bucket per user — was rejected because on a single-machine
 * setup it just hides the knowledge behind a login nobody uses.
 *
 * Three properties matter, and each one is a deliberate choice rather than a default:
 *
 *  1. **Append-only, partitioned by day.** Each day is one file. Nothing is rewritten,
 *     so a crash mid-write costs at most the last line, and deleting yesterday's memory
 *     is deleting a file rather than rewriting a multi-megabyte blob.
 *  2. **Recall is lexical, and reuses the same matcher as the knowledge index.** The
 *     box has no embedding service and this box's RAM is 16 GB with WSL capped at 3,
 *     so a vector store is not available. BM25 over the same tokens finds "what did we
 *     do about the ISO" in yesterday's turns. It is not semantic, and pretending
 *     otherwise would be the wrong kind of clever.
 *  3. **Health is measured, not assumed.** Every call reports how much was scanned and
 *     how it was trimmed, because a store that quietly stops remembering is the worst
 *     failure mode an assistant can have — it looks identical to an assistant that
 *     never remembered. `health()` is exposed on /api/wt/memory so that state is
 *     visible instead of implied.
 *
 * Deliberately *not* here: no embeddings, no summarisation pass, no automatic
 * "consolidation" of old turns into facts. Each would need a model call to do well and
 * a place to be wrong when the model is wrong. The store is plain text, readable with
 * Notepad, and the user can delete it without the tool falling over.
 */

const fs = require('fs');
const path = require('path');
const knowledge = require('./knowledge.cjs');

/* One partition per day, named for the day it holds. */
function dayKey(ts) {
    const d = ts instanceof Date ? ts : new Date(ts || Date.now());
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

const DEFAULT_RETENTION_DAYS = 90;
const DEFAULT_MAX_TURN_CHARS = 2000;
const DEFAULT_RECALL = 6;

class Memory {
    /**
     * @param {string} dir        where the partitions live (the data dir, not the index)
     * @param {object} [opt]
     * @param {number} [opt.retentionDays]  partitions older than this are pruned
     * @param {number} [opt.maxTurnChars]   a single turn is trimmed to this
     * @param {number} [opt.maxDays]        hard cap on partition count, 0 = unlimited
     */
    constructor(dir, opt) {
        const o = opt || {};
        this.dir = dir;
        this.retentionDays = Number(o.retentionDays) > 0 ? Number(o.retentionDays) : DEFAULT_RETENTION_DAYS;
        this.maxTurnChars = Number(o.maxTurnChars) > 0 ? Number(o.maxTurnChars) : DEFAULT_MAX_TURN_CHARS;
        this.maxDays = Number(o.maxDays) >= 0 ? Number(o.maxDays) : 0;
        this.file = (day) => path.join(this.dir, day + '.jsonl');
        this.cache = new Map();     /* day -> { turns, bytes, mtime } */
        this.stats = { turns: 0, days: 0, bytes: 0, pruned: 0, recalled: 0, hits: 0, misses: 0, lastWrite: 0, lastError: null };
        this.enabled = o.enabled !== false;
    }

    ensureDir() {
        try { fs.mkdirSync(this.dir, { recursive: true }); return true; }
        catch (e) { this.stats.lastError = e.message; return false; }
    }

    /* -------------------------------------------------------------- reading */

    partitions() {
        let names;
        try { names = fs.readdirSync(this.dir); } catch (e) { return []; }
        return names
            .filter(n => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(n))
            .map(n => n.replace(/\.jsonl$/, ''))
            .sort();
    }

    /* Newest partition first: recall should be biased to what was just said. */
    readDay(day) {
        const hit = this.cache.get(day);
        const f = this.file(day);
        let st = null;
        try { st = fs.statSync(f); } catch (e) { return null; }
        if (hit && hit.mtime === st.mtimeMs && hit.bytes === st.size) return hit.turns;

        const turns = [];
        let raw = '';
        try { raw = fs.readFileSync(f, 'utf8'); } catch (e) { return null; }
        for (const line of raw.split('\n')) {
            if (!line || line.length < 2) continue;
            try {
                const t = JSON.parse(line);
                if (t && typeof t.text === 'string') turns.push(t);
            } catch (e) { /* a torn final line is expected after a crash; skip it */ }
        }
        this.cache.set(day, { turns, bytes: st.size, mtime: st.mtimeMs });
        return turns;
    }

    all(opts) {
        const o = opts || {};
        const limitDays = o.limitDays || this.maxDays || 30;
        const days = this.partitions().reverse().slice(0, limitDays);
        const out = [];
        for (const d of days) {
            const turns = this.readDay(d);
            if (turns) for (const t of turns) out.push(t);
        }
        out.sort((a, b) => (a.ts || 0) - (b.ts || 0));
        return out;
    }

    /* ---------------------------------------------------------------- writing */

    /**
     * @param {object} turn  { role, text, from?, model?, cites? }
     * @returns {boolean}     whether it landed on disk
     */
    append(turn) {
        if (!this.enabled) return false;
        const text = String(turn && turn.text || '').trim();
        if (!text) return false;
        if (!this.ensureDir()) return false;

        const ts = Date.now();
        const rec = {
            id: 'm' + ts.toString(36) + Math.random().toString(36).slice(2, 7),
            ts,
            day: dayKey(ts),
            role: String(turn.role || 'user').slice(0, 16),
            text: text.length > this.maxTurnChars ? text.slice(0, this.maxTurnChars) + '…' : text,
            /* where the answer came from, so a later recall can tell a fact the bot
               verified from a file apart from something a model once said */
            from: turn.from ? String(turn.from).slice(0, 24) : undefined,
            model: turn.model ? String(turn.model).slice(0, 120) : undefined,
            cites: Array.isArray(turn.cites) && turn.cites.length
                ? turn.cites.slice(0, 6).map(c => String(c.path || c).slice(0, 200))
                : undefined
        };

        try {
            const line = JSON.stringify(rec) + '\n';
            /* A crash mid-append leaves a partial line with no trailing newline. Appending
               onto that concatenates the good record onto the broken one and the pair
               becomes unparseable, so a single torn write would silently destroy the
               memory that came right after it. Check for it and start a fresh line. */
            let prefix = '';
            try {
                const st = fs.statSync(this.file(rec.day));
                if (st.size > 0) {
                    const fd = fs.openSync(this.file(rec.day), 'r');
                    try {
                        const tail = Buffer.alloc(1);
                        fs.readSync(fd, tail, 0, 1, st.size - 1);
                        if (tail[0] !== 0x0a) prefix = '\n';
                    } finally { fs.closeSync(fd); }
                }
            } catch (e) { /* no file yet: nothing to repair */ }

            fs.appendFileSync(this.file(rec.day), prefix + line, 'utf8');
        } catch (e) {
            this.stats.lastError = e.message;
            return false;
        }
        this.cache.delete(rec.day);      /* force a re-read; the file just changed */
        this.stats.turns++;
        this.stats.lastWrite = ts;
        this.stats.lastError = null;
        return true;
    }

    /* ---------------------------------------------------------------- recall */

    /**
     * Search past turns with the knowledge index's own matcher.
     * @returns {{turns: Array, scanned: number, terms: string[]}}
     */
    recall(question, opt) {
        const o = opt || {};
        const k = o.k || DEFAULT_RECALL;
        const qText = String(question || '').trim();
        if (!qText) return { turns: [], scanned: 0, terms: [] };

        const limitDays = o.limitDays || this.maxDays || 30;
        const days = this.partitions().reverse().slice(0, limitDays);
        let scanned = 0;
        const docs = [];
        const docList = [];
        const postings = new Map();

        /* Thai is handled as a substring, not as tokens: `queryTerms` puts whole Thai
           phrases in `.thai` and they will never come out of `tokenize`, so looking
           them up in the postings map would silently recall nothing. The text of every
           turn is kept for that pass instead. */
        const lowered = [];
        for (const day of days) {
            const turns = this.readDay(day);
            if (!turns) continue;
            for (const t of turns) {
                scanned++;
                const i = docList.length;
                docList.push(t);
                docs.push(t.text.length);
                lowered.push(t.text.toLowerCase());
                const terms = new Set(
                    knowledge.tokenize(t.text).filter(w => w.length >= 3)
                );
                for (const w of terms) {
                    let arr = postings.get(w);
                    if (!arr) postings.set(w, arr = []);
                    arr.push(i);
                }
            }
        }

        const q = knowledge.queryTerms(qText);
        const terms = Array.isArray(q) ? q : [].concat(q.tokens || [], q.thai || [], q.pathish || []);
        if (!terms.length || !docList.length) {
            this.stats.misses++;
            return { turns: [], scanned, terms };
        }

        const total = docs.length || 1;
        const avg = docs.reduce((a, b) => a + b, 0) / total;
        const k1 = 1.4, b = 0.72;
        const scores = new Map();
        const bump = (i, v) => scores.set(i, (scores.get(i) || 0) + v);

        for (const term of terms) {
            if (!term) continue;
            const arr = postings.get(term);
            if (arr && arr.length) {
                const idf = Math.log(1 + (total - arr.length + 0.5) / (arr.length + 0.5));
                const seen = new Set();
                for (const i of arr) {
                    if (seen.has(i)) continue;
                    seen.add(i);
                    const tf = 1;
                    const dl = docs[i];
                    bump(i, idf * (tf * (k1 + 1) / (tf + k1 * (1 - b + b * (dl / (avg || 1))))));
                }
                continue;
            }
            /* Not a known token, so it is a Thai run or a 4-char fragment of one. Both
               are matched by containment, weighted by length for the same reason the file
               index weights them: an exact phrase must beat its own fragments. */
            const needle = String(term).toLowerCase();
            if (needle.length < 2) continue;
            const weight = needle.length >= 8 ? 3 : 1;
            for (let i = 0; i < lowered.length; i++) {
                if (lowered[i].indexOf(needle) !== -1) bump(i, weight);
            }
        }

        const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]);
        const picked = [];
        for (const [i, score] of ranked) {
            const t = docList[i];
            /* A user question immediately followed by its answer is one memory, not two.
               Keeping both means recall returns the same exchange twice. */
            if (picked.some(p => p.t.id === t.id)) continue;
            picked.push({ t, score: Math.round(score * 100) / 100 });
            if (picked.length >= k) break;
        }

        picked.sort((a, b) => (a.t.ts || 0) - (b.t.ts || 0));   /* oldest first, for context */
        this.stats.recalled += picked.length;
        if (picked.length) this.stats.hits++;
        else this.stats.misses++;
        return { turns: picked, scanned, terms };
    }

    /* ---------------------------------------------------------------- health */

    health() {
        const days = this.partitions();
        let turns = 0, bytes = 0, oldest = null, newest = null;
        for (const d of days) {
            const t = this.readDay(d);
            let b = 0;
            try { b = fs.statSync(this.file(d)).size; } catch (e) { /* raced with a delete */ }
            turns += t ? t.length : 0;
            bytes += b;
            if (oldest === null) oldest = d;
            newest = d;
        }
        const now = Date.now();
        const lastWriteAge = this.stats.lastWrite ? Math.round((now - this.stats.lastWrite) / 1000) : null;
        return {
            ok: this.enabled && !!this.dir,
            enabled: this.enabled,
            dir: this.dir,
            days: days.length,
            turns,
            MB: Math.round(bytes / 1024 / 1024 * 100) / 100,
            oldest,
            newest,
            retentionDays: this.retentionDays,
            /* These are the numbers that make "is it actually remembering?" answerable
               instead of a matter of faith. */
            hitRate: (this.stats.hits + this.stats.misses)
                ? Math.round(this.stats.hits / (this.stats.hits + this.stats.misses) * 100) : null,
            lastWriteAgeSec: lastWriteAge,
            lastError: this.stats.lastError,
            stale: lastWriteAge === null ? null : lastWriteAge > 7 * 86400
        };
    }

    /* Deletes a partition file. Deliberately scoped to a single day: a "delete all
       memory" button that removes everything on one misclick is a button nobody uses. */
    forget(day) {
        const d = String(day || '').slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return { ok: false, error: 'bad day' };
        const f = this.file(d);
        if (!fs.existsSync(f)) return { ok: false, error: 'no such partition: ' + d };
        try {
            const bytes = fs.statSync(f).size;
            fs.unlinkSync(f);
            this.cache.delete(d);
            return { ok: true, day: d, freedBytes: bytes };
        } catch (e) {
            return { ok: false, error: e.message };
        }
    }

    /* Removes partitions past the retention window, oldest first. */
    prune(opt) {
        const keep = Number((opt || {}).retentionDays) || this.retentionDays;
        const days = this.partitions();
        const cutoff = new Date(Date.now() - keep * 86400000);
        const cutDay = dayKey(cutoff);
        const gone = [];
        for (const d of days) {
            if (d >= cutDay) break;      /* sorted ascending, so the rest are newer */
            const f = this.file(d);
            try { fs.unlinkSync(f); this.cache.delete(d); gone.push(d); }
            catch (e) { /* leave it; it will be retried on the next prune */ }
        }
        this.stats.pruned += gone.length;
        return { ok: true, kept: keep, removed: gone };
    }
}

module.exports = { Memory, dayKey, DEFAULT_RETENTION_DAYS };

// time: real 2026-12-16T04:04:03.252Z  |  warped 2026-12-16T04:04:22.094Z (+00:00:10.626)  |  5.0x  |  saved 10.626s  |  real 00:00:05.312  |  modelled 00:00:15.938  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
