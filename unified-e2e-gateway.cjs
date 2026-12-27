/* unified-e2e-gateway.cjs -- every e2e gateway in one process, 2026-10-16.
 *
 * Consolidates what used to be three node processes started by hand:
 *
 *   dual-proxy.cjs      :4097  3-model cross-check, verdict identical/divergent
 *   e2e-merge.cjs       :4098  OpenAI-compatible merge. Provider `e2e` in
 *                              F:\Users\User\.config\opencode\opencode.json
 *                              points at http://localhost:4098/v1 and the default
 *                              model is e2e/e2e-merged, so this port must keep
 *                              answering exactly like the old e2e-merge did.
 *   unified-gateway.cjs :4099  services registry, memory commands, proxies
 *
 * The previous versions are kept beside this file as *.bak-20261016-merged.
 * One process, one port each, every existing URL unchanged.
 *
 * How a model is called, and why it is not `opencode run`
 * -------------------------------------------------------
 * Measured 2026-10-14 in win-server.cjs and re-measured 2026-10-18: the Zen
 * endpoint answers HTTP 403 FreeTierError to anything outside OpenCode ("OpenCode's
 * free tier can only be used from within OpenCode"), so a direct fetch to
 * https://opencode.ai/zen/v1 with the public key can never work -- it is policy,
 * not configuration. The CLI works but cannot stream:
 *
 *   opencode run -m opencode/mimo-v2.6-flash-free --format json "prompt"
 *     -> step_start at 7212ms, then ONE text event carrying the whole answer
 *        at 7364ms. The format exists, the deltas do not.
 *
 * The v2 local API server does stream, and three of its shapes cost a day to
 * find (all measured 2026-10-18 against `opencode serve`, v2.0.32):
 *
 *   1. Every API path is under /api. /session, /config and /event answer 200
 *      with the SPA html -- an HTML body at HTTP 200 is not an API answer.
 *   2. The server has auth. It prints "server password <pw>" on stdout unless
 *      OPENCODE_SERVER_PASSWORD is set, and the username is always "opencode".
 *      A wrong username gives 401 with no hint about which half was wrong.
 *   3. POST /api/session/{id}/prompt takes {text} and NOTHING else (400
 *      "Missing key at [\"text\"]" when parts[] is sent). The model is not part
 *      of the prompt: it goes to POST /api/session/{id}/model as
 *      {providerID, id} -- Model.Ref spells it `id`, not `modelID`.
 *
 * With those right the text arrives token by token on GET /api/event as
 * session.text.delta: 13 deltas over 32 s, first one at 6.5 s, on a 150-word
 * answer. session.reasoning.delta carries the thinking tokens and is dropped,
 * so the client never sees the model's private scratchpad.
 *
 * The old note here said the HTTP path "returns 200 but never produces an
 * assistant message". It did -- that attempt passed {model, text}, and the
 * model key was dropped on the floor, so every turn ran on whatever default the
 * server had. The prompt endpoint was never the problem.
 *
 * Two CLI gotchas are kept on purpose, because the CLI is still the fallback
 * when the API server cannot start: stdin must be closed or it waits for it and
 * times out at 120 s, and a bare "opencode" is invisible to CreateProcess (it
 * appends .exe only; the npm shim is .cmd). The first stdout line is the
 * "> build - model" header and is dropped.
 *
 * 2026-10-18: longcat is gone from MODELS. It lost every merged call measured
 * in data/logs/unified-e2e-gateway.log (winner=mimo in 6 of 6) and cost up to
 * 45 s against mimo's 6 s, which doubled the wait on a merge that could not
 * change the answer. `opencode run -m opencode/longcat-2.5-preview-free` still
 * works from a shell; the agent definition in opencode.json is a separate thing
 * and stays.
 *
 * 2026-10-18, later the same day: sara is gone from MODELS too. api.aisara.com
 * stopped serving (every call since logged `no apiKey for provider sara`) and the
 * key was never in the config to begin with, so what was left was a second way
 * for a request to fail. One model that answers beats three that might. The HTTP
 * path stays in this file for the next source that is not opencode; nothing points
 * at it today.
 */
'use strict';

const http = require('http');
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT_CROSS = 4097;
const PORT_MERGE = 4098;
const PORT_UNIFIED = 4099;

const USERPROFILE = process.env.USERPROFILE || 'C:\\Users\\User';
const PROJECT_ROOT = path.join(USERPROFILE, 'airflow_migration_project');
const OC_CONFIG = path.join(USERPROFILE, '.config', 'opencode', 'opencode.json');
const OC_CMD = path.join(process.env.APPDATA || '', 'npm', 'opencode.cmd');
const MEMORY_DIR = path.join(PROJECT_ROOT, 'data', 'agent_memory');
/* The store is its own file. data/agent_memory/index.json already exists and is
   NOT a memory store -- it holds a `memory_index` map of the agent .md files --
   so reading memories from it throws ("Cannot read properties of undefined
   (reading 'filter')", measured 2026-10-16) and writing to it would have
   destroyed that index. The gateway keeps its entries here instead. */
const MEMORY_INDEX = path.join(MEMORY_DIR, 'e2e-memory.json');
const LOG_FILE = path.join(PROJECT_ROOT, 'data', 'logs', 'unified-e2e-gateway.log');

const CLI_TIMEOUT_REAL_MS = 90000; // real deadline: 5-6 s idle, 16-20 s for ~31 KB prompts (measured 2026-10-17 log), head-room for full transcripts
const OC_BOOT_TIMEOUT_REAL_MS = 60000;  // `opencode serve` cold start on this box
const OC_BUS_BACKOFF_REAL_MS = 1000;    // one shared /api/event subscription, retried on drop
const PROMPT_MAX_CHARS = 120000;   // full-transcript cap over stdin since 2026-10-18: cmd.exe's 8191-char argv cap no longer applies
let requestSeq = 0;                // stamped into every merge log line

/* ---- time warp: data/timewarp.cjs v4, the newest option ------------------
   Owner decision 2026-10-09 (blueprint "Time warp: code x5, time x3"): the
   time people wait against runs x3, stamp detail runs x5.

   This box preloads timesession.cjs into EVERY node process through
   NODE_OPTIONS=-r (machine + user), and that module starts this very singleton
   before a single line below runs. The verdict doc
   (knowledge/ubuntu-vm/timewarp-verdict-and-node-options.md) says exactly what
   to do with an inherited warp: stop it, capture the real clock while nothing
   is warped, and only then start the newest option -- otherwise every "real"
   number produced here is modelled and a balance probe measures a meaningless
   1.0x.

   start(5, 5) is the newest option: quantum = 3 (a 30 s timeout fires after
   10 real s), detail = 1/5 ms stamps, and stampLocal() keeps the original
   local time visible beside the warped reading (zone-aware, not bare UTC).

   Two consequences this file has to respect:
     - a warped timer fires after delay / quantum real ms, so deadlines are
       scheduled quantum x the real allowance instead of being cut to a third;
     - measured `ms` totals are read from the REAL clock captured below, per
       "freeze at the REAL total plus a wall-clock stamp; a deadline must name
       the clock it was read from" (blueprint standing rules).
   -------------------------------------------------------------------------- */
