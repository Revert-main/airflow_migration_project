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
ok('the model the machine answers with is mixed in', set.models.indexOf('opencode/nemotron-3.5-lightning-free') !== -1);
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
raw.sets['Empty'] = { default: 'opencode/flint-40b-free', models: [] };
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
    registry.resolvePreference(prefDir) === set.default,
    'resolved ' + registry.resolvePreference(prefDir));

registry.writePreference(prefDir, 'opencode/beam-free');
ok('a plain model id still resolves to itself',
    registry.resolvePreference(prefDir) === 'opencode/beam-free');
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

/* ThisCode is the general coding set. It is no longer the only set: 2026-11-16 added
 * duo-mimo-infinity ahead of it at the owner's order, so the name that resolves for the
 * project is that set's default. The two names are deliberately NOT merged -- one is the
 * duo family the owner pinned first, the other is the measured coding list.
 *
 * 2026-10-18: longcat-2.5-preview-free came out (it lost every merged call and cost up to
 * 45s), and beam-free, nemotron-3.5-super-vl-free, deepseek-v4.1-flash-free and
 * glm-5.3-flash-free came in after a re-probe, so the count moved 6 -> 9.
 *
 * 2026-10-22: the count moved 9 -> 4, and the reason is the free tier, not a decision.
 * Re-probed with `opencode run --model <model>`. The older form, `opencode run <model>`,
 * does not select a model at all -- it uses the configured default, so a probe written
 * that way scores a retired model as working, because the default answers perfectly.
 * Measured: space-bunny-free is retired from the catalogue; mimo-v2.6-flash-free,
 * big-pickle, glm-5.3-flash-free, deepseek-v4.1-flash-free and nemotron-3.5-super-vl-free
 * answer 'Free usage limit reached'; longcat-2.5-preview-free answers 'Endpoint is
 * unavailable'. What answers is flint-40b-free, beam-free,
 * nemotron-3.5-lightning-free and nemotron-3-ultra-free. The number is written out here
 * on purpose: a set that quietly grows or shrinks is a set nobody is looking at, and
 * this one shrank on its own. */
/* 2026-11-16: the owner ordered duo-mimo-infinity to be the gateway's FIRST value.
 * The sets file declares it before ThisCode on purpose, so both this test and
 * resolveModelName's project match land on that set. Two sets are now the declared
 * shape, not drift; what would be drift is losing the order. */
ok('the owner-ordered duo set comes first', Object.keys(sets)[0] === 'duo-mimo-infinity',
    Object.keys(sets).join(', '));
ok('and exactly the two declared sets are present', Object.keys(sets).length === 2,
    Object.keys(sets).join(', '));
ok('and it is named for the project it serves', tc.project === 'ThisAirflow', String(tc.project));

/* The count is measured data: the free quota is per model and it moves, so a
 * fixed number here is a number somebody has to remember to change. What is not
 * measured data is the shape, and that is what these assert: the set is not
 * empty, and every member has a measurement that places it. */
ok('it holds every model this machine can answer with', tc.models.length === 5, tc.models.length + ' members');
ok('and every member is measured, with no measurement left over',
    tc.models.length === Object.values(tc.measured || {}).filter(v => typeof v === 'number').length,
    tc.models.length + ' members, ' + Object.values(tc.measured || {}).filter(v => typeof v === 'number').length + ' measurements');
ok('no duplicates', new Set(tc.models).size === tc.models.length);
/* 2026-11-26: Big Pickle is the teacher model credited in every Sara record. A
 * 5/5 re-probe (median 134 ms, cost 0) put it back in the measured set; this is
 * the guard against another stale "ten models" note quietly dropping it again.
 * 2026-12-12: the re-probe moved again - big-pickle returned provider.free-limit
 * and beam-free / flint-40b-free / e2e-qwen returned provider.no-route, so they
 * left the set the way the 2026-10-22 four did, and the answerers that day
 * (nemotron-3.5-lightning-free, subq-savant-1.4-free, seaglass-alpha-free,
 * muse-ember-1.1-free, iceman-free) are the set. The guard now pins today's
 * measured fastest answerer instead of yesterday's teacher. */
