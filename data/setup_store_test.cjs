'use strict';

/* Setup, replaced by root. A thin re-check of the behaviour setup.cjs was supposed to
   give, now that the store is root and the schema lives there.

   The module is kept, not deleted, for one reason: it is a working self-test of the
   validation rules, and those rules are now root's. Rather than lose the coverage, this
   runs the same cases against root and fails on anything root handles differently.

   Run: node data/cd_airflow.cjs -t 90 setup_store_test.cjs */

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

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bj-store-'));
const fresh = (env) => new Root({ dataDir: tmp, env: env || {} });
const read = () => new Root({ dataDir: tmp, env: {} });

console.log('=== defaults ===');
const s0 = fresh();
ok('a fresh root answers for every key', Object.keys(s0.all()).length === Object.keys(KEYS).length);
ok('the port is 8788', s0.get('port') === 8788);
ok('the host is all interfaces', s0.get('host') === '0.0.0.0');
ok('the warp is wanted by default', s0.get('warpFactor') === 5, s0.get('warpFactor'));
ok('there are no problems with nothing configured', s0.notes.length === 0, s0.notes.join('; '));
ok('nothing is locked', s0.locked().length === 0);

console.log('');
console.log('=== saving and reloading ===');
const w1 = s0.save({ memoryDays: 30, maxTokens: 500 });
ok('a save succeeds', w1.ok, w1.error);
ok('the values come back', s0.get('memoryDays') === 30 && s0.get('maxTokens') === 500);
ok('the file is on disk', fs.existsSync(path.join(tmp, 'whatisthis.settings.json')));
ok('no temporary file is left', !fs.existsSync(path.join(tmp, 'whatisthis.settings.json.tmp')));
ok('a new root reads the same values', read().get('memoryDays') === 30);
ok('and the saved file parses',
    (() => { try { JSON.parse(fs.readFileSync(path.join(tmp, 'whatisthis.settings.json'), 'utf8')); return true; } catch (e) { return false; } })());

console.log('');
console.log('=== bad input never destroys a good value ===');
const s1 = fresh();
s1.save({ memoryDays: 30, maxTokens: 500 });
const bad = s1.save({ memoryDays: 'soon' });
ok('a save of only unusable values is refused', bad.ok === false);
ok('the reason is reported', bad.notes.some(n => /not a number/.test(n.error)));
ok('the stored value is untouched', read().get('memoryDays') === 30, read().get('memoryDays'));

const mixed = s1.save({ memoryDays: 'soon', webEnabled: false });
ok('a save with one good value succeeds', mixed.ok === true);
ok('the good value is written', read().get('webEnabled') === false);
ok('the bad one kept what it had', read().get('memoryDays') === 30);
ok('and the bad one is reported', mixed.notes.some(n => /not a number/.test(n.error)));

console.log('');
console.log('=== clamping is reported, not silent ===');
ok('below the minimum is raised', s1.save({ maxTokens: 5 }).values.maxTokens === 80);
ok('and the correction is explained', s1.save({ maxTokens: 5 }).notes.some(n => /raised/.test(n.error)));
ok('above the maximum is lowered', s1.save({ memoryDays: 99999 }).values.memoryDays === 3650);
ok('and explained', s1.save({ memoryDays: 99999 }).notes.some(n => /lowered/.test(n.error)));
ok('the warp cannot exceed its ceiling', s1.save({ warpFactor: 50 }).values.warpFactor === 5);
ok('an unknown key is refused', s1.save({ invented: 1 }).notes.some(n => /no such key/.test(n.error)));
ok('"no" is a boolean false', s1.save({ memoryEnabled: 'no' }).values.memoryEnabled === false);
ok('nonsense for a boolean is refused', s1.save({ memoryEnabled: 'maybe' }).notes.some(n => /yes\/no/.test(n.error)));
ok('a numeric string is accepted', s1.save({ memoryDays: '30' }).values.memoryDays === 30);
ok('a float is rounded', s1.save({ warpFactor: 2.7 }).values.warpFactor === 3);

console.log('');
console.log('=== the environment cannot be edited from here ===');
const locked = new Root({ dataDir: tmp, env: { WT_PORT: '9000' } });
ok('the environment wins', locked.get('port') === 9000);
ok('it is reported as locked', locked.locked().indexOf('port') !== -1);
const lw = locked.save({ port: 9500 });
ok('a save of a locked key is refused', lw.ok === false, JSON.stringify(lw.error));
ok('and the file does not gain a value the environment will discard',
    read().get('port') === KEYS.port.def, read().get('port'));

console.log('');
console.log('=== a damaged file ===');
fs.writeFileSync(path.join(tmp, 'whatisthis.settings.json'), '{ not json', 'utf8');
const dmg = read();
ok('the damage is reported', dmg.notes.length > 0, dmg.notes.join('; '));
ok('the defaults are shown', dmg.get('memoryDays') === KEYS.memoryDays.def);
fs.writeFileSync(path.join(tmp, 'whatisthis.settings.json'), '[]', 'utf8');
ok('an array is reported too', read().notes.length > 0);

console.log('');
console.log('=== resetting ===');
const s3 = fresh();
s3.save({ memoryDays: 5, modelId: 'gemma-3-4b' });
const rst = s3.reset();
ok('reset succeeds', rst.ok, rst.error);
const after = read();
ok('the defaults are back', after.get('memoryDays') === KEYS.memoryDays.def);
ok('and the model preference is cleared', after.get('modelId') === null, after.get('modelId'));

console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* best effort */ }
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:06.134Z  |  warped 2026-12-16T04:04:30.739Z (+00:00:16.390)  |  5.0x  |  saved 16.390s  |  real 00:00:08.194  |  modelled 00:00:24.584  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
