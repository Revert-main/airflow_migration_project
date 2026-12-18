'use strict';

/* Sara language system: every script is detectable, searchable and rankable.
 * The old scorer only had ASCII + Thai terms, so a question in kana, hangul,
 * cyrillic, arabic, hebrew, greek or devanagari produced zero terms and the
 * relevance gate went blind. This test locks each of those paths down.
 * Run through cd_airflow like every other test in this project. */

const assert = require('assert');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const language = require(path.join(ROOT, 'chocolate_server', 'sara_language.cjs'));
const merge = require(path.join(ROOT, 'chocolate_server', 'sara_merge.cjs'));
const knowledge = require(path.join(ROOT, 'chocolate_server', 'sara_knowledge.cjs'));

let pass = 0;
function ok(label, cond) {
    assert.ok(cond, label);
    pass++;
    console.log('  ok    ' + label);
}

console.log('Sara language system');

const CASES = [
    ['Thai',     '\u0E01\u0E40\u0E1E\u0E35\u0E22\u0E19\u0E41\u0E1A\u0E48\u0E07\u0E41\u0E2A\u0E14', 'thai', 'th'],
    ['Japanese', '\u3053\u3093\u306B\u3061\u306F\u4E16\u754C', 'kana', 'ja'],
    ['Chinese',  '\u4F60\u597D\u4E16\u754C', 'cjk', 'zh'],
    ['Korean',   '\uC548\uB155\uD558\uC138\uC694 \uC138\uACC4', 'hangul', 'ko'],
    ['Russian',  '\u041F\u0440\u0438\u0432\u0435\u0442 \u043C\u0438\u0440', 'cyrillic', 'ru'],
    ['Arabic',   '\u0645\u0631\u062D\u0628\u0627 \u0628\u0627\u0644\u0639\u0627\u0644\u0645', 'arabic', 'ar'],
    ['Hebrew',   '\u05E9\u05DC\u05D5\u05DD \u05E2\u05D5\u05DC\u05DD', 'hebrew', 'he'],
    ['Greek',    '\u03B3\u03B5\u03B9\u03B1\u03C3\u03BF\u03C5 \u03BA\u03CC\u03C3\u03BC\u03B5', 'greek', 'el'],
    ['Hindi',    '\u0928\u092E\u0938\u094D\u0924\u0947 \u0926\u0941\u0928\u093F\u092F\u093E', 'devanagari', 'hi'],
    ['English',  'hello world from the portal', 'latin', 'en']
];

for (const [label, text, script, lang] of CASES) {
    const d = language.detect(text);
    ok(label + ': script detected', d.scripts.includes(script));
    ok(label + ': language code is ' + lang, d.lang === lang);
    ok(label + ': question terms are not empty', language.questionTerms(text).length > 0);
}

/* A Latin identifier inside a non-Latin question must not steal priority. */
ok('Thai wins over a quoted English path',
    language.detect('/api/duo/screen \u0E04\u0E33\u0E2A\u0E31\u0E48\u0E07').lang === 'th');
ok('Russian wins over a quoted English path',
    language.detect('/api/duo/screen \u041F\u0440\u0438\u0432\u0435\u0442').lang === 'ru');

/* Detection stays backward compatible with the knowledge layer's shape. */
const rep = knowledge.languageReport('\u0E2A\u0E27\u0E31\u0E2A\u0E14\u0E35 function select * from users');
ok('languageReport keeps scripts array', Array.isArray(rep.scripts) && rep.scripts.includes('thai'));
ok('languageReport keeps code array', Array.isArray(rep.code) && rep.code.includes('javascript') && rep.code.includes('sql'));
ok('languageReport adds a language code', rep.lang === 'th');

/* Bonus is per script, not a Thai-only special case. */
ok('Japanese bonus only for Japanese text',
    language.bonus('ja', '\u3053\u3093\u306B\u3061\u306F') === 1 && language.bonus('ja', 'plain ascii text') === 0);
ok('Arabic bonus only for Arabic text',
    language.bonus('ar', '\u0645\u0631\u062D\u0628\u0627') === 1 && language.bonus('ar', 'plain ascii text') === 0);

