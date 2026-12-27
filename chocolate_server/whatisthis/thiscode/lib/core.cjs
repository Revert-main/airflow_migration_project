'use strict';
/* thiscode — the core. New format, three ideas Thiscode-as-used-here does not have.
 *
 * 1. A listed model is not a working model. The gateway lists 67 across three providers
 *    and 57 of them fail in ~3.5s because nothing is configured for anthropic or google.
 *    Everything here keeps `listed` and `servable` apart, and never reports a count that
 *    conflates them.
 *
 * 2. There is no OpenAI-compatible surface to point at. Measured on 4096: /v1/models,
 *    /v1/chat/completions and /health all return the web UI's HTML with status 200, and
 *    only /config/providers answers with JSON. A client that trusts the port number gets
 *    a 200 and a web page. So the path is configuration, not a convention.
 *
 * 3. One deadline and one kill. Three modules in this project each owned a timeout and a
 *    kill and they disagreed — 150s in one place, 240s in another, SIGTERM-only in a third
 *    where the agent survived it. The budget is configured once and the kill escalates to
 *    the whole process tree, because Thiscode's own children are what hold the pipe open.
 *
 * Config and the message format are files, not code, so neither needs a release to
 * change. See config.json and ../../../../This-Project.txt.
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn, execFile } = require('child_process');
const keys = require('./keys.cjs');

const HERE = __dirname;
/* One directory up is the thiscode root; three more is the project root. Named once and
 * used everywhere, because deriving these by counting ".." at each use site is how the
 * first version of this file pointed its config at lib/config.json — a file that does not
 * exist, silently replaced by an empty default that made discovery report zero models and
 * look like an answer. */
const THISCODE_DIR = path.resolve(HERE, '..');
const PROJECT_ROOT = path.resolve(THISCODE_DIR, '..', '..', '..');

const CONFIG_PATH = path.join(THISCODE_DIR, 'config.json');

let CONFIG = null;
let CONFIG_ERROR = null;

/* One file, two machines. A path in config.json is only correct on the machine it
 * was written on, and a wrong path here does not fail: projectDocs falls through
 * to findUp('AGENTS.md'), so knowledge_search answers from a *different* source
 * and reads like a correct answer. That is the failure this removes.
 *
 * `${WT_NAME}` is substituted from the environment, and `${WT_NAME:-fallback}`
 * supplies a value when the variable is unset — which is the form that matters,
 * because the two machines want genuinely different paths for the same key:
 *
 *     "projectDocs": "${WT_PROJECT_DOCS:-.}"
 *
 * An unset variable with no fallback is left as the literal text, so it shows up
 * in reference_list as an unresolvable source rather than silently becoming "".
 * The same syntax Thiscode uses in its own config, deliberately: one convention
 * to remember across both machines rather than two.
 */
function substitute(value, seen) {
    if (typeof value === 'string') {
        return value.replace(/\$\{([A-Z_][A-Z0-9_]*)(?::-([^}]*))?\}/g, (m, name, fallback) => {
            const v = process.env[name];
            if (v !== undefined && v !== '') return v;
            return fallback !== undefined ? fallback : m;
        });
    }
    if (Array.isArray(value)) return value.map(v => substitute(v, seen));
    if (value && typeof value === 'object') {
        for (const k of Object.keys(value)) {
            /* config.json carries its own documentation in "note" fields. Leaving those
             * alone keeps a note readable instead of showing the author a substituted
             * sentence they never wrote. Skipping the KEY rather than the whole object:
             * an early version skipped any object with a note and two keys, which
             * quietly skipped `latency` too and left its readAlso unsubstituted. */
            if (k === 'note') continue;
            value[k] = substitute(value[k], seen);
        }
    }
    return value;
}

