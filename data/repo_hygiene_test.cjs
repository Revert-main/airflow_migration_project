'use strict';

/* Verification for the two durability fixes in the UP-0008 follow-up:
 *   1. repo_hygiene --apply re-checks after each restore pass and restores
 *      from HEAD even when a generated-only file was staged.
 *   2. the OpenCode gateway is in the one service table and in the watchdog.
 * The Python unit tests run in throwaway git repositories; this project's
 * working tree is never edited. Run through cd_airflow.
 *
 * Run: node data/cd_airflow.cjs -k -t 300 repo_hygiene_test.cjs */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const PROJECT = path.resolve(__dirname, '..');
const PY = 'F:\\Python314\\python.exe';
let pass = 0, fail = 0;

function ok(label, fn) {
    try { fn(); pass++; console.log('  PASS  ' + label); }
    catch (e) { fail++; console.log('  FAIL  ' + label + '  [' + e.message + ']'); }
}

const hygiene = fs.readFileSync(path.join(PROJECT, 'tools', 'repo_hygiene.py'), 'utf8');
const launcher = fs.readFileSync(path.join(PROJECT, 'start_all.ps1'), 'utf8');
const watcher = fs.readFileSync(path.join(PROJECT, 'watch_services.ps1'), 'utf8');

ok('hygiene exposes a bounded repeat count', () => {
    assert.match(hygiene, /--max-passes/);
    assert.match(hygiene, /range\(1, max\(1, args\.max_passes\)/);
});

ok('hygiene restores from HEAD, not from the index', () => {
    assert.match(hygiene, /checkout", "HEAD", "--", path/);
});

ok('gateway is in the launcher service table', () => {
    assert.ok(launcher.includes("Name    = 'opencode-gateway'"));
    assert.ok(launcher.includes("Url     = 'http://127.0.0.1:4096/'"));
    assert.match(launcher, /'serve',\s*'--service'/);
});

ok('watchdog checks the gateway answer, not just its port', () => {
    assert.ok(watcher.includes("Name = 'opencode-gateway'; Url = 'http://127.0.0.1:4096/'"));
});

const test = spawnSync(PY, [path.join(PROJECT, 'tools', 'test_repo_hygiene.py')], {
    cwd: PROJECT, encoding: 'utf8', timeout: 120000
});
// unittest writes its summary to stderr, so assert against both streams.
const testOutput = (test.stdout || '') + (test.stderr || '');
ok('python hygiene unit tests pass', () => {
    assert.strictEqual(test.status, 0, testOutput.slice(-500));
    assert.match(testOutput, /Ran 4 tests/);
    assert.match(testOutput, /\bOK\b/);
});
if (testOutput) {
    testOutput.trimEnd().split(/\r?\n/).slice(-6).forEach(line => console.log('    ' + line));
}

console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;

// time: real 2026-12-16T04:04:06.091Z  |  warped 2026-12-16T04:04:30.610Z (+00:00:16.303)  |  5.0x  |  saved 16.303s  |  real 00:00:08.151  |  modelled 00:00:24.454  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
