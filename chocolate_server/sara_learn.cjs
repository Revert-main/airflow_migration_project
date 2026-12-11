'use strict';

/* Sara learns from new knowledge by writing her own note through the guarded
   workfiles save route. No caller path, no command, no secret value, no push.
   The file is under the gitignored infinity_memory directory, so a learned
   note can never be committed or pushed by accident.

   Every learned note carries its source: a future answer can tell what came
   from the operator's knowledge base, what came from a live probe, and what
   came from another model. */

const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const FILE = path.join(ROOT, 'infinity_memory', 'sara_learned_knowledge.jsonl');
const SAVE = 'http://127.0.0.1:80/api/workfiles/save';
const KINDS = Object.freeze(['fact', 'lesson', 'decision', 'note']);
const SECRET = /(?:password|passwd|api[_-]?key|secret|credential|bearer|token)\b.{0,45}[=:`]\s*\*{0,2}[A-Za-z0-9_+\-\/]{6,}|\bsk-[A-Za-z0-9_\-]{8,}|authorization\s*:/i;
/* Append-only: a learned note is never deleted to make room for a newer one.
   The operator's rule is unlimited learning with a memory that has no expiry.
   The only real ceiling is the guarded save route's 16 MB file cap; when it is
   reached the save fails loudly, it never silently drops the oldest notes. */

function readAll() {
    let lines = [];
    try { lines = require('fs').readFileSync(FILE, 'utf8').split(/\r?\n/); }
    catch (_) { return []; }
    const out = [];
    for (const line of lines) {
        if (!line.trim()) continue;
        try { out.push(JSON.parse(line)); } catch (_) { /* a torn line is skipped, never fatal */ }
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
        const hay = (String(item.title || '') + ' ' + String(item.text || '') + ' ' +
                     String(item.source || '') + ' ' + (item.tags || []).join(' ')).toLowerCase();
        let score = 0;
        for (const t of tokens) if (hay.includes(t)) score += 1 + Math.min(3, hay.split(t).length - 1);
        if (score) scored.push(Object.assign({}, item, { score }));
    }
    scored.sort((a, b) => b.score - a.score || String(b.at).localeCompare(String(a.at)));
    return scored.slice(0, cap);
}

async function add(input, caller) {
    input = input || {};
    const kind = String(input.kind || 'fact').slice(0, 20);
    const title = String(input.title || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 160);
    const text = String(input.text || '').trim().slice(0, 8000);
    /* Duo-originated writes are credited to the Duo identity from duo.json.
       An explicit source wins, except for the old generic 'duo' marker. */
    const given = String(input.source || '').trim();
    const source = (given && given !== 'duo' ? given
        : (caller && caller.source) || 'sara-modal')
        .replace(/[\r\n\t]+/g, ' ').trim().slice(0, 200);
    if (!text) return { ok: false, error: 'text required' };
    if (!KINDS.includes(kind)) return { ok: false, error: 'kind must be ' + KINDS.join(', '), blocked: true };
    if (SECRET.test(text + ' ' + title + ' ' + source)) {
        return { ok: false, error: 'credential-like note refused', blocked: true };
    }
    const rec = {
        at: new Date().toISOString(), kind, title, source, text,
        /* The teacher stays attached to every learned note, including the ones
           recalled by another bot months later. */
        credit: { source, teacher: 'Big Pickle (opencode/big-pickle)',
                  commissioned_by: 'owner THIS-DEKE',
                  actor: caller && caller.fused ? caller.label : 'sara-modal',
                  duo_identity: caller && caller.fused ? caller.official_name : null,
                  identity_fused: !!(caller && caller.fused),
                  policy: 'teacher name is permanent; never stripped on save or recall' },
        tags: Array.isArray(input.tags) ? input.tags.map(t => String(t).slice(0, 40)).slice(0, 12) : []
    };
    const items = readAll().concat([rec]);
    const content = items.map(r => JSON.stringify(r)).join('\n') + '\n';
    let res;
    try {
        res = await fetch(SAVE, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: FILE, content, create: '1' }),
            signal: AbortSignal.timeout(20000)
        });
    } catch (e) { return { ok: false, error: 'guarded save unreachable: ' + e.message }; }
    let saved;
    try { saved = await res.json(); }
    catch (_) { return { ok: false, http_status: res.status, error: 'non-JSON answer' }; }
    return { ok: !!saved.ok, http_status: res.status, saved, entry: rec, total: items.length };
}

module.exports = { add, recall, count, readAll, FILE, KINDS };