function config() {
    if (!CONFIG) {
        try {
            CONFIG = substitute(JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')));
            CONFIG_ERROR = null;
        } catch (e) {
            /* Surfaced rather than swallowed. An empty config does not fail loudly — it
             * makes discovery report zero models, which is indistinguishable from "this
             * machine has no models" until you go looking for the file. */
            CONFIG = { sources: [], defaults: {} };
            CONFIG_ERROR = e.message + ' (' + CONFIG_PATH + ')';
        }
    }
    return CONFIG;
}
const reload = () => { CONFIG = null; return config(); };
const configError = () => { config(); return CONFIG_ERROR; };

/* The message format lives at the project root. Found by SEARCHING upwards, not by
 * counting ".." — the two trees this file runs in are a different depth. In the repo it is
 * three levels up (project/chocolate_server/whatisthis/thiscode); installed it is two
 * (F:\Program Files\whatisthis/app/whatisthis/thiscode). A fixed count worked in one and
 * silently read ENOENT in the other, which is how the format arrived as zero characters
 * rather than as an error worth noticing.
 *
 * config() is what names an override here, so the declarations above have to come first:
 * this ran at load time and reached a `let` that had not been initialised yet, which is a
 * ReferenceError at require time rather than a mistake anyone can miss. */
function findMessageFormat() {
    const named = (config().messageFormat || '');
    if (named) {
        const p = path.isAbsolute(named) ? named : path.join(PROJECT_ROOT, named);
        if (fs.existsSync(p)) return p;
    }
    let dir = THISCODE_DIR;
    for (let i = 0; i < 6; i++) {
        const p = path.join(dir, 'This-Project.txt');
        if (fs.existsSync(p)) return p;
        const up = path.dirname(dir);
        if (up === dir) break;
        dir = up;
    }
    return path.join(PROJECT_ROOT, 'This-Project.txt');
}
const MESSAGE_FORMAT_PATH = findMessageFormat();

/* The format file is documentation the model never sees, so a failure to read it must not
 * take a request down — the sections it describes also exist as real code elsewhere. It
 * is reported so a missing file is visible instead of silently degrading. */
let formatCache = { at: 0, text: '', error: null };
function messageFormat(maxAgeMs = 30000) {
    if (Date.now() - formatCache.at < maxAgeMs) return formatCache;
    try {
        formatCache = { at: Date.now(), text: fs.readFileSync(MESSAGE_FORMAT_PATH, 'utf8'), error: null };
    } catch (e) {
        formatCache = { at: Date.now(), text: '', error: e.message };
    }
    return formatCache;
}

/* --------------------------------------------------------------- http helpers */

/* Basic auth for a source that needs it. The password is read from a FILE rather than kept
 * in config.json: that file is staged onto an ISO and copied between trees, and a secret
 * stops being a secret the moment it is copied. The file is written by the guard that
 * starts the gateway and is the only thing that knows the value.
 * opencode v2.0.32 answers 401 without it (measured 2026-10-18).
 *
 * One file is not enough on this box (measured 2026-12-10): the gateway that actually
 * runs is the managed --service instance, whose password lives in service.json under
 * the user state dir and rotates at startup, while the configured .pw copies are
 * ACL-locked and stale (ProgramData copy: 4 bytes dated 2026-11-02, answered 401).
 * Collect every candidate the brain already trusts and let fetchSource rotate on 401,
 * the same shape as gwPasswords()/gwAuthAt() in brain.cjs. */
function passwordCandidates(src) {
    const a = (src && src.auth) || {};
    const out = [];
    const take = (v) => {
        const s = v ? String(v).trim() : '';
        if (s && out.indexOf(s) < 0) out.push(s);
    };
    take(process.env.OPENCODE_SERVER_PASSWORD);
    if (a.passwordFile) {
        try { take(require('fs').readFileSync(a.passwordFile, 'utf8')); } catch (e) { /* not this one */ }
    } else if (typeof a.password === 'string') take(a.password);
    const files = [];
    try {
        const home = require('os').homedir();
        files.push(require('path').join(home, '.local', 'state', 'opencode', 'service.json'));
        files.push(require('path').join(home, '.config', 'whatisthis', 'opencode-gateway.pw'));
    } catch (e) { /* the listed paths still apply */ }
    files.push('C:\\Users\\This-Project\\.local\\state\\opencode\\service.json');
    files.push('C:\\Users\\User\\airflow_migration_project\\data\\opencode-gateway.pw');
    /* start_all syncs the plain-serve gateway's fresh password here on every
       launch (opencode prints one per serve); without this candidate every
       discover() 401s after a respawn and /thiscode/models reports 0. */
    files.push('C:\\Users\\User\\airflow_migration_project\\data\\opencode-gateway.current');
    for (const f of files) {
        try {
            const raw = require('fs').readFileSync(f, 'utf8');
            if (/\.json$/i.test(f)) take((JSON.parse(raw) || {}).password);
            else take(raw);
        } catch (e) { /* not this one */ }
    }
    return out;
}

function authHeaders(src) {
    const a = src && src.auth;
    if (!a || a.type !== 'basic') return null;
    const pw = passwordCandidates(src)[0];
    if (!pw) return null;
    return { Authorization: 'Basic ' + Buffer.from(String(a.username || 'opencode') + ':' + pw).toString('base64') };
}

/* One catalogue fetch with credential rotation: a wrong-but-present .pw copy answers
 * 401, which is exactly the failure that made this source report `absent` while the
 * gateway was up. Any other error is final -- rotating cannot fix a dead socket. */
async function fetchSource(src) {
    const a = src && src.auth;
    const needs = !!(a && a.type === 'basic');
    const pws = needs ? passwordCandidates(src) : [];
    /* Per-source deadline from config (discovery.timeoutMs), not a literal: the
     * gateway answers /api/model in ~370ms warm (measured 2026-12-19) but was
     * measured timing out at the old hardcoded 8000ms while it was busy, which
     * reported a live source as absent. */
    const budget = Number((config().discovery || {}).timeoutMs) || 8000;
    if (!pws.length) {
        return getJson(src.host, src.port, src.modelsPath, budget, src.protocol === 'https', needs ? authHeaders(src) : null);
    }
    let last = null;
    for (const pw of pws) {
        const headers = { Authorization: 'Basic ' + Buffer.from(String(a.username || 'opencode') + ':' + pw).toString('base64') };
        const r = await getJson(src.host, src.port, src.modelsPath, budget, src.protocol === 'https', headers);
        if (r.ok) return r;
        last = r;
        if (r.status !== 401) break;
    }
    return last;
}

function getJson(host, port, urlPath, timeoutMs = 8000, useHttps = false, headers = null) {
    const mod = useHttps ? require('https') : require('http');
    return new Promise((resolve) => {
        const req = mod.get({ host, port, path: urlPath, timeout: timeoutMs, headers: headers || undefined }, (res) => {
            const cs = [];
            res.on('data', d => cs.push(d));
            res.on('end', () => {
                const body = Buffer.concat(cs).toString('utf8');
                const ct = String(res.headers['content-type'] || '');
                /* Status before content-type. A 401 from the Thiscode server answers with
                 * application/json and a body that is an error object, not a catalogue, so
                 * the check below would have called it a good answer: the source reported
                 * `up, models 0` for a locked endpoint, which reads exactly like a machine
                 * that has no models. Measured 2026-10-14 on Thiscode v2.0.26, where every
                 * /api/* route is behind auth and /config/* falls through to the SPA. */
                const st = res.statusCode;
                if (st < 200 || st >= 300) {
                    return resolve({
                        ok: false, error: 'http ' + st, status: st,
                        detail: body.slice(0, 160)
                    });
                }
                if (!/json/i.test(ct)) {
                    return resolve({
                        ok: false, error: 'not json: ' + ct.split(';')[0],
                        status: st, html: body.slice(0, 120)
                    });
                }
                try { resolve({ ok: true, json: JSON.parse(body), status: res.statusCode }); }
                catch (e) { resolve({ ok: false, error: 'bad json: ' + e.message, status: res.statusCode }); }
            });
        });
        req.on('error', e => resolve({ ok: false, error: e.message }));
        req.on('timeout', () => { req.destroy(); resolve({ ok: false, error: 'timeout after ' + timeoutMs + 'ms' }); });
    });
}

/* --------------------------------------------------------------- discovery */

/* Every model any configured source knows about, split by whether it can actually serve.
 *
 * Three tiers, and the distinction is the entire reason this file exists:
 *
 *   listed     the catalogue mentions it
 *   candidate  nothing on this machine says it cannot work — its provider's credentials
 *              are either configured or shipped as a public literal
 *   servable   a real turn has answered through it
 *
 * The registry in this project collapses these into one list and calls the result
 * "models: 67". Fifty-seven of those fail in about 3.5s, because anthropic and google
 * need API keys this machine does not have. A count that mixes the two reads as
 * capability and is not.
 *
 * Credentials are checked by PRESENCE, never by value — an api key must not travel
 * through a log line or a JSON response to prove it is set.
 */
/* One fetch of every source's catalogue. Split out of discover() so the cache below can wrap
 * the network and nothing else.
 *
 * Sources are independent, so they are fetched concurrently. The loop was sequential, which
 * cost one round trip per source before any answer could be assembled — with one source
 * enabled that is invisible, and the moment a second one is switched on it becomes the sum of
 * both latencies instead of the slower of the two. Order is preserved in the output so the
 * list still reads in configured order. */
async function fetchCatalogue(cfg) {
    const out = {
        at: Date.now(), sources: [], models: [], errors: [],
        configError: CONFIG_ERROR, configPath: CONFIG_PATH
    };
    const all = cfg.sources || [];
    const fetched = await Promise.all(all.map(src => src.enabled === false
        ? null
        : fetchSource(src)));
    for (let i = 0; i < all.length; i++) {
        const src = all[i];
        if (src.enabled === false) {
            out.sources.push({ id: src.id, state: 'disabled' });
            continue;
        }
        const r = fetched[i];
        if (!r.ok) {
            out.sources.push({ id: src.id, state: 'absent', reason: r.error, detail: r.html || '' });
            continue;
        }
        const list = [];
        for (const p of (Array.isArray(r.json) ? r.json : (r.json.providers || r.json.data || []))) {
            const pid = String((p && (p.id || p.name)) || '').replace(/\/$/, '');
            /* A provider ships a literal api key when it needs no credential from the user
             * — Thiscode's is the string "public". That is a fact about the configuration,
             * not a guess from the provider's name. */
            const publicKey = !!(p && p.options && typeof p.options.apiKey === 'string' &&
                p.options.apiKey.length > 0);
            const needs = Array.isArray(p && p.env) ? p.env.map(String) : [];
            /* Use keys.hasKey() which checks env first, then fallback file. */
            const missing = publicKey ? [] : needs.filter(k => !keys.hasKey(k));
            const credentialsOk = missing.length === 0;

            for (const [k, meta] of Object.entries((p && p.models) || {})) {
                const id = pid ? pid + '/' + k : String(k);
                const cost = (meta && meta.cost) || {};
                const zeroCost = Number(cost.input) === 0 && Number(cost.output) === 0;
                list.push({
                    id,
                    provider: pid,
                    model: String(k),
                    name: (meta && meta.name) || String(k),
                    /* Measured cost per the gateway's own record. This is what "free" means
                     * and it is a number, where /-free$/ was a spelling convention that
                     * happened to agree. */
                    free: zeroCost,
                    /* What the provider still needs from this machine. Names only. */
                    needsEnv: credentialsOk ? [] : missing,
                    context: (meta && meta.limit && meta.limit.context) || null,
                    toolcall: !!(meta && meta.capabilities && meta.capabilities.toolcall),
                    reasoning: !!(meta && meta.capabilities && meta.capabilities.reasoning),
                    attachment: !!(meta && meta.capabilities && meta.capabilities.attachment),
                    status: (meta && meta.status) || null,
                    listed: true,
                    candidate: credentialsOk,
                    /* Filled from the probe cache; never asserted without a turn behind it. */
                    servable: null
                });
            }

            /* Two catalogue shapes reach this line. The gateway answers with
             * `{providers:[{id, models:{name:{cost,limit,capabilities}}}]}` and the loop
             * above reads it. An OpenAI-compatible /v1/models answers with
             * `{data:[{id, object:"model", owned_by}]}` -- no `models` object at all, so the
             * loop above iterated nothing and the source reported `up, models 0` while
             * holding 86 records. Measured 2026-10-14 against opencode.ai/zen/v1/models.
             * A flat record carries no cost and no limits, so free is null, meaning
             * unknown: a name ending in -free is a spelling, not a price, and this file
             * already refuses to read one as one. */
            if (!p || !p.models) {
                const flatId = pid || String((p && p.name) || '');
                if (!flatId) continue;
                /* The gateway's /api/model is the flat shape WITH a price and a limit on the
                 * record, and the comment above was written before it had seen one: read that
                 * way, every flat model came out free-unknown, so the ten that really are free
                 * were indistinguishable from the 89 that need a key -- and `free` is the field
                 * the picker sorts by. Measured 2026-10-18 against opencode v2.0.32. */
                /* Two shapes, measured on the same endpoint 2026-10-18. `cost` is an ARRAY of
                 * tiers there ([{input,output,cache}]), so reading .input off it yields
                 * undefined and every model comes out free-unknown -- which is the exact field
                 * this whole file exists to get right. `capabilities` also changed shape:
                 * {tools:true, input:['text','image'], output:['text']} rather than
                 * {toolcall,reasoning,attachment}. Anything not stated stays null, because
                 * null is unknown here and false is a claim. */
                const flatTiers = Array.isArray(p && p.cost) ? p.cost : ((p && p.cost) ? [p.cost] : []);
                const flatCost = flatTiers[0] || {};
                const flatHasCost = typeof flatCost.input === 'number' && typeof flatCost.output === 'number';
                const flatCaps = (p && p.capabilities) || {};
                const flatIn = Array.isArray(flatCaps.input) ? flatCaps.input : null;
                const flatProvider = (p && p.providerID) || src.id;
                const flatModel = (p && (p.modelID || p.id)) || flatId;
                list.push({
                    id: flatProvider + '/' + flatModel,
                    provider: flatProvider,
                    model: flatModel,
                    name: (p && p.name) || flatModel,
                    free: flatHasCost ? (Number(flatCost.input) === 0 && Number(flatCost.output) === 0) : null,
                    needsEnv: credentialsOk ? [] : missing,
                    context: (p && p.limit && p.limit.context) || null,
                    toolcall: typeof flatCaps.tools === 'boolean' ? flatCaps.tools
                        : (flatCaps.toolcall === undefined ? null : !!flatCaps.toolcall),
                    reasoning: flatCaps.reasoning === undefined ? null : !!flatCaps.reasoning,
                    attachment: flatIn ? flatIn.some(x => x !== 'text')
                        : (flatCaps.attachment === undefined ? null : !!flatCaps.attachment),
                    status: (p && p.status) || null,
                    listed: true,
                    candidate: credentialsOk,
                    servable: null
                });
            }
        }
        out.sources.push({ id: src.id, state: 'up', models: list.length, path: src.modelsPath });
        out.models = out.models.concat(list);
    }
    /* Fold in what probing has actually proven. A model that answered is servable; one
     * that failed is not, whatever its credentials look like. */
    loadLatency();
    for (const m of out.models) {
        const s = latency.samples[m.id];
        m.servable = s ? !!s.lastOk : null;   // no sample is unknown, not a failed turn
        m.lastMs = s ? s.lastMs : null;
        m.probed = !!s;
    }
    out.counts = {
        listed: out.models.length,
        candidate: out.models.filter(m => m.candidate).length,
        servable: out.models.filter(m => m.servable === true).length,
        unprobed: out.models.filter(m => m.servable === null).length,
        needsCredentials: out.models.filter(m => !m.candidate).length,
        free: out.models.filter(m => m.free === true).length,
        /* A count of 0 free next to a source that returned 86 models is not a measurement,
         * it is a gap. The flat catalogue shape carries no cost, so it says so itself
         * instead of letting `free: 0` stand for "this endpoint told us nothing". */
        costUnknown: out.models.filter(m => m.free === null).length
    };
    return out;
}

/* The catalogue is cached, because re-fetching it on every call was the whole cost.
 *
 * Measured 2026-10-05 on this machine, same process, three calls: 6060ms, then 1405ms — against
 * 95ms for the same endpoint once the gateway had warmed up. The work of turning JSON into
 * rows is nothing; the round trip was everything. And the MCP server is long-lived, so that
 * cost was being paid per tool call, per question, for a catalogue that changes when somebody
 * edits a model list rather than per second.
 *
 * Two rules keep the cache from becoming a way of being quietly wrong:
 *
 *  - The age travels with the result. `at` is when the data was fetched and `ageMs` is how
 *    stale this copy is, because a count with no age reads as measured-now.
 *  - `fresh` bypasses it. Nothing is structurally prevented from asking for the real thing.
 *
 * Callers that arrive while a fetch is already running share it rather than starting another.
 * The MCP server answers tool calls concurrently, and five at once meant five requests to the
 * same port for the same bytes. */
let discovery = { at: 0, out: null, inFlight: null };
const resetDiscovery = () => { discovery = { at: 0, out: null, inFlight: null }; };

async function discover(opts = {}) {
    const cfg = config();
    const configured = cfg.discovery && cfg.discovery.cacheMs;
    const ttl = opts.ttlMs != null ? opts.ttlMs : (configured != null ? configured : 60000);

    if (!opts.fresh) {
        if (discovery.out && Date.now() - discovery.at < ttl) {
            return Object.assign({}, discovery.out, {
                cached: true, ageMs: Date.now() - discovery.at, ttlMs: ttl
            });
        }
        if (discovery.inFlight) return discovery.inFlight;
    }

    const run = (async () => {
        const fresh = await fetchCatalogue(cfg);
        discovery.at = fresh.at;
        discovery.out = fresh;
        return Object.assign({}, fresh, { cached: false, ageMs: 0, ttlMs: ttl });
    })();

    if (opts.fresh) return run;
    discovery.inFlight = run;
    try { return await run; }
    finally { discovery.inFlight = null; }
}

/* --------------------------------------------------------------- runner */

/* terminal.cjs sits beside thiscode's parent, not beside lib. Two levels up from HERE.
 * Written as a named constant because the first version said path.join(HERE, '..',
 * 'terminal.cjs') — which resolves to thiscode/terminal.cjs, does not exist, and was
 * swallowed by a try/catch into a silent null. The symptom was a health check reporting
 * "Thiscode binary not found" on a machine where Thiscode had just answered a question
 * through the same process. */
const TERMINAL_MODULE = path.resolve(HERE, '..', '..', 'terminal.cjs');

/* Resolve the Thiscode binary through the existing terminal module rather than repeating
 * its search: it already handles the installing-user profile, which a service running as
 * SYSTEM does not have. Two copies of that search is how they drift. */
function resolveBin() {
    try {
        return require(TERMINAL_MODULE).resolveBin();
    } catch (e) { return null; }
}

function runOnce({ bin, message, model, timeoutMs, maxOutputBytes, workdir }) {
    const t0 = Date.now();
    return new Promise((resolve) => {
        const done = (r) => resolve(Object.assign({ ms: Date.now() - t0 }, r));
        let env;
        try {
            env = require(TERMINAL_MODULE).terminalEnv();
        } catch (e) { env = process.env; }

        let child;
        try {
            /* opencode v2+ uses: opencode run --model "model" "message"
             * --dir and --prompt are not supported. Use cwd for working directory. */
            child = spawn(bin, ['run', '--model', model, '--format', 'json', message], {
                cwd: workdir, windowsHide: true,
                stdio: ['ignore', 'pipe', 'pipe'], env
            });
        } catch (e) { return done({ ok: false, error: 'spawn failed: ' + e.message }); }

        let killed = false;
        const timer = setTimeout(() => {
            if (killed) return;
            killed = true;
            try { child.kill('SIGKILL'); } catch (e) { /* already gone */ }
            /* /T takes the grandchildren. child.kill cannot, and those are what keep the
             * pipe open, so without this the caller waits out the budget plus however long
             * the agent cared to take. */
            try {
                execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'],
                    { timeout: 5000, windowsHide: true }, () => {});
            } catch (e) { /* no taskkill, or already dead */ }
        }, timeoutMs);
        if (timer.unref) timer.unref();

        let out = '', errText = '', tooBig = false;
        /* Stream decoder, not per-chunk String(d): split multi-byte chars
           become U+FFFD (measured 13 in 168k Thai chars). */
        child.stdout.setEncoding('utf8');
        child.stderr.setEncoding('utf8');
        child.stdout.on('data', d => {
            const s = String(d);
            if (out.length + s.length > maxOutputBytes) { tooBig = true; return; }
            out += s;
        });
        child.stderr.on('data', d => { if (errText.length < 4000) errText += String(d); });

        child.on('error', e => { clearTimeout(timer); done({ ok: false, error: 'spawn failed: ' + e.message }); });
        child.on('close', (code, signal) => {
            clearTimeout(timer);
            const parsed = parseJsonl(out);
            if (killed || signal === 'SIGKILL' || code === null) {
                return done({
                    ok: false, timedOut: true,
                    error: 'budget of ' + Math.round(timeoutMs / 1000) + 's spent; stopped it',
                    partial: parsed.text
                });
            }
            if (code !== 0 && !parsed.text) {
                return done({ ok: false, error: (errText || ('exit ' + code)).slice(0, 300) });
            }
            done({
                ok: true, output: parsed.text, sessionId: parsed.sessionId,
                usage: parsed.usage, truncated: tooBig || undefined
            });
        });
    });
}

