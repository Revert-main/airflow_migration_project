'use strict';

/* Mode terminal: run opencode from the assistant page, with a model picker.
 *
 * The page already answers from files, memory, registry and the web. What it could
 * not do is ACT: opencode runs an agent loop with tools in a working directory, and
 * that is a different shape from answering a question. This module is the narrow
 * bridge between the two — one prompt in, the agent's text out — so the page can
 * offer "run it" next to "tell me about it" without becoming a remote shell.
 *
 * Three deliberate limits, and all three are load-bearing:
 *
 *   - No shell, ever. The binary is spawned with an argument array (the real
 *     opencode.exe resolved below, not the .ps1/.cmd shims, which need a shell and
 *     would reintroduce quoting). A prompt cannot escape into a command because it
 *     is one argv element, never parsed.
 *   - Fixed subcommand and flags. Only `opencode run <prompt> -m <model> --format
 *     json --dir <WORKDIR>` is ever executed. There is no "command" field, no
 *     --continue into another session, no way to ask for anything but a run.
 *   - The model must be one `opencode models` actually lists, checked fresh on a
 *     miss. A name nobody serves would fail inside a minutes-long run instead of
 *     in milliseconds here.
 *
 * WORKDIR is the project root, fixed and stated: the agent's file tools work
 * relative to somewhere, and "somewhere" has to be one place the operator chose
 * rather than one place per request.
 */

const { spawn, execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const registry = require('./registry.cjs');

const WORKDIR = path.join(__dirname, '..', '..');
const TERM_TIMEOUT_MS = 240000;
const LIST_TIMEOUT_MS = 20000;
const MAX_OUTPUT = 256 * 1024;
const MAX_PROMPT = 4000;

const exists = (p) => { try { fs.accessSync(p); return true; } catch (e) { return false; } };

/* Whose opencode to run. The installed service runs as SYSTEM (scheduled task),
   whose profile has neither the binary nor the config: both live in a real user's
   profile. C:\Users\User is the live profile on this box (measured 2026-12-19:
   F:\Users\User holds only airflow_migration_project, its stale copy, AppData
   and .wslconfig -- no npm opencode install and no .config\opencode\opencode.json),
   so it is the default command-run profile. WT_COMMAND_PROFILE overrides it
   without a code edit. The rest of C:\Users is still scanned as a fallback for
   dev boxes. The npm package moved from opencode-ai to @opencode/cli, so both
   layouts are accepted. Read-only checks, no registry.
   Returns { home, bin } or null. */
const PREFERRED_PROFILE = process.env.WT_COMMAND_PROFILE || 'C:\\Users\\User';
const BIN_UNDER_APPDATA = [
    ['npm', 'node_modules', '@opencode', 'cli', 'bin', 'opencode.exe'],
    ['npm', 'node_modules', 'opencode-ai', 'bin', 'opencode.exe']
];
const hasConfig = (u) => exists(path.join(u, '.config', 'opencode', 'opencode.json'));
const binIn = (u) => {
    for (const rel of BIN_UNDER_APPDATA) {
        const bin = path.join(u, 'AppData', 'Roaming', ...rel);
        if (exists(bin)) return bin;
    }
    return null;
};
function userInstall() {
    try {
        const roots = [PREFERRED_PROFILE];
        try {
            fs.readdirSync('C:\\Users', { withFileTypes: true })
                .filter(d => { try { return d.isDirectory(); } catch (e) { return false; } })
                .forEach(d => roots.push(path.join('C:\\Users', d.name)));
        } catch (e) { /* C:\Users unreadable: preferred profile only */ }
        const configured = roots.filter(hasConfig);
        const pool = configured.length ? configured : roots;
        for (const u of pool) {
            const bin = binIn(u);
            if (bin) return { home: u, bin };
        }
    } catch (e) { /* no profiles readable: fall through */ }
    return null;
}

/* The real binary. `opencode` on PATH resolves to a .ps1/.cmd shim pair that need a
   shell; spawning those without one fails, and spawning with one reintroduces the
   quoting the argument array exists to avoid. So only a real .exe is used, never a
   shim or the extensionless #! script npm also leaves behind.
   The binary MUST come from the same profile terminalEnv() gives the child: this
   box has two installs, and pairing %APPDATA%'s exe with a different HOME runs one
   install's binary against another's config. userInstall() is that profile/pair. */
function resolveBin() {
    const found = userInstall();
    if (found) return found.bin;
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    for (const rel of BIN_UNDER_APPDATA) {
        const beside = path.join(appData, ...rel);
        if (exists(beside)) return beside;
    }
    const sep = process.platform === 'win32' ? ';' : ':';
    for (const dir of String(process.env.PATH || '').split(sep)) {
        if (!dir) continue;
        const cand = path.join(dir, process.platform === 'win32' ? 'opencode.exe' : 'opencode');
        if (exists(cand) && !cand.endsWith('.ps1') && !cand.endsWith('.cmd')) return cand;
    }
    return null;
}

/* `provider/model`, nothing else. The slash is what separates the two, so exactly
   one is required and neither side may be empty. */
function validModelShape(id) {
    return typeof id === 'string' && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.\-:+]+$/.test(id);
}