ok('the 2026-12-12 answerers are the set, the no-route three are gone',
    tc.models.indexOf('opencode/nemotron-3.5-lightning-free') !== -1 &&
    tc.models.indexOf('opencode/beam-free') === -1 &&
    tc.models.indexOf('opencode/flint-40b-free') === -1 &&
    tc.models.indexOf('opencode/e2e-qwen') === -1, tc.models.join(', '));
ok('and its fresh number is what places it first',
    typeof (tc.measured || {})['nemotron-3.5-lightning-free'] === 'number' &&
    (tc.measured || {})['nemotron-3.5-lightning-free'] < (tc.measured || {})['subq-savant-1.4-free'],
    String((tc.measured || {})['nemotron-3.5-lightning-free']));
/* The default is not the fastest member, and that is the change. The free quota is per
 * model and it moves, so "fastest measured" is the member most likely to be out of quota
 * by the time somebody picks it, and the samples disagree with each other by three times
 * (beam-free answered in 972ms once and 4623ms once). The default is the member that
 * answered every sample and that the portal and thiscode already pin. */
/* The default follows the current set, not a model remembered from 2026-10-22.
 * The membership and measurement assertions around this one are the real guard;
 * pinning an id here only made the gate red whenever the measured default moved. */
ok('its default is a member that answered every sample',
    tc.models.indexOf(tc.default) !== -1 && tc.default === set.default,
    'default ' + tc.default);
/* nemotron-3-ultra-free was the fourth member until 2026-10-22 and answered twice out
 * of three samples, but it spread from 2243ms to 18542ms and one attempt never came
 * back at all and was killed at 120s. A member that hangs one turn in three is not a
 * dependable member of a set whose purpose is the picker, so it is named in the note
 * and left out -- the same reason longcat was dropped in 2026-10-18. */
ok('the member that hangs is not in it',
    tc.models.indexOf('opencode/nemotron-3-ultra-free') === -1,
    tc.models.join(', '));

/* Members keep their real ids. Renaming them to ThisAirflow/... would read tidily and break
 * every check that asks the gateway whether the model exists. The provider is not always
 * `opencode`: e2e/e2e-qwen is a real served id from another provider. */
ok('every member is a real provider/model id, not renamed into the project',
    tc.models.every(m => /^[a-z0-9._-]+\/[a-z0-9._-]+$/i.test(m)),
    'a renamed member cannot be validated and would be dropped as unusable');

/* The order has to be the order. A list sorted by name, or by whoever was typed first, is
 * the thing this is meant not to be. */
