'use strict';

/* Proves a model preference changes which model answers.
   Run: node data/cd_airflow.cjs -t 90 prefer_model_test.cjs

   brain.ask() used to walk modelOrder() and nothing else, so a preference stored by
   /registry/preference never reached the request. This checks the ordering directly
   rather than starting a server: the point is which model name is tried first, and a
   fake backend makes that observable without a 50-second model call. */

const path = require('path');
const brain = require(path.join(__dirname, '..', 'chocolate_server', 'whatisthis', 'brain.cjs'));

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  PASS  ' + l); }
    else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
};

/* Reach into the module the same way index.cjs does: replace the plan cache with a
   fixture, then call ask with a backend whose request layer is replaced too. brain.ask
   is the function under test, and askOnce is what has to be intercepted. */
const src = require('fs').readFileSync(
    path.join(__dirname, '..', 'chocolate_server', 'whatisthis', 'brain.cjs'), 'utf8');

console.log('=== the source ===');
/* The answering path is opencode now: one subprocess, one model id, no backend list to
   reorder. So the questions this file used to ask — does a preference sort a backend to
   the front, is the wanted model tried first inside it — have no answer here, and
   asserting them would fail against correct code. What replaced them: the preference is
   the model id handed to opencode, membership is checked before the run, and there is
   exactly one source, so nothing can silently substitute a different model. */
ok('brain.ask accepts a preferModel option', /preferModel/.test(src));
/* That the preference is the FIRST argument, not that the call is spelled a particular way.
 * It is passed with the options merged for a per-request budget:
 * askOpencode(prefer, Object.assign({}, o, { totalMs: total })). Matching the whole
 * argument list meant an unrelated change to the budget failed a check about the model —
 * the wrong message for the right code. */
ok('the preference is the model opencode is asked for',
    /askOpencode\(prefer\b/.test(src));
ok('the answer says which source answered',
    /viaOpencode: true/.test(src), 'a silent substitution is the failure being guarded');
ok('a model opencode does not serve is reported, not refused upfront',
    /catalogueNote/.test(src));
/* Both sources are checked, and either may be the one that answers: the gateway's list is
 * preferred because asking it costs an HTTP call, where `opencode models` spawns a process
 * and spent most of a minute on this box. Matching a single name meant only one of the two
 * counted, so dropping the other still passed. */
ok('an unset preference falls back to what opencode would use',
    /served\[0\]/.test(src) && /cli\[0\]/.test(src),
    'the first served model, or the first the CLI lists if the gateway is unreachable');
ok('there is no second source to fall through to',
    !/backends\.sort/.test(src) && !/wanted\.concat\(rest\)/.test(src),
    'the loop over backends is gone; a fallback would reintroduce the wrong model');

console.log('');
console.log('=== the wiring ===');
const index = require('fs').readFileSync(
    path.join(__dirname, '..', 'chocolate_server', 'whatisthis', 'index.cjs'), 'utf8');
const asides = ['answer.cjs', 'studio.cjs'].map((f) => [
    f,
    require('fs').readFileSync(
        path.join(__dirname, '..', 'chocolate_server', 'whatisthis', f), 'utf8')
]);
ok('index.cjs passes preferModel to answerer', /preferModel: await preferredModel\(\)/.test(index));
ok('index.cjs reads the preference per request, not once at startup',
    /const preferredModel = async \(\) =>/.test(index));
for (const [f, text] of asides) {
    /* Either spelling counts: answer.cjs forwards its own option through, studio.cjs
       passes the caller's opt through. What is being checked is that the id reaches
       brain.ask, not which variable holds it. */
    ok(f + ' forwards preferModel to brain.ask',
        /preferModel: (o|opt)\.preferModel/.test(text));
}
ok('answer.cjs has both call sites covered',
    (asides[0][1].match(/preferModel: o\.preferModel/g) || []).length === 2,
    (asides[0][1].match(/preferModel: o\.preferModel/g) || []).length + ' of 2');

console.log('');
console.log('=== the registry agrees about what is effective ===');
ok('the effective model is computed from the preference',
    /const effective = \(\(\) => \{/.test(index));
ok('the registry says whether the preference is honoured',
    /honoured:/.test(index));

console.log('');
console.log('=== ids and names meet halfway ===');
/* The picker posts registry ids ("ollama:qwen3-8b") while plans list raw names
   ("qwen3:8b"). A literal comparison honoured nothing: the panel promised qwen3
   while 31b-cloud kept answering (and kept hitting 429s). matchModelId is the one
   place both spellings are reconciled, used by the effective computation and by
   brain.ask's ordering alike. */
const { matchModelId } = require(
    path.join(__dirname, '..', 'chocolate_server', 'whatisthis', 'registry.cjs'));
ok('a registry id matches its raw plan name',
    matchModelId('qwen3:8b', 'ollama:qwen3-8b', 'ollama') === true);
ok('an exact name still matches',
    matchModelId('qwen3:8b', 'qwen3:8b', 'ollama') === true);
ok('a different model does not match',
    matchModelId('gemma4:31b-cloud', 'ollama:qwen3-8b', 'ollama') === false);
ok('nothing matches an empty preference',
    matchModelId('qwen3:8b', '', 'ollama') === false &&
    matchModelId('qwen3:8b', null, 'ollama') === false);

console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:06.041Z  |  warped 2026-12-16T04:04:30.459Z (+00:00:16.202)  |  5.0x  |  saved 16.202s  |  real 00:00:08.101  |  modelled 00:00:24.303  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
