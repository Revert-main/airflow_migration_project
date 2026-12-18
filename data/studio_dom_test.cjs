'use strict';

/* Every id and class the studio client names, against the page that has to supply them.
   Run: node data/cd_airflow.cjs -t 90 studio_dom_test.cjs */

const fs = require('fs');
const path = require('path');

const MOD = path.join(__dirname, '..', 'chocolate_server', 'whatisthis');
const js = fs.readFileSync(path.join(MOD, 'studio.js'), 'utf8');
const page = fs.readFileSync(path.join(MOD, 'pages', 'wt-assistant.html'), 'utf8');
const css = page.slice(page.indexOf('<style>'), page.indexOf('</style>'));

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  PASS  ' + l); }
    else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
};

const uniq = (a) => [...new Set(a)];

console.log('=== the elements the client looks up ===');
/* Every id the client dereferences has to exist, except the one it only uses as a
   "is this the right page" probe: boot() checks $('studio') and then falls back to the
   data-panel attribute, so on a page that has the panel but no such id the lookup is
   expected to miss. Asserting it must exist would fail on correct markup, and the fix
   would be to add a pointless id rather than to correct the check. */
const PROBE_ONLY = ['studio'];
const ids = uniq([...js.matchAll(/\$\('([a-zA-Z0-9_-]+)'\)/g)].map(m => m[1]));
for (const id of ids) {
    if (PROBE_ONLY.indexOf(id) !== -1) continue;
    ok('the page has id="' + id + '"', page.includes('id="' + id + '"'));
}
ok('the boot probe is satisfied by the panel the page actually has',
    /data-panel="studio"/.test(page) && /querySelector\('\[data-panel="studio"\]'\)/.test(js));

console.log('');
console.log('=== the classes the client emits ===');
/* Every class the client puts in a class attribute must either be styled or be a plain
   wrapper. A missing rule is not a crash — it renders unstyled, which is how a code
   proposal ends up as an undifferentiated block of text. The ones that matter are listed
   by name; the rest are reported so an unstyled new class is visible. */
const emitted = uniq([...js.matchAll(/class="([a-zA-Z0-9_ -]+)"/g)]
    .flatMap(m => m[1].split(/\s+/).filter(Boolean)));
const STYLED = ['err', 'sub', 'n-box', 'e', 'elabel', 'legend', 'st-sum', 'st-file',
    'st-path', 'st-why', 'ok', 'warn', 'n-start', 'n-end', 'n-decision', 'n-data', 'note'];
for (const c of emitted) {
    if (STYLED.indexOf(c) !== -1) {
        ok('the page styles .' + c, css.indexOf('.' + c) !== -1);
    }
}

console.log('');
console.log('=== nothing the client emits is unknown to the page ===');
const unknown = emitted.filter(c => STYLED.indexOf(c) === -1);
ok('every emitted class is accounted for', unknown.length === 0, unknown.join(' '));

console.log('');
console.log('=== the graph the client draws has rules ===');
for (const sel of ['#st-graph svg', '#st-graph .n-box', '#st-graph .e', '#st-graph text',
    '#st-graph .legend', '#st-graph .elabel']) {
    ok(sel + ' is styled', css.indexOf(sel) !== -1);
}

console.log('');
console.log('=== a code proposal is readable, not a wall of JSON ===');
ok('the code stage renders per file', /st-file/.test(js) && /d\.files/.test(js));
ok('it says nothing was written to disk', /ยังไม่ถูกเขียนลงดิสก์/.test(js));
ok('it shows the verification state per file', /f\.verified === false/.test(js));
ok('the code is shown in its own block', /esc\(String\(f\.content/.test(js));
ok('and the page gives that block a max height so one file does not bury the rest',
    /max-height/.test(css));
ok('the CSS defines the classes the client emits for it',
    ['.st-file', '.st-path', '.st-why', '.st-sum'].every(s => css.indexOf(s) !== -1));

console.log('');
console.log('=== a failure says which kind of failure it is ===');
ok('the chain refusal is rendered with its stage', /j\.needs/.test(js));
ok('and with the order', /j\.order/.test(js));
ok('a cut-off reply says so', /j\.partial/.test(js));
ok('the raw text is shown for a failure', /j\.raw/.test(js));
ok('validation problems are listed', /j\.validation/.test(js));
ok('none of it is flattened into one line', js.indexOf("'ทำไม่ได้: ' + ((j && j.error)") === -1);

console.log('');
console.log('=== a run in progress is not silent ===');
ok('there is a countdown', /setInterval/.test(js) && /Math\.round\(\(Date\.now\(\) - started\)/.test(js));
ok('it reports the elapsed seconds', /ผ่านไป/.test(js));
ok('it names the stage it is on', /กำลังทำ/.test(js));
/* The interval is cleared on all three exits. Matching "clearInterval then 200
   characters then renderFailure" failed because the two statements are further apart
   than the window, and a window that has to be widened every time the code is
   reformatted is a check that gets deleted. Each exit is asserted on its own. */
/* Two exits: the request resolved (whether it succeeded or failed) and the request
   threw. Both clear the timer, and both must — a countdown left running after the answer
   is on screen overwrites it a second later. */
const clearCalls = (js.match(/clearInterval\(tick\)/g) || []).length;
ok('the interval is cleared on both exits', clearCalls === 2, clearCalls + ' call sites');
ok('the success-or-failure branch clears it before either renders',
    /clearInterval\(tick\);\s*\n\s*if \(j && j\.ok\)/.test(js));
ok('the catch clears it before showing the error',
    /clearInterval\(tick\);\s*\n\s*out\.innerHTML = '<pre class="err">เรียกไม่สำเร็จ/.test(js));
ok('and neither branch can return before the clear',
    js.indexOf('clearInterval(tick);') < js.indexOf('return loadRun();'));

console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:06.152Z  |  warped 2026-12-16T04:04:30.793Z (+00:00:16.425)  |  5.0x  |  saved 16.425s  |  real 00:00:08.212  |  modelled 00:00:24.637  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