const TIMEWARP_PATH = path.join(PROJECT_ROOT, 'data', 'timewarp.cjs');
let warp = null;
let warpQuantum = 1;
let inheritedWarp = 'none';
let REAL_NOW = () => Date.now();   // replaced at enable time by the unwarped clock

function enableTimewarp() {
  try {
    if (!fs.existsSync(TIMEWARP_PATH)) {
      log('timewarp: not found at ' + TIMEWARP_PATH + ' -- running without it');
      return;
    }
    const mod = require(TIMEWARP_PATH);
    if (mod.running) {
      inheritedWarp = 'quantum=' + mod.quantum + ' detail=' + mod.detail;
      mod.stop();                       // uninstall the preload before capturing
    }
    REAL_NOW = Date.now.bind(Date);     // genuinely real now: no warp installed
    mod.start(5, 5);                    // v4 explicit: time x3, detail x5
    warp = mod;
    warpQuantum = Number(mod.quantum) || 3;
    log('timewarp v4 enabled quantum=' + warpQuantum + ' detail=' + mod.detail +
        ' inherited_preload=' + inheritedWarp + ' node_options=' +
        (process.env.NODE_OPTIONS || 'unset') + ' stamp=' + mod.stampLocal());
  } catch (e) {
    log('timewarp not enabled: ' + String((e && e.message) || e));
  }
}

/* Real-time deadline length, scheduled on the warped timer. */
function warpedTimeoutMs(realMs) {
  return Math.round(realMs * warpQuantum);
}

/* ---- the local opencode API server: the streaming path --------------------
 * One child, started and owned by this process, on its own port: 4096 belongs
 * to the opencode-serve scheduled task (data/opencode_serve_guard.ps1) and 4097
 * to the cross-check below, so a child on either of them would collide the next
 * time either of those runs. 4095 is the first choice but not the only one: a
 * gateway that is killed without its child leaves an orphan holding the port
 * behind a password the new process does not have, which would look exactly
 * like "the server will not boot" on every restart after that. So the port is
 * picked from what is actually free, and the child dies with this process.
 * The password is generated per boot and lives only here --
 * OPENCODE_SERVER_PASSWORD stops the server printing it, and nothing in this
 * file writes it to the log.
 * ------------------------------------------------------------------------- */
const OC_EXE = path.join(process.env.APPDATA || '', 'npm', 'node_modules', '@opencode', 'cli', 'bin', 'opencode.exe');
const OC_PORT = 4095;
const OC_HOST = '127.0.0.1';
const OC_USER = 'opencode';
const OC_LOG = path.join(PROJECT_ROOT, 'data', 'logs', 'opencode-api-server.log');
/* The LAN token lives outside the repository, beside the whatisthis one, for the reason the
 * project's .gitignore gives: it does not ignore infinity_memory, so a secret written there
 * is a secret that gets committed. Generated on first boot, owner-only. */
const LAN_TOKEN_FILE = 'F:\\ProgramData\\whatisthis\\e2e-lan.token';
let ocUrl = '';
let ocPassword = '';
let ocProc = null;
let ocBoot = null;             // one boot promise; every caller awaits the same one
let ocUp = false;              // /api/info answered 200 with our credentials
let ocDegraded = false;        // no API server -> the CLI is the model path
let ocAbort = null;            // the one shared /api/event subscription
const ocHandlers = new Map();  // sessionID -> Set<fn(ev)>

/* One model, and it is here because it answers. sara is gone: api.aisara.com stopped
 * serving (measured 2026-10-16, and every call since logged `no apiKey for provider
 * sara`) and longcat left earlier the same day. A member that cannot answer is not a
 * second opinion, it is a second failure on every request, and it costs a call to find
 * out. `cli` is the fallback string, used when the API server cannot start.
 *
 * 2026-10-21: mimo left too, and not because it stopped serving -- it answers with
 * "Free usage limit reached", so the free tier on that model is spent. That is what
 * made every route on 4098/4099 answer 502 "all models failed" while the model still
 * appeared in the catalogue. The member is now minimax-m3.1-flash-free, measured
 * answering at 1.2-1.5s here and free of charge. longcat-2.5-preview-free answers
 * too (4.5-5.0s) but it lost every merged call measured on 2026-10-18 and cost up to
 * 45 s against mimo's 6 s, so it stays out for the same reason it left before.
 * A model that is in the catalogue but out of quota is the same failure as a model
 * that is not there: it only shows up when a request comes in. */
const MODELS = [
  { id: 'qwen', kind: 'ollama', providerID: 'ollama', model: 'qwen2.5:7b', url: 'http://127.0.0.1:11434/v1/chat/completions',
    name: 'qwen2.5:7b', priority: 1, desc: 'Local Ollama Qwen 2.5 7B' }
];

/* ---- the LAN gate ----------------------------------------------------------
 * Every port here binds 0.0.0.0 so other machines on the LAN can reach it,
 * and every route on 4098/4099 spends free-tier quota: before this, anyone on the LAN
 * could POST a merge and the bill (in rate limits) was ours. The gate is the same shape
 * whatisthis already uses -- loopback is exempt, a constant-time token comparison for
 * everything else, and fail CLOSED: no token file means the LAN path is refused rather
 * than open, because a gateway that cannot write a file must not become an open one.
 * -------------------------------------------------------------------------- */