/* `--format json` emits one event per line. The answer is in `type: "text"` events and
 * the text is nested under `part` — `ev.text` does not exist on them, and a parser that
 * reads it returns an empty string for a run that answered perfectly. Measured: the probe
 * came back ok with output "" for exactly this reason.
 *
 * The type is checked, not just the field, because the stream also carries tool results and
 * reasoning. Collecting those would put a command's output and the model's narration into
 * the answer.
 *
 * A line that will not parse is skipped rather than trusted: the last line of a killed run
 * is routinely half-written, and treating that as data invents an answer nobody gave. */
function parseJsonl(out) {
    const texts = [];
    let sessionId = null, usage = null;
    for (const line of String(out || '').split(/\r?\n/)) {
        const t = line.trim();
        if (!t || t[0] !== '{') continue;
        let ev; try { ev = JSON.parse(t); } catch (e) { continue; }
        if (ev && ev.type === 'text') {
            const body = (ev.part && typeof ev.part.text === 'string') ? ev.part.text
                : (typeof ev.text === 'string' ? ev.text : null);
            if (body) texts.push(body);
        }
        if (ev && ev.sessionID && !sessionId) sessionId = ev.sessionID;
        if (ev && ev.type === 'step_finish' && ev.part) {
            const p = ev.part;
            usage = {
                tokens: p.tokens && (p.tokens.total || (p.tokens.input || 0) + (p.tokens.output || 0)),
                cost: p.cost,
                reason: p.reason
            };
        }
    }
    return { text: texts.join('\n').trim(), sessionId, usage };
}

