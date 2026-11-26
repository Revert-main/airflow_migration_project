'use strict';

/* Sara Modal universal find. One query fans out over every local surface the
   modal owns and returns a single ranked result list with a source tag. It is
   deliberately local and read-only: online search remains a separate candidate
   in /api/sara/ask so a find never depends on the internet. */

const knowledge = require('./sara_knowledge.cjs');
const memory = require('./sara_memory.cjs');
const systems = require('./sara_systems.cjs');

function tokensOf(q) {
    return String(q || '').toLowerCase().split(/[^\p{L}\p{N}_]+/u).filter(t => t.length >= 2).slice(0, 24);
}

function find(query, opts) {
    const options = opts || {};
    const q = String(query || '').trim();
    const tokens = tokensOf(q);
    const cap = options.unlimited === false ? 30 : 120;
    const out = [];

    /* 1. files: docs, code, design, every language the knowledge layer indexes */
    for (const h of knowledge.search(q, cap, { unlimited: options.unlimited !== false })) {
        out.push({ source: 'knowledge', ref: h.source + ':' + h.line, text: h.text, score: h.score, languages: h.languages });
    }

    /* 2. personal memory: the owner's own words, scored the same way */
    for (const n of memory.recall(q, cap)) {
        const text = String(n.text || '');
        let score = 0;
        for (const t of tokens) if (text.toLowerCase().includes(t)) score += 2;
        out.push({ source: 'memory', ref: n.at + ' [' + n.kind + ']', text: text.slice(0, 900), score: Math.min(score, 40), languages: null });
    }

    /* 3. systems registry (iso/dll/dev/pyc/gcs/gs/deploy/ms/hashes/map/plan/vscode) */
    for (const s of systems.REGISTRY) {
        const hay = (s.id + ' ' + s.label + ' ' + s.scope + ' ' + s.repair).toLowerCase();
        let score = 0;
        for (const t of tokens) if (hay.includes(t)) score += 3;
        if (score) out.push({ source: 'system', ref: s.id, text: s.label + ' · ' + s.scope + ' · ' + s.repair, score: Math.min(score, 40), repairable: s.repairable, languages: null });
    }

    /* 4. plan tasks */
    for (const task of systems.planTasks()) {
        const hay = (task.task + ' ' + task.text).toLowerCase();
        let score = 0;
        for (const t of tokens) if (hay.includes(t)) score += 3;
        if (score) out.push({ source: 'plan', ref: task.task + ':' + task.line, text: (task.done ? '[done] ' : '[open] ') + task.text, score: Math.min(score, 40), languages: null });
    }

    out.sort((a, b) => b.score - a.score || String(a.source).localeCompare(String(b.source)));
    return {
        ok: true,
        q,
        total: out.length,
        results: out.slice(0, cap),
        sources: {
            knowledge: knowledge.sourceCount(),
            memory: memory.count(),
            systems: systems.REGISTRY.length,
            plan: systems.planTasks().length
        }
    };
}

module.exports = { find, tokensOf };
