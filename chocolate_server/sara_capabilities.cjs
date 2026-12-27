'use strict';

/* Sara permanent capability ledger.
 *
 * The operator's rule: real skills and capabilities are kept forever, with no
 * count cap and no expiry. Unlike the earlier learn/plan files, this store
 * SHARDS instead of trimming: when the active part approaches the guarded
 * save route's 16 MB file cap a new part is created, and old parts are never
 * edited, truncated or deleted. Reading walks every part, so recall sees the
 * whole history. Nothing here writes a file directly -- every part goes
 * through /api/workfiles/save, which keeps backups, root/secret gates and the
 * mtime conflict check in one place.
 *
 * A record must describe a REAL, measured capability with its source. No
 * guessed model availability, no secret value, no capability claimed from a
 * prompt alone. */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DIR = path.join(ROOT, 'infinity_memory', 'sara_capabilities');
/* Cross-agent mirrors: if the primary ledger is lost, Duo recalls from its own
   knowledge folder and Big Pickle from the operator's knowledge base. Both are
   plain append-only JSONL, written through the same guarded save route. */
const MIRROR_DUO = 'C:\\knowledge\\sara-capabilities-mirror.jsonl';
const MIRROR_KB = path.join(ROOT, '..', 'whatisthis-knowledge', '30-knowledge', 'sara-capabilities-mirror.jsonl');
/* Sara's own drive: the operator ordered capability memory to be kept on C:\sara
   as well, so a project checkout cannot take the ledger away. */