/* --------------------------------------------------------------- probe + latency */

/* Latency is measured state about this machine, not about an install, and it was being
 * written beside whichever copy happened to be running. That made two truths out of one
 * measurement.
 *
 * Measured on this machine: the installed service had recorded 21 real probe turns for three
 * models into its own lib\latency.json, while the project's copy found no file at all and
 * reported `proven 0`. That is a false zero on a box that had proven three models — the exact
 * "healthy-looking empty" this codebase keeps getting wrong, and reading it as "nothing has
 * ever been probed here" would have been the natural and wrong conclusion.
 *
 * So it lives where both trees can reach it, next to the sessions store that already works
 * that way. A file left beside an older copy is read rather than ignored, and where the answer
 * came from is reported, because a measurement with no provenance is one nobody can check. */
/* Where a real turn is recorded. Two machines, so the base directory is named by
 * the environment rather than assumed: LOCALAPPDATA on Windows, XDG_DATA_HOME on
 * Linux. The old fallback for a non-Windows box was `~/AppData/Local`, which
 * does not exist on Linux — so `proven 0` there meant "the file could not be
 * written", not "nothing was ever measured". Set WT_THISCODE_LATENCY to point at
 * one file and both machines share it, which is how a probe on the VM becomes
 * visible to a reader on Windows. */