let modelCache = { at: 0, list: null };
/* The environment the child runs in (see runOpencode). Shared, because the model
   LIST has to see the same config the RUN will use — otherwise the page offers a
   model the run then rejects as unknown, or hides one the run would accept. */
function terminalEnv() {
    try {
        const fs = require('fs');
        const found = userInstall();
        const currentHome = String(process.env.USERPROFILE || process.env.HOME || '');
        const mine = currentHome.toLowerCase();
        if (found && found.home.toLowerCase() !== mine) {
            /* 2026-11-30: the installing profile has model.json and locks but NO
               service.json, and its .local tree is ACL-denied to the portal
               account (Copy-Item -> "Access is denied"), so the CLI handshake
               fails and `opencode models` reports zero models -- every run is
               then rejected as "not served" even though the gateway answers
               200 with 19 models. When the running profile owns a live service
               registration, use it unchanged: measured 20 models there,
               including the model this alias resolves to. Do not redirect XDG
               in that branch -- the Windows CLI reads ~/.local/state, so the
               redirected root was never consulted. */
            const installReg = path.join(found.home, '.local', 'state', 'opencode', 'service.json');
            const currentReg = currentHome ?
                path.join(currentHome, '.local', 'state', 'opencode', 'service.json') : '';
            if (!fs.existsSync(installReg) && currentReg && fs.existsSync(currentReg)) {
                return process.env;
            }
            /* The installing user's HOME points at F:\Users\User\.local, which
             * the portal account cannot write. opencode first died before a
             * model with PermissionDenied: FileSystem.open(log) (XDG_DATA_HOME
             * fixed that), then still listed zero models because the CLI's
             * service handshake writes F:\Users\User\.local\state\opencode\
             * service.json.<uuid>.tmp -- a different XDG root. Both roots have
             * to move to a writable project directory; config stays on the
             * installing profile so the gateway and model list are the ones
             * this machine actually uses. */
            const dataRoot = path.resolve(__dirname, '..', '..', 'data');
            const xdg = path.join(dataRoot, 'opencode-xdg');
            const xdgState = path.join(dataRoot, 'opencode-state');
            try {
                require('fs').mkdirSync(xdg, { recursive: true });
                require('fs').mkdirSync(xdgState, { recursive: true });
            } catch (e) { /* best effort: the CLI will report a real failure */ }
            return Object.assign({}, process.env, {
                USERPROFILE: found.home,
                HOME: found.home,
                APPDATA: path.join(found.home, 'AppData', 'Roaming'),
                LOCALAPPDATA: path.join(found.home, 'AppData', 'Local'),
                XDG_DATA_HOME: xdg,
                XDG_STATE_HOME: xdgState,
                XDG_CACHE_HOME: path.join(xdgState, 'cache')
            });
        }
    } catch (e) { /* run with what we have */ }
    return process.env;
}
function listModels(bin) {
    const now = Date.now();
    if (modelCache.list && now - modelCache.at < 60000) return Promise.resolve(modelCache.list);
    return new Promise((resolve) => {
        execFile(bin, ['models'], { timeout: LIST_TIMEOUT_MS, windowsHide: true, maxBuffer: 1024 * 1024, env: terminalEnv() },
            (err, stdout) => {
                if (err) return resolve([]);
                const list = String(stdout || '').split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith('#') && s.indexOf('/') !== -1);
                modelCache = { at: now, list };
                resolve(list);
            });
    });
}

const modelKnown = async (bin, id, refresh) => {
    let list = await listModels(bin);
    if (list.indexOf(id) !== -1) return true;
    if (!refresh) return false;
    modelCache = { at: 0, list: null };
    list = await listModels(bin);
    return list.indexOf(id) !== -1;
};

/* One run. Resolves, never rejects: a failed agent loop is an answer (the error),
   not a dropped connection.
   opts.debug (owner-authorized 2026-12-21, choice A): pass --log-level debug
   --print-logs and return the stderr / non-JSON stdout so the page can show why
   a run hung or failed. Off by default — the normal answer stays clean. */
