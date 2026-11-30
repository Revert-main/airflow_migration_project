'use strict';

/* whatisthis — the assistant's model-calling system.
 *
 * It is a thin, fixed surface over the two things this box already has: the
 * registry (which names the usable models and the ThisAirflow aliases) and
 * terminal.runOpencode (which spawns the real opencode binary with a fixed
 * argument array, never a shell). Naming the surface `whatisthis` gives the
 * assistant one stable verb — list models, resolve a typed name, run a prompt —
 * without inventing a second agent runtime or a new port.
 *
 * A typed name is resolved with typo tolerance: `big-pikle` still reaches
 * `big-pickle`, and the correction is reported. The model is then checked
 * against the real `opencode models` list inside runOpencode before it runs,
 * so a guessed name fails in milliseconds, not in a minutes-long agent loop.
 */

const registry = require('./whatisthis/registry.cjs');
const terminal = require('./whatisthis/terminal.cjs');
const fuzzy = require('./sara_fuzzy.cjs');

function catalog() {
    const sets = registry.readModelSets ? registry.readModelSets() : {};
    const models = [];
    const aliases = {};
    const duplicateAliases = [];
    const longNames = registry.longNames ? registry.longNames() : [];
    let preferred = null;
    for (const s of Object.values(sets)) {
        for (const id of (s.models || [])) if (models.indexOf(id) === -1) models.push(id);
        for (const [key, value] of Object.entries(s.aliases || {})) {
            const collision = Object.keys(aliases).find(k => k.toLowerCase() === key.toLowerCase());
            /* Three spellings of one alias used to collide on case. Keeping all
               three produced duplicate JSON keys that broke strict parsers, so
               only the first survives and the collision is reported, not hidden. */
            if (collision) { duplicateAliases.push({ kept: collision, skipped: key, model: value }); continue; }
            aliases[key] = value;
        }
        if (!preferred && s.default) preferred = s.default;
    }
    return {
        ok: true, system: 'whatisthis', at: new Date().toISOString(),
        models, aliases, longNames, default: preferred, duplicateAliases,
        sets: Object.keys(sets),
        note: 'models and aliases come from the live registry; run checks membership in opencode models.'
    };
}

/* Resolve a typed model name to a real provider/model id. Sets and long names
   resolve first (they are not model ids and must not be edited by the shape
   rule), then fuzzy correction over ids and aliases. */
function resolve(typed) {
    const raw = String(typed || '').trim();
    if (!raw) return { ok: false, error: 'model name required' };
    const c = catalog();
    const set = registry.readModelSet ? registry.readModelSet(raw) : null;
    if (set && set.default) {
        return { ok: true, typed: raw, model: set.default, via: 'set', corrected: raw !== set.default };
    }
    const longHit = fuzzy.resolve(raw, c.longNames.length ? c.longNames : ['__none__'], { prefix: true });
    if (longHit.ok) {
        /* The long name is NOT a set id: readModelSet() only matches set keys,
           so asking it for `ThisAirflow/ThisAirflow` returned null and the
           answer fell through to a fuzzy match over raw model ids, which
           rejected the alias ("too different to correct safely"). The registry
           already owns this mapping -- use it before any set lookup. */
        const named = registry.resolveModelName ? registry.resolveModelName(longHit.chosen) : null;
        if (named && named !== longHit.chosen) return { ok: true, typed: raw, model: named,
                                          via: longHit.corrected ? 'long-name-typo' : 'long-name',
                                          corrected: !!longHit.corrected };
        const set2 = registry.readModelSet ? registry.readModelSet(longHit.chosen) : null;
        if (set2 && set2.default) return { ok: true, typed: raw, model: set2.default,
                                          via: longHit.corrected ? 'long-name-typo' : 'long-name',
                                          corrected: !!longHit.corrected };
    }
    /* Offer both full ids and provider-stripped ids: a caller can type
       `mimo-v26-flash-free` without knowing it lives under `opencode/`. */
    const short = {};
    for (const id of c.models) {
        const bare = id.includes('/') ? id.slice(id.indexOf('/') + 1) : id;
        if (!Object.prototype.hasOwnProperty.call(short, bare)) short[bare] = id;
    }
    const choices = c.models.concat(Object.keys(c.aliases), Object.keys(short));
    const hit = fuzzy.resolve(raw, choices, { prefix: true });
    if (!hit.ok) return { ok: false, typed: raw, error: hit.error, closest: hit.closest || null };
    let model = hit.chosen;
    if (Object.prototype.hasOwnProperty.call(short, model)) model = short[model];
    if (Object.prototype.hasOwnProperty.call(c.aliases, model)) model = c.aliases[model];
    return { ok: true, typed: raw, model, via: hit.corrected ? 'typo' : 'exact', corrected: !!hit.corrected };
}

async function run(prompt, typedModel, timeoutMs) {
    const p = String(prompt || '').trim();
    if (!p) return { ok: false, error: 'prompt required' };
    if (p.length > 4000) return { ok: false, error: 'prompt too long (max 4000)' };
    const r = resolve(typedModel || '');
    if (!r.ok) return { ok: false, error: r.error, closest: r.closest || null };
    const bin = terminal.resolveBin();
    if (!bin) return { ok: false, error: 'opencode binary not found' };
    if (!await terminal.modelKnown(bin, r.model, false) && !await terminal.modelKnown(bin, r.model, true)) {
        return { ok: false, error: 'model not served by opencode models', model: r.model };
    }
    const out = await terminal.runOpencode(bin, p, r.model, timeoutMs);
    return Object.assign({ resolved: r }, out);
}

module.exports = { catalog, resolve, run };