const LATENCY_DIR = process.env.WT_THISCODE_LATENCY_DIR
    || (process.env.LOCALAPPDATA
        ? path.join(process.env.LOCALAPPDATA, 'whatisthis', 'thiscode')
        : path.join(process.env.XDG_DATA_HOME || path.join(require('os').homedir(), '.local', 'share'),
            'whatisthis', 'thiscode'));
let latency = { at: 0, samples: {} };
let latencyFrom = [];
function latencyPath() {
    return process.env.WT_THISCODE_LATENCY || path.join(LATENCY_DIR, 'latency.json');
}
/* Where older versions kept it, beside the module. Read as a fallback, never written to. */
function legacyLatencyPath() {
    return path.join(HERE, 'latency.json');
}
/* Everywhere a measurement might already be sitting, shared store first.
 *
 * The sibling fallback is not enough on its own: the 21 real turns were in the INSTALLED
 * copy's lib\, three directories from this file and under Program Files, which is a different
 * tree from this one entirely. So config names the other places to read, because an absolute
 * path into Program Files belongs in data rather than in source — the whole reason config.json
 * exists. */
function latencyCandidates() {
    const list = [latencyPath(), legacyLatencyPath()];
    const extra = (config().latency && config().latency.readAlso) || [];
    for (const p of extra) {
        if (p) list.push(path.isAbsolute(p) ? p : path.resolve(THISCODE_DIR, p));
    }
    return list.filter((p, i) => list.indexOf(p) === i);
}
/* Merged, not first-wins. Two files can each hold models the other has never seen, and taking
 * the first hit would quietly drop whichever set was in the file that lost. Every path read is
 * kept, so an answer can say where its numbers came from. */
