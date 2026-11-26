'use strict';

/* Sara Modal cross-check scorer, ported 2026-11-26 from unified-e2e-gateway.cjs
   and e2e-merge.cjs. The old gateway owned model keys, three ports, and a
   scheduled task; only the scoring rule was worth keeping. Here it is a pure
   function over candidates produced by the portal's own guarded routes, so no
   API key, upstream model, or extra listener is needed for a merge. */

const THAI = /[\u0E00-\u0E7F]/;
const STRUCTURE = /```|^\s*[-*]\s|^\s*\d+\.\s/m;

function scoreCandidate(candidate, opts) {
    const options = opts || {};
    const text = typeof (candidate && candidate.text) === 'string' ? candidate.text : '';
    const source = String((candidate && candidate.source) || 'unknown');
    let score = 0;
    const length = text.length;

    if (length >= 500) score += 2;
    else if (length >= 120) score += 1;
    if (length < 30) score -= 2;

    if (STRUCTURE.test(text)) score += 2;
    if (options.lang === 'th' && THAI.test(text)) score += 1;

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
    scored.sort((a, b) => b.score - a.score || b.length - a.length);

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
