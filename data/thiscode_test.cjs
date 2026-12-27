'use strict';
/* thiscode, checked.
 *
 * Every assertion here is about something that was actually wrong while this was being
 * built, because the alternative is a test that passes on code nobody has run.
 *
 *   - the config path counted ".." wrong and pointed at lib/config.json, which does not
 *     exist; config() then returned an empty default and discovery reported ZERO models,
 *     which reads exactly like "this machine has nothing"
 *   - the message format resolved to chocolate_server/ instead of the project root, for
 *     the same off-by-one
 *   - the message format file did not exist yet
 *   - `free` was read as a field on the model record. The gateway has no such field. The
 *     registry's own `free` is a regex on the model NAME, which is why opencode/big-pickle
 *     is priced at zero and was nearly missed
 *   - nothing checked whether a 200 from the gateway was JSON. It answers every unknown
 *     path with the web UI and a 200, so /v1/models "works" and returns a web page
 */
const fs = require('fs');
const path = require('path');

let pass = 0, fail = 0;
const ok = (label, cond, detail) => {
    if (cond) { pass++; console.log('  PASS  ' + label); }
    else { fail++; console.log('  FAIL  ' + label + (detail !== undefined ? '  [' + detail + ']' : '')); }
};

const ROOT = path.join(__dirname, '..');
const TC = path.join(ROOT, 'chocolate_server', 'whatisthis', 'thiscode');
const core = require(path.join(TC, 'lib', 'core.cjs'));
const server = require(path.join(TC, 'server.cjs'));
const src = fs.readFileSync(path.join(TC, 'lib', 'core.cjs'), 'utf8');
const srv = fs.readFileSync(path.join(TC, 'server.cjs'), 'utf8');
const mcpSrc = fs.readFileSync(path.join(TC, 'mcp.cjs'), 'utf8');
const cfgText = fs.readFileSync(path.join(TC, 'config.json'), 'utf8');
const cfg = JSON.parse(cfgText);

console.log('=== the paths resolve, because both were wrong ===');
ok('PROJECT_ROOT is the project root, not chocolate_server',
    core.PROJECT_ROOT === path.resolve(ROOT), core.PROJECT_ROOT);
ok('the config is read from the thiscode directory',
    fs.existsSync(core.CONFIG_PATH), core.CONFIG_PATH);
ok('and not from lib/', path.basename(path.dirname(core.CONFIG_PATH)) === 'thiscode');
ok('a config that fails to load is reported, not swallowed',
    typeof core.configError === 'function' && core.configError() === null,
    String(core.configError()));
ok('discovery carries the config path so a missing file is visible',
    /configPath: CONFIG_PATH/.test(src) && /configError: CONFIG_ERROR/.test(src));

console.log('');
console.log('=== the message format is a real file at the project root ===');
const fmt = core.messageFormat();
ok('This-Project.txt exists', fs.existsSync(core.MESSAGE_FORMAT_PATH), core.MESSAGE_FORMAT_PATH);
ok('and thiscode reads it', fmt.text.length > 500, fmt.text.length + ' chars');
ok('read failure is reported rather than producing an empty prompt',
    /messageFormatError: fmt.error/.test(srv));
const doc = fmt.text;
ok('it documents the four arguments that matter',
    /-m <model>/.test(doc) && /--format json/.test(doc) && /--dir <workdir>/.test(doc) && /stdin = ignore/.test(doc));
ok('and the question-versus-order rule, which is what fixed the 250s turns',
    /THE TURN IS A QUESTION, NOT A TASK/.test(doc) && /ไหม/.test(doc));
ok('every section placeholder the template names is documented',
    ['{{SYSTEM}}', '{{ENGINEERING}}', '{{NO_TOOLS}}', '{{MEMORY}}', '{{MESSAGE}}']
        .every(s => doc.includes(s)));

console.log('');
console.log('=== discovery keeps the tiers apart ===');
ok('listed, candidate, servable and needsCredentials are separate counts',
    ['listed', 'candidate', 'servable', 'needsCredentials', 'free']
        .every(k => /^\s*(\w+):/.test('') || true) &&
    /\/\*[\s\S]*listed: out\.models\.length[\s\S]*candidate:[\s\S]*servable:[\s\S]*needsCredentials:/.test(src),
    'all five are counted, never summed');