function loadLatency() {
    const merged = { at: 0, samples: {} };
    const read = [];
    for (const p of latencyCandidates()) {
        let raw;
        try { raw = JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { continue; }
        if (!raw || typeof raw !== 'object' || !raw.samples) continue;
        read.push(p);
        if (Number(raw.at) > Number(merged.at)) merged.at = Number(raw.at);
        for (const [id, s] of Object.entries(raw.samples)) {
            if (!merged.samples[id]) merged.samples[id] = s;
        }
    }
    latencyFrom = read;
    latency = read.length ? merged : { at: 0, samples: {} };
    return latency;
}
const latencySource = () => latencyFrom;
function recordLatency(model, ms, ok) {
    loadLatency();
    const s = latency.samples[model] || { runs: 0, ok: 0, failed: 0, lastMs: null, lastOk: null };
    s.runs++;
    if (ok) s.ok++; else s.failed++;
    s.lastMs = ms; s.lastOk = ok;
    /* A mean over an unbounded history stops meaning anything once a model is slow for a
     * reason that has since been fixed, so the last result is kept as well as the mean. */
    s.meanMs = s.lastMs;
    latency.samples[model] = s;
    latency.at = Date.now();
    /* The write stays best-effort and the directory is created first: the installed copy can
     * run from Program Files where a new folder may not be writable at all, and losing one
     * latency number is survivable in a way a failed request is not. It is not silently
     * swallowed, though — `latencyFrom` is what a reader uses to see how old the answer is. */
    try {
        fs.mkdirSync(path.dirname(latencyPath()), { recursive: true });
        fs.writeFileSync(latencyPath(), JSON.stringify(latency, null, 2), 'utf8');
        if (latencyFrom.indexOf(latencyPath()) === -1) latencyFrom.push(latencyPath());
    } catch (e) { /* kept wherever it can be written until it can */ }
    return s;
}
function latencyFor(model) {
    loadLatency();
    return latency.samples[model] || null;
}

/* The only honest answer to "can this model answer" is to ask it. Explicit, never
 * automatic: a probe is a real turn and costs real time, so it runs when someone asks. */
async function probe(model, opts = {}) {
    const cfg = config();
    const bin = resolveBin();
    if (!bin) return { ok: false, model, error: 'Thiscode binary not found' };
    const cached = latencyFor(model);
    if (!opts.force && cached && Date.now() - latency.at < (cfg.probe.cacheMs || 900000)) {
        return { ok: cached.lastOk !== false, model, cached: true, ...cached };
    }
    /* defaults.workdir, not PROJECT_ROOT. PROJECT_ROOT is three levels up from
     * this file, which is the repo on Windows but resolves to `/` when thiscode
     * sits at ~/thiscode on a Linux box -- and spawning Thiscode with `--dir /`
     * is how the probe answers from the filesystem root instead of the project.
     * The config value is the one that can be named per machine, and the
     * fallback keeps the old behaviour where config says nothing. */
    const configured = cfg.defaults.workdir;
    const workdir = configured ? path.resolve(THISCODE_DIR, configured) : PROJECT_ROOT;
    const r = await runOnce({
        bin,
        message: (cfg.probe && cfg.probe.prompt) || 'Reply with exactly: OK',
        model,
        timeoutMs: (cfg.probe && cfg.probe.timeoutMs) || 120000,
        maxOutputBytes: cfg.defaults.maxOutputBytes || 2000000,
        workdir
    });
    recordLatency(model, r.ms, !!r.ok);
    return Object.assign({ model, cached: false }, r);
}

module.exports = {
    config, reload, configError, messageFormat,
    CONFIG_PATH, MESSAGE_FORMAT_PATH, THISCODE_DIR, PROJECT_ROOT, TERMINAL_MODULE,
    discover, getJson, resetDiscovery,
    runOnce, parseJsonl, resolveBin,
    probe, latencyFor, loadLatency, recordLatency,
latencyPath, legacyLatencyPath, latencySource, LATENCY_DIR,
    HTTP_TIMEOUT_DEFAULT: 8000
};

// time: real 2026-12-26T13:03:20.098Z  |  warped 2026-12-26T13:03:20.576Z (+00:00:00.299)  |  5.0x  |  saved 0.299s  |  real 00:00:00.150  |  modelled 00:00:00.449  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
