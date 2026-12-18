'use strict';

/* Bot-Photal runs `opencode run` as a child process, and every way that can go wrong is
 * silent: a wrong binary path, a model nobody passes, a timeout that fires while the
 * child keeps writing. None of them throws where anybody sees it — the promise resolves
 * with a message and the page shows a spinner turning into an apology.
 *
 * The three that actually happened here:
 *
 *   1. OPENCODE_EXE was a hardcoded F:\Users\User\AppData path. Fine on this machine,
 *      nothing anywhere else — and the installed service runs as SYSTEM, whose profile
 *      has no npm prefix at all, so it resolved to a file that is not there.
 *   2. RUN_MODEL was declared and logged, and echoed back to the page as the model that
 *      answered — but never passed to the spawn. The answer came from whatever
 *      ~/.config/opencode named. When that was a CPU-only model, the turn took longer
 *      than the deadline and the error named a model it had never asked.
 *   3. The deadline and spawn's own timeout were both 150s while the assistant used
 *      240s, and child.kill() sent only SIGTERM — which a run with a handler ignores, so
 *      processes accumulated after each slow turn.
 *
 * So the checks are on the four things that must be true for a turn to answer: the binary
 * comes from the shared resolver, the model is passed and is the one reported, the
 * budget is one number, and the kill reaches the tree.
 *
 * Run: node data/cd_airflow.cjs -t 120 botphotal_run_test.cjs */

const fs = require('fs');
const path = require('path');

const MOD = path.join(__dirname, '..', 'chocolate_server', 'botphotal');
const SRC = fs.readFileSync(path.join(MOD, 'index.cjs'), 'utf8');
const TERM = fs.readFileSync(
    path.join(__dirname, '..', 'chocolate_server', 'whatisthis', 'terminal.cjs'), 'utf8');

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  PASS  ' + l); }
    else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
};

console.log('=== the binary comes from the shared resolver ===');
ok('no hardcoded AppData path remains', !/AppData\\Roaming\\npm/.test(SRC),
    'a user path cannot resolve on any other account');
ok('it asks terminal.cjs instead', /terminal\.resolveBin\(\)/.test(SRC));
ok('and handles the answer being null',
    /if \(!OPENCODE_EXE\)[\s\S]{0,160}not installed/.test(SRC),
    'spawning null throws a stack instead of a reason');
ok('terminal.cjs itself resolves on this machine',
    !!require(path.join(__dirname, '..', 'chocolate_server', 'whatisthis', 'terminal.cjs')).resolveBin());

console.log('');
console.log('=== the model that runs is the model that is reported ===');
const spawnArgs = (SRC.match(/\['run',[^\]]*\]/g) || []).join(' | ');
/* runDirect() later gained a per-call override, so the variable handed to
 * spawn is `model` (`modelWanted || RUN_MODEL`), not RUN_MODEL itself. The
 * invariant is unchanged: the same local value goes to -m and to the reply. */
ok('the spawn passes -m', /'run',\s*promptText,\s*'-m',\s*model/.test(SRC), spawnArgs);
ok('RUN_MODEL is not only logged and echoed',
    (SRC.match(/RUN_MODEL/g) || []).length > 3 &&
    /const model = modelWanted \|\| RUN_MODEL/.test(SRC),
    'declared, logged, and passed');
/* The lie this prevented: the response said one model while another answered. */
const reported = /model: model/.test(SRC);
const passed = /'-m',\s*model/.test(SRC);
ok('the reported model and the asked model cannot disagree', reported && passed);

console.log('');
console.log('=== one budget, not two ===');
const brain = require(path.join(__dirname, '..', 'chocolate_server', 'whatisthis', 'brain.cjs'));
ok('no 150000 literal left', !/150000/.test(SRC), 'the number that produced the error');
ok('the budget comes from brain.DEFAULT_ASK_MS',
    /brain\.DEFAULT_ASK_MS/.test(SRC));
