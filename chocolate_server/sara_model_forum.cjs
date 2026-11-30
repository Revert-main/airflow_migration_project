'use strict';

/* Sara's cross-model forum -- an independent answer built by asking several
   models the same grounded question and judging the replies with Sara's own
   scorer. Owner order 2026-11-30: Sara must not be a thin wrapper around one
   model whose free quota can move (measured: mimo-v2.6-flash-free returned
   HTTP 429 while big-pickle/flint/beam answered in the same probe). A forum
   keeps working when one member dies, and gives Duo a single call that has
   already compared the alternatives instead of three raw model calls.

   No new listener and no new credential: every member is an existing
   whatisthis model, and the judgement reuses sara_merge. */

const whatisthis = require('./sara_whatisthis.cjs');
const merge = require('./sara_merge.cjs');
const language = require('./sara_language.cjs');

/* Distinct real models, not distinct typed names: the project's long name and
   its model alias can resolve to the same id, and asking that id twice would
   pretend two independent opinions existed. */
const DEFAULT_MODELS = Object.freeze([
    'ThisAirflow/ThisAirflow',
    'opencode/flint-40b-free',
    'opencode/beam-free'
]);

function members(models, allowUnresolved) {
    const wanted = Array.isArray(models) && models.length ? models : DEFAULT_MODELS;
    const seen = new Set();
    const out = [];
    for (const typed of wanted) {
        const r = whatisthis.resolve(String(typed || ''));
        const id = r.ok ? r.model : String(typed || '');
        if (!r.ok && !allowUnresolved) continue;
        if (seen.has(id)) continue;
        seen.add(id);
        out.push({ typed: String(typed), model: id, unresolved: !r.ok });
    }
    return out;
}

async function one(member, prompt, timeoutMs) {
    const t0 = Date.now();
    try {
        const out = await whatisthis.run(prompt, member.typed, timeoutMs);
        const text = String((out && out.output) || '');
        return Object.assign({}, member, {
            ok: !!(out && out.ok) && text.length > 0,
            text,
            error: (out && out.error) || null,
            resolved: (out && out.resolved) || null,
            ms: Date.now() - t0
        });
    } catch (e) {
        return Object.assign({}, member, {
            ok: false, text: '', error: e.message, resolved: null, ms: Date.now() - t0
        });
    }
}

/* Compare once. Resolves always; a failed member is evidence, not an exception. */
async function compare(prompt, models, opts) {
    const text = String(prompt || '').trim();
    const options = opts || {};
    if (!text) return { ok: false, error: 'prompt required' };
    if (text.length > 4000) return { ok: false, error: 'prompt too long (max 4000)' };
    const question = String(options.question || text);
    const lang = String(options.lang || language.detect(question).lang || 'en');
    const timeoutMs = Math.max(5000, Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 45000);
    const list = members(models, !!options.allowUnresolved);
    const t0 = Date.now();
    /* Sequential on purpose. Measured 2026-11-30: three simultaneous
       `opencode run` children contend for the same account queue and ALL three
       were killed at the deadline (0 chars each), while the same three models
       answered one after another in 14.9s. Parallelism here is an illusion of
       speed that turns three usable answers into zero. */
    const runs = [];
    for (const m of list) runs.push(await one(m, text, timeoutMs));
    const judged = merge.mergeCandidates(runs.map(r => ({
        source: r.model,
        text: r.text,
        ok: r.ok,
        error: r.error,
        ms: r.ms,
        meta: r.typed,
        citations: []
    })), { question, lang });
    return {
        ok: judged.ok,
        answer: judged.answer,
        winner: judged.winner,
        winnerScore: judged.winnerScore,
        models: runs.map(r => ({
            typed: r.typed,
            model: r.model,
            ok: r.ok,
            ms: r.ms,
            error: r.error,
            chars: r.text.length,
            text: options.includeText === false ? undefined : r.text
        })),
        candidates: judged.candidates,
        question,
        lang,
        ms: Date.now() - t0,
        via: 'sara-model-forum'
    };
}

module.exports = { compare, members, DEFAULT_MODELS };