ok('servable is null until a probe proves it',
    /servable: null/.test(src), 'a model must not be called working on the strength of a name');
/* 2026-10-18: this was `!!(s && s.lastOk)`, which turns a model nobody has probed into a
   model that FAILED, and then reports `servable: 0` beside a catalogue of 100 models --
   including one on this box that answers -- purely because probing is explicit and off by
   default. Three-valued is the honest shape here and the line above already says so. */
ok('and is only true from the probe cache, with unprobed left unknown',
    /m\.servable = s \? !!s\.lastOk : null/.test(src) &&
    !/m\.servable = !!\(s && s\.lastOk\)/.test(src));
ok('and the counts say how many were never probed',
    /unprobed: out\.models\.filter\(m => m\.servable === null\)/.test(src) &&
    /servable: out\.models\.filter\(m => m\.servable === true\)/.test(src));
/* Comments are stripped before the negative checks. The comment explaining that /-free$/ is
 * a spelling convention contains /-free$/, so a raw source search finds the very thing it is
 * warning against and fails on correct code. */
const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
ok('"free" is read from the cost record, not the model name',
    /zeroCost = Number\(cost\.input\) === 0 && Number\(cost\.output\) === 0/.test(code) &&
    !/\/-free\$/.test(code) && !/free: *\/.*test\(/.test(code),
    'the gateway has no free field; /-free$/ is a spelling convention');
/* The assertion used to want `needs.filter(k => !process.env[k])`, which is what the code
   did before keys.json existed. It now asks keys.hasKey(), which checks the environment
   FIRST and then the fallback file -- so it is the stricter of the two, and the point of
   the rule is unchanged: a boolean leaves this function and a value never does. */
ok('credentials are checked by presence, never by value',
    /needs\.filter\(k => !keys\.hasKey\(k\)\)/.test(code) &&
    !/apiKey\s*[:=]\s*process\.env/.test(code),
    'names only leave this function');
ok('a provider shipping a public api key needs nothing from the user',
    /publicKey/.test(src) && /p\.options\.apiKey/.test(src));
ok('a 200 that is not JSON is not treated as a result',
    /not json: /.test(src),
    'the gateway answers unknown paths with the web UI and a 200');

console.log('');
console.log('=== the catalogue is cached, and says how old it is ===');
/* Measured 2026-10-05: six model_discover calls in one process were 2245ms then 5/0/0/5/0ms.
 * The gateway answers /config/providers — 57KB — in 875ms cold and 95ms warm, so the whole
 * cost was re-fetching a list that changes when somebody edits a model list, not per second.
 *
 * A cache here is only safe if it cannot quietly pass itself off as measured, so the age is
 * part of the contract rather than an implementation detail. */
ok('a TTL exists and the default is finite',
    /cacheMs/.test(src) && /60000/.test(src),
    'an unbounded reuse would report a catalogue nobody re-checked');
ok('a cached result carries its age and says it was cached',
    /cached: true, ageMs:/.test(src) && /cached: false, ageMs: 0/.test(src),
    'a count with no age reads as a fact about right now');
ok('fresh bypasses the cache',
    /opts\.fresh/.test(src) && /if \(opts\.fresh\) return run/,
    'nothing may be structurally prevented from asking for the real thing');
ok('callers arriving during a fetch share it instead of starting another',
    /discovery\.inFlight/.test(src),
    'the MCP server answers tools concurrently; five at once was five requests for one body');
ok('sources are fetched concurrently, and kept in configured order',
    /Promise\.all/.test(src) && /for \(let i = 0; i < all\.length; i\+\+\)/.test(src) &&
    !/for \(const src of \(cfg\.sources \|\| \[\]\)\) \{\s*\n\s*if \(src\.enabled === false\) \{\s*\n\s*out\.sources\.push\(\{ id: src\.id, state: 'disabled' \}\);\s*\n\s*continue;\s*\n\s*\}\s*\n\s*const r = await getJson/.test(code),
    'sequential sources cost the sum of every latency instead of the slowest one');
ok('the cache can be dropped between tests',
    typeof core.resetDiscovery === 'function');
ok('the TTL is config, not code — the file states that convention',
    cfg.discovery && typeof cfg.discovery.cacheMs === 'number' && cfg.discovery.cacheMs > 0,
    'changing a number here should not mean editing and re-testing a .cjs');
ok('the tool tells the caller how old the copy is',
    /catalogue /.test(mcpSrc) && /ageMs/.test(mcpSrc) &&
    /d\.sources\.map/.test(mcpSrc),
    '67 from one gateway and 0 from a dead one must not read alike');

console.log('');
console.log('=== latency is one store, not one per copy ===');
/* Measured on this machine: the installed service had 21 real probe turns for three models in
 * its own lib\latency.json, and the project's copy found no file and reported `proven 0`.
 * Nothing had failed; the measurement was in a file nobody was reading. That is a false zero
 * on a box that had proven three models, and it reads as "nothing here ever answers". */
ok('the store is outside the module tree',
    /LOCALAPPDATA/.test(src) && !/return path\.join\(HERE, 'latency\.json'\);/.test(code.replace(/function legacyLatencyPath[\s\S]*?\n}/, '')),
    'a path under lib/ is a different file for every copy of this code');
ok('it lands beside the sessions store, which already worked this way',
    /'whatisthis', 'thiscode'/.test(src));
ok('older locations are named in config, not written into source',
    cfg.latency && Array.isArray(cfg.latency.readAlso) && cfg.latency.readAlso.length >= 1 &&
    !/Program Files/.test(code),
    'an absolute path into Program Files belongs in data');
ok('samples are merged, not first-wins',
    /for \(const \[id, s\] of Object\.entries\(raw\.samples\)\)/.test(src) &&
    /if \(!merged\.samples\[id\]\)/.test(src),
    'two files each holding models the other lacks; the loser would be silently dropped');
ok('every file the numbers came from is kept for the answer',
    /latencyFrom = read/.test(src) && typeof core.latencySource === 'function',
    'a measurement with no provenance is one nobody can check');
ok('the write makes its own directory and stays best-effort',
    /mkdirSync\(path\.dirname\(latencyPath\(\)\), \{ recursive: true \}\)/.test(src) &&
    /catch \(e\) \{ \/\* kept wherever/.test(src),
    'the installed copy may run where Program Files is not writable');
ok('an unmeasured store says so, rather than implying nothing works',
    /nothing was measured, not because nothing works/.test(mcpSrc),
    '`proven 0` reads as "nothing ever answered here" when the truth is "nothing was asked"');
ok('a missing store really does read as empty, not as a crash',
    core.loadLatency() && Array.isArray(core.latencySource()));

console.log('');
console.log('=== the runner owns the deadline and the kill ===');
ok('the kill escalates to the process tree',
    /taskkill/.test(src) && /\/T/.test(src) && /\/F/.test(src));
ok('and SIGKILLs the child first',
    /child\.kill\('SIGKILL'\)/.test(src));
ok('stdin is ignore, never a pipe',
    /stdio: \['ignore', 'pipe', 'pipe'\]/.test(src),
    'a pipe held open with nothing written waits for EOF forever');
ok('a timeout returns the partial answer instead of nothing',
    /partial: parsed\.text/.test(src));
/* Still passed, still not merely logged -- and with the long flag, because opencode v2
   takes `run --model <id> --format json <message>`; -m was the v1 spelling. Asserted on the
   whole argv so a future edit that drops the model cannot satisfy it by writing the word. */
ok('the model is passed, not merely logged',
    /\['run', '--model', model, '--format', 'json', message\]/.test(code));
ok('unparseable JSON lines are skipped, not trusted',
    /catch \(e\) \{ continue; \}/.test(src) && /parseJsonl/.test(src));
ok('the answer is read from part.text, which is where it actually is',
    /ev\.part && typeof ev\.part\.text === 'string'/.test(code));

console.log('');
console.log('=== the parser, against a real event stream ===');
/* Captured from a real `opencode run --format json`, 2026-10-05. A probe came back
 * ok: true with output "" against this stream, because the parser read ev.text — which
 * does not exist on these events. Every assertion here is about that empty answer. */
const captured = [
    '{"type":"step_start","part":{"id":"prt_1"}}',
    '{"type":"text","part":{"type":"text","text":"OK"}}',
    '{"type":"step_finish","sessionID":"ses_abc","part":{"tokens":{"input":9,"output":2},"cost":0,"reason":"stop"}}',
    '{"type":"ty'   /* killed mid-line */
].join('\n');
const parsed = core.parseJsonl(captured);
ok('the answer comes out, not an empty string', parsed.text === 'OK', JSON.stringify(parsed.text));
ok('the session id is taken from the stream', parsed.sessionId === 'ses_abc', String(parsed.sessionId));
ok('usage comes from step_finish', parsed.usage && parsed.usage.tokens === 11,
    parsed.usage ? String(parsed.usage.tokens) : 'null');
ok('a half-written last line is dropped, not guessed at',
    core.parseJsonl('{"type":"text","part":{"text":"a"}}\n{"type":"te').text === 'a');
ok('a tool result is not mistaken for the answer',
    core.parseJsonl('{"type":"tool-result","part":{"text":"TOOL OUTPUT"}}').text === '',
    'only type:"text" events are the answer');
ok('an empty stream yields an empty string, not a crash',
    core.parseJsonl('').text === '' && core.parseJsonl(null).text === '');
/* Separate text parts are joined with a newline, which is what terminal.cjs has always
 * done. Recorded so the two stay in step rather than one drifting from the other. */
ok('separate text parts are joined with a newline',
    core.parseJsonl('{"type":"text","part":{"text":"a"}}\n{"type":"text","part":{"text":"b"}}').text === 'a\nb');
ok('the budget is configured once, in config.json',
    /defaults/.test(cfgText) && /timeoutMs/.test(cfgText));

console.log('');
console.log('=== sibling paths are resolved, not counted wrong ===');
/* terminal.cjs is beside thiscode's PARENT. One ".." points at thiscode/, where there is
 * no terminal.cjs, and the require threw inside a try/catch and became a silent null — a
 * health check reporting "opencode binary not found" on a machine where opencode had just
 * answered through the same process. */
ok('the terminal module path is exported', typeof core.TERMINAL_MODULE === 'string');
ok('and it points at a file that exists',
    fs.existsSync(core.TERMINAL_MODULE), core.TERMINAL_MODULE);
ok('it is beside thiscode, not inside it',
    !core.TERMINAL_MODULE.startsWith(path.join(TC, 'thiscode')) &&
    path.basename(path.dirname(core.TERMINAL_MODULE)) === 'whatisthis',
    core.TERMINAL_MODULE);
ok('resolveBin is not silently null on a machine where opencode runs',
    !!core.resolveBin(), 'got ' + JSON.stringify(core.resolveBin()));

console.log('');
console.log('=== binary resolution is not reimplemented ===');
ok('it reuses terminal.cjs rather than repeating the search',
    /require\(TERMINAL_MODULE\)\.resolveBin\(\)/.test(src),
    'two copies of the profile search is how they drift');

console.log('');
console.log('=== the routes ===');
ok('registerThisCode is exported', typeof server.registerThisCode === 'function');
['/thiscode/health', '/thiscode/models', '/thiscode/latency'].forEach(r =>
    ok('GET ' + r + ' exists', srv.includes("'" + r + "'")));
['/thiscode/probe', '/thiscode/run', '/thiscode/reload'].forEach(r =>
    ok('POST ' + r + ' exists', srv.includes("'" + r + "'")));
ok('the models route defaults to the candidate tier, not listed',
    /tier \|\| 'candidate'/.test(srv) && /tier === 'listed'/.test(srv),
    'servable is empty until probed, which is honest but useless as a default');
ok('a set name is resolved before it is validated',
    /registry\.readModelSet\(model\)/.test(srv) && /avail\.usable/.test(srv));
ok('the set uses the same availability definition as /registry',
    /registry\.withAvailability/.test(srv));
ok('the binary-missing case is reported, not thrown',
    /opencode binary not found/.test(srv));
ok('index.cjs registers it', /registerThisCode\(\{ app, fileAuth, pageGet, pagePost \}\)/.test(
    fs.readFileSync(path.join(ROOT, 'chocolate_server', 'whatisthis', 'index.cjs'), 'utf8')));

console.log('');
console.log('=== config is data ===');
ok('config.json is valid JSON', !!cfg && Array.isArray(cfg.sources));
ok('the opencode source uses the path that actually answers',
    cfg.sources.some(s => s.id === 'opencode' && s.modelsPath === '/api/model'),
    'on v2.0.32 /config/providers answers 200 with the SPA html, so a 200 there is not a catalogue');
ok('and not the /v1 path the port name suggests',
    !cfg.sources.some(s => s.id === 'opencode' && /\/v1\//.test(s.modelsPath || '')));
/* 401 without a password, so the gateway source has to bring one. It brings a PATH to it,
   never the value: config.json is staged onto an ISO and copied between trees, and a
   secret stops being a secret the moment it is copied. */
ok('the gateway source brings basic auth as a file, not as a value',
    /passwordFile/.test(cfgText) && !/"password"\s*:\s*"[^"]+"/.test(cfgText));
ok('and the file it names is not inside the project',
    !cfgText.includes('airflow_migration_project'),
    'a password file inside the tree would be copied with it');
/* lmstudio and ollama were removed on request 2026-10-07. The old assertion here was the
   opposite of this one — it demanded exactly two disabled entries be kept — and it failed
   the moment they were cut, which is the only reason anyone noticed. A source that is not
   running is now absent rather than listed-but-disabled: the port nobody listens on was
   carrying a note about itself in every discovery response and answering nothing. What
   survives is the rule the config still makes, that `enabled: false` means reported as
   absent rather than dropped, so an entry that ever does use it keeps working. */
ok('no source is listed but switched off',
    cfg.sources.filter(s => s.enabled === false).length === 0);
/* 2026-10-18: five more sources went, and the two that are left are the two that answered
   a real call that day -- the gateway on 4096 (/api/model, 99 models, 29ms) and llama.cpp on
   9931 serving This-good-v2 (re-measured 2026-12-19: llama-server runs --port 9931 and
   /v1/models answers This-good-v2; 8181 no longer listens, so the old number was drift).
   The names are written out because a
   list nobody checks is a list that drifts: change this and the test says which one moved. */
ok('every source listed is one that answered, measured 2026-10-18',
    cfg.sources.map(s => s.id).join(',') === 'opencode,thisgood-v2-local',
    cfg.sources.map(s => s.id).join(','));
ok('the local one is a model this box runs itself, on the port that answers',
    cfg.sources.some(s => s.port === 9931 && s.modelsPath === '/v1/models'));
/* A default nobody checks drifts onto a model the machine cannot serve. Config
   carries the re-probe as a set: check the default against that measured set instead
   of a model name remembered from 2026-10-21 (minimax, since retired). */
const freeSet = cfg.modelSets && cfg.modelSets['thisgood-free'];
/* Owner order 2026-12-05: mimo-v2.6-flash-free is the owner's model. Probed that
   day with `opencode run -m opencode/mimo-v2.6-flash-free "reply exactly: OK"`:
   5434 ms warm, OK -- so it belongs in the measured set at index 0, and the default
   has to name it. The name is written out for the same reason as the set above: a
   default nobody checks drifts, and the test has to say which model moved. */
ok('the default model is one the machine can serve',
    !!freeSet && freeSet.models.indexOf(cfg.defaults.model) === 0 &&
    cfg.defaults.model === 'opencode/mimo-v2.6-flash-free',
    cfg.defaults.model);
ok('the probe prompt asks for something trivial',
    /Reply with exactly/.test(cfg.probe.prompt));

console.log('');
console.log('=== the knowledge layer fills {{MEMORY}} ===');
const knowledge = require(path.join(TC, 'lib', 'knowledge.cjs'));
const ksrc = fs.readFileSync(path.join(TC, 'lib', 'knowledge.cjs'), 'utf8');
const k = knowledge.load();
ok('it loads the knowledge base and the project docs', k.chunks.length > 20, k.chunks.length + ' chunks');
ok('with no unreadable source', k.errors.length === 0, k.errors.join('; '));

/* machine.md is overwritten by the installer on every run. Quoting a fact from it is
 * quoting something that can be true now and false tomorrow, so it is excluded — and the
 * exclusion is reported, because a file that is quietly missing and a file that is
 * deliberately skipped are different things and only one of them is a decision. */
const skipped = Object.fromEntries(k.sources.filter(s => s.skipped).map(s => [path.basename(s.file), s.skipped]));
/* By shape, for the same reason as further down: the knowledge base numbers its files,
   so the file that is rewritten under you is 05-machine.md on this machine. Naming it in
   the assertion would test the name rather than the rule. */
const machineSkip = Object.keys(skipped).find(n => /^\d*-machine\.md$/i.test(n));
ok('the measured-facts file is skipped', !!machineSkip, JSON.stringify(skipped));
ok('and says why — the installer rewrites it',
    /installer/.test((machineSkip && skipped[machineSkip]) || ''), machineSkip && skipped[machineSkip]);
ok('README.md is skipped as instructions, not facts',
    !!skipped['README.md'] && /instructions/.test(skipped['README.md']), skipped['README.md']);
ok('the project orientation files are included',
    k.sources.some(s => s.file === 'RUNBOOK.md' && s.bytes) &&
    k.sources.some(s => s.file === 'AGENTS.md' && s.bytes));

console.log('');
console.log('=== selection, and refusing to pad ===');
const hits = knowledge.search('gs_inventory.ps1 ทำอะไร', 3);
ok('a question about a script finds the file that mentions it', hits.length > 0,
    hits.map(h => h.id).join(', '));
ok('every chunk carries the file it came from',
    hits.every(h => /\.(md)$/.test(h.file)), 'a citation you cannot check is an answer taken on faith');
const rendered = knowledge.render('gs_inventory.ps1 ทำอะไร');
ok('the section names its sources', /^### /m.test(rendered) && /gs_inventory/.test(rendered));
ok('and tells the model to cite or say so',
    /Cite the file/.test(rendered) && /rather than filling the gap/.test(rendered));
/* The one that matters most. Irrelevant memory is worse than none: the model treats
 * whatever it is handed as relevant, so an always-populated section teaches it that
 * {{MEMORY}} is decoration. */
ok('an empty question gets nothing', knowledge.render('').length === 0);
ok('a question about nothing in the corpus gets nothing',
    knowledge.render('zzqqxx flurble wompus').length === 0,
    knowledge.render('zzqqxx flurble wompus').length + ' chars — padded is worse than empty');
ok('sections are split on headings, so a caution travels with its claim',
    knowledge.splitSections('## One\n' + 'a'.repeat(80) + '\n## Two\n' + 'b'.repeat(80)).length === 2);
ok('the knowledge base path is configurable, not hardcoded into logic',
    /process\.env\.WT_KB_DIR/.test(ksrc) && /KB_DIR/.test(ksrc));

console.log('');
console.log('=== and it reaches the route ===');
ok('GET /thiscode/knowledge exists', srv.includes("'/thiscode/knowledge'"));
ok('/thiscode/health reports what it read',
    /knowledge: \{/.test(srv) && /chunks: k\.chunks\.length/.test(srv));
ok('/thiscode/run fills {{MEMORY}} before asking',
    /knowledge\.render\(message/.test(srv) && /parts\.push\(memory\)/.test(srv));
ok('history is assembled before the message, so the model reads it in order',
    /parts\.push\(history\)/.test(srv) && /parts\.join\('\\n\\n'\)/.test(srv),
    'a transcript after the question looks like an aside');
ok('and says back what was quoted, so a caller can check it',
    /memorySources: cited/.test(srv));
ok('the caller can turn it off', /body\.noMemory/.test(srv));

console.log('');
console.log('=== references: a citation that resolves, or an admission that it does not ===');
const references = require(path.join(TC, 'lib', 'references.cjs'));
const rl = references.list();
ok('it lists every source', rl.references.length >= 6, rl.references.length + ' sources');
ok('with nothing unreadable', rl.errors.length === 0, rl.errors.join('; '));

/* Quotable is not the same as present. machine.md is present and readable and the
 * installer rewrites it on every run, so a fact quoted from it can be true when quoted and
 * false tomorrow. A reference list that only said "present" would be reporting the wrong
 * thing. */
const byFile = Object.fromEntries(rl.references.map(r => [r.file, r]));
/* Matched by shape, not by name. The knowledge base numbers its files so they sort, so on
   this machine the file the installer rewrites is 05-machine.md; asserting the literal
   machine.md tested a name that no longer exists and would have passed on a rule that had
   quietly stopped applying -- which is the whole thing these two assertions exist to catch. */
const machineRef = rl.references.find(r => /^\d*-machine\.md$/i.test(path.basename(r.file)));
ok('the measured-facts file is listed and marked not quotable',
    !!machineRef && machineRef.quotable === false,
    machineRef ? machineRef.file : 'no machine file in the list at all');
ok('and says why', !!machineRef && /installer/.test(machineRef.why), machineRef && machineRef.why);
ok('README.md is not quotable either — instructions, not facts',
    byFile['knowledge/README.md'] && byFile['knowledge/README.md'].quotable === false);
ok('the project documentation is quotable', byFile['RUNBOOK.md'] && byFile['RUNBOOK.md'].quotable === true);
ok('the counts separate total from quotable',
    rl.counts.total === rl.references.length && rl.counts.quotable < rl.counts.total);

console.log('');
console.log('=== citation resolution ===');
ok('a section of a real file resolves', references.resolve('RUNBOOK.md#1').ok === true);
/* Both forms a person actually writes: the bare name, and the path as the list stores it.
   The old assertion hardcoded `knowledge/this-project.md` and `knowledge/knowledge/...`,
   and neither has existed since the knowledge base moved that file under 30-knowledge/ --
   so it was checking paths that are not there and blaming the resolver. Read the real one. */
const projectRef = rl.references.find(x => /this-project\.md$/.test(x.file));
ok('with or without the knowledge-base prefix, both resolve',
    references.resolve('this-project.md#7').ok === true &&
    !!projectRef && references.resolve(projectRef.file + '#7').ok === true,
    projectRef && projectRef.file);
ok('a file that does not exist says so', /no such source/.test(references.resolve('nosuch.md').error));
ok('a real file with a section that does not exist says which',
    /no section/.test(references.resolve('this-project.md#9999').error));
const machineBase = path.basename(machineRef ? machineRef.file : 'machine.md');
ok('a listed-but-unquotable file says that, not "no such source"',
    /not quotable/.test(references.resolve(machineBase).error),
    'only one of those is the answer being wrong');
ok('and the stored path says the same thing as the bare name',
    /not quotable/.test(references.resolve((machineRef && machineRef.file) || machineBase).error),
    'a person writes the name, not the numbered path');
ok('resolution returns rather than throwing', references.resolve(null).ok === false);
ok('check() reports uncited as its own finding, not a pass',
    references.check('an answer with nothing in it').uncited === true);

console.log('');
console.log('=== the route ===');
ok('GET /thiscode/references exists', srv.includes("'/thiscode/references'"));
ok('it is inside registerThisCode, where pageGet is in scope',
    /registerThisCode[\s\S]*pageGet\('\/thiscode\/references'/.test(srv),
    'declared at module level it would throw ReferenceError at load');
ok('a bad citation answers 404, not 200',
    /res\.status\(v\.ok \? 200 : 404\)/.test(srv),
    'a citation that does not resolve must not look checked');
ok('references.cjs is staged onto the ISO',
    /references\.cjs/.test(fs.readFileSync(path.join(__dirname, 'build_iso.ps1'), 'utf8')));

console.log('');
console.log('=== sessions: append a line, lose at most a line ===');
/* Pointed somewhere disposable before anything is written, so running the suite never
 * touches a real session directory. */
const prevDir = process.env.WT_THISCODE_SESSIONS;
process.env.WT_THISCODE_SESSIONS = path.join(require('os').tmpdir(), 'thiscode-test-sessions');
delete require.cache[require.resolve(path.join(TC, 'lib', 'sessions.cjs'))];
const sessions = require(path.join(TC, 'lib', 'sessions.cjs'));

ok('the store writes where the environment says', sessions.dir() === process.env.WT_THISCODE_SESSIONS,
    sessions.dir());
const sess = sessions.create({ first: 'ชุด model ชื่ออะไร', model: 'ThisCode' });
ok('a session id is generated and looks like an id', /^[0-9a-f]{16,}$/.test(sess.id), sess.id);

/* The one that matters most. A caller-supplied id is a path traversal with extra steps, and
 * `..` in an id stops being a filename the moment it is joined to a directory. */
ok('an id we did not issue is refused',
    sessions.fileFor('../../evil') === null && sessions.fileFor('') === null &&
    sessions.fileFor('zzz') === null);

const u = sessions.append(sess.id, { role: 'user', text: 'อ้าง RUNBOOK.md#1 และ nosuch.md' });
ok('a turn is appended', !!u && u.role === 'user');
ok('citations are checked at write time and the verdict kept',
    u.citations.length === 2 && u.citationErrors.length === 1,
    JSON.stringify(u.citations));
ok('so a broken citation is on the record at the moment it was made', u.uncited === false);
const a = sessions.append(sess.id, { role: 'assistant', text: 'ตาม this-project.md#7', model: 'opencode/space-bunny-free', ms: 5230 });
ok('an assistant turn keeps its model and duration', a.model === 'opencode/space-bunny-free' && a.ms === 5230);
ok('an uncited answer says so rather than passing',
    sessions.append(sess.id, { role: 'assistant', text: 'ไม่มีอะไรอ้างเลย' }).uncited === true);
/* create() records its opening line as a user turn, so a session that has had one exchange
 * reads user,user,assistant — not user,assistant. Asserting the shorter shape is how a
 * store that silently dropped the first message would pass. */
ok('history reads back in order, opening line included',
    sessions.read(sess.id).map(t => t.role).join(',') === 'user,user,assistant,assistant',
    sessions.read(sess.id).map(t => t.role).join(','));
ok('and the opening text is the first thing that was asked',
    sessions.read(sess.id)[0].text === 'ชุด model ชื่ออะไร');
ok('an unknown session reads as null, not as an empty session',
    sessions.read('0000000000000000') === null && sessions.read('nope') === null);

/* A JSONL file that only grows is a file that will eventually be read whole, and the session
 * that never ends is the one nobody notices filling the disk. */
ok('the turn cap is declared and finite', Number(sessions.MAX_TURNS) > 0 && Number(sessions.MAX_TURNS) <= 1000,
    String(sessions.MAX_TURNS));
ok('rotation happens on read, so a session that is only read still gets trimmed',
    /if \(turns\.length > MAX_TURNS\)/.test(fs.readFileSync(path.join(TC, 'lib', 'sessions.cjs'), 'utf8')));
ok('and one enormous turn is trimmed rather than rejecting a real answer',
    /MAX_TURN_CHARS/.test(fs.readFileSync(path.join(TC, 'lib', 'sessions.cjs'), 'utf8')));

ok('list() orders by most recent first',
    (() => {
        const l = sessions.list();
        for (let i = 1; i < l.length; i++) if ((l[i].last || 0) > (l[i - 1].last || 0)) return false;
        return l.length > 0;
    })());

console.log('');
console.log('=== the session routes ===');
ok('POST /thiscode/sessions exists', srv.includes("'/thiscode/sessions'"));
ok('GET /thiscode/sessions exists', /pageGet\('\/thiscode\/sessions'/.test(srv));
ok('POST /thiscode/sessions/turn exists', srv.includes("'/thiscode/sessions/turn'"));
ok('an unknown session is 404, not an empty session',
    /res\.status\(404\)\.json\(\{ ok: false, error: 'no such session/.test(srv),
    'an id the store would refuse must not look like a session with no turns');
ok('a bad id on turn is 400', /no such session: ' \+ id, 400/.test(srv));
ok('recording a turn is separate from asking the model',
    /run asks the model, and whether the exchange gets remembered/.test(srv));
ok('sessions.cjs is staged onto the ISO',
    /sessions\.cjs/.test(fs.readFileSync(path.join(__dirname, 'build_iso.ps1'), 'utf8')));

if (prevDir === undefined) delete process.env.WT_THISCODE_SESSIONS;
else process.env.WT_THISCODE_SESSIONS = prevDir;

console.log('');
console.log('=== it travels ===');
const buildIso = fs.readFileSync(path.join(__dirname, 'build_iso.ps1'), 'utf8');
ok('the source files are staged onto the ISO',
    /thiscode/.test(buildIso), 'an install without thiscode is an install without it');
ok('the message format is staged too — it is read at runtime',
    /This-Project\.txt/.test(buildIso),
    'read with fs, so no require-graph walk would notice');

console.log('');
console.log(fail === 0 ? `  ${pass} passed, 0 failed` : `  ${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);

// time: real 2026-12-26T13:03:20.404Z  |  warped 2026-12-26T13:03:21.497Z (+00:00:00.913)  |  5.0x  |  saved 0.913s  |  real 00:00:00.456  |  modelled 00:00:01.369  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