const MIRROR_DRIVE = 'C:\\sara\\memory\\capabilities\\capabilities-mirror.jsonl';
const SAVE = 'http://127.0.0.1:80/api/workfiles/save';
const PART_BYTES = 12 * 1024 * 1024;   // leave headroom under the 16 MB save cap
const MAX_TEXT = 4000;
const KINDS = Object.freeze(['skill', 'capability', 'value', 'route', 'decision']);
const SECRET = /(?:password|passwd|api[_-]?key|secret|credential|bearer|token)\b.{0,45}[=:`]\s*\*{0,2}[A-Za-z0-9_+\-\/]{6,}|\bsk-[A-Za-z0-9_\-]{8,}|authorization\s*:/i;

function parts() {
    try {
        return fs.readdirSync(DIR)
            .filter(n => /^capabilities-\d+\.jsonl$/.test(n))
            .sort()
            .map(n => path.join(DIR, n));
    } catch (_) { return []; }
}

function readAll() {
    /* Owner order 2026-12-24: the primary DIR (infinity_memory/sara_capabilities)
       was missing on this box - a moved junction - so count() answered 0 while
       35 real records sat in the C:\sara drive mirror. READ now merges primary
       plus every mirror that exists (deduped by content), so capability recall
       reflects the ledger wherever it actually lives. Writes still go through
       the guarded save route to the primary/shard path only. */
    const files = [...parts()];
    for (const m of [MIRROR_DUO, MIRROR_KB, MIRROR_DRIVE]) {
        try { if (fs.statSync(m).isFile()) files.push(m); } catch (_) { /* absent mirror skipped */ }
    }
    const out = [];
    const seen = new Set();
    for (const p of files) {
        let text = '';
        try { text = fs.readFileSync(p, 'utf8'); } catch (_) { continue; }
        for (const line of text.split(/\r?\n/)) {
            if (!line.trim()) continue;
            try {
                const rec = JSON.parse(line);
                const key = [rec.at, rec.kind, rec.skill, rec.text].join('|');
                if (seen.has(key)) continue;   /* mirrors repeat primary records */
                seen.add(key);
                out.push(rec);
            } catch (_) { /* torn line skipped, never fatal */ }
        }
    }
    return out;
}

function tokensOf(q) {
    return String(q || '').toLowerCase().split(/[^\p{L}\p{N}_]+/u).filter(t => t.length >= 2).slice(0, 24);
}

function count() { return readAll().length; }

function recall(q, limit) {
    const tokens = tokensOf(q);
    const items = readAll();
    const cap = Math.min(Math.max(Number(limit) || 8, 1), 60);
    if (!tokens.length) return items.slice(-cap).reverse();
    const scored = [];
    for (const item of items) {
        const hay = (String(item.skill || '') + ' ' + String(item.text || '') + ' ' +
                     String(item.source || '') + ' ' + (item.tags || []).join(' ')).toLowerCase();
        let score = 0;
        for (const t of tokens) if (hay.includes(t)) score += 1 + Math.min(3, hay.split(t).length - 1);
        if (score) scored.push(Object.assign({}, item, { score }));
    }
    scored.sort((a, b) => b.score - a.score || String(b.at).localeCompare(String(a.at)));
    return scored.slice(0, cap);
}

function activePart() {
    const list = parts();
    if (!list.length) return path.join(DIR, 'capabilities-0001.jsonl');
    let last = list[list.length - 1];
    let size = 0;
    try { size = fs.statSync(last).size; } catch (_) { /* falls through to new part */ }
    if (size >= PART_BYTES) {
        const n = Number(path.basename(last).match(/(\d+)/)[1]) + 1;
        return path.join(DIR, 'capabilities-' + String(n).padStart(4, '0') + '.jsonl');
    }
    return last;
}

async function guardedSave(abs, content, create) {
    let res;
    try {
        res = await fetch(SAVE, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: abs, content, create: create ? '1' : undefined }),
            signal: AbortSignal.timeout(20000)
        });
    } catch (e) { return { ok: false, error: 'guarded save unreachable: ' + e.message }; }
    let out;
    try { out = await res.json(); }
    catch (_) { return { ok: false, http_status: res.status, error: 'non-JSON answer' }; }
    return Object.assign({ http_status: res.status }, out);
}

async function add(input) {
    input = input || {};
    const kind = String(input.kind || 'capability').slice(0, 20);
    const skill = String(input.skill || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 160);
    const text = String(input.text || '').trim().slice(0, MAX_TEXT);
    const source = String(input.source || 'measured').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 240);
    if (!text) return { ok: false, error: 'text required' };
    if (!skill) return { ok: false, error: 'skill required' };
    if (!KINDS.includes(kind)) return { ok: false, error: 'kind must be ' + KINDS.join(', '), blocked: true };
    if (SECRET.test(text + ' ' + skill + ' ' + source)) {
        return { ok: false, error: 'credential-like capability record refused', blocked: true };
    }
    /* Two agents can be in this tree: re-read immediately before writing. */
    const before = readAll();
    if (before.some(r => r.skill === skill && r.source === source && r.text === text)) {
        return { ok: true, duplicate: true, entry: before.find(r => r.skill === skill && r.source === source && r.text === text), total: before.length };
    }
    const rec = {
        at: new Date().toISOString(), kind, skill, text, source,
        /* Credit is part of the record, not a comment: it survives a mirror
           replay and a restore of a lost primary. The teacher never goes
           unnamed, even when another bot recalls this capability later. */
        credit: { source, model: 'Big Pickle (opencode/big-pickle)',
                  teacher: 'Big Pickle (opencode/big-pickle)',
                  commissioned_by: 'owner THIS-DEKE',
                  policy: 'teacher name is permanent; never stripped on mirror, recall or restore' },
        tags: Array.isArray(input.tags) ? input.tags.map(t => String(t).slice(0, 40)).slice(0, 12) : []
    };
    const target = activePart();
    const create = !fs.existsSync(target);
    const addLine = JSON.stringify(rec) + '\n';
    let content = addLine;
    if (!create) {
        try { content = fs.readFileSync(target, 'utf8').replace(/\s*$/, '') + '\n' + addLine; }
        catch (e) { return { ok: false, error: 'active part unreadable: ' + e.message }; }
    }
    const saved = await guardedSave(target, content, create);
    if (!saved.ok) return Object.assign({ ok: false }, saved);

    /* Mirror the accepted record to both other agents. A mirror failure is
       reported, not hidden: the primary is durable but the recovery promise is
       only true when every mirror landed. */
    const line = JSON.stringify(rec) + '\n';
    const mirrors = [];
    for (const m of [MIRROR_DUO, MIRROR_KB, MIRROR_DRIVE]) {
        let prior = '';
        try { prior = fs.readFileSync(m, 'utf8').replace(/\s*$/, ''); } catch (_) { /* first write */ }
        if (prior && prior.split(/\r?\n/).indexOf(line.trim()) !== -1) {
            mirrors.push({ path: m, ok: true, already_present: true });
            continue;
        }
        const mirrorContent = (prior ? prior + '\n' : '') + line;
        const r = await guardedSave(m, mirrorContent, !prior);
        mirrors.push({ path: m, ok: !!r.ok, error: r.error });
    }
    return { ok: true, entry: rec, total: before.length + 1,
             part: path.basename(target), sharded: create && parts().length > 1, mirrors };
}

/* Read the union of the primary ledger and both mirrors. Used to recover a
   lost primary: every record is keyed by (skill, source, at) so replaying a
   mirror never duplicates a record already back in the primary. */
function recoverable() {
    const seen = new Set();
    const out = [];
    const sources = [
        { path: MIRROR_DUO, label: 'duo:C:/knowledge' },
        { path: MIRROR_KB, label: 'bigpickle:whatisthis-knowledge' },
        { path: MIRROR_DRIVE, label: 'sara-drive:C:/sara/memory/capabilities' },
        ...parts().map(p => ({ path: p, label: 'primary:' + path.basename(p) }))
    ];
    for (const s of sources) {
        let text = '';
        try { text = fs.readFileSync(s.path, 'utf8'); } catch (_) { continue; }
        for (const line of text.split(/\r?\n/)) {
            if (!line.trim()) continue;
            let r;
            try { r = JSON.parse(line); } catch (_) { continue; }
            const key = String(r.skill || '') + '|' + String(r.source || '') + '|' + String(r.at || '');
            if (seen.has(key)) continue;
            seen.add(key);
            out.push(Object.assign({ mirror: s.label }, r));
        }
    }
    out.sort((a, b) => String(a.at).localeCompare(String(b.at)));
    return out;
}

/* Status of each physical source, independent of record dedup. This is what
   the route reports so the operator can see that BOTH mirrors and the primary
   exist, instead of only the label of whichever source dedup kept first. */
function sourceStatus() {
    const sources = [
        { path: MIRROR_DUO, label: 'duo:C:/knowledge' },
        { path: MIRROR_KB, label: 'bigpickle:whatisthis-knowledge' },
        { path: MIRROR_DRIVE, label: 'sara-drive:C:/sara/memory/capabilities' },
        ...parts().map(p => ({ path: p, label: 'primary:' + path.basename(p) }))
    ];
    return sources.map(s => {
        let lines = 0, bytes = 0;
        try {
            const text = fs.readFileSync(s.path, 'utf8');
            bytes = Buffer.byteLength(text, 'utf8');
            lines = text.split(/\r?\n/).filter(l => l.trim()).length;
        } catch (_) { /* missing source is reported as exists:false */ }
        return { label: s.label, path: s.path.replace(/\\/g, '/'), exists: fs.existsSync(s.path), records: lines, bytes };
    });
}

async function restore() {
    const primary = new Set(readAll().map(r => String(r.skill || '') + '|' + String(r.source || '') + '|' + String(r.at || '')));
    const missing = recoverable().filter(r => !primary.has(String(r.skill || '') + '|' + String(r.source || '') + '|' + String(r.at || '')));
    let restored = 0;
    const errors = [];
    for (const r of missing) {
        const out = await add({ kind: r.kind, skill: r.skill, text: r.text, source: r.source, tags: r.tags });
        if (out.ok && !out.duplicate) restored += 1;
        else errors.push({ skill: r.skill, error: out.error || 'duplicate' });
    }
    /* A restore that wrote nothing is not a success. The route uses ok to pick
       its HTTP status, so it must reflect the actual add() results. */
    return { ok: errors.length === 0, restored,
             remaining: Math.max(0, recoverable().length - readAll().length), errors };
}

module.exports = { add, recall, count, readAll, parts, recoverable, sourceStatus, restore, DIR, MIRROR_DUO, MIRROR_KB, MIRROR_DRIVE, KINDS, PART_BYTES };
