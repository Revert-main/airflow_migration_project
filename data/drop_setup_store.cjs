'use strict';

/* setup.cjs is dead code and is removed here rather than left to rot.
 *
 * It held a second schema, a second set of defaults and a second validator for the same
 * settings that root.cjs now owns. Two stores for one setting is exactly the problem
 * root was written to end, so keeping the old one would undo the fix the moment anyone
 * used it. The file is deleted, not emptied, so nothing can quietly start depending on
 * it again — a require of a missing module fails at once and says so.
 *
 * Its self-test did not die with it: setup_store_test.cjs runs the same cases against
 * root, and root.cjs has its own. What is checked here is that removing it did not
 * orphan anything.
 *
 * Run: node data/cd_airflow.cjs -t 90 drop_setup_store.cjs [--dry] */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const MOD = path.join(ROOT, 'chocolate_server', 'whatisthis');
const TARGET = path.join(MOD, 'setup.cjs');
const DRY = process.argv.includes('--dry');

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  PASS  ' + l); }
    else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
};

/* Everything that could still be loading it. The running program must not be in this
   list; the payload lists and the tests are allowed to be, because a payload that ships
   a file nobody loads wastes a megabyte of the ISO, which is worth fixing but is not a
   crash. */
const RUNTIME = ['standalone.cjs', 'index.cjs', 'answer.cjs', 'brain.cjs', 'studio.cjs',
    'knowledge.cjs', 'sources.cjs', 'memory.cjs', 'registry.cjs', 'websearch.cjs',
    'root.cjs'];

console.log('=== nothing in the running program requires it ===');
for (const f of RUNTIME) {
    const p = path.join(MOD, f);
    if (!fs.existsSync(p)) continue;
    const text = fs.readFileSync(p, 'utf8');
    ok(f + ' does not require setup.cjs',
        !/require\(['"]\.\/setup\.cjs['"]\)/.test(text));
}

console.log('');
console.log('=== nothing reads its schema or its defaults ===');
for (const f of RUNTIME) {
    const p = path.join(MOD, f);
    if (!fs.existsSync(p)) continue;
    const text = fs.readFileSync(p, 'utf8');
    /* A DEFAULTS import or a describe() call would mean the old store is still the one
       being consulted, which is the thing this deletion exists to prevent. */
    ok(f + ' does not use the old store', !/DEFAULTS|setupStore|describe\(\)/.test(text));
}

console.log('');
console.log('=== the replacement is in place ===');
ok('root.cjs exists', fs.existsSync(path.join(MOD, 'root.cjs')));
ok('root owns the settings file name',
    /whatisthis\.settings\.json/.test(fs.readFileSync(path.join(MOD, 'root.cjs'), 'utf8')));
ok('index.cjs uses root', /require\(['"]\.\/root\.cjs['"]\)/.test(
    fs.readFileSync(path.join(MOD, 'index.cjs'), 'utf8')));
ok('standalone.cjs uses root', /require\(['"]\.\/root\.cjs['"]\)/.test(
    fs.readFileSync(path.join(MOD, 'standalone.cjs'), 'utf8')));
ok('the coverage moved with it',
    fs.existsSync(path.join(__dirname, 'setup_store_test.cjs')) &&
    /Root/.test(fs.readFileSync(path.join(__dirname, 'setup_store_test.cjs'), 'utf8')));

console.log('');
console.log('=== the ISO payload no longer ships it ===');
{
    const build = fs.readFileSync(path.join(__dirname, 'build_iso.ps1'), 'utf8');
    const quoted = (build.match(/'[^'\r\n]+'/g) || []).map(s => s.slice(1, -1));
    ok('build_iso.ps1 does not copy setup.cjs', quoted.indexOf('setup.cjs') === -1,
        'it would waste space and imply the store still exists');
    ok('and it does copy root.cjs', quoted.indexOf('root.cjs') !== -1);
}

console.log('');
if (!DRY) {
    if (fs.existsSync(TARGET)) {
        fs.unlinkSync(TARGET);
        console.log('  deleted ' + path.relative(ROOT, TARGET));
    } else {
        console.log('  already gone: ' + path.relative(ROOT, TARGET));
    }
    /* The payload checker must not keep demanding a file that no longer exists. */
    const chk = path.join(__dirname, 'iso_payload_check.cjs');
    let text = fs.readFileSync(chk, 'utf8');
    if (text.indexOf("'setup.cjs'") !== -1) {
        text = text.replace("'websearch.cjs', 'studio.cjs', 'setup.cjs'", "'websearch.cjs', 'studio.cjs', 'root.cjs'");
        fs.writeFileSync(chk, text);
        console.log('  the payload check now looks for root.cjs instead');
    }
} else {
    console.log('  (dry run — nothing deleted)');
}

console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:05.201Z  |  warped 2026-12-16T04:04:27.940Z (+00:00:14.523)  |  5.0x  |  saved 14.523s  |  real 00:00:07.261  |  modelled 00:00:21.785  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
