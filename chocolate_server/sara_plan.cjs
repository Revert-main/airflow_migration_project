'use strict';

/* Sara's plan system: three linked artefacts written through the guarded save
   route and recalled by keyword.

     plan        - the goal and its ordered steps
     memory-plan - what must be remembered while carrying it out (sources,
                   decisions, constraints) so it survives the next answer
     next-step   - the single concrete action to take now

   Records live under infinity_memory/, which this repo gitignores, so a plan
   can never be committed or pushed by accident. Callers supply fixed fields
   only: no path, no command, no URL, no secret value. Every record carries a
   source so the plan can be credited later. */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const FILE = path.join(ROOT, 'infinity_memory', 'sara_plans.jsonl');
const SAVE = 'http://127.0.0.1:80/api/workfiles/save';
const KINDS = Object.freeze(['plan', 'memory-plan', 'next-step']);
const SECRET = /(?:password|passwd|api[_-]?key|secret|credential|bearer|token)\b.{0,45}[=:`]\s*\*{0,2}[A-Za-z0-9_+\-\/]{6,}|\bsk-[A-Za-z0-9_\-]{8,}|authorization\s*:/i;
/* Append-only, like learned notes: a plan or memory plan is never trimmed to
   make room. The guarded save route's 16 MB cap is the real, reported limit. */

function readAll() {
    let lines;
    try { lines = fs.readFileSync(FILE, 'utf8').split(/\r?\n/); }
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

function recall(q, limit) {
    const items = readAll();
    const cap = Math.min(Math.max(Number(limit) || 8, 1), 60);
    const tokens = tokensOf(q);
    if (!tokens.length) return items.slice(-cap).reverse();
    const scored = [];
    for (const item of items) {
        const hay = [item.goal, item.text, item.source, item.step,
                     (item.steps || []).map(s => s.text).join(' '),
                     (item.tags || []).join(' ')].filter(Boolean).join(' ').toLowerCase();
        let score = 0;
        for (const t of tokens) if (hay.includes(t)) score += 1 + Math.min(3, hay.split(t).length - 1);
        if (score) scored.push(Object.assign({}, item, { score }));
    }
    scored.sort((a, b) => b.score - a.score || String(b.at).localeCompare(String(a.at)));
    return scored.slice(0, cap);
}

function latest(kind, limit) {
    const cap = Math.min(Math.max(Number(limit) || 5, 1), 60);
    const items = readAll();
    const filtered = kind && KINDS.includes(kind) ? items.filter(x => x.kind === kind) : items;
    return filtered.slice(-cap).reverse();
}

/* The next step is never invented: written plans win, then real open tasks in
   MIGRATION_PLAN.md, then an honest "nothing planned yet" answer. */
function next() {
    const items = readAll();
    const direct = items.filter(x => x.kind === 'next-step').slice(-1)[0];
    if (direct) {
        return { ok: true, from: 'next-step', id: direct.id, at: direct.at,
                 step: direct.text || null, goal: direct.goal || null,
                 source: direct.source || null };
    }
    const plan = items.filter(x => x.kind === 'plan').slice(-1)[0];
    if (plan) {
        const pending = (plan.steps || []).filter(s => !s.done);
        if (pending.length) {
            return { ok: true, from: 'plan', id: plan.id, at: plan.at,
                     step: pending[0].text, goal: plan.goal || null,
                     source: plan.source || null };
        }
    }
    const tasks = require('./sara_systems.cjs').planTasks().filter(t => !t.done);
    if (tasks.length) {
        return { ok: true, from: 'migration-plan', id: tasks[0].task, at: null,
                 step: tasks[0].text, goal: 'MIGRATION_PLAN.md:' + tasks[0].line,
                 source: 'MIGRATION_PLAN.md' };
    }
    return { ok: false, from: 'none', step: null,
             note: 'no plan written yet; write one through POST /api/sara/plan' };
}

function overview() {
    const items = readAll();
    const byKind = k => items.filter(x => x.kind === k).length;
    const recent = k => items.filter(x => x.kind === k).slice(-5).reverse();
    const open = require('./sara_systems.cjs').planTasks().filter(t => !t.done);
    const plans = recent('plan');
    return {
        ok: true, at: new Date().toISOString(),
        counts: { total: items.length, plan: byKind('plan'),
                  memoryPlan: byKind('memory-plan'), nextStep: byKind('next-step') },
        plan: plans[0] || null, plans,
        memoryPlan: recent('memory-plan'),
        nextPlan: recent('next-step'),
        next: next(),
        openTasks: open.slice(0, 20), openTaskCount: open.length,
        note: 'plan -> memory plan -> next step; every record carries its source'
    };
}

async function write(input, caller) {
    input = input || {};
    const kind = String(input.kind || 'plan').slice(0, 20);
    if (!KINDS.includes(kind)) {
        return { ok: false, error: 'kind must be ' + KINDS.join(', '), blocked: true };
    }
    const goal = String(input.goal || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 240);
    const text = String(input.text || '').trim().slice(0, 8000);
    const given = String(input.source || '').trim();
    const source = (given && given !== 'duo' ? given
        : (caller && caller.source) || 'sara-modal')
        .replace(/[\r\n\t]+/g, ' ').trim().slice(0, 200);
    const steps = Array.isArray(input.steps)
        ? input.steps.map(s => String(s).replace(/[\r\n]+/g, ' ').trim().slice(0, 400)).filter(Boolean).slice(0, 20)
        : [];
    if (kind === 'plan' && !goal) return { ok: false, error: 'goal required for a plan' };
    if (kind === 'plan' && !steps.length) return { ok: false, error: 'at least one step required' };
    if (kind !== 'plan' && !text) return { ok: false, error: 'text required' };
    if (SECRET.test([goal, text, source].concat(steps).join(' '))) {
        return { ok: false, error: 'credential-like plan refused', blocked: true };
    }
    const rec = {
        at: new Date().toISOString(),
        id: kind.toUpperCase().replace('-', '') + '-' + Date.now().toString(36),
        kind,
        goal: goal || null,
        steps: steps.map((s, i) => ({ n: i + 1, text: s, done: false })),
        text: text || null,
        source,
        credit: {
            source,
            model: 'Big Pickle (opencode/big-pickle)',
            actor: caller && caller.fused ? caller.label : 'sara-modal',
            duo_identity: caller && caller.fused ? caller.official_name : null,
            identity_fused: !!(caller && caller.fused),
            policy: 'a plan cites the source it came from; no token or key is ever credited'
        },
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
    return { ok: !!saved.ok, http_status: res.status, entry: rec,
             total: items.length, saved };
}

module.exports = { write, recall, latest, next, overview, readAll, KINDS, FILE };