let lanToken = '';
function loadLanToken() {
  if (lanToken) return lanToken;
  try {
    if (fs.existsSync(LAN_TOKEN_FILE)) {
      const v = fs.readFileSync(LAN_TOKEN_FILE, 'utf8').trim();
      if (v) { lanToken = v; return v; }
    }
  } catch (e) { log('lan token unreadable: ' + String((e && e.message) || e)); }
  try {
    const v = require('crypto').randomBytes(32).toString('hex');
    fs.mkdirSync(path.dirname(LAN_TOKEN_FILE), { recursive: true });
    fs.writeFileSync(LAN_TOKEN_FILE, v, { encoding: 'utf8', mode: 0o600 });
    try { fs.chmodSync(LAN_TOKEN_FILE, 0o600); } catch (e2) { /* Windows ACLs are the real gate */ }
    lanToken = v;
    log('wrote a new LAN token to ' + LAN_TOKEN_FILE);
    return v;
  } catch (e) {
    log('no LAN token could be written (' + String((e && e.message) || e) + ') -- non-loopback requests are refused');
    return '';
  }
}
function isLoopback(req) {
  const a = String((req.socket && req.socket.remoteAddress) || '');
  return a === '' || a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
}
function lanAllowed(req) {
  if (isLoopback(req)) return true;
  const t = loadLanToken();
  if (!t) return false;
  const hdr = String((req.headers && req.headers['x-whatisthis-token']) || '');
  const bearer = /^\s*Bearer\s+(.+?)\s*$/i.exec(String((req.headers && req.headers.authorization) || ''));
  const given = hdr || (bearer ? bearer[1] : '');
  if (given.length !== t.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ t.charCodeAt(i);
  return diff === 0;
}

/* ---- logging: to our own file, because there is no console when the process
   is started detached through Win32_Process.Create. Nothing secret is logged. */
function log(line) {
  // Log lines carry the REAL time: a log is evidence, and the verdict doc's
  // rule is "freeze at the REAL total plus a wall-clock stamp". The warped
  // reading is added beside it through stampLocal() where it matters.
  const row = '[' + new Date(REAL_NOW()).toISOString() + '] ' + line;
  try {
    fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
    fs.appendFileSync(LOG_FILE, row + '\n', 'utf8');
  } catch (e) { /* logging must never break a request */ }
  console.log(row);
}

/* ---- provider options from the opencode config (runtime, no secret here) ---- */
function providerOptions(name) {
  try {
    const cfg = JSON.parse(fs.readFileSync(OC_CONFIG, 'utf8'));
    const p = cfg && cfg.provider && cfg.provider[name];
    return (p && p.options) || null;
  } catch (e) { return null; }
}

/* ---- prompt extraction: FULL transcript, 2026-10-18 ----
   Was: system + last user only, sliced to PROMPT_MAX_CHARS from the START. With a
   ~30 KB agent system prompt the slice kept instructions and silently dropped the
   user's actual question (log evidence: prompt_chars=31718 against a 6000 cap).
   Now every message -- roles, tool results, history -- ships as a tagged transcript
   over stdin (callCli), so cmd.exe's 8191-char argv limit is irrelevant. Over the
   cap: system block first (60 % of budget), then the most recent blocks (40 %) --
   the tail is the question being answered, so it can never be the part that is cut. */
function blockText(m) {
  let c = m && m.content;
  if (Array.isArray(c)) {
    c = c.map(p => (p && (typeof p === 'string' ? p : (p.text || p.content))) || '').filter(Boolean).join('\n');
  } else if (c && typeof c === 'object') {
    c = JSON.stringify(c);
  }
  return typeof c === 'string' ? c.trim() : '';
}
function fitBlocks(blocks, max) {
  const join = bs => bs.map(b => '[' + b.role + ']\n' + b.text).join('\n\n');
  const all = join(blocks);
  if (all.length <= max) return all;
  const sys = blocks.find(b => b.role === 'system');
  const head = sys ? [{ role: 'system', text: sys.text.slice(0, Math.floor(max * 0.6)) }] : [];
  const headLen = join(head).length;
  const rest = sys ? blocks.filter(b => b !== sys) : blocks;
  const tail = [];
  let used = 0;
  for (let i = rest.length - 1; i >= 0; i--) {
    const piece = '[' + rest[i].role + ']\n' + rest[i].text + '\n\n';
    if (used + piece.length > max - headLen) break;
    tail.unshift(rest[i]);
    used += piece.length;
  }
  return join(head.concat(tail));
}
function promptFrom(payload) {
  const msgs = (payload && Array.isArray(payload.messages)) ? payload.messages : [];
  if (msgs.length) {
    const blocks = [];
    for (const m of msgs) {
      if (!m) continue;
      const t = blockText(m);
      if (t) blocks.push({ role: m.role || 'user', text: t });
    }
    if (blocks.length) return fitBlocks(blocks, PROMPT_MAX_CHARS).trim();
  }
  if (payload && typeof payload.text === 'string' && payload.text.trim()) return payload.text.slice(0, PROMPT_MAX_CHARS);
  if (payload && payload.prompt) return String(payload.prompt).slice(0, PROMPT_MAX_CHARS);
  return '';
}

/* ---- one model call: `opencode run`, stdin closed ---- */
function callCli(model, prompt) {
  return new Promise((resolve) => {
    const started = REAL_NOW();          // real clock: totals must not be modelled
    if (!fs.existsSync(OC_CMD)) {
      resolve({ model: model.id, ok: false, ms: 0, error: 'opencode.cmd not found at ' + OC_CMD });
      return;
    }
    /* Prompt goes through stdin, never the command line: Windows caps argv at
       ~32k chars, so a long prompt made spawn throw ENAMETOOLONG and killed the
       whole run (measured 2026-10-21: the same prompt via stdin exits 0). */
    const q = prompt.slice(0, PROMPT_MAX_CHARS);
    const cmd = '"' + OC_CMD + '" run -m ' + (model.cli || model.model);
    let out = '';
    let err = '';
    let done = false;
    const child = spawn(cmd, {
      shell: true, cwd: PROJECT_ROOT, windowsHide: true,
      env: process.env, stdio: ['pipe', 'pipe', 'pipe']
    });
    child.stdin.on('error', () => {});   // opencode can exit before reading stdin
    try { child.stdin.write(q); child.stdin.end(); } catch (e) {}
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      try { if (child.pid) spawn('taskkill /PID ' + child.pid + ' /T /F', { shell: true, windowsHide: true, stdio: 'ignore' }); } catch (e) {}
      try { child.kill(); } catch (e) {}
      resolve({ model: model.id, ok: false, ms: REAL_NOW() - started,
                error: 'timeout ' + Math.round(CLI_TIMEOUT_REAL_MS / 1000) + 's real (warped timer x' + warpQuantum + ')' });
    }, warpedTimeoutMs(CLI_TIMEOUT_REAL_MS));
    child.stdout.on('data', (d) => { if (out.length < 400000) out += d; });
    child.stderr.on('data', (d) => { if (err.length < 20000) err += d; });
    child.on('error', (e) => {
      if (done) return;
      done = true; clearTimeout(timer);
      resolve({ model: model.id, ok: false, ms: REAL_NOW() - started, error: e.message });
    });
    child.on('close', (code) => {
      if (done) return;
      done = true; clearTimeout(timer);
      // drop the "> build - model" header line the CLI prints first
      const lines = out.split(/\r?\n/);
      if (lines.length && /^\s*>/.test(lines[0])) lines.shift();
      const text = lines.join('\n').trim();
      if (!text) {
        resolve({ model: model.id, ok: false, ms: REAL_NOW() - started, code: code,
                  error: (err.trim().split(/\r?\n/).pop() || '') || ('empty reply, exit ' + code) });
        return;
      }
      resolve({ model: model.id, ok: true, ms: REAL_NOW() - started, code: code, text: text });
    });
  });
}

/* ---- the local API server: boot, auth, and one shared event subscription ---
 * Every path is under /api and the server has auth. See the header for the
 * measurements behind each of those; the short version is that a 200 with an
 * HTML body is the SPA answering a path the API does not serve.
 * ------------------------------------------------------------------------- */
function sleepReal(realMs) {
  return new Promise(r => setTimeout(r, warpedTimeoutMs(realMs)));
}

function ocAuth() {
  return 'Basic ' + Buffer.from(OC_USER + ':' + ocPassword).toString('base64');
}