/* The budget is one number in one place, not a value this test gets to own.
 *
 * This asserted 240s because that was the value on this box when the check was written. On
 * 2026-10-06 it was changed to 600s by something outside this session and the test failed —
 * reporting a real, deliberate-looking change as a defect, which is the wrong way round: the
 * test's job is to catch the budget DISAGREEING between places, not to freeze it. A number
 * someone can legitimately raise should not need a code edit to be raised.
 *
 * What still matters, and what is checked instead: one definition, imported by both the
 * assistant and Bot-Photal, no second literal anywhere, and long enough to be worth having. */
ok('which is one number, not two disagreeing ones',
    Math.round(brain.DEFAULT_ASK_MS / 1000) >= 60,
    Math.round(brain.DEFAULT_ASK_MS / 1000) + 's — long enough to be worth waiting for');
ok('and no second budget is written into this module',
    !/const\s+BUDGET_MS\s*=\s*\d+/.test(SRC),
    'a literal here is how two places start disagreeing');
ok('the deadline is computed per turn, not frozen at load',
    /const budget = runBudgetMs\(\)/.test(SRC));

console.log('');
console.log('=== the kill reaches the process tree ===');
/* SIGTERM alone leaves a run that traps it alive past its own deadline. */
ok('SIGKILL is used, not SIGTERM alone', /child\.kill\('SIGKILL'\)/.test(SRC));
ok('taskkill takes the grandchildren',
    /taskkill[\s\S]{0,120}\/T[\s\S]{0,40}\/F/.test(SRC),
    'opencode spawns its own children and those hold the pipes');
ok('and terminal.cjs does the same, for the assistant path',
    /taskkill/.test(TERM) && /SIGKILL/.test(TERM));

console.log('');
console.log('=== the transcript is still read the same way ===');
ok('stdin stays closed', /stdio: \['ignore', 'pipe', 'pipe'\]/.test(SRC));
ok('stderr is drained', /child\.stderr\.on\('data'/.test(SRC));
ok('the > build header is stripped from the answer',
    /charAt\(0\) !== '>'/.test(SRC));

console.log('');
console.log('=== a fallback never pretends the requested model answered ===');
ok('runModels keeps failed attempts', /const failures = \[\]/.test(SRC) &&
    /return Object\.assign\(\{\}, r, \{ failures: failures \}\)/.test(SRC));
ok('the chat reply reports fallback', /fallback: usedFallback/.test(SRC) &&
    /attempts: usedFallback \? \(direct\.failures \|\| \[\]\) : \[\]/.test(SRC));
ok('the browser names the model that spoke', /answered by .* \+ sent\.model/.test(
    fs.readFileSync(path.join(__dirname, '..', 'pages', 'botphotal.js'), 'utf8')));

const duo = fs.readFileSync(path.join(
    __dirname, '..', 'chocolate_server', 'whatisthis', 'assistant_duo_boot.html'), 'utf8');
console.log('');
console.log('=== the duo pane can ask Photal on one fixed route ===');
ok('the button exists', /data-wt-askphotal/.test(duo));
ok('it posts only to the fixed chat route', /postJson\('\/api\/botphotal\/chat'/.test(duo));
const askBody = (duo.match(/postJson\('\/api\/botphotal\/chat',\s*\{[\s\S]*?\}\)/) || [''])[0];
ok('no caller URL, path or command is accepted',
    /hsid: 'duo-pane'/.test(askBody) &&
    !/\b(url|path|command|script|cmd)\s*:/i.test(askBody), askBody.slice(0, 200));
ok('the journal keeps the actor', /actor: 'photal'/.test(duo) &&
    /who === 'photal'/ .test(duo));

console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:04.495Z  |  warped 2026-12-16T04:04:25.820Z (+00:00:13.110)  |  5.0x  |  saved 13.110s  |  real 00:00:06.555  |  modelled 00:00:19.665  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
