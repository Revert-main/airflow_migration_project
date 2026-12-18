'use strict';
/* Regression checks for the owner-editable localhost targets.
   Pure module tests plus syntax checks on the two live consumers; no port 80
   and no Airflow needed, so this can run beside a healthy portal. */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const mod = require(path.join(ROOT, 'chocolate_server', 'localhost_targets.cjs'));

let passes = 0;
function check(name, fn) {
    fn();
    passes++;
    console.log('PASS ' + name);
}

check('defaults are the measured relay', () => {
    assert.deepStrictEqual(mod.defaults().airflow_ui, { host: '127.0.0.1', port: 8091 });
    assert.deepStrictEqual(mod.defaults().airflow_api, { host: '127.0.0.1', port: 8091 });
    assert.deepStrictEqual(mod.defaults().extra, []);
});

check('validate rejects a scheme, a bad port and a bad label', () => {
    const bad = {
        airflow_ui: { host: 'http://127.0.0.1', port: 8091 },
        airflow_api: { host: '127.0.0.1', port: 70000 },
        extra: [{ host: '127.0.0.1', port: 8080, label: 'bad/label' }]
    };
    const r = mod.validate(bad);
    assert.strictEqual(r.ok, false);
    assert(r.errors.airflow_ui && r.errors.airflow_api && r.errors['extra[0].label']);
});

check('validate normalizes a valid extra list', () => {
    const r = mod.validate({
        airflow_ui: { host: 'localhost', port: 8091 },
        airflow_api: { host: '127.0.0.1', port: 8091 },
        extra: [{ host: '127.0.0.1', port: 8080 }]
    });
    assert.strictEqual(r.ok, true);
    assert.strictEqual(r.value.extra[0].label, 'localhost-8080');
});

check('canonical relay keeps the measured WSL-direct fallback', () => {
    const list = mod.upstreams('airflow_ui', '192.168.1.71');
    assert.deepStrictEqual(list.map((u) => u.label), ['ui-primary', 'wsl-direct']);
    assert.strictEqual(list[1].host, '192.168.1.71');
});

check('a retargeted UI never silently falls back to 8091', () => {
    const before = fs.existsSync(mod.FILE) ? fs.readFileSync(mod.FILE, 'utf8') : null;
    const r = mod.save({
        airflow_ui: { host: '127.0.0.1', port: 8092 },
        airflow_api: { host: '127.0.0.1', port: 8091 },
        extra: [{ label: 'other', host: '127.0.0.1', port: 8080 }]
    });
    assert.strictEqual(r.ok, true);
    try {
        const list = mod.upstreams('airflow_ui', '192.168.1.71');
        assert.deepStrictEqual(list.map((u) => u.label), ['ui-primary', 'other']);
        assert.strictEqual(list[0].port, 8092);
        assert.strictEqual(mod.primary('airflow_api').port, 8091);
    } finally {
        /* Leave the real config exactly as it was before the test. */
        if (before === null) fs.unlinkSync(mod.FILE);
        else fs.writeFileSync(mod.FILE, before, 'utf8');
    }
});

check('server.cjs and control/index.cjs parse', () => {
    for (const rel of ['chocolate_server/server.cjs', 'chocolate_server/control/index.cjs',
        'chocolate_server/localhost_targets.cjs']) {
        execFileSync(process.execPath, ['--check', path.join(ROOT, rel)], { stdio: 'pipe' });
    }
});

check('settings.html inline script parses', () => {
    const html = fs.readFileSync(path.join(ROOT, 'pages', 'settings.html'), 'utf8');
    const m = html.match(/<script>([\s\S]*?)<\/script>/);
    assert(m, 'inline settings script missing');
    /* eslint-disable no-new-func */
    new Function(m[1]);
    assert(html.includes('id="targets"'), 'targets section not mounted');
    assert(html.includes("'/api/localhost/targets'"), 'targets API not wired');
});

console.log('localhost_targets_test: ' + passes + '/' + passes + ' PASS');

// time: real 2026-12-16T04:04:05.980Z  |  warped 2026-12-16T04:04:30.275Z (+00:00:16.079)  |  5.0x  |  saved 16.079s  |  real 00:00:08.040  |  modelled 00:00:24.119  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
