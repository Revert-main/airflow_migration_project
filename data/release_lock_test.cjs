'use strict';

/* Proof that a second release gate is refused and a crashed owner is reclaimed.
 * Uses a temporary lock path, so it never touches a gate that is really running.
 * Run: node data/cd_airflow.cjs -k -t 180 release_lock_test.cjs */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PROJECT = path.resolve(__dirname, '..');
const LOCK = path.join(os.tmpdir(), 'wt-release-lock-test-' + process.pid + '.lock');
process.env.WT_RELEASE_LOCK = LOCK;
const lockPath = require.resolve(path.join(__dirname, 'release_lock.cjs'));
delete require.cache[lockPath];
const { acquire, alive, LOCK: reported } = require(lockPath);
let pass = 0, fail = 0;

function ok(label, fn) {
    try { fn(); pass++; console.log('  PASS  ' + label); }
    catch (e) { fail++; console.log('  FAIL  ' + label + '  [' + e.message + ']'); }
}

function cleanup() { try { fs.unlinkSync(LOCK); } catch (_) { /* already gone */ } }
cleanup();

ok('lock path is outside the repository', () => {
    assert.strictEqual(reported, LOCK);
    assert.ok(!LOCK.startsWith(PROJECT));
});

const first = acquire();
ok('first gate acquires the lock', () => {
    assert.strictEqual(first.ok, true);
    assert.strictEqual(first.owner, process.pid);
    assert.strictEqual(fs.readFileSync(LOCK, 'utf8').trim(), String(process.pid));
});

const second = acquire();
ok('second gate is refused while the first is live', () => {
    assert.strictEqual(second.ok, false);
    assert.strictEqual(second.owner, process.pid);
});

fs.writeFileSync(LOCK, '99999999');
const third = acquire();
ok('a crashed owner is reclaimed', () => {
    assert.strictEqual(third.ok, true);
    assert.strictEqual(third.owner, process.pid);
    assert.strictEqual(alive(99999999), false);
});

third.release();
ok('release removes only the owner lock', () => {
    assert.strictEqual(fs.existsSync(LOCK), false);
});

const source = fs.readFileSync(path.join(__dirname, 'release.cjs'), 'utf8');
ok('release.cjs refuses a second gate before doing work', () => {
    assert.match(source, /const \{ acquire \} = require\('\.\/release_lock\.cjs'\)/);
    assert.match(source, /if \(!gateLock\.ok\)[\s\S]{0,160}process\.exit\(3\)/);
    assert.match(source, /process\.on\('exit', \(\) => gateLock\.release\(\)\)/);
});
cleanup();

console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;

// time: real 2026-12-16T04:04:06.088Z  |  warped 2026-12-16T04:04:30.600Z (+00:00:16.296)  |  5.0x  |  saved 16.296s  |  real 00:00:08.148  |  modelled 00:00:24.444  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