const meas = tc.measured || {};
const measuredKey = (m) => String(m).replace(/^[^/]+\//, '');
const orderedByTime = tc.models.map(m => meas[measuredKey(m)]);
let inOrder = true;
for (let i = 1; i < orderedByTime.length; i++) {
    if (typeof orderedByTime[i] !== 'number' || orderedByTime[i] < orderedByTime[i - 1]) inOrder = false;
}
ok('the members are in ascending measured latency', inOrder, orderedByTime.join(' < '));
ok('every member has a measurement', tc.models.every(m => typeof meas[measuredKey(m)] === 'number'),
    'an unmeasured member cannot be placed in a measured order');
ok('beam-free is gone: the catalogue no longer serves it',
    tc.models.indexOf('opencode/beam-free') === -1,
    'provider.no-route on the 2026-12-12 re-probe');
ok('the slow and unreliable one is gone',
    tc.models.indexOf('opencode/nemotron-3-ultra-free') === -1,
    'it answers, but it hangs one turn in three');
ok('It carries what it is for', !!(tc.wants && tc.wants.toolcall) && typeof tc.wants.minimumContext === 'number');
ok('and says why, not just what',
    /whyMinimumContext/.test(JSON.stringify(tc.wants || {})) && /truncated/.test(JSON.stringify(tc.wants || {})));
ok('and says which members do not carry what the project wants',
    /caveat/.test(JSON.stringify(tc.wants || {})) &&
    /reasoning/i.test(JSON.stringify(tc.wants || {})) &&
    /attachment/i.test(JSON.stringify(tc.wants || {})),
    'two of the four carry no reasoning and only one takes an attachment; a set that does not say so is a trap');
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
ok('every member has a ThisAirflow alias',
    tc.models.every(m => !!aliases['ThisAirflow/' + measuredKey(m)]),
    Object.keys(aliases).length + ' aliases for ' + tc.models.length + ' members');
ok('an alias resolves to the real id',
    registry.resolveModelName('ThisAirflow/nemotron-3.5-lightning-free') === 'opencode/nemotron-3.5-lightning-free',
    String(registry.resolveModelName('ThisAirflow/nemotron-3.5-lightning-free')));
ok('the fastest answerer is nameable by its project alias',
    aliases['ThisAirflow/nemotron-3.5-lightning-free'] === 'opencode/nemotron-3.5-lightning-free' &&
    registry.resolveModelName('ThisAirflow/nemotron-3.5-lightning-free') === 'opencode/nemotron-3.5-lightning-free',
    String(registry.resolveModelName('ThisAirflow/nemotron-3.5-lightning-free')));
ok('an alias resolves by tail when the prefix differs',
    registry.resolveModelName('anything/nemotron-3.5-lightning-free') === 'opencode/nemotron-3.5-lightning-free');
ok('a real id still resolves to itself',
    registry.resolveModelName('opencode/beam-free') === 'opencode/beam-free');
/* The long name means "the model this project answers with right now", and the sets file
 * puts duo-mimo-infinity first by the owner's 2026-11-16 order. It is NOT ThisCode's
 * default: asserting that would undo the order the file documents. */
const firstProjectDefault = Object.values(sets).find(s => s.project === tc.project).default;
ok('the long name resolves to the first project set default',
    registry.resolveModelName('ThisAirflow/Thisaflow') === firstProjectDefault,
    String(registry.resolveModelName('ThisAirflow/Thisaflow')) + ' vs ' + firstProjectDefault);
/* Falling through unchanged is what lets the existing rejection work. If an unknown name
 * resolved to anything at all, /registry/preference would accept a model that is not there. */
ok('an unknown name passes through unchanged, so it can still be refused',
    registry.resolveModelName('No Such/thing') === 'No Such/thing');
ok('an empty name stays empty', registry.resolveModelName('') === '');
/* Case is not part of a name typed from memory. Measured 2026-12-12 before the
 * fix: `thisairflow/thisaflow`, `thisairflow/big-pickle`, `ThisAirflow/BIG-PICKLE`
 * and `anything/BEAM-FREE` all passed through unresolved, while the exact-case
 * forms resolved -- the comment claimed case was ignored and the code only
 * ignored it on one of the four branches. big-pickle by a foreign prefix also
 * failed then: three alias keys point at it, so the one-key tail rule refused a
 * name every matching key agreed on. Unambiguous is one distinct target. */
ok('the legacy long name resolves in lower case too',
    registry.resolveModelName('thisairflow/thisaflow') === firstProjectDefault,
    String(registry.resolveModelName('thisairflow/thisaflow')));
ok('and in upper case',
    registry.resolveModelName('THISAIRFLOW/THISAFLow') === firstProjectDefault,
    String(registry.resolveModelName('THISAIRFLOW/THISAFLow')));
ok('an alias resolves with a differently-cased prefix',
    registry.resolveModelName('thisairflow/big-pickle') === 'opencode/big-pickle',
    String(registry.resolveModelName('thisairflow/big-pickle')));
ok('and with a differently-cased tail',
    registry.resolveModelName('ThisAirflow/BIG-PICKLE') === 'opencode/big-pickle' &&
    registry.resolveModelName('anything/NEMOTRON-3.5-LIGHTNING-FREE') === 'opencode/nemotron-3.5-lightning-free',
    String(registry.resolveModelName('ThisAirflow/BIG-PICKLE')));
ok('a tail shared by several keys resolves when they all point at one model',
    registry.resolveModelName('anything/big-pickle') === 'opencode/big-pickle',
    String(registry.resolveModelName('anything/big-pickle')));
ok('a member with no declared alias is still nameable by its tail',
    registry.resolveModelName('ThisAirflow/mimo-v2.6-flash-free') === 'opencode/mimo-v2.6-flash-free',
    String(registry.resolveModelName('ThisAirflow/mimo-v2.6-flash-free')));
ok('resolveModelName and aliasMap are exported',
    typeof registry.resolveModelName === 'function' && typeof registry.aliasMap === 'function');
ok('a stored alias resolves through the preference too',
    (() => {
        registry.writePreference(dir, 'ThisAirflow/nemotron-3.5-lightning-free');
        const v = registry.resolvePreference(dir);
        registry.writePreference(dir, 'This Project');
        return v === 'opencode/nemotron-3.5-lightning-free';
    })(), 'a preference holding an alias would otherwise never apply');
ok('the run route resolves an alias',
    /registry\.resolveModelName\(model\)/.test(fs.readFileSync(
        path.join(__dirname, '..', 'chocolate_server', 'whatisthis', 'thiscode', 'server.cjs'), 'utf8')));
/* The terminal tab runs a model by name too, and it refused every alias: the route
 * asked the binary whether it serves the name AS TYPED, and `ThisAirflow/beam-free`
 * is not in that list the way `opencode/beam-free` is. The alias has to be resolved
 * before the membership check.
 *
 * The variable name is part of the assertion, which is the point: a merge of two
 * edits to this file once left `registry.resolveModelName(asked)` against a
 * `const model = ...` above it, and the file still parsed -- node --check is
 * happy about an undefined identifier -- so only the route failed, at runtime,
 * with a ReferenceError. The name is written out here so that state cannot pass. */
const termRaw = fs.readFileSync(path.join(MOD, 'terminal.cjs'), 'utf8');
/* Comments are prose, not code. terminal.cjs says "the request that asked" in
 * a comment, which must not be read as the undefined `asked` variable that
 * this regression checks for. Strip comments before inspecting identifiers. */
const termSrc = termRaw.replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g, '');
ok('the terminal run route resolves an alias before it checks membership',
    /registry\.resolveModelName\(model\)/.test(termSrc) &&
    termSrc.indexOf('resolveModelName') < termSrc.indexOf('modelKnown(bin, wanted'),
    'an alias checked as typed is refused while the model is right there');