function runOpencode(bin, prompt, model, timeoutMs, opts) {
    const debug = !!(opts && opts.debug);
    const t0 = Date.now();
    /* The caller's deadline, when it has one, and never more than this file's own.
     *
     * The /assistant workbench budget is 120s end to end and a caller that spawns
     * this run without a bound would let the child outlive the request that asked
     * for it: the HTTP caller gives up at its own timeout while the opencode child
     * keeps holding the account's queue (the leak botphotal already documents).
     * So the smaller of the two wins, with a 5s floor so a silly value cannot
     * turn into an instant failure. */
    const limit = Math.max(5000, Math.min(TERM_TIMEOUT_MS,
        Number(timeoutMs) > 0 ? Number(timeoutMs) : TERM_TIMEOUT_MS));
    return new Promise((resolve) => {
        const done = (r) => resolve(Object.assign({ ms: Date.now() - t0 }, r));
        /* Run as the profile that owns opencode (see terminalEnv). Only the child's
           environment is touched, never this process's. */
        let env = terminalEnv();
        let child;
        const argv = ['run', prompt, '-m', model, '--format', 'json'];
        /* Global flags, measured present on `opencode run --help` (2026-12-21):
           --log-level all|…|debug and --print-logs (logs → stderr). */
        if (debug) argv.push('--log-level', 'debug', '--print-logs');
        try {
            child = spawn(bin,
                /* v2.0.32 dropped --dir (measured: "Unrecognized flag: --dir" killed
                   every bot answer with no model error visible on the page). The
                   working directory is cwd, set below — same tree, no flag. */
                argv,
                /* stdin MUST be ignore, not a pipe: with a pipe held open and nothing
                   written, opencode waits for EOF forever and the run sits silent until
                   the timeout kills it — which is exactly the 240s of nothing this
                   produced before the flag. ignore is an instant EOF. */
                { cwd: WORKDIR, windowsHide: true,
                  stdio: ['ignore', 'pipe', 'pipe'], env });
        } catch (e) {
            return done({ ok: false, error: 'เริ่ม opencode ไม่ได้: ' + e.message });
        }

        /* The deadline is ours, not spawn's. `timeout` on a spawn only sends SIGTERM,
           and an agent that has its own SIGTERM handler — or a Windows child that does
           not treat it as fatal — simply keeps going: a test child that ignored the
           signal ran for 12.6s against a 2.5s budget, and on a real run the page would
           have waited out the whole budget plus however long the agent cared to take.
           So the timer is explicit, and the kill escalates: the child, then the whole
           process tree, because opencode spawns its own children and those are what
           actually hold the pipe open. */
        let killed = false;
        const hardKill = setTimeout(() => {
            if (killed) return;
            killed = true;
            try { child.kill('SIGKILL'); } catch (e) { /* already gone */ }
            /* taskkill /T takes the grandchildren with it, which child.kill cannot do.
               Failure is ignored: the timer below still resolves, so a stubborn child
               costs the reader a slow answer rather than a hung request. */
            try {
                execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'],
                    { timeout: 5000, windowsHide: true }, () => {});
            } catch (e) { /* no taskkill, or already dead */ }
        }, limit);
        if (hardKill.unref) hardKill.unref();
        let out = '', errText = '', tooBig = false;
        const errCap = debug ? 8000 : 2000;
        const rawLines = debug ? [] : null;
        const take = (s) => {
            if (out.length + s.length > MAX_OUTPUT) { tooBig = true; return; }
            out += s;
        };
        /* setEncoding, not per-chunk String(d): a multi-byte character split
           across pipe chunks decodes to U+FFFD in each half (measured: 13
           corruptions in 168k Thai chars). The stream decoder carries the
           split sequence over instead. */
        child.stdout.setEncoding('utf8');
        child.stderr.setEncoding('utf8');
        child.stdout.on('data', d => {
            const s = String(d);
            if (rawLines) {
                /* Non-JSON lines are usually CLI chatter or a crash trace —
                   exactly what a debug run is for. parseOutput skips them. */
                for (const line of s.split(/\r?\n/)) {
                    const t = line.trim();
                    if (t && t[0] !== '{' && rawLines.length < 40) rawLines.push(t.slice(0, 300));
                }
            }
            take(s);
        });
        child.stderr.on('data', d => {
            if (errText.length < errCap) errText += String(d).slice(0, errCap - errText.length);
        });
        const debugMeta = () => debug ? {
            argv: [path.basename(bin)].concat(argv),
            logLevel: 'print-logs',
            stderr: errText,
            rawLines,
            outBytes: out.length
        } : undefined;
        child.on('error', (e) => {
            clearTimeout(hardKill);
            done({ ok: false, error: 'เริ่ม opencode ไม่ได้: ' + e.message, debug: debugMeta() });
        });
        child.on('close', (code, signal) => {
            clearTimeout(hardKill);
            if (killed || signal === 'SIGTERM' || signal === 'SIGKILL' || code === null) {
                return done({
                    ok: false,
                    error: 'รันเกิน ' + Math.round(limit / 1000) + ' วินาที หนูหยุดให้แล้ว',
                    partial: parseOutput(out).text,
                    debug: Object.assign({ exitCode: code, signal, killed: true }, debugMeta() || {})
                });
            }
            const parsed = parseOutput(out);
            if (code !== 0 && !parsed.text) {
                return done({
                    ok: false,
                    error: (errText || ('opencode จบด้วยรหัส ' + code)).slice(0, 300),
                    debug: Object.assign({ exitCode: code, signal }, debugMeta() || {})
                });
            }
            done({
                ok: true, output: parsed.text, sessionId: parsed.sessionId,
                usage: parsed.usage, truncated: tooBig || undefined,
                debug: debugMeta()
            });
        });
    });
}

