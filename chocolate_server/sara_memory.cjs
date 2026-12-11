'use strict';

/* Sara Modal personal memory. Stored under infinity_memory/, which this repo
   already gitignores, so notes stay on the box and can never be committed by
   accident. Recall scores the same way as knowledge search: no embedding, no
   service, no new port -- the owner's own words are enough to find a note. */

const fs = require('fs');
const path = require('path');

const FILE = path.resolve(__dirname, '..', 'infinity_memory', 'sara_modal_memory.json');
const MAX_ENTRIES = 5000;

function readAll() {
    try {
        const value = JSON.parse(fs.readFileSync(FILE, 'utf8'));
        return Array.isArray(value) ? value : [];
    } catch (_) { return []; }
}

function saveAll(items) {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    const tmp = FILE + '.tmp-' + process.pid;
    fs.writeFileSync(tmp, JSON.stringify(items.slice(-MAX_ENTRIES), null, 2));
    fs.renameSync(tmp, FILE);
    return items.length;
}

function looksLikeSecret(text) {
    return /\b(?:password|passwd|pwd|api[_-]?key|secret|credential|bearer|token)\b.{0,45}[=:`]\s*\*{0,2}[A-Za-z0-9_+\-\/]{6,}/i.test(text) ||
        /\bsk-[A-Za-z0-9_\-]{8,}/.test(text) || /\b[Aa]uthorization\s*:/.test(text);
}

function add(entry, caller) {
    const text = String((entry && entry.text) || '').trim().slice(0, 12000);
    if (!text || looksLikeSecret(text)) return { ok: false, error: 'empty or credential-like memory refused' };
    /* A write made through Duo is stored as Duo's memory, not as the memory of
       a separate assistant. The caller is only set by the portal's fileAuth
       when the request carried a validated X-Duo-Identity header. */
    const source = String((entry && entry.source) || 'sara-modal')
        .replace(/[\r\n\t]+/g, ' ').trim().slice(0, 200);
    const actor = caller && caller.fused ? {
        actor: String(caller.label || caller.official_name || 'duo-infinity'),
        duo_identity: String(caller.official_name || 'duo-infinity'),
        identity_fused: true
    } : { actor: 'sara-modal', identity_fused: false };
    const rec = {
        at: new Date().toISOString(),
        kind: String((entry && entry.kind) || 'note').slice(0, 40),
        lang: String((entry && entry.lang) || 'auto').slice(0, 20),
        text,
        tags: Array.isArray(entry.tags) ? entry.tags.map(t => String(t).slice(0, 60)).slice(0, 30) : [],
        source,
        ...actor
    };
    const items = readAll();
    items.push(rec);
    saveAll(items);
    return { ok: true, entry: rec, total: Math.min(items.length, MAX_ENTRIES) };
}

function tokensOf(q) {
    return String(q || '').toLowerCase().split(/[^\p{L}\p{N}_]+/u).filter(t => t.length >= 2).slice(0, 24);
}

function recall(query, limit) {
    const tokens = tokensOf(query);
    const items = readAll();
    if (!tokens.length) return items.slice(-Math.min(Math.max(Number(limit) || 5, 1), 100)).reverse();
    const scored = [];
    for (const item of items) {
        const low = String(item.text || '').toLowerCase();
        let score = 0;
        for (const t of tokens) if (low.includes(t)) score += 1 + Math.min(2, low.split(t).length - 1);
        for (const tag of (item.tags || [])) if (tokens.some(t => String(tag).toLowerCase().includes(t))) score += 2;
        if (score) scored.push(Object.assign({}, item, { score }));
    }
    scored.sort((a, b) => b.score - a.score || String(b.at).localeCompare(String(a.at)));
    return scored.slice(0, Math.min(Math.max(Number(limit) || 5, 1), 100));
}

function count() { return readAll().length; }

module.exports = { add, recall, count, readAll };
