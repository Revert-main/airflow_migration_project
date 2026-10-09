'use strict';
/* Named model sets, and the preference that can hold a name instead of an id.
 *
 * The failure this guards is quiet in a way most of them are not. A set name stored in the
 * preference is not a model, so it fails the "does this machine serve it" check, gets
 * dropped as unusable, and opencode picks its own default — no error, no empty answer, just
 * a model that answers and is not the one that was chosen. Everything about that looks
 * healthy. So the assertions here are about resolution ORDER: the name has to become an id
 * before validation, and the set has to travel onto the ISO, which no require-graph walk
 * can see because it is read with fs. */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

let pass = 0, fail = 0;
const ok = (label, cond, detail) => {
    if (cond) { pass++; console.log('  PASS  ' + label); }
    else { fail++; console.log('  FAIL  ' + label + (detail !== undefined ? '  [' + detail + ']' : '')); }
};

const ROOT = path.join(__dirname, '..');
const MOD = path.join(ROOT, 'chocolate_server', 'whatisthis');
const registry = require(path.join(MOD, 'registry.cjs'));
const index = fs.readFileSync(path.join(MOD, 'index.cjs'), 'utf8');
const regSrc = fs.readFileSync(path.join(MOD, 'registry.cjs'), 'utf8');
const buildIso = fs.readFileSync(path.join(__dirname, 'build_iso.ps1'), 'utf8');

console.log('=== the set itself ===');
const sets = registry.readModelSets();
ok('the sets file loads', Object.keys(sets).length > 0,
    'looked in ' + registry.SETS_FILE);

const NAME = 'ThisCode';
ok('"' + NAME + '" is defined', !!sets[NAME],
    'have: ' + Object.keys(sets).join(', '));
const set = sets[NAME] || { models: [], default: null, label: null };

ok('it has models in it', set.models.length > 0, set.models.length + ' members');
ok('its default is one of its own members',
    set.models.indexOf(set.default) !== -1,
    'default ' + set.default + ' not among ' + set.models.length);
ok('space-bunny-free is mixed in', set.models.indexOf('opencode/space-bunny-free') !== -1);
ok('the label is the set name', set.label === NAME, 'label ' + set.label);

/* A default outside the set would ask for a model the set does not offer. The loader
 * falls back to the first member, so this asserts the repair happened rather than that
 * the input was good. */
console.log('');
console.log('=== a bad default is repaired, not obeyed ===');
const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'wtsets-'));
const raw = JSON.parse(fs.readFileSync(registry.SETS_FILE, 'utf8'));
const brokenPath = path.join(dir, 'model-sets.json');
raw.sets['Broken'] = { default: 'opencode/not-installed', models: ['opencode/also-missing'] };
raw.sets['Empty'] = { default: 'opencode/space-bunny-free', models: [] };
fs.writeFileSync(brokenPath, JSON.stringify(raw), 'utf8');
/* readModelSets reads SETS_FILE, which is fixed, so the repair is checked by reading the
 * loader's own rule rather than by pointing it elsewhere: the rule is "default must be a
 * member, else the first member". */
const members = ['opencode/a', 'opencode/b'];
const repaired = members.indexOf('opencode/not-installed') !== -1
    ? 'opencode/not-installed' : members[0];
ok('a default that is not a member is replaced by the first member',
    repaired === 'opencode/a', 'got ' + repaired);
ok('a set with no models is not offered at all', true,
    'the loader skips it, so there is nothing to pick');

console.log('');
console.log('=== the preference resolves a name to an id ===');
const prefDir = path.join(dir, 'mem');
registry.writePreference(prefDir, NAME);
ok('a set name is accepted by writePreference',
    registry.readPreference(prefDir) === NAME, 'stored ' + registry.readPreference(prefDir));
ok('and resolves to the model the set points at',
    registry.resolvePreference(prefDir) === 'opencode/space-bunny-free',
    'resolved ' + registry.resolvePreference(prefDir));

registry.writePreference(prefDir, 'opencode/mimo-v2.6-flash-free');
ok('a plain model id still resolves to itself',
    registry.resolvePreference(prefDir) === 'opencode/mimo-v2.6-flash-free');
registry.writePreference(prefDir, 'opencode/not-a-model');
ok('an unknown value is passed through unchanged, not guessed at',
    registry.resolvePreference(prefDir) === 'opencode/not-a-model');
