'use strict';

/* Sara fuzzy reading -- let a value be found even when its name is misspelled.
   A typo is data, not an error: the caller types `airflwo`, `thisgood v4`,
   `whastisthis`, and Sara still reads the intended value and says what it
   corrected. Three deliberate limits keep this safe and bounded:

     - Latin script only for edit distance. Thai/CJK have no notion of a
       one-keypress typo here, so they stay on exact/substring matching.
     - Levenshtein is capped: a bound stops a long query from burning CPU, and
       only a small distance is accepted, so two unrelated names never merge.
     - Correction is reported, never silent. Every answer names the token typed
       and the candidate chosen, so a wrong guess is visible and correctable.

   No caller path, URL, command or secret value crosses this module. */

const MAX_QUERY = 200;
const MAX_TOKENS = 24;

function normalize(s) {
    return String(s == null ? '' : s).toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9_]+/g, ' ')
        .trim();
}

function latin(s) { return /^[a-z0-9_]+$/.test(s); }

/* Bounded Levenshtein: returns limit+1 as soon as the answer cannot beat the
   tolerance, so the cost is O(len * limit), not O(len^2). */
function distance(a, b, limit) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    if (Math.abs(a.length - b.length) > limit) return limit + 1;
    let prev = new Array(b.length + 1);
    let cur = new Array(b.length + 1);
    for (let j = 0; j <= b.length; j++) prev[j] = j;
    for (let i = 1; i <= a.length; i++) {
        cur[0] = i;
        let rowMin = cur[0];
        for (let j = 1; j <= b.length; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
            if (cur[j] < rowMin) rowMin = cur[j];
        }
        if (rowMin > limit) return limit + 1;
        const swap = prev; prev = cur; cur = swap;
    }
    return prev[b.length];
}

/* How much typo to allow: short tokens get 1, longer ones 2, never 3+. */
function tolerance(token) {
    if (token.length <= 3) return 0;
    if (token.length <= 6) return 1;
    return 2;
}

function tokensOf(q) {
    return normalize(String(q || '').slice(0, MAX_QUERY)).split(/\s+/)
        .filter(t => t.length >= 2).slice(0, MAX_TOKENS);
}

/* Does a document contain a token, allowing one spelling slip? The document's
   own tokens are supplied by the caller (already tokenised from the cached
   line), so no retokenising happens per query. */
function tokenIn(typed, docTokens) {
    if (!typed || !docTokens) return false;
    for (const word of docTokens) {
        if (word === typed) return true;
        if (word.startsWith(typed) || typed.startsWith(word)) return true;
        if (!latin(typed) || !latin(word)) continue;
        if (distance(typed, word, tolerance(typed)) <= tolerance(typed)) return true;
    }
    return false;
}

/* Resolve one typed name against a fixed list of choices. Returns the closest
   candidate with the edit distance and an explicit corrected flag. Used for
   value source names, online keys, model ids and settings keys -- the caller
   never supplies its own candidate list from the network. */
function resolve(typed, choices, opts) {
    const options = opts || {};
    const want = normalize(typed).replace(/\s+/g, options.join ? '' : '');
    const list = Array.isArray(choices) ? choices : Object.keys(choices || {});
    let best = null;
    for (const raw of list) {
        const key = String(raw);
        const norm = normalize(key).replace(/\s+/g, options.join ? '' : '');
        if (!norm) continue;
        let d = 0;
        if (norm !== want) {
            if (options.prefix && (norm.startsWith(want) || want.startsWith(norm))) d = 1;
            else {
                /* A caller may declare a minimum tolerance for a small fixed
                   vocabulary (design keys, aliases). Capped at 2; every
                   correction is still reported, never applied silently. */
                const lim = Math.max(tolerance(want), tolerance(norm), Math.min(2, +(options.minDistance || 0)));
                d = latin(want) && latin(norm) ? distance(want, norm, lim) : lim + 1;
                if (d > lim) d = lim + 1;
            }
        }
        if (d === 0) return { ok: true, typed: String(typed), chosen: key, distance: 0, corrected: false };
        if (!best || d < best.distance || (d === best.distance && key.localeCompare(String(best.chosen)) < 0)) {
            best = { ok: true, typed: String(typed), chosen: key, distance: d, corrected: true };
        }
    }
    if (!best) return { ok: false, typed: String(typed), error: 'no candidates' };
    const lim = Math.max(tolerance(want), tolerance(normalize(best.chosen)), Math.min(2, +(options.minDistance || 0)));
    if (!options.always && best.distance > lim) {
        return { ok: false, typed: String(typed), closest: best.chosen, distance: best.distance,
                 error: 'too different to correct safely' };
    }
    return best;
}

module.exports = { normalize, latin, distance, tolerance, tokensOf, tokenIn, resolve };
