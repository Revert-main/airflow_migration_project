'use strict';

/* The release gate must ignore machine pulse but still notice real source writes.
 * Records a throwaway manifest and inspects it; the real shared.md is never
 * modified. Run: node data/cd_airflow.cjs -k -t 180 tree_quiet_runtime_test.cjs */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const MANIFEST = path.join(os.tmpdir(), 'opencode', 'tree_quiet_runtime_test.manifest');
let pass = 0, fail = 0;

function ok(label, fn) {
    try { fn(); pass++; console.log('  PASS  ' + label); }
    catch (e) { fail++; console.log('  FAIL  ' + label + '  [' + e.message + ']'); }
}

try { fs.unlinkSync(MANIFEST); } catch (_) { /* absent */ }
const run = spawnSync(process.execPath, [path.join(__dirname, 'tree_quiet_test.cjs'),
    'record', MANIFEST], { cwd: ROOT, encoding: 'utf8', timeout: 120000 });

ok('recording succeeds', () => {
    assert.strictEqual(run.status, 0, (run.stderr || '').slice(-300));
    assert.ok(fs.existsSync(MANIFEST));
});

const entries = fs.existsSync(MANIFEST)
    ? fs.readFileSync(MANIFEST, 'utf8').split(/\r?\n/).filter(Boolean)
    : [];
const paths = entries.map(line => line.split('\t')[1] || '');

ok('runtime notification log is excluded', () => {
    assert.ok(!paths.some(p => p.replace(/\\/g, '/') === 'data/agent_memory/shared.md'));
});

ok('other runtime status files remain excluded', () => {
    assert.ok(!paths.some(p => /(?:mint_status|tool_gaps)\.json$/.test(p)));
});

ok('gateway session state is excluded', () => {
    assert.ok(!paths.some(p => /^data[\\/]opencode-state[\\/]/.test(p)));
});

ok('real source files are still in the snapshot', () => {
    const wanted = ['data/release.cjs', 'chocolate_server/server.cjs', 'tools/repo_hygiene.py'];
    for (const name of wanted) {
        assert.ok(paths.some(p => p.replace(/\\/g, '/') === name), 'missing ' + name);
    }
});

try { fs.unlinkSync(MANIFEST); } catch (_) { /* absent */ }
console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;

// time: real 2026-12-16T04:04:06.451Z  |  warped 2026-12-16T04:04:31.689Z (+00:00:17.022)  |  5.0x  |  saved 17.022s  |  real 00:00:08.511  |  modelled 00:00:25.533  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