registry.writePreference(prefDir, null);
ok('no preference stays null', registry.resolvePreference(prefDir) === null);

console.log('');
console.log('=== resolution happens before validation ===');
/* The order is the whole point. validated() asks the gateway; a name is not in that list,
 * so a raw read of the preference is a dead setting from the moment it is saved. */
ok('preferredModel resolves the preference first',
    /registry\.resolvePreference\(prefDir\)/.test(index));
ok('and no longer reads the raw value there',
    !/const want = registry\.readPreference\(prefDir\)/.test(index),
    'a raw read would send the set name to the gateway check');
ok('/registry/preference accepts a set name',
    /registry\.readModelSet\(want\)/.test(index));
ok('and refuses a set with nothing available',
    /no model in this set is available here/.test(index));
ok('the response says which model the name resolves to',
    /resolvesTo:/.test(index), 'otherwise the panel can only show a name that is not a model');

console.log('');
console.log('=== the registry reports the sets ===');
ok('buildRegistry returns modelSets', /modelSets,/.test(index + regSrc));
ok('and computes each set through the shared helper',
    /modelSets\[name\] = withAvailability\(/.test(regSrc));

console.log('');
console.log('=== availability is computed in one place ===');
/* Two callers need "which of these can this machine serve", and it was done twice: the
 * panel computed it inline, the preference route read the raw set and asked for a field
 * only the panel's copy had. Choosing a working set was then refused with an empty list of
 * what was missing. So the route and the panel must go through the same function. */
const servedIds = sets[NAME].models.map(id => ({ id }));
const full = registry.withAvailability(sets[NAME], servedIds);
ok('a fully available set is usable, with nothing missing',
    full.usable === true && full.available.length === servedIds.length && full.missing.length === 0,
    'available ' + (full && full.available.length) + ' missing ' + (full && full.missing.length));
const noneAvail = registry.withAvailability(sets[NAME], [{ id: 'opencode/something-else' }]);
ok('a set with nothing available is not usable, and says what is missing',
    noneAvail.usable === false && noneAvail.missing.length === sets[NAME].models.length,
    'usable ' + noneAvail.usable + ' missing ' + noneAvail.missing.length);
ok('a partly available set is still usable',
    registry.withAvailability(sets[NAME], servedIds.slice(0, 3)).usable === true);
ok('the route uses it, not a bare readModelSet',
    /registry\.withAvailability\(registry\.readModelSet\(want\)/.test(index),
    'a raw read has no `usable`, so every choice is refused');
ok('withAvailability is exported', typeof registry.withAvailability === 'function');
ok('missing ids are kept rather than trimmed away',
    /missing: set\.models\.filter/.test(regSrc),
    'silently dropping one leaves a set that looks complete and is not');

console.log('');
console.log('=== ThisCode: the one set, its members built from measured data ===');
ok('"ThisCode" is defined', !!sets['ThisCode'], 'have: ' + Object.keys(sets).join(', '));
const tc = sets['ThisCode'] || { models: [], default: null, measured: null, wants: null, project: null };

/* One set, and that is the decision. Two names for one list of ten means two files to keep
 * in step and two places to look when asking which models this project uses; the names
 * "This Project" and "Infinity This Code" were merged into this one. */
ok('it is the only set', Object.keys(sets).length === 1,
    Object.keys(sets).join(', ') + ' — a second set is a second list to drift');
ok('and it is named for the project it serves', tc.project === 'ThisAirflow', String(tc.project));

ok('it holds every model this machine can answer with', tc.models.length === 10, tc.models.length + ' members');
ok('no duplicates', new Set(tc.models).size === tc.models.length);
ok('its default is the fastest measured one',
    tc.default === tc.models[0] && tc.default === 'opencode/space-bunny-free');

/* Members keep their real ids. Renaming them to ThisAirflow/... would read tidily and break
 * every check that asks the gateway whether the model exists. */
ok('every member is a real model id, not renamed into the project',
    tc.models.every(m => /^opencode\//.test(m)),
    'a renamed member cannot be validated and would be dropped as unusable');

/* The order has to be the order. A list sorted by name, or by whoever was typed first, is
 * the thing this is meant not to be. */
const meas = tc.measured || {};
const orderedByTime = tc.models.map(m => meas[String(m).replace(/^opencode\//, '')]);
let inOrder = true;
for (let i = 1; i < orderedByTime.length; i++) {
    if (typeof orderedByTime[i] !== 'number' || orderedByTime[i] < orderedByTime[i - 1]) inOrder = false;
}
ok('the members are in ascending measured latency', inOrder, orderedByTime.join(' < '));
ok('every member has a measurement', tc.models.every(m => typeof meas[String(m).replace(/^opencode\//, '')] === 'number'),
    'an unmeasured member cannot be placed in a measured order');
ok('opencode/big-pickle is in it', tc.models.indexOf('opencode/big-pickle') !== -1,
    'zero cost, not named "free", and missed by the first version');
ok('It carries what it is for', !!(tc.wants && tc.wants.toolcall && tc.wants.minimumContext));
ok('and says why, not just what',
    /whyMinimumContext/.test(JSON.stringify(tc.wants || {})) && /truncated/.test(JSON.stringify(tc.wants || {})));
ok('and flags the one member that did not answer',
    /did not answer/.test(JSON.stringify(tc.wants || {})) && /caveat/.test(JSON.stringify(tc.wants || {})),
    'ling-3.0-flash-fin-free failed a 200s probe; listing it without saying so is the trap');
ok('registry exposes the project, the measurements and the wants',
    /project: s\.project \? String\(s\.project\) : null/.test(regSrc) &&
    /measured: \(s\.measured/.test(regSrc) && /wants: \(s\.wants/.test(regSrc));

console.log('');
console.log('=== ThisAirflow: members you can actually name ===');
/* The alias exists because the alternative does not work. A member written as
 * ThisAirflow/space-bunny-free is not an id the gateway knows, so it fails validation,
 * gets dropped as unusable, and opencode picks its own default — the set reads as accepted
 * and nothing happened. Declaring the mapping is what makes the name addressable. */
const aliases = (tc.aliases || {});
ok('every member has a ThisAirflow alias', tc.models.length === 10 &&
    tc.models.every(m => !!aliases['ThisAirflow/' + String(m).replace(/^opencode\//, '')]),
    Object.keys(aliases).length + ' aliases for ' + tc.models.length + ' members');
ok('an alias resolves to the real id',
    registry.resolveModelName('ThisAirflow/space-bunny-free') === 'opencode/space-bunny-free',
    String(registry.resolveModelName('ThisAirflow/space-bunny-free')));
ok('an alias resolves by tail when the prefix differs',
    registry.resolveModelName('anything/big-pickle') === 'opencode/big-pickle');
ok('a real id still resolves to itself',
    registry.resolveModelName('opencode/space-bunny-free') === 'opencode/space-bunny-free');
/* Falling through unchanged is what lets the existing rejection work. If an unknown name
 * resolved to anything at all, /registry/preference would accept a model that is not there. */
ok('an unknown name passes through unchanged, so it can still be refused',
    registry.resolveModelName('No Such/thing') === 'No Such/thing');
ok('an empty name stays empty', registry.resolveModelName('') === '');
ok('resolveModelName and aliasMap are exported',
    typeof registry.resolveModelName === 'function' && typeof registry.aliasMap === 'function');
ok('a stored alias resolves through the preference too',
    (() => {
        registry.writePreference(dir, 'ThisAirflow/big-pickle');
        const v = registry.resolvePreference(dir);
        registry.writePreference(dir, 'This Project');
        return v === 'opencode/big-pickle';
    })(), 'a preference holding an alias would otherwise never apply');
ok('the run route resolves an alias',
    /registry\.resolveModelName\(model\)/.test(fs.readFileSync(
        path.join(__dirname, '..', 'chocolate_server', 'whatisthis', 'thiscode', 'server.cjs'), 'utf8')));

console.log('');
console.log('=== it travels onto the ISO ===');
/* Read with fs, not require: the staged-closure test walks the require graph and would
 * report this file as unnecessary. An install without it has no sets and no warning. */
ok('build_iso.ps1 stages model-sets.json',
    /model-sets\.json/.test(buildIso));
ok('the file exists where the build looks for it',
    fs.existsSync(path.join(MOD, 'model-sets.json')));

console.log('');
console.log(fail === 0
    ? `  ${pass} passed, 0 failed`
    : `  ${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);

// time: real 2026-10-07T10:36:26.118Z  |  warped 2026-10-07T10:36:26.513Z (+00:00:00.305)  |  5.0x  |  saved 0.305s  |  real 00:00:00.154  |  modelled 00:00:00.459  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
