'use strict';

/* Sara Modal cross-check scorer, ported 2026-11-26 from unified-e2e-gateway.cjs
   and e2e-merge.cjs. The old gateway owned model keys, three ports, and a
   scheduled task; only the scoring rule was worth keeping. Here it is a pure
   function over candidates produced by the portal's own guarded routes, so no
   API key, upstream model, or extra listener is needed for a merge. */

/* One language module for every script: detection, question terms and the
   answer-language bonus. The old local THAI regex and ASCII+Thai term list
   left Japanese/Korean/Russian/Arabic questions with zero terms, which made
   the relevance gate blind for them. */
const language = require('./sara_language.cjs');
const STRUCTURE = /```|^\s*[-*]\s|^\s*\d+\.\s/m;

/* Relevance gate (owner order 2026-11-26). Unlimited means every source is
   STILL searched -- scope is never narrowed -- but a candidate that shares no
   term with the question must not win on length and citation count alone.
   Measured failure this fixes: "Who are you?" answered by an EasyCars login
   page because web collected +2 length +2 structure +3 citations. Terms are
   ASCII words >=3 chars and Thai runs; stopwords are dropped. The gate only
   applies when a question was supplied and has at least one usable term, so
   callers that score bare candidates keep the old behaviour. */
function relevance(q, text) {
    const terms = language.questionTerms(q);
    if (!terms.length) return null;
    const hay = String(text || '').toLowerCase();
    let hit = 0;
    for (const t of terms) if (hay.includes(t)) hit++;
    return hit / terms.length;
}

function scoreCandidate(candidate, opts) {
    const options = opts || {};
    const text = typeof (candidate && candidate.text) === 'string' ? candidate.text : '';
    const source = String((candidate && candidate.source) || 'unknown');
    let score = 0;
    const length = text.length;

    if (length >= 500) score += 2;
    else if (length >= 120) score += 1;
    if (length < 30) score -= 2;

    /* Weighted by relevance: an unrelated candidate loses its structural bonus
       and takes a penalty, while a relevant one keeps every point. The source
       is never removed, so unlimited mode still cross-checks all of them. */
    const rel = relevance(options.question || options.q, text);
    if (rel !== null) {
        score += Math.round(rel * 4);
        if (rel === 0) score -= 3;
        /* Web carries an automatic +3 citation bonus, so it can still outscore a
           grounded local answer at rel=0. A web candidate must share at least
           half the question terms to use that bonus. The source is NOT removed:
           unlimited mode still fetches and lists it in candidates. */
        if (source === 'web' && rel < 0.5) score -= 8;
    }

    if (STRUCTURE.test(text)) score += 2;
    /* x2 on 2026-12-24: an answer written in the question's own script is the
       single strongest signal that the reply "understands" the asker. +1 let an
       English web dump outrank a Thai local answer on structure alone, which
       read as a language defect in the modal. */
    score += language.bonus(options.lang, text) * 2;

    const citations = Array.isArray(candidate && candidate.citations) ? candidate.citations : [];
    score += Math.min(citations.filter(c => c && c.url).length, 3);

    /* The gateway deliberately penalised nested JSON: a merge report is not an
       answer to show the user. Keep that rule, plus the older cross_check tag. */
    if (/cross_check|e2e_merge/.test(text)) score -= 3;
    if (text.trim().startsWith('{') && /"winner"\s*:/.test(text)) score -= 3;

    /* A priority candidate read the authoritative local source for this exact
       question (e.g. the 8091 pod modal). Owner order 2026-11-26: set this to
       the maximum so it always wins over general web search, which otherwise
       answers an Airflow question with unrelated sites in unlimited mode.
       Never promote a failed candidate - an empty priority source must lose. */
    if (candidate && candidate.priority === true && candidate.ok !== false && length) {
        score += Number.MAX_SAFE_INTEGER;
    }

    if (candidate && candidate.ok === false) score -= 4;
    if (candidate && candidate.error) score -= 1;

    return {
        source,
        score,
        length,
        ok: !!(candidate && candidate.ok !== false && length),
        ms: Number((candidate && candidate.ms) || 0),
        meta: String((candidate && candidate.meta) || ''),
        error: candidate && candidate.error ? String(candidate.error) : null
    };
}

function mergeCandidates(candidates, opts) {
    const list = Array.isArray(candidates) ? candidates.filter(Boolean) : [];
    if (!list.length) {
        return { ok: false, merged: 'failed', answer: '', winner: null, winnerScore: 0, candidates: [] };
    }

    const scored = list.map(c => Object.assign({}, c, scoreCandidate(c, opts)));
    /* Rank: score first, then written in the question's script, then length.
       The script tie-break only separates near-equal scores, so a grounded
       measured answer still wins its own domain. */
    const scriptMatch = (c) => (language.bonus((opts || {}).lang, c.text) ? 1 : 0);
    scored.sort((a, b) => b.score - a.score || scriptMatch(b) - scriptMatch(a) || b.length - a.length);

    const winner = scored[0];
    return {
        ok: winner.ok,
        merged: winner.ok ? 'success' : 'failed',
        answer: winner.ok ? String(winner.text) : 'No usable answer: every source failed.',
        winner: winner.source,
        winnerScore: winner.score,
        candidates: scored.map(c => ({
            source: c.source,
            score: c.score,
            length: c.length,
            ms: c.ms,
            ok: c.ok,
            meta: c.meta,
            error: c.error
        }))
    };
}

module.exports = { scoreCandidate, mergeCandidates };