async function ocJson(method, pathname, body, realTimeoutMs) {
  const res = await fetch(ocUrl + pathname, {
    method,
    headers: { Authorization: ocAuth(), 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(realTimeoutMs || 10000)   // platform-real: never warped
  });
  const text = await res.text();
  if (!res.ok) throw new Error(method + ' ' + pathname + ' -> ' + res.status + ' ' + text.slice(0, 200));
  return text ? JSON.parse(text) : null;    // v2 wraps every reply in {data:...}
}

function dispatchOcEvent(ev) {
  const set = ev && ev.data && ocHandlers.get(ev.data.sessionID);
  if (!set) return;
  for (const h of Array.from(set)) {
    try { h(ev); } catch (e) { /* one bad handler must not take the bus down */ }
  }
}

/* One subscription for every request: each run opens its own session, and
 * /api/event is the only place the deltas exist, so N subscriptions would
 * multiply the same bytes by N for nothing. */
function startOcBus() {
  if (ocAbort) return;
  ocAbort = new AbortController();
  (async () => {
    for (;;) {
      try {
        const res = await fetch(ocUrl + '/api/event', {
          headers: { Authorization: ocAuth(), Accept: 'text/event-stream' },
          signal: ocAbort.signal
        });
        log('oc bus connected status=' + res.status);
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf('\n\n')) >= 0) {
            const frame = buf.slice(0, i);
            buf = buf.slice(i + 2);
            for (const line of frame.split('\n')) {
              if (line.slice(0, 5) !== 'data:') continue;
              let ev;
              try { ev = JSON.parse(line.slice(5).trim()); } catch (e) { continue; }
              dispatchOcEvent(ev);
            }
          }
        }
        log('oc bus closed by the server');
      } catch (e) {
        if (ocAbort.signal.aborted) return;
        log('oc bus dropped: ' + String((e && e.message) || e));
        await sleepReal(OC_BUS_BACKOFF_REAL_MS);
      }
    }
  })();
}

/* Is something already listening on this port? A refused connection is the
 * answer we want -- "port busy" is why the port list is a list. */
function portBusy(port) {
  return new Promise((resolve) => {
    const sock = require('net').connect({ host: OC_HOST, port });
    const done = (busy) => { try { sock.destroy(); } catch (e) {} resolve(busy); };
    sock.setTimeout(1000);
    sock.on('connect', () => done(true));
    sock.on('timeout', () => done(true));
    sock.on('error', () => done(false));
  });
}