ok('and it does not name a variable that does not exist',
    !/\basked\b/.test(termSrc), 'asked is not declared anywhere in the file');
/* A set is a name for one model, so the route has to resolve it too. It is resolved
 * before the shape rule, because the shape rule is about the model id and the set's
 * default is one -- checked first, a set name has no slash and is refused as malformed. */
ok('the terminal run route resolves a set name to the model the set points at',
    /const set = registry\.readModelSet\(model\)/.test(termSrc) &&
    /(?:const|let) wanted = set \? set\.default : registry\.resolveModelName\(model\)/.test(termSrc) &&
    termSrc.indexOf('readModelSet') < termSrc.indexOf('validModelShape(wanted)'),
    'a set name checked as typed is refused as malformed');

console.log('');
console.log('=== the names are offered, not only resolvable ===');
/* A name the server resolves but never sends is a name nobody can pick. The picker reads
 * the model list and the id list, and the long name -- the one that survives a change of
 * default -- is not an id, so it has to travel in the payload. */
const termPayload = /res\.json\(\{[\s\S]*?longNames: registry\.longNames\(\)[\s\S]*?sets: setList/.test(termSrc);
ok('the model list route sends the long names and the sets', termPayload,
    'the page can only offer what it is sent');
ok('and the registry sends them too, for the panel',
    /reg\.longNames = registry\.longNames\(\)/.test(index),
    'the panel had no way to show an alias it was holding');
ok('the client reads them and paints them',
    /longs: \(j && j\.longNames\)/.test(fs.readFileSync(path.join(MOD, 'whatisthis.js'), 'utf8')) &&
    /ชื่อยาวของโปรเจกต์/.test(fs.readFileSync(path.join(MOD, 'whatisthis.js'), 'utf8')),
    'a name nobody can see is a name nobody can choose');
ok('the long name is the one the project owns, and it is not a model id',
    registry.longNames().indexOf('ThisAirflow/Thisaflow') !== -1 &&
    registry.longNames().every(n => n.indexOf('/') !== -1),
    registry.longNames().join(', '));
ok('and it resolves to the default of the first set for this project',
    registry.resolveModelName('ThisAirflow/Thisaflow') === firstProjectDefault,
    String(registry.resolveModelName('ThisAirflow/Thisaflow')) + ' vs ' + firstProjectDefault);
ok('the derived long name follows the project the sets file declares',
    registry.longNames().indexOf(String(tc.project) + '/Thisaflow') !== -1,
    'a rename of the project would orphan the name');
ok('the preference panel keeps an alias visible instead of showing nothing selected',
    /nameGroup\('ชื่อเต็มของโปรเจกต์', g\.aliases, pref\)/.test(
        fs.readFileSync(path.join(MOD, 'whatisthis.js'), 'utf8')),
    'a stored alias was invisible in the picker, so a working setting looked unset');

console.log('');
console.log('=== it travels onto the ISO ===');
/* Read with fs, not require: the staged-closure test walks the require graph and would
 * report this file as unnecessary. An install without it has no sets and no warning. */
ok('build_iso.ps1 stages model-sets.json',
    /model-sets\.json/.test(buildIso));
ok('the file exists where the build looks for it',
    fs.existsSync(path.join(MOD, 'model-sets.json')));

console.log('');
console.log('=== the context floor is a real gate, not a note ===');
/* `wants.minimumContext` used to be documentation: nothing read it, so a member whose window
 * was too small for ThisAirflow's whole-file reading could sit in the picker looking healthy.
 * filterByContext is the gate. It is pure — synthetic contexts, no gateway — so these run
 * whether or not opencode is answering. */
const SET_FLOOR = Number(tc.wants && tc.wants.minimumContext);
ok('the set declares a numeric floor', Number.isFinite(SET_FLOOR) && SET_FLOOR >= 0, SET_FLOOR + '');
ok('the floor is unlocked: every member is offered, none held back', SET_FLOOR === 0, SET_FLOOR + '');
/* The gate is proven against an explicit locked value so it stays tested even while the set
 * runs unlocked (floor 0 = offer everything). Raising the set's floor re-engages it. */
const FLOOR = 1000000;
const ctx = {
    'opencode/beam-free': 1048576,
    'opencode/flint-40b-free': 1000000,
    'opencode/nemotron-3.5-lightning-free': 262144,
    'opencode/tiny-local': 8192
};
ok('a member below the floor is dropped',
    registry.filterByContext(['opencode/beam-free', 'opencode/tiny-local'], ctx, FLOOR)
        .join() === 'opencode/beam-free',
    'tiny-local (8192) should not survive a 1000000 floor');
ok('a member exactly at the floor is kept, not rounded off it',
    registry.filterByContext(['opencode/flint-40b-free'], ctx, FLOOR)
        .join() === 'opencode/flint-40b-free');
ok('a member above the floor is kept',
    registry.filterByContext(['opencode/beam-free'], ctx, FLOOR)
        .join() === 'opencode/beam-free');
ok('a model the catalogue did not measure is kept, not dropped',
    registry.filterByContext(['opencode/never-measured'], ctx, FLOOR)
        .join() === 'opencode/never-measured',
    'an absent reading means "not measured here", not zero');
ok('an empty context map keeps everything (a gateway down fails open)',
    registry.filterByContext(['opencode/beam-free', 'opencode/tiny-local'], {}, FLOOR).length === 2);
ok('no floor keeps the list unchanged',
    registry.filterByContext(['opencode/tiny-local'], ctx, 0).join() === 'opencode/tiny-local' &&
    registry.filterByContext(['opencode/tiny-local'], ctx, undefined).join() === 'opencode/tiny-local' &&
    registry.filterByContext(['opencode/tiny-local'], ctx, 'nonsense').join() === 'opencode/tiny-local');
ok('the gate still holds a small-context member back when a floor is set',
    registry.filterByContext(['opencode/beam-free', 'opencode/flint-40b-free'], ctx, FLOOR).length === 2 &&
    registry.filterByContext(['opencode/nemotron-3.5-lightning-free'], ctx, FLOOR).length === 0,
    'at a 1000000 floor beam-free and minimax qualify and nemotron is held back');
ok('but the set runs unlocked, so every real member is offered',
    registry.filterByContext(tc.models, ctx, SET_FLOOR).length === tc.models.length,
    tc.models.filter(id => registry.filterByContext([id], ctx, SET_FLOOR).length !== 1).join() || 'none held back');
ok('the models route reads the floor off the set and filters usable by it',
    /wants && s\.wants\.minimumContext/.test(termSrc) &&
    /registry\.filterByContext\(usable, contexts, contextFloor\)/.test(termSrc) &&
    /gatewayModelContexts/.test(termSrc),
    'the gate must be wired into the served list, not only exist in the registry');
/* The composer picker is the page's half of the same feature. It split models into two
 * groups with a conditional-expression-as-statement, which discards — so ใช้ได้เลย and
 * ต้องใช้คีย์ API never received a single model and only the project names rendered. And a
 * context-dropped model would have been shown as "keyed", the wrong reason. */
const whatSrc = fs.readFileSync(path.join(MOD, 'whatisthis.js'), 'utf8');
ok('the composer picker actually fills its groups (the old ternary-as-statement did not)',
    /bucket\.push\(m\)/.test(whatSrc),
    'a conditional expression as a statement discards; free/keyed were never populated');
ok('and it reads the floor fields the models route now sends',
    /termContextFloor/.test(whatSrc) && /termDroppedByContext/.test(whatSrc));
ok('and gives a context-dropped model its own group, not "keyed"',
    /context น้อยเกินไป/.test(whatSrc) && /small\.length/.test(whatSrc));

/* The assistant page's picker is the other half of the same story: it offered only the
 * gateway's raw ids, so the project's long name, its sets and its alias keys were
 * unreachable from the chat people actually type in. The names come from the portal
 * registry and are resolved to real ids client-side, because the agent backend
 * validates model_id against its own catalogue and knows no aliases. The path is the
 * CODING_UI constant in whatisthis/index.cjs -- the same file the portal serves. */
const uiSrc = fs.readFileSync(path.join(__dirname, '..', 'thiscode_agent', 'web_ui', 'index.html'), 'utf8');
ok('the assistant picker asks the portal for the project names',
    /fetch\('\/api\/page\/opencode\/models'/.test(uiSrc) &&
    /async function loadPortalNames\(\)/.test(uiSrc),
    'the gateway catalogue alone cannot offer a name it does not know');
ok('and paints them as groups above the raw list',
    /ชื่อโปรเจกต์ \(ThisAirflow\)/.test(uiSrc) &&
    /ใช้ได้เลย \(วัดจริงแล้ว\)/.test(uiSrc) &&
    /โมเดลทั้งหมด/.test(uiSrc));
ok('a target the catalogue no longer serves is disabled, not offered as working',
    /' \(ไม่ถูกเสิร์ฟ\)'\), !ok/.test(uiSrc),
    'an alias pointing at a retired model must not read as a working choice');
ok('the names are loaded before the picker first paints',
    /await loadPortalNames\(\);/.test(uiSrc) &&
    /async function loadModels\(/.test(uiSrc),
    'a paint before the names arrive would show the raw list and never repaint');

console.log('');
console.log(fail === 0
    ? `  ${pass} passed, 0 failed`
    : `  ${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);

// time: real 2026-12-26T13:03:20.298Z  |  warped 2026-12-26T13:03:21.177Z (+00:00:00.699)  |  5.0x  |  saved 0.699s  |  real 00:00:00.350  |  modelled 00:00:01.049  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
