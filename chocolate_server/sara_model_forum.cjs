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

const fs = require('fs');
const path = require('path');
const whatisthis = require('./sara_whatisthis.cjs');
const merge = require('./sara_merge.cjs');
const language = require('./sara_language.cjs');

/* FROZEN FALLBACK ONLY -- not the live list. This is what the forum asked with
   before 2026-12-18, kept so an unreadable preference or sets file still
   answers instead of throwing. Measured that day: flint-40b-free and beam-free
   were no longer among the gateway's 13 served models, so members() dropped
   both as unresolved and the whole forum ran on a single model. The live list
   is activeModels() below. */
const DEFAULT_MODELS = Object.freeze([
    'ThisAirflow/ThisAirflow',
    'opencode/flint-40b-free',
    'opencode/beam-free'
]);

/* The same active model /api/model reports, read from the same two files:
   one stored preference, resolved through the same sets file. Sara Ask used to
   ignore the preference entirely, so changing the active model changed every
   chat door except this one. Both files are read with try/catch and a null
   return: a missing or half-written file falls back to DEFAULT_MODELS rather
   than taking the ask down with it. */
const MODEL_SETS_FILE = path.join(__dirname, 'whatisthis', 'model-sets.json');
const MODEL_PREF_FILE = path.join(__dirname, '..', 'infinity_memory', 'memory', 'model-preference.json');

/* A set's default has to be one of its own members, the same rule
   readSetsForApi() enforces in server.cjs -- a default that is not a member
   is a broken file, not an answer. */
function setDefault(set) {
    const models = Array.isArray(set && set.models) ? set.models : [];
    const def = set && set.default ? String(set.default) : '';
    return (def && models.indexOf(def) !== -1) ? def : (models.length ? String(models[0]) : null);
}

function activeModels() {
    let stored = null;
    try {
        const raw = JSON.parse(fs.readFileSync(MODEL_PREF_FILE, 'utf8'));
        stored = raw && typeof raw.modelId === 'string' && raw.modelId ? raw.modelId : null;
    } catch (_) { return null; }
    if (!stored) return null;

    let sets = null;
    try {
        const raw = JSON.parse(fs.readFileSync(MODEL_SETS_FILE, 'utf8'));
        sets = raw && raw.sets && typeof raw.sets === 'object' ? raw.sets : null;
    } catch (_) { sets = null; }
    if (!sets) return [stored];

    const names = Object.keys(sets);
    let active = null;
    let owner = null;

    /* stored is a set name -> that set's default. */
    if (Object.prototype.hasOwnProperty.call(sets, stored)) {
        owner = sets[stored];
        active = setDefault(owner);
    }
    /* stored is an alias key -> its target, and the set that declared it. */
    if (!active) {
        for (const n of names) {
            const s = sets[n] || {};
            const aliases = s.aliases && typeof s.aliases === 'object' ? s.aliases : {};
            if (Object.prototype.hasOwnProperty.call(aliases, stored)) {
                active = String(aliases[stored]);
                owner = s;
                break;
            }
        }
    }
    /* stored is a long name or differs only by case -- the whatisthis registry
       owns that rule, so ask it rather than writing a weaker copy here. */
    if (!active) {
        try {
            const r = require('./whatisthis/registry.cjs').resolveModelName(stored);
            if (r && r !== stored) active = String(r);
        } catch (_) { /* registry unreadable: the raw value below is honest */ }
    }
    if (!active) active = stored;

    /* Which set does the resolved model belong to? That set supplies the
       cross-check members, so the forum stays a forum without hardcoding ids. */
    if (!owner) {
        for (const n of names) {
            const s = sets[n] || {};
            if (Array.isArray(s.models) && s.models.indexOf(active) !== -1) { owner = s; break; }
        }
    }

    const out = [];
    const push = (m) => {
        const id = String(m || '').trim();
        if (id && out.indexOf(id) === -1) out.push(id);
    };
    push(active);
    if (owner && Array.isArray(owner.models)) for (const m of owner.models) push(m);
    /* Three is the ceiling: the forum runs SEQUENTIALLY (measured 2026-11-30),
       so every extra member is another full model turn before the merge. */
    return out.length ? out.slice(0, 3) : null;
}

function members(models, allowUnresolved) {
    const wanted = Array.isArray(models) && models.length ? models
        : (activeModels() || DEFAULT_MODELS);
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

/* Errors that are NOT the model's answer: upstream protocol noise under quota
   pressure (measured 2026-12-24: "OpenAI Chat tool call delta is missing id or
   name" from the free opencode endpoint, plus HTTP 429 quota). One retry turns
   a dropped forum member back into an answer; a second failure stays evidence. */
const RETRYABLE = /tool call delta|missing id or name|\b429\b|too many requests|rate limit/i;

async function one(member, prompt, timeoutMs) {
    const t0 = Date.now();
    const attempt = async () => {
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
    };
    const first = await attempt();
    if (first.ok || !RETRYABLE.test(String(first.error || ''))) return first;
    /* Owner-approved retry (2026-12-24): one more turn, fresh deadline. */
    const second = await attempt();
    second.retried = true;
    return second;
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

module.exports = { compare, members, activeModels, DEFAULT_MODELS };