/* The relevance gate must actually see a non-Latin question. A long unrelated
   English web hit used to win because the Japanese question had zero terms. */
const jaQ = '\u3053\u3093\u306B\u3061\u306F\u4E16\u754C \u65E5\u672C\u8A9E\u306E\u65E5\u8A18';
const jaHit = {
    source: 'knowledge', ok: true,
    text: '\u65E5\u672C\u8A9E\u306E\u65E5\u8A18\u306B\u3064\u3044\u3066 ' + '\u4E16\u754C\u306E\u65E5\u672C\u8A9E\u8A18\u8A9E\u3068\u65E5\u8A18\u306E\u8AAC\u660E ' + '\u3053\u3093\u306B\u3061\u306F\u4E16\u754C\u306E\u65E5\u672C\u8A9E\u6587\u66F8'.repeat(3)
};
const longWeb = {
    source: 'web', ok: true,
    text: 'unrelated login portal sign in help page with a very long snippet '.repeat(20),
    citations: [{ url: 'http://example.test' }, { url: 'http://example2.test' }]
};
const jaMerged = merge.mergeCandidates([longWeb, jaHit], { lang: 'ja', question: jaQ });
ok('Japanese question is matched to the Japanese source', jaMerged.winner === 'knowledge');

const ruQ = '\u041F\u0440\u0438\u0432\u0435\u0442 \u043C\u0438\u0440 \u0441\u0438\u0441\u0442\u0435\u043C\u0430';
const ruHit = {
    source: 'assistant', ok: true,
    text: '\u041F\u0440\u0438\u0432\u0435\u0442 \u043C\u0438\u0440! \u042D\u0442\u043E \u0441\u0438\u0441\u0442\u0435\u043C\u0430 \u0438\u0437 \u0440\u0435\u0430\u043B\u044C\u043D\u044B\u0445 \u043B\u043E\u0433\u043E\u0432 \u0438 \u0444\u0430\u0439\u043B\u043E\u0432. ' + '\u0421\u0438\u0441\u0442\u0435\u043C\u0430 \u0440\u0430\u0431\u043E\u0442\u0430\u0435\u0442 \u0438 \u043F\u0440\u043E\u0432\u0435\u0440\u0435\u043D\u0430.'.repeat(3)
};
const ruMerged = merge.mergeCandidates([longWeb, ruHit], { lang: 'ru', question: ruQ });
ok('Russian question is matched to the Russian source', ruMerged.winner === 'assistant');

/* Legacy Thai behaviour must still pass after the refactor. */
const thMerged = merge.mergeCandidates([
    { source: 'web', ok: true, text: 'english snippet '.repeat(40), citations: [{ url: 'http://x.test' }] },
    { source: 'assistant', ok: true, text: '\u0E04\u0E33\u0E2A\u0E31\u0E48\u0E07\u0E41\u0E2A\u0E14 \u0E02\u0E2D\u0E07\u0E01\u0E32\u0E23 \u0E17\u0E35\u0E48\u0E40\u0E01\u0E47\u0E14\u0E02\u0E36\u0E49\u0E19 ' + '\u0E04\u0E33\u0E2A\u0E31\u0E48\u0E07\u0E41\u0E2A\u0E14\u0E15\u0E23\u0E32\u0E04'.repeat(3) }
], { lang: 'th', question: '\u0E04\u0E33\u0E2A\u0E31\u0E48\u0E07\u0E41\u0E2A\u0E14\u0E04\u0E37\u0E2F\u0E41\u0E2A\u0E14\u0E17\u0E35\u0E48\u0E1E\u0E23\u0E47\u0E2D\u0E07' });
ok('Thai question still matches a Thai source', thMerged.winner === 'assistant');

console.log('PASS ' + pass + ' language checks');

// time: real 2026-12-16T04:04:06.110Z  |  warped 2026-12-16T04:04:30.666Z (+00:00:16.340)  |  5.0x  |  saved 16.340s  |  real 00:00:08.170  |  modelled 00:00:24.510  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