async function bootOcServer() {
  if (!fs.existsSync(OC_EXE)) {
    log('oc server: ' + OC_EXE + ' not found -- the CLI stays the model path');
    return false;
  }
  const candidates = [OC_PORT, OC_PORT - 1, OC_PORT + 1, OC_PORT + 2];
  let port = OC_PORT;
  for (const c of candidates) {
    if (await portBusy(c)) { log('oc server: port ' + c + ' is taken'); continue; }
    port = c;
    break;
  }
  ocUrl = 'http://' + OC_HOST + ':' + port;
  ocPassword = require('crypto').randomBytes(24).toString('hex');
  ocProc = spawn(OC_EXE, ['serve', '--hostname', OC_HOST, '--port', String(port)], {
    cwd: PROJECT_ROOT, windowsHide: true,
    // the password is set here, so the server never prints it and nothing
    // downstream has to read it back off a log line
    env: Object.assign({}, process.env, {
      OPENCODE_SERVER_USERNAME: OC_USER,
      OPENCODE_SERVER_PASSWORD: ocPassword
    }),
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const sink = (tag) => (d) => {
    try {
      fs.mkdirSync(path.dirname(OC_LOG), { recursive: true });
      fs.appendFileSync(OC_LOG, '[' + new Date(REAL_NOW()).toISOString() + '] ' + tag +
        d.toString().slice(-2000), 'utf8');
    } catch (e) { /* logging must never break a request */ }
  };
  ocProc.stdout.on('data', sink('out '));
  ocProc.stderr.on('data', sink('err '));
  /* An orphan of a previous gateway would hold this port behind a password
   * that died with it, and the next boot would look like a server that will
   * not start. Killing the child on the way out is cheaper than finding out. */
  const dropChild = () => { try { if (ocProc && !ocProc.killed) ocProc.kill(); } catch (e) {} };
  process.on('exit', dropChild);
  process.on('SIGINT', () => { dropChild(); process.exit(0); });
  process.on('SIGTERM', () => { dropChild(); process.exit(0); });
  ocProc.on('exit', (code, sig) => {
    log('oc server exited code=' + code + ' sig=' + sig);
    ocBoot = null; ocUp = false; ocPassword = ''; ocHandlers.clear();
  });
  const deadline = REAL_NOW() + warpedTimeoutMs(OC_BOOT_TIMEOUT_REAL_MS);
  for (;;) {
    if (REAL_NOW() > deadline) {
      log('oc server: still not answering after ' + Math.round(OC_BOOT_TIMEOUT_REAL_MS / 1000) + 's real');
      return false;
    }
    try {
      const r = await fetch(ocUrl + '/api/info', {
        headers: { Authorization: ocAuth() },
        signal: AbortSignal.timeout(2000)
      });
      if (r.ok) {
        log('oc server up on ' + ocUrl + ' pid=' + ocProc.pid +
            ' (api under /api, basic auth, username ' + OC_USER + ')');
        startOcBus();
        return true;
      }
    } catch (e) { /* not listening yet */ }
    await sleepReal(500);
  }
}

function ensureOcServer() {
  if (ocBoot) return ocBoot;
  ocBoot = bootOcServer().then((ok) => {
    ocUp = ok;
    if (!ok) {
      ocDegraded = true;
      log('degraded: no local opencode API -- model calls go through `opencode run` and the SSE is one-shot');
    }
    return ok;
  }).catch((e) => {
    ocDegraded = true;
    log('degraded: oc server boot threw ' + String((e && e.message) || e));
    return false;
  });
  return ocBoot;
}

/* ---- one model call over the v2 API, with real deltas --------------------
 * Deltas are optional: the buffered path passes null and gets the whole text,
 * the streaming path passes a writer and gets it a token at a time.
 * ------------------------------------------------------------------------- */
async function callServer(model, prompt, onDelta, control) {
  const started = REAL_NOW();
  const created = await ocJson('POST', '/api/session', {
    title: 'e2e-merge-' + model.id,
    model: { providerID: model.providerID, id: model.model },
    location: { directory: PROJECT_ROOT }
  }, 15000);
  const SID = created.data.id;

  let text = '';
  let deltas = 0;
  let firstMs = 0;
  let settled = false;
  let resolveFn;
  let rejectFn;
  const done = new Promise((res, rej) => { resolveFn = res; rejectFn = rej; });

  const onEvent = (ev) => {
    const d = ev.data || {};
    if (d.sessionID !== SID) return;
    const t = ev.type;
    if (control && control.aborted) {
      if (!settled) {
        settled = true;
        ocJson('POST', '/api/session/' + SID + '/interrupt', {}, 5000).catch(() => {});
        resolveFn();
      }
      return;
    }
    if (t === 'session.text.delta') {
      const delta = typeof d.delta === 'string' ? d.delta : '';
      if (!delta) return;
      if (!deltas) firstMs = REAL_NOW() - started;
      deltas++;
      text += delta;
      if (onDelta) onDelta(delta);
    } else if (t === 'session.text.ended') {
      if (typeof d.text === 'string' && d.text.length > text.length) text = d.text;
    } else if (t === 'session.execution.succeeded') {
      if (settled) return;
      settled = true;
      resolveFn();
    } else if (t === 'session.execution.failed') {
      if (settled) return;
      settled = true;
      rejectFn(new Error(String(d.error || d.message || 'execution failed')));
    } else if (t === 'session.permission.create') {
      /* The gateway is a text pipe. A tool call would park the run until a
       * human answers, so the request is refused and the model keeps its turn
       * instead of the request hanging until the deadline. */
      ocJson('POST', '/api/session/' + SID + '/permission/' + d.requestID + '/reply',
        { decision: 'reject', message: 'gateway is text-only' }, 5000).catch(() => {});
    }
  };

  let set = ocHandlers.get(SID);
  if (!set) { set = new Set(); ocHandlers.set(SID, set); }
  set.add(onEvent);

  const timer = setTimeout(() => {
    if (settled) return;
    settled = true;
    rejectFn(new Error('timeout ' + Math.round(CLI_TIMEOUT_REAL_MS / 1000) +
      's real (warped timer x' + warpQuantum + ')'));
  }, warpedTimeoutMs(CLI_TIMEOUT_REAL_MS));

  try {
    await ocJson('POST', '/api/session/' + SID + '/prompt', { text: prompt }, 20000);
    await done;
  } catch (e) {
    if (!deltas) throw e;      // nothing reached the client yet: the caller may retry on the CLI
    log('model ' + model.id + ' failed after ' + deltas + ' streamed deltas: ' +
        String((e && e.message) || e) + ' -- the client keeps what it already has');
    const partial = { model: model.id, deltas: deltas, first_ms: firstMs, partial: true };
    partial.ok = text.trim().length > 0;
    partial.ms = REAL_NOW() - started;
    partial.text = text;
    partial.error = String((e && e.message) || e);
    return partial;
  } finally {
    clearTimeout(timer);
    set.delete(onEvent);
    if (!set.size) ocHandlers.delete(SID);
    ocJson('DELETE', '/api/session/' + SID, undefined, 8000).catch(() => {});
  }
  const out = { model: model.id, deltas: deltas, first_ms: firstMs };
  out.ok = text.trim().length > 0;
  out.ms = REAL_NOW() - started;
  out.text = text;
  if (!out.ok) out.error = 'no text in the run';
  return out;
}
/* ---- one model call over plain HTTP ---------------------------------------
 * No member uses this today. It stays because it is the only path to an
 * OpenAI-compatible source that is not opencode, and rediscovering that costs
 * more than carrying 30 lines. Its key is read from the opencode config at call
 * time, so no secret lives in this file.
 * ------------------------------------------------------------------------- */
const HTTP_CALL_TIMEOUT_MS = 8000;   // AbortSignal.timeout is platform-real: 8 real seconds
async function callHttp(model, payload, prompt) {
  const started = REAL_NOW();
  const opts = providerOptions(model.provider);
  if (!opts || !opts.apiKey) {
    return { model: model.id, ok: false, ms: 0, error: 'no apiKey for provider ' + model.provider + ' in opencode.json' };
  }
  try {
    const body = Object.assign({}, payload, { model: model.name, stream: false });
    if (!body.messages) body.messages = [{ role: 'user', content: prompt }];
    delete body.text;
    const res = await fetch(model.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + opts.apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(HTTP_CALL_TIMEOUT_MS)
    });
    const text = await res.text();
    if (!res.ok) return { model: model.id, ok: false, ms: REAL_NOW() - started, status: res.status, text: text.slice(0, 400) };
    let content = text;
    try {
      const j = JSON.parse(text);
      content = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || text;
    } catch (e) { /* not JSON: keep raw */ }
    return { model: model.id, ok: true, ms: REAL_NOW() - started, status: res.status, text: String(content) };
  } catch (e) {
    return { model: model.id, ok: false, ms: REAL_NOW() - started,
             error: (e && e.name === 'TimeoutError') ? ('timeout ' + HTTP_CALL_TIMEOUT_MS + 'ms') : String((e && e.message) || e) };
  }
}

/* ---- one model, whichever way it can be reached --------------------------
 * The API server is the path; `opencode run` is the fallback for when it could
 * not start, and the fallback is only safe while nothing has been streamed --
 * a second run of the same prompt would put the answer on the wire twice.
 * ------------------------------------------------------------------------- */
const OLLAMA_CALL_TIMEOUT_MS = 30000;
async function callOllama(model, payload, prompt) {
  const started = REAL_NOW();
  try {
    const body = { model: model.name, messages: [{ role: 'user', content: prompt }], stream: false };
    const res = await fetch(model.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(OLLAMA_CALL_TIMEOUT_MS)
    });
    const text = await res.text();
    if (!res.ok) return { model: model.id, ok: false, ms: REAL_NOW() - started, status: res.status, text: text.slice(0, 400) };
    let content = text;
    try {
      const j = JSON.parse(text);
      content = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || text;
    } catch (e) { }
    return { model: model.id, ok: true, ms: REAL_NOW() - started, status: res.status, text: String(content) };
  } catch (e) {
    return { model: model.id, ok: false, ms: REAL_NOW() - started, error: String((e && e.message) || e) };
  }
}
function callModel(model, prompt, onDelta, control) {
  if (model.kind === 'http') return callHttp(model, null, prompt);
  if (model.kind === 'ollama') return callOllama(model, null, prompt);
  if (!ocDegraded) {
    return callServer(model, prompt, onDelta, control).catch((e) => {
      log('model ' + model.id + ' API call failed: ' + String((e && e.message) || e) +
          ' -- retrying through the CLI');
      return callCli(model, prompt);
    });
  }
  return callCli(model, prompt);
}

/* ---- every model, in parallel ---- */
function callAll(payload, onDelta, control) {
  const prompt = promptFrom(payload);
  return Promise.all(MODELS.map((m) => callModel(m, prompt,
    onDelta ? (delta) => onDelta(m, delta) : null, control)));
}

