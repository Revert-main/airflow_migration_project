'use strict';

/* Shared language detection for Sara's answer engine.
 *
 * One module so the relevance scorer, the knowledge index and the ask route
 * agree on what language a question is in. The old scorer knew only ASCII and
 * Thai: a Japanese, Korean, Russian, Arabic, Hebrew, Greek or Devanagari
 * question produced ZERO terms, the relevance gate returned null, and every
 * source was ranked by length and citations alone. That is a blind answer, not
 * an unlimited one. Every script below has both a detection regex and a term
 * pattern, so a non-Latin question can actually match the indexed sources.
 *
 * No secret, no path, no network call -- pure functions only. */

const SCRIPTS = Object.freeze({
    thai: /[\u0E00-\u0E7F]/,
    latin: /[A-Za-z]/,
    cjk: /[\u4E00-\u9FFF]/,
    kana: /[\u3040-\u30FF]/,
    hangul: /[\uAC00-\uD7AF]/,
    cyrillic: /[\u0400-\u04FF]/,
    arabic: /[\u0600-\u06FF]/,
    hebrew: /[\u0590-\u05FF]/,
    greek: /[\u0370-\u03FF]/,
    devanagari: /[\u0900-\u097F]/
});

/* ISO-ish short codes used by /api/sara/ask and the merge scorer. Latin is
   LAST in the priority list: a Thai question quoting an English identifier is
   still a Thai question, and a Russian one with an English path is Russian. */
const LANG_OF = Object.freeze({
    thai: 'th', latin: 'en', cjk: 'zh', kana: 'ja', hangul: 'ko',
    cyrillic: 'ru', arabic: 'ar', hebrew: 'he', greek: 'el', devanagari: 'hi'
});
const PRIORITY = Object.freeze([
    'thai', 'kana', 'hangul', 'cjk', 'cyrillic', 'arabic',
    'hebrew', 'devanagari', 'greek', 'latin'
]);

const STOPWORDS = new Set(['the', 'and', 'for', 'with', 'are', 'was', 'were', 'this',
    'that', 'what', 'who', 'how', 'why', 'does', 'do', 'is', 'in', 'on', 'of', 'to',
    'a', 'an', 'my', 'your', 'me', 'you', 'it', 'from', 'can', 'may']);

/* Word-like runs per script. Han and kana are written without spaces, so a
   run of 2+ is the smallest useful term; the alphabetic scripts need 3+ to
   avoid matching a single letter. */
const TERM_PATTERNS = Object.freeze([
    /[a-z][a-z0-9_-]{2,}/g,
    /[\u0E00-\u0E7F]{2,}/g,
    /[\u3040-\u30FF\u4E00-\u9FFF]{2,}/g,
    /[\uAC00-\uD7AF]{2,}/g,
    /[\u0400-\u04FF]{3,}/g,
    /[\u0600-\u06FF]{3,}/g,
    /[\u0590-\u05FF]{3,}/g,
    /[\u0370-\u03FF]{3,}/g,
    /[\u0900-\u097F]{3,}/g
]);

function detect(text) {
    const s = String(text == null ? '' : text);
    const scripts = [];
    for (const name of Object.keys(SCRIPTS)) {
        if (SCRIPTS[name].test(s)) scripts.push(name);
    }
    const code = [];
    if (/\b(?:const|let|function|import\s+\w+\s+from|export\s+default)\b/.test(s) || /=>/.test(s)) code.push('javascript');
    if (/\b(?:def\s+\w+|import\s+\w|async\s+def|from\s+\w+\s+import)\b/.test(s)) code.push('python');
    if (/\b(?:SELECT|INSERT|UPDATE|CREATE TABLE|WITH)\b/i.test(s)) code.push('sql');
    if (/<\/?(?:html|div|script|body|table)\b/i.test(s)) code.push('html');
    if (/\b(?:function\s+\w+\s*\(|@media|display\s*:)\b/.test(s)) code.push('css');
    if (/^\s*<svg\b/i.test(s)) code.push('svg');

    let primary = null;
    for (const name of PRIORITY) {
        if (scripts.indexOf(name) >= 0) { primary = name; break; }
    }
    return { scripts, code, primary, lang: primary ? LANG_OF[primary] : 'en' };
}

function questionTerms(q) {
    const out = new Set();
    const all = new Set();
    const s = String(q == null ? '' : q).toLowerCase();
    for (const re of TERM_PATTERNS) {
        for (const m of s.matchAll(re)) {
            all.add(m[0]);
            if (!STOPWORDS.has(m[0])) out.add(m[0]);
        }
    }
    /* Always keep the raw tokens too. "Who are you and what is your name" is
       almost all stopwords; dropping them made the relevance gate blind on the
       exact identity question it was built to catch. Content terms stay first
       so they still rank ahead of the function words. */
    return [...out, ...[...all].filter(t => !out.has(t))];
}

/* One point when the candidate is actually written in the question's script.
   Only that script counts: an English identifier inside a Thai question does
   not make an English answer a Thai answer. */
function bonus(lang, text) {
    const script = Object.keys(LANG_OF).find(k => LANG_OF[k] === lang);
    if (!script) return 0;
    return SCRIPTS[script].test(String(text == null ? '' : text)) ? 1 : 0;
}

module.exports = { detect, questionTerms, bonus, SCRIPTS, LANG_OF, PRIORITY, STOPWORDS };
