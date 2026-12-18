'use strict';

/* The wizard against a root, end to end, with no server in between.
   Run: node data/cd_airflow.cjs -t 180 wizard_live_test.cjs */

const fs = require('fs');
const os = require('os');
const path = require('path');

const MOD = path.join(__dirname, '..', 'chocolate_server', 'whatisthis');
const { Root, KEYS } = require(path.join(MOD, 'root.cjs'));

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  PASS  ' + l); }
    else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bj-live-'));

console.log('=== what a form built from the schema sends ===');
{
    const root = new Root({ dataDir: tmp, env: {} });
    const fields = Object.keys(root.detail()).map((key) => {
        const d = root.detail()[key];
        /* options carried, as index.cjs's fields() does — without them an enum field
           here looks value-less and the assertion below fails for a reason that has
           nothing to do with the form. */
        return { key, type: d.type, value: d.value, min: d.min, max: d.max,
                 options: d.options || null, locked: d.overridden };
    });

    const editable = fields.filter(f => f.type !== 'str' && !f.locked);
    ok('there is something to edit', editable.length > 0, editable.length + ' fields');
    /* 'enum' is renderable and editable — setup.js draws a picker from its options and
       writes the chosen value back. The original two-type list would fail on the
       language switch, which is a field the form handles correctly. */
    const RENDERABLE = ['bool', 'int', 'enum'];
    ok('the editable ones are the ones a form can render',
        editable.every(f => RENDERABLE.indexOf(f.type) !== -1),
        editable.map(f => f.key + ':' + f.type).join(' '));
    ok('and an enum carries the values to pick from',
        editable.filter(f => f.type === 'enum')
            .every(f => Array.isArray(f.options) && f.options.length > 0),
        editable.filter(f => f.type === 'enum')
            .map(f => f.key + ':' + JSON.stringify(f.options)).join(' '));
    ok('every editable field carries a range the form can use',
        editable.filter(f => f.type === 'int').every(f => typeof f.min === 'number' && typeof f.max === 'number'));

    /* The client's collect(): read-only and locked fields are not sent. Reproduced here
       so a change to that rule has to be made twice to slip through. */
    const sent = {};
    for (const f of editable) {
        sent[f.key] = f.type === 'bool' ? f.value : Number(f.value);
    }
    const w = root.save(sent);
    ok('sending every field as rendered is accepted', w.ok, w.error);
}

console.log('');
console.log('=== the model id really lands where brain.ask reads it ===');
{
    const { readPreference } = require(path.join(MOD, 'registry.cjs'));
    const root = new Root({ dataDir: tmp, env: {} });
    root.save({ modelId: 'gemma-3-4b' });
    const pref = readPreference(tmp);
    ok('registry.readPreference sees it', pref === 'gemma-3-4b', String(pref));
    ok('and root reports the same', root.get('modelId') === 'gemma-3-4b');
    ok('its provenance is the preference file', root.source('modelId') === 'preference',
        root.source('modelId'));
}

console.log('');
console.log('=== an overridden field is refused, and the wizard can be told ===');
{
    const root = new Root({ dataDir: tmp, env: { WT_PORT: '9100' } });
    const detail = root.detail().port;
    ok('it is reported as overridden', detail.overridden === true);
    ok('and the variable is named', detail.env === 'WT_PORT', detail.env);
    ok('root.locked() lists it', root.locked().indexOf('port') !== -1);
    const w = root.save({ port: 9500 });
    ok('a save is refused', w.ok === false);
    ok('with the variable named in the note',
        (w.notes || []).some(n => n.lockedBy === 'WT_PORT'), JSON.stringify(w.notes));
    ok('and a fresh read of the file is unmolested',
        new Root({ dataDir: tmp, env: {} }).get('port') === KEYS.port.def);
}

console.log('');
console.log('=== the ask timeout is one number everywhere ===');
{
    const brain = require(path.join(MOD, 'brain.cjs'));
    const root = new Root({ dataDir: tmp, env: {} });
    ok('brain exports its default', typeof brain.DEFAULT_ASK_MS === 'number' && brain.DEFAULT_ASK_MS > 0,
        String(brain.DEFAULT_ASK_MS));
    ok('and root adopted it as its own default',
        root.get('askTimeoutSec') * 1000 === brain.DEFAULT_ASK_MS,
        root.get('askTimeoutSec') + 's vs ' + brain.DEFAULT_ASK_MS + 'ms');
    ok('studio no longer hard-codes its own budget',
        !/totalMs: 1[0-9]{5}/.test(fs.readFileSync(path.join(MOD, 'studio.cjs'), 'utf8')));
    ok('it takes one from its caller', /opt\.totalMs/.test(
        fs.readFileSync(path.join(MOD, 'studio.cjs'), 'utf8')));
}

console.log('');
console.log('=== the index hands root to the answerer ===');
{
    const index = fs.readFileSync(path.join(MOD, 'index.cjs'), 'utf8');
    ok('root is required', /require\(['"]\.\/root\.cjs['"]\)/.test(index));
    ok('the wizard writes through root', /root\.save\(patch\)/.test(index));
    ok('the running settings are updated after a save', /Object\.assign\(settings, root\.all\(\)\)/.test(index));
    ok('so a change takes effect on the next question', /brain\.invalidate\(\)/.test(index));
    ok('the old store is not required', !/require\(['"]\.\/setup\.cjs['"]\)/.test(index));
}

console.log('');
console.log('=== and the deleted store is really gone ===');
{
    ok('setup.cjs does not exist', !fs.existsSync(path.join(MOD, 'setup.cjs')));
    const build = fs.readFileSync(path.join(__dirname, 'build_iso.ps1'), 'utf8');
    const quoted = (build.match(/'[^'\r\n]+'/g) || []).map(s => s.slice(1, -1));
    ok('and the ISO does not carry it', quoted.indexOf('setup.cjs') === -1);
    ok('but does carry root.cjs', quoted.indexOf('root.cjs') !== -1);
}

console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* best effort */ }
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:06.610Z  |  warped 2026-12-16T04:04:32.165Z (+00:00:17.340)  |  5.0x  |  saved 17.340s  |  real 00:00:08.670  |  modelled 00:00:26.010  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