/* --format json emits one event per line. Text parts are the answer; step_finish
   carries the session and the bill. Anything unparseable is skipped, not trusted. */
function parseOutput(out) {
    const texts = [];
    let sessionId = null, usage = null;
    for (const line of String(out || '').split(/\r?\n/)) {
        const t = line.trim();
        if (!t || t[0] !== '{') continue;
        let ev;
        try { ev = JSON.parse(t); } catch (e) { continue; }
        if (ev && ev.type === 'text' && ev.part && typeof ev.part.text === 'string') {
            texts.push(ev.part.text);
        } else if (ev && ev.type === 'text' && typeof ev.text === 'string') {
            texts.push(ev.text);
        }
        if (ev && ev.sessionID) sessionId = sessionId || ev.sessionID;
        if (ev && ev.type === 'step_finish' && ev.part) {
            const p = ev.part;
            usage = {
                tokens: p.tokens && (p.tokens.total || (p.tokens.input || 0) + (p.tokens.output || 0)),
                cost: p.cost,
                reason: p.reason
            };
        }
    }
    return { text: texts.join('\n'), sessionId, usage };
}

function registerTerminal({ app, fileAuth, pageGet, pagePost }) {
    /* Which models the page may offer. From the binary itself, so a model installed
       tomorrow appears without a code change — and a name nobody serves can never
       be offered, which is what makes the run route's membership check meaningful
       rather than decorative.
       *
       * The catalogue is not the same thing as what this machine can answer with:
       * 43 models are listed, and the ones that need an API key this box does not
       * have are listed too, next to the free ones. So the answer is split: `models`
       * is everything the binary lists, `usable` is the ones a real turn was measured
       * on, and `aliases` are the project-scoped names for those same models. The
       * page groups on `usable` instead of guessing from the name, because a guess is
       * wrong exactly where it matters — a listed model whose free quota is spent
       * answers "Free usage limit reached", and in a list of everything it looks
       * healthy. */
    const modelsHandler = async (req, res) => {
        const bin = resolveBin();
        if (!bin) return res.status(503).json({ ok: false, error: 'เครื่องนี้ยังไม่ได้ติดตั้ง opencode' });
        const models = await listModels(bin);
        const sets = registry.readModelSets();
        const usable = [];
        const aliases = {};
        const setList = [];
        let preferred = null;
        for (const s of Object.values(sets)) {
            for (const id of s.models) {
                if (models.indexOf(id) !== -1 && usable.indexOf(id) === -1) usable.push(id);
            }
            Object.assign(aliases, s.aliases || {});
            if (!preferred && s.default) preferred = s.default;
            setList.push({
                name: s.name, label: s.label, project: s.project,
                default: s.default, aliases: s.aliases || {}, models: s.models
            });
        }
        /* The set's `wants.minimumContext` is a real gate, applied to what the picker is
         * offered. A member below the floor is not "a little worse": ThisAirflow reads whole
         * files, and a smaller window means the model reasons over a truncated one. The context
         * comes from the gateway catalogue (`limit.context`); when it is unknown — the gateway
         * is down, mid-refresh, or a v1 relay — the model is KEPT, because hiding every model
         * over a catalogue hiccup is worse than offering one that may be too small. */
        let contextFloor = 0;
        for (const s of Object.values(sets)) {
            const f = Number(s.wants && s.wants.minimumContext);
            if (Number.isFinite(f) && f > contextFloor) contextFloor = f;
        }
        /* brain.cjs lazy-requires this module at runtime, so require it lazily here too — a
         * top-level require would close that loop at load time. */
        const brain = require('./brain.cjs');
        const contexts = await brain.gatewayModelContexts();
        const usableFinal = registry.filterByContext(usable, contexts, contextFloor);
        const droppedByContext = usable.filter(id => usableFinal.indexOf(id) === -1);
        res.json({
            ok: true, models, usable: usableFinal, aliases,
            /* The names the PROJECT answers to, sent with the ids so the picker can offer
             * them. The long name is the one that survives a change of default -- it
             * always means "the model this project uses now" -- and it is not a model id,
             * so a page that only reads `models` cannot offer it at all. */
            longNames: registry.longNames(),
            sets: setList,
            default: preferred,
            contextFloor,
            droppedByContext,
            workdir: WORKDIR
        });
    };

    const runHandler = async (req, res) => {
        const b = req.body || {};
        const prompt = String(b.prompt || b.question || '').trim();
        /* Checked before anything spawns, because afterwards only waiting is left.
           An empty prompt would otherwise burn a whole agent loop on nothing. */
        if (!prompt) return res.status(400).json({ ok: false, error: 'พิมพ์คำสั่งหน่อยค่ะ หนูจะรันให้' });
        if (prompt.length > MAX_PROMPT) {
            return res.status(400).json({ ok: false, error: 'ยาวไปค่ะ ขอไม่เกิน ' + MAX_PROMPT + ' ตัวอักษร' });
        }
        const model = String(b.model || '').trim();
        /* A set is a name for one model, so it is resolved before the shape rule: the
         * shape rule is about the model id, and the set's default is one. The same goes
         * for an alias, which is why the whole resolution happens here rather than after
         * the check that would refuse it. */
        const set = registry.readModelSet(model);
        let wanted = set ? set.default : registry.resolveModelName(model);
        /* Nothing named: use the project's default instead of refusing. The page's
         * picker offers `default` from /opencode/models, so an empty field is the
         * normal case, and a 400 "must be provider/model" for it taught nothing
         * (measured 2026-12-19: POST {"prompt":...} with no model answered 400). */
        if (!wanted) {
            for (const s of Object.values(registry.readModelSets())) {
                if (s.default) { wanted = s.default; break; }
            }
        }
        if (!validModelShape(wanted)) {
            return res.status(400).json({ ok: false, error: 'ชื่อโมเดลต้องเป็นแบบ provider/model ค่ะ' });
        }
        const bin = resolveBin();
        if (!bin) return res.status(503).json({ ok: false, error: 'เครื่องนี้ยังไม่ได้ติดตั้ง opencode' });
        /* Membership, refreshed once on a miss: the list is cached for a minute and a
           model installed seconds ago should still work on the first try. */
        if (!await modelKnown(bin, wanted, false) && !await modelKnown(bin, wanted, true)) {
            return res.status(400).json({ ok: false, error: 'โมเดลนี้ไม่มีใน `opencode models` ค่ะ ดูรายชื่อจากปุ่มด้านบนได้' });
        }
        /* Pass the caller's deadline through when the page sends one: the /assistant
           workbench budget is shorter than TERM_TIMEOUT_MS, and a child that outlives
           its request keeps holding the account's queue. runOpencode clamps it (5s
           floor, TERM_TIMEOUT_MS cap), so a silly value cannot shorten a real run.
           debug:true (choice A, owner-authorized 2026-12-21) → CLI --log-level
           debug --print-logs + a `debug` object on the response (stderr, raw
           non-JSON lines, argv, exit code). */
        const r = await runOpencode(bin, prompt, wanted, b.timeoutMs, { debug: b.debug === true });
        if (!r.ok && !r.partial) return res.status(r.error.indexOf('เกิน ') !== -1 ? 504 : 500).json(r);
        res.json(r);
    };

    pageGet('/opencode/models', fileAuth, modelsHandler);
    pagePost('/opencode/run', fileAuth, runHandler);
}

module.exports = {
    registerTerminal, resolveBin, listModels, runOpencode, parseOutput,
    validModelShape, modelKnown, userInstall, terminalEnv,
    WORKDIR, TERM_TIMEOUT_MS, MAX_PROMPT
};

// time: real 2026-12-26T13:03:20.090Z  |  warped 2026-12-26T13:03:20.552Z (+00:00:00.283)  |  5.0x  |  saved 0.283s  |  real 00:00:00.142  |  modelled 00:00:00.425  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