/* ---- scoring: the e2e-merge rule, kept as it was ---- */
function scoreText(text) {
  let score = 0;
  if (text.length > 100) score += 1;
  if (text.length > 500) score += 1;
  if (/```|\n- |\n\d+\./.test(text)) score += 1;
  if (/[\u0E00-\u0E7F]/.test(text)) score += 1;   // Thai script counts as complete
  if (text.includes('cross_check')) score -= 1;   // nested JSON noise
  return score;
}

/* Score every result, not only the winners: `all_models` reports r.score, and
 * with the old shape those were all undefined because the scored copies were a
 * separate array. Sort is stable, so a tie still goes to the earlier model. */
function mergeResults(results) {
  const scored = results.map((r) => Object.assign({}, r, { score: r.ok ? scoreText(r.text) : null }));
  const ok = scored.filter((r) => r.ok);
  if (!ok.length) return null;
  ok.sort((a, b) => b.score - a.score);
  return { winner: ok[0], scored: ok, all: scored };
}

/* ---- OpenAI-compatible answer: the shape the old e2e-merge returned ---- */
function openaiAnswer(merged) {
  const at = REAL_NOW();
  return {
    id: 'e2e-' + at,
    object: 'chat.completion',
    created: Math.floor(at / 1000),   // real epoch: a warped stamp would drift hours ahead
    model: 'e2e-merge(' + merged.winner.model + ')',
    choices: [{ index: 0, message: { role: 'assistant', content: merged.winner.text }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
    e2e_merge: {
      winner: merged.winner.model,
      winner_score: merged.winner.score,
      all_models: merged.all.map(r => ({ model: r.model, ok: r.ok, score: r.score, ms: r.ms, error: r.error || null })),
      timestamp: new Date().toISOString()
    }
  };
}

/* ---- SSE -----------------------------------------------------------------
 * Two paths reach it. The degraded one (no local opencode API) still answers
 * with the whole buffered answer in a single chunk -- that is what this did
 * before, and it is all a client can render from a buffered answer. The live
 * one forwards the token deltas as they arrive.
 *
 * The live path has to choose a model before the first byte. An
 * OpenAI-compatible client paints whatever arrives, so "wait for every model,
 * then send the best-scoring one" means no answer until the slowest model is
 * done -- which is what the buffered merge did, and longcat was up to 45 s of
 * that for an answer that never changed (winner=mimo in 6 of 6 merged calls in
 * the log). So the stream commits to MODELS[0] and reports every model's score
 * in the final chunk: the decision is visible instead of implied, and the
 * buffered POST and the 4097 cross-check still pick by score.
 */
function writeSse(res, payload) {
  const content = (payload.choices && payload.choices[0] && payload.choices[0].message.content) || '';
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  res.write('data: ' + JSON.stringify({
    id: payload.id, object: 'chat.completion.chunk', created: payload.created, model: payload.model,
    choices: [{ index: 0, delta: { role: 'assistant', content: content }, finish_reason: null }]
  }) + '\n\n');
  res.write('data: ' + JSON.stringify({
    id: payload.id, object: 'chat.completion.chunk', created: payload.created, model: payload.model,
    choices: [{ index: 0, delta: {}, finish_reason: 'stop' }]
  }) + '\n\n');
  res.write('data: [DONE]\n\n');
  res.end();
}

function sseSend(res, obj) {
  if (!res.writableEnded) res.write('data: ' + JSON.stringify(obj) + '\n\n');
}

async function streamMerge(req, res, payload, extra) {
  const at = REAL_NOW();
  const seq = ++requestSeq;
  const prompt = promptFrom(payload);
  const primary = MODELS[0];
  const base = {
    id: 'e2e-' + at,
    object: 'chat.completion.chunk',
    created: Math.floor(at / 1000),      // real epoch: a warped stamp would drift hours ahead
    model: 'e2e-merge(' + primary.id + ')'
  };
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Type': 'no-cache',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no'            // a buffering proxy would undo the whole point
  });
  const chunk = (delta, finish, extraFields) => sseSend(res, Object.assign({}, base, {
    choices: [{ index: 0, delta: delta || {}, finish_reason: finish || null }]
  }, extraFields || {}));

  chunk({ role: 'assistant', content: '' });   // clients want the role before text

  const control = { aborted: false };
  res.on('close', () => { control.aborted = true; });

  let chars = 0;
  let firstMs = 0;
  const main = callModel(primary, prompt, (delta) => {
    if (!chars) firstMs = REAL_NOW() - at;
    chars += delta.length;
    chunk({ content: delta });
  }, control);
  const rest = MODELS.slice(1).map((m) => callModel(m, prompt, null, control));
  const results = await Promise.all([main].concat(rest));
  const merged = mergeResults(results);
  const mainRes = results[0];

  let recovery = null;
  if (!mainRes.ok && merged) {
    /* The streamed model produced nothing at all, so nothing is on the wire to
     * contradict: the best text still in hand goes out now, once. */
    recovery = merged.winner.model;
    chunk({ content: merged.winner.text }, null, { e2e_recovery: { from: merged.winner.model } });
  } else if (!mainRes.ok) {
    chunk({}, 'stop', {
      error: { message: 'every model failed', details: results.map((r) => ({ model: r.model, error: r.error || null })) }
    });
  }

  chunk({}, 'stop', {
    e2e_merge: {
      mode: 'stream',
      streamed: mainRes.ok ? primary.id : null,
      winner: merged ? merged.winner.model : null,
      winner_score: merged ? merged.winner.score : null,
      streamed_matches_winner: merged ? merged.winner.model === primary.id : false,
      chars: chars,
      first_delta_ms: firstMs,
      total_ms: REAL_NOW() - at,
      recovery_from: recovery,
      memory: extra || null,
      all_models: results.map((r) => ({ model: r.model, ok: r.ok, score: r.score, ms: r.ms, deltas: r.deltas || 0, error: r.error || null })),
      timestamp: new Date().toISOString()
    }
  });
  log('stream#' + seq + ' done in ' + (REAL_NOW() - at) + 'real_ms chars=' + chars +
      ' first_delta_ms=' + firstMs + ' ' + (warp && warp.running ? ('stamp=' + warp.stampLocal()) : 'stamp=unwarped') +
      ' streamed=' + (mainRes.ok ? mainRes.model : 'none') + ' ' +
      results.map((r) => r.model + '=' + (r.ok ? ('ok:' + r.ms + 'ms') : ('fail:' + (r.error || '')))).join(' '));
  if (!res.writableEnded) res.write('data: [DONE]\n\n');
  res.end();
}
/* ---- cross-check verdict: the dual-proxy rule, kept ---- */
function verdictOf(results) {
  const ok = results.filter(r => r.ok);
  if (!ok.length) return { verdict: 'all_failed', primary: null };
  if (ok.length === 1) return { verdict: 'only_' + ok[0].model, primary: ok[0] };
  const heads = ok.map(r => r.text.slice(0, 500));
  const verdict = heads.every(t => t === heads[0]) ? 'identical' : 'divergent';
  return { verdict: verdict, primary: ok[0] };
}

/* ---- memory: e2e-memory.json, our own store (see MEMORY_INDEX above).
   Whatever is in the file is normalised to {memories:[...]}, so a hand-edited
   or older shape degrades to an empty list instead of crashing a request. ---- */
function loadIndex() {
  try {
    if (fs.existsSync(MEMORY_INDEX)) {
      const parsed = JSON.parse(fs.readFileSync(MEMORY_INDEX, 'utf8'));
      if (Array.isArray(parsed)) return { memories: parsed, version: 1 };
      if (parsed && Array.isArray(parsed.memories)) return parsed;
      log('memory index has unexpected shape, using empty list: ' + Object.keys(parsed || {}).join(','));
    }
  } catch (e) { log('memory index unreadable: ' + String((e && e.message) || e)); }
  return { memories: [], version: 1 };
}
function saveIndex(idx) {
  fs.mkdirSync(MEMORY_DIR, { recursive: true });
  fs.writeFileSync(MEMORY_INDEX, JSON.stringify(idx, null, 2), 'utf8');
}
function memoryStore(key, content, tags) {
  const idx = loadIndex();
  const now = new Date().toISOString();
  const entry = { key: key, content: content, tags: tags || [], created: now, updated: now };
  idx.memories = idx.memories.filter(m => m.key !== key);
  idx.memories.push(entry);
  saveIndex(idx);
  return entry;
}
function memoryGet(key) { return loadIndex().memories.find(m => m.key === key) || null; }
function memorySearch(query, limit) {
  const q = String(query || '').toLowerCase();
  return loadIndex().memories
    .filter(m => m.key.toLowerCase().includes(q) || m.content.toLowerCase().includes(q) ||
                 (m.tags || []).some(t => t.toLowerCase().includes(q)))
    .slice(-(limit || 10)).reverse();
}
function memoryList(limit) { return loadIndex().memories.slice(-(limit || 50)).reverse(); }
function memoryDelete(key) {
  const idx = loadIndex();
  const before = idx.memories.length;
  idx.memories = idx.memories.filter(m => m.key !== key);
  saveIndex(idx);
  return { deleted: before !== idx.memories.length, key: key };
}

/* ---- services registry: the same URLs the old unified-gateway published ---- */
const SERVICES = {
  'e2e-merge': { url: 'http://localhost:' + PORT_MERGE + '/v1', models: MODELS.map((m) => m.id) },
  'dual-proxy': { url: 'http://localhost:' + PORT_CROSS + '/v1', models: MODELS.map((m) => m.id) },
  'whatisthis': { url: 'http://localhost:8788', models: ['chat', 'terminal'] },
  'airflow': { url: 'http://localhost:8091', models: ['dag', 'task'] },
  'mode-chat': { url: 'http://localhost:8022', models: ['chat'] },
  'infinity': { url: 'http://localhost:5000', models: ['memory', 'search'] },
  'chocolate': { url: 'http://localhost:80', models: ['portal', 'registry'] }
};
const SERVICE_MAP = {
  '/airflow': 'airflow', '/whatisthis': 'whatisthis', '/mode-chat': 'mode-chat',
  '/infinity': 'infinity', '/chocolate': 'chocolate', '/portal': 'chocolate',
  '/registry': 'chocolate', '/opencode': 'e2e-merge', '/dual-proxy': 'dual-proxy'
};

function readBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (d) => { if (body.length < 2000000) body += d; });
    req.on('end', () => resolve(body));
    req.on('error', () => resolve(body));
  });
}

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

function statusObject(port, mode) {
  return {
    ok: true, 
    gateway: 'unified-e2e', 
    version: '1.1-detailed',
    port: port, 
    mode: mode, 
    pid: process.pid,
    models: MODELS.map(m => ({ id: m.id, name: m.name, kind: m.kind, desc: m.desc || null, priority: m.priority || 0 })),
    stream: ocUp ? 'live' : (ocDegraded ? 'one-shot' : 'starting'),
    lan: { bound: '0.0.0.0', token_required_outside_loopback: true, token_file: LAN_TOKEN_FILE, token_present: !!loadLanToken() },
    oc_api: { url: ocUrl || ('http://' + OC_HOST + ':' + OC_PORT + ' (not chosen yet)'), up: ocUp, degraded: ocDegraded, pid: ocProc ? ocProc.pid : null, sessions: ocHandlers.size },
    uptime_s: Math.round(process.uptime()),
    memory: { dir: MEMORY_DIR, count: loadIndex().memories.length },
    timewarp: warp && warp.running ? { running: true, quantum: warp.quantum, detail: warp.detail } : { running: false },
    timestamp: new Date().toISOString()
  };
}

/* ---- one way in for both ports: JSON, or SSE when the client asks for it -- */
async function answerOrStream(req, res, payload, extra) {
  /* Same reasoning as the cross route: a body with no prompt is a probe, not a
     question. Answer it with the gateway's status instead of spending a model
     call to be told "you must provide a message". */
  if (!promptFrom(payload)) {
    json(res, 200, statusObject(PORT_MERGE, 'e2e-merge'));
    return;
  }
  if (payload.stream) {
    const live = await ensureOcServer().catch(() => false);
    if (live) { await streamMerge(req, res, payload, extra); return; }
    log('stream requested with no local opencode API -- buffered answer in one chunk');
  }
  const out = await handleMerge(payload, extra);
  if (payload.stream && out.code === 200) { writeSse(res, out.body); return; }
  json(res, out.code, out.body);
}

/* ---- 4097: cross-check ---- */
async function handleCross(req, res) {
  const raw = await readBody(req);
  let payload = {};
  if (raw) { try { payload = JSON.parse(raw); } catch (e) { json(res, 400, { error: 'bad json' }); return; } }
  /* A request with no prompt in it is not a cross-check, it is a probe. This
     port answers EVERY path, so `GET /api/info` lands here, and the knowledge
     bridge DAG sends exactly that every two minutes as its fallback when 4096
     answers 401. Calling the model with an empty prompt produced a failed
     session every time -- and while the model was out of quota that cost
     nothing, because the quota error came back first. With a model that
     answers, it costs a real request per probe. Answer probes with the
     gateway's own status instead of spending a model call on them. */
  if (!promptFrom(payload)) {
    json(res, 200, statusObject(PORT_CROSS, 'cross-check'));
    return;
  }
  const results = await callAll(payload);
  const v = verdictOf(results);
  log('cross#' + (++requestSeq) + ' verdict=' + v.verdict + ' ' +
      results.map(r => r.model + '=' + (r.ok ? ('ok:' + r.ms + 'ms') : 'fail')).join(' '));
  if (!v.primary) {
    json(res, 502, { error: 'all models failed', details: results.map(r => ({ model: r.model, ok: r.ok, error: r.error || null, ms: r.ms })) });
    return;
  }
  let merged;
  try { merged = JSON.parse(v.primary.text); } catch (e) { merged = { content: v.primary.text }; }
  merged.cross_check = {
    verdict: v.verdict,
    models: results.map(r => ({ model: r.model, ok: r.ok, status: r.status || null, ms: r.ms })),
    timestamp: new Date().toISOString()
  };
  json(res, 200, merged);
}

/* ---- merge: used by 4098 directly and by the 4099 chat route ---- */
async function handleMerge(payload, extra) {
  const req = ++requestSeq;
  const started = REAL_NOW();
  const promptLen = promptFrom(payload).length;
  log('merge#' + req + ' start prompt_chars=' + promptLen + ' models=' + MODELS.length);
  const results = await callAll(payload);
  const merged = mergeResults(results);
  const duration = REAL_NOW() - started;
  log('merge#' + req + ' done in ' + duration + 'real_ms ' +
      (warp && warp.running ? ('stamp=' + warp.stampLocal()) : 'stamp=unwarped') + ' ' +
      (merged ? ('winner=' + merged.winner.model + ' score=' + merged.winner.score + ' len=' + (merged.winner.text||'').length) : 'FAILED') + ' ' +
      results.map(r => r.model + '=' + (r.ok ? ('ok:' + r.ms + 'ms:' + (r.text||'').length) : ('fail:' + (r.error || r.status || '')))).join(' '));
  if (!merged) {
    return { code: 502, body: { error: 'all models failed', details: results.map(r => ({ model: r.model, ok: r.ok, error: r.error || null, ms: r.ms, text_len: (r.text||'').length })) } };
  }
  const answer = openaiAnswer(merged);
  if (extra) answer.e2e_merge = Object.assign(answer.e2e_merge || {}, { memory: extra, request_id: req, duration_ms: duration, models_called: results.length });
  else answer.e2e_merge = Object.assign(answer.e2e_merge || {}, { request_id: req, duration_ms: duration, models_called: results.length });
  return { code: 200, body: answer };
}

/* ---- 4099: registry, memory, proxies ---- */
async function handleUnified(req, res, pathname) {
  if (pathname === '/status' || pathname === '/health') {
    const checks = await Promise.all(Object.entries(SERVICES).map(async (entry) => {
      const name = entry[0];
      const svc = entry[1];
      try {
        const r = await fetch(svc.url + '/status', { method: 'GET', signal: AbortSignal.timeout(2000) });
        return { service: name, ok: r.ok, url: svc.url };
      } catch (e) { return { service: name, ok: false, url: svc.url }; }
    }));
    json(res, 200, Object.assign(statusObject(PORT_UNIFIED, 'unified'), { services: checks, memory_dir: MEMORY_DIR }));
    return;
  }

  if (pathname.startsWith('/memory/')) {
    const cmd = pathname.split('/memory/')[1];
    const raw = await readBody(req);
    let payload = {};
    if (raw) { try { payload = JSON.parse(raw); } catch (e) { json(res, 400, { error: 'bad json' }); return; } }
    let result;
    switch (cmd) {
      case 'store': result = memoryStore(payload.key, payload.content, payload.tags || []); break;
      case 'get': result = memoryGet(payload.key); break;
      case 'search': result = memorySearch(payload.query, payload.limit); break;
      case 'list': result = memoryList(payload.limit); break;
      case 'delete': result = memoryDelete(payload.key); break;
      default: json(res, 404, { error: 'memory command not found', command: cmd }); return;
    }
    json(res, 200, { ok: true, command: cmd, result: result });
    return;
  }

  if (pathname === '/v1/chat/completions' || pathname === '/chat/completions') {
    const raw = await readBody(req);
    let payload = {};
    try { payload = JSON.parse(raw || '{}'); } catch (e) { json(res, 400, { error: 'bad json' }); return; }
    let injected = null;
    if (payload.inject_memory) {
      const mem = memorySearch(payload.inject_memory, 5);
      if (mem.length) {
        injected = mem.map(m => m.key);
        payload.messages = [{ role: 'system', content: 'Relevant memory:\n' + mem.map(m => '- ' + m.key + ': ' + m.content).join('\n') }]
          .concat(payload.messages || []);
      }
      delete payload.inject_memory;
    }
    await answerOrStream(req, res, payload, injected);
    return;
  }

  if (pathname === '/v1/models' || pathname === '/models') {
    json(res, 200, { object: 'list', data: MODELS.map(m => ({ id: 'e2e/' + m.id, object: 'model', owned_by: 'e2e' })) });
    return;
  }

  let target = null;
  for (const prefix of Object.keys(SERVICE_MAP)) {
    if (pathname.startsWith(prefix)) { target = SERVICE_MAP[prefix]; break; }
  }
  if (!target) { json(res, 404, { error: 'not found', path: pathname, available: Object.keys(SERVICE_MAP) }); return; }

  const raw = await readBody(req);
  let payload = {};
  if (raw) { try { payload = JSON.parse(raw); } catch (e) { payload = {}; } }
  try {
    const rest = pathname.slice(target.length) || '/';
    const r = await fetch(SERVICES[target].url + rest, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(30000)
    });
    const text = await r.text();
    res.writeHead(r.ok ? 200 : r.status, { 'Content-Type': 'application/json' });
    res.end(text);
  } catch (e) {
    json(res, 502, { error: 'upstream unreachable', service: target, message: String((e && e.message) || e) });
  }
}

/* ---- one listener per port ---- */
function serve(port, mode) {
  const server = http.createServer(async (req, res) => {
    const pathname = (req.url || '/').split('?')[0];
    try {
      if (pathname === '/status' || pathname === '/health') { json(res, 200, statusObject(port, mode)); return; }
      if (!lanAllowed(req)) {
        json(res, 403, {
          ok: false, error: 'this gateway is local only',
          hint: 'from another machine send the X-Whatisthis-Token header (or Authorization: Bearer)'
        });
        return;
      }

      if (port === PORT_CROSS) { await handleCross(req, res); return; }

      if (port === PORT_MERGE) {
        if (req.method === 'GET' && (pathname === '/v1/models' || pathname === '/models')) {
          json(res, 200, { object: 'list', data: MODELS.map(m => ({ id: 'e2e/' + m.id, object: 'model', owned_by: 'e2e', created: Math.floor(Date.now()/1000), description: m.desc || m.name })) });
          return;
        }
        if (req.method !== 'POST') { json(res, 405, { error: 'POST a chat body to /v1/chat/completions or GET /v1/models' }); return; }
        const raw = await readBody(req);
        let payload = {};
        try { payload = JSON.parse(raw || '{}'); } catch (e) { json(res, 400, { error: 'bad json' }); return; }
        await answerOrStream(req, res, payload, null);
        return;
      }

      if (port === PORT_UNIFIED) { await handleUnified(req, res, pathname); return; }
      json(res, 404, { error: 'no route', port: port });
    } catch (e) {
      log('ERROR port=' + port + ' ' + String((e && e.stack) || e));
      json(res, 500, { error: 'gateway error', message: String((e && e.message) || e) });
    }
  });
  server.on('error', (e) => { log('LISTEN ERROR port=' + port + ' ' + e.message); });
  /* 0.0.0.0 so every machine on the LAN reaches the gateway by the host LAN
     address (never a literal: .10/.37/.45 leases all churned, .23 static
     since 2026-12-11) -- localhost only served this Windows session. */
  server.listen(port, '0.0.0.0', () => log('listening port=' + port + ' mode=' + mode));
}

/* ---- GPU monitor: the old files ran rocm-smi every 10 s and failed every time
   on Windows; only schedule the timer when the tool actually exists. ---- */
function gpuAvailable() {
  try {
    const r = spawnSync('rocm-smi', ['--showtemp'], { windowsHide: true, timeout: 4000 });
    return !r.error;
  } catch (e) { return false; }
}

function main() {
  enableTimewarp();          // newest option first: every later stamp is warped
  const gpu = gpuAvailable();
  log('boot pid=' + process.pid + ' root=' + PROJECT_ROOT + ' oc=' + OC_CMD +
      ' oc_exists=' + fs.existsSync(OC_CMD) + ' gpu=' + gpu);
  serve(PORT_CROSS, 'cross-check');
  serve(PORT_MERGE, 'e2e-merge');
  serve(PORT_UNIFIED, 'unified');
  /* The listeners come up first and answer /status while the API server is
   * still booting; a request that needs a model waits on the same promise, and
   * nothing waits on it here -- a slow boot must not delay the health answer. */
  ensureOcServer().catch(() => {});
  log('memory index: ' + MEMORY_INDEX);
}

main();
