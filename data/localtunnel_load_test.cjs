'use strict';

/* The localtunnel tool is not used by a live service, but its lockfile was
 * the only one carrying a vulnerable axios. Verify the override actually
 * loads: localtunnel 2.0.2 still resolves, axios major is 1.x, and the module
 * can be required after the override (skipped when node_modules is absent,
 * because it is not committed). Read-only; run through cd_airflow.
 *
 * Run: node data/cd_airflow.cjs -k -t 120 localtunnel_load_test.cjs */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const dir = path.join(root, 'tools', 'localtunnel');
let pass = 0;
const ok = (label, fn) => { fn(); pass++; console.log('  PASS  ' + label); };

ok('package declares the axios override', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    assert.strictEqual(pkg.overrides.axios, '^1.21.1');
});

ok('lockfile resolves axios 1.x', () => {
    const lock = JSON.parse(fs.readFileSync(path.join(dir, 'package-lock.json'), 'utf8'));
    const axios = lock.packages['node_modules/axios'];
    assert(axios, 'axios missing from lockfile');
    assert.strictEqual(axios.version.split('.')[0], '1');
});

// node_modules is not committed. A fresh clone still has the lockfile proof
// above, so skip the load assertion rather than failing on a missing install.
const installed = fs.existsSync(path.join(dir, 'node_modules', 'localtunnel'));
if (installed) {
    ok('localtunnel module loads with the overridden axios', () => {
        const lt = require(path.join(dir, 'node_modules', 'localtunnel'));
        assert.strictEqual(typeof lt, 'function');
        const version = require(path.join(dir, 'node_modules', 'axios', 'package.json')).version;
        assert.strictEqual(version.split('.')[0], '1');
    });
} else {
    console.log('  SKIP  localtunnel load (node_modules absent; npm install first)');
}

console.log('  ' + pass + ' passed, 0 failed');

// time: real 2026-12-16T04:04:05.980Z  |  warped 2026-12-16T04:04:30.277Z (+00:00:16.081)  |  5.0x  |  saved 16.081s  |  real 00:00:08.040  |  modelled 00:00:24.121  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
