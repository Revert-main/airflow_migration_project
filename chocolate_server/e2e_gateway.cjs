'use strict';
/* e2e_gateway.cjs -- the live owner of ports 4097 (cross), 4098 (merge), 4099 (unified).
 *
 * Why this file exists (2026-12-28): unified-e2e-gateway.cjs used to own all three
 * ports with its own model keys; it was deleted when its cross-check scoring moved
 * into sara_merge.cjs -- a library with no listener -- leaving the ports ownerless
 * while four consumers kept probing them:
 *   - botphotal e2e-first path   POST :4098/v1/chat/completions  (model e2e-merged)
 *   - ops models-test-free tool  POST :4098/v1/chat/completions
 *   - portal /api/e2e            GET  :4098/status + :4099/v1/models
 *   - assistant notification     GET  :4097/   (200-399 counts as healthy)
 *
 * The rebuild is deliberately keyless. Health and models doors are answered here
 * from one status object; REAL chat -- the owner's hard requirement -- goes through
 * the SAME machinery the other doors already trust, in order:
 *   1. sara_model_forum.compare() -- Sara Ask's own cross-model forum: the active
 *      set from model-preference.json + model-sets.json (up to 3 members,
 *      sequential by measured design), judged by sara_merge.mergeCandidates --
 *      i.e. the Sara Modal cross-check scorer ported from THIS gateway's old
 *      unified-e2e-gateway.cjs. One retry on quota noise is the forum's own.
 *   2. whatisthis/terminal.cjs runOpencode() direct chain -- the proven
 *      `opencode run -m ...` spawn (botphotal/index.cjs:540-554) for the day
 *      the forum's files are unreadable or every member fails.
 * No API key, no upstream quota, no shell: argv straight into spawn, so a
 * message can never become a command.
 *
 * One chat at a time, by design: two parallel runs pile onto the same account and
 * look like a hang from here (botphotal/index.cjs:549-551, sara_model_forum.cjs
 * measured the same). The queue rejects beyond E2E_CHAT_MAX_QUEUE instead of
 * growing without bound.
 *
 * Persisted by start_all.ps1 $Services + watch_services.ps1 $Watch
 * (SaraInfinity-StartAll has a boot trigger, the watchdog re-invokes the
 * launcher every 60s) -- so a reboot or a crash brings these doors back.
 *
 *   node e2e_gateway.cjs          # foreground
 *   E2E_CHAT_MODELS=a,b  E2E_FORUM_TIMEOUT_MS=20000  E2E_CHAT_MAX_QUEUE=6
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const terminal = require('./whatisthis/terminal.cjs');
const registry = require('./whatisthis/registry.cjs');
const forum = require('./sara_model_forum.cjs');

/* Chat events go to a real file: the gateway is started three different ways
   (foreground, ensure_e2e.ps1, start_all) and console output only survives the
   first. First incident this caught: a chat turn whose client had already
   timed out kept the room quiet for minutes with no trace anywhere. */
const LOG_FILE = path.join(__dirname, 'logs', 'e2e_gateway.log');
function log(msg) {
    const line = '[' + new Date().toISOString() + '] ' + msg;
    console.log(line);
    try { fs.appendFile(LOG_FILE, line + '\n', () => { }); } catch (e) { /* best effort */ }
}

const PORTS = { cross: 4097, merge: 4098, unified: 4099 };
const T0 = Date.now();

/* The chain is tried in order until one answers with real text. nemotron first:
   measured answering on THIS day through this exact spawn path (sara ask picked
   it as forum winner in 9.4s, 2026-12-28); big-pickle/deepseek are botphotal's
   measured fallbacks (2026-11-25). Dead catalogue entries are skipped, not fatal. */
const CHAIN = String(process.env.E2E_CHAT_MODELS ||
    'opencode/nemotron-3.5-lightning-free,opencode/big-pickle,opencode/deepseek-v4.1-flash-free')
    .split(',').map(s => s.trim()).filter(Boolean);
const CHAT_TIMEOUT_MS = Math.max(15000, Number(process.env.E2E_CHAT_TIMEOUT_MS) || 90000);
/* Per-member budget inside the forum. Forum members run sequentially, so this
   is also the worst-case wall for one forum turn (x3 members). Measured: real
   turns answer in 5-10s; 20s is generous without letting a stalled member eat
   botphotal's 35s e2e budget or ops' 60s tool timeout. */
const FORUM_TIMEOUT_MS = Math.max(5000, Number(process.env.E2E_FORUM_TIMEOUT_MS) || 20000);
const MAX_QUEUE = Math.max(1, Number(process.env.E2E_CHAT_MAX_QUEUE) || 6);
const DEAD_ANSWER = /^(Model unavailable|Free usage limit|.*no such model|.*not found)/i;

/* ---------------- serialised chat queue ---------------- */
let queue = Promise.resolve();
let depth = 0;

function chatEnqueue(prompt, wantModel) {
    if (depth >= MAX_QUEUE) {
        return Promise.resolve({
            status: 429,
            body: { ok: false, error: 'chat queue full', depth: depth, max: MAX_QUEUE }
        });
    }
    depth++;
    const job = queue.then(async () => {
        try { return await chatRun(prompt, wantModel); }
        finally { depth--; }
    });
    queue = job.catch(() => { /* a failed turn must not poison the chain */ });
    return job;
}

async function chatRun(prompt, wantModel) {
    const t0 = Date.now();
    log('chat enter: prompt=' + prompt.length + 'ch model=' + (wantModel || '(chain)'));
    /* Path 1 -- the forum: Sara Ask's model source and the Sara Modal scorer,
       the same two pieces /api/sara/ask races. includeText so every member's
       reply survives as evidence (sara ask asks for votes only). A named,
       non-e2e model becomes a single-member forum: same door, no cross-check
       overhead the caller did not ask for. */
    const named = String(wantModel || '').trim();
    const forumModels = (named && named.indexOf('/') > 0 && !/^e2e(\/|$)/i.test(named))
        ? [named] : null;
    let forumEvidence = null;
    try {
        const out = await forum.compare(prompt.slice(0, 4000), forumModels, {
            question: prompt, timeoutMs: FORUM_TIMEOUT_MS, includeText: true
        });
        forumEvidence = out || null;
        if (out && out.ok && String(out.answer || '').trim()) {
            log('forum ANSWERED in ' + (Date.now() - t0) + 'ms winner=' + out.winner +
                ' score=' + out.winnerScore);
            return {
                status: 200, prompt: prompt,
                model: String(out.winner || 'forum'), output: String(out.answer).trim(),
                ms: Number(out.ms) || 0, usage: null,
                attempts: (out.candidates || []).map(c => ({
                    model: c.source, ok: !!c.ok, ms: c.ms || 0,
                    score: c.score, error: c.error || null
                })),
                cross_check: {
                    via: out.via || 'sara-model-forum', winner: out.winner,
                    winnerScore: out.winnerScore, lang: out.lang,
                    members: (out.models || []).map(m => ({
                        model: m.model, ok: !!m.ok, ms: m.ms || 0,
                        chars: m.chars || 0, error: m.error || null
                    }))
                }
            };
        }
    } catch (e) {
        forumEvidence = { ok: false, error: String((e && e.message) || e) };
    }
    log('forum done in ' + (Date.now() - t0) + 'ms: ok=' +
        !!(forumEvidence && forumEvidence.ok) + ' err=' +
        ((forumEvidence && forumEvidence.error) || 'none'));

    /* Path 2 -- the direct spawn chain, kept as evidence-backed fallback: the
       forum is file-driven (preference + sets) and files can be unreadable, so
       a broken forum must cost a slower answer, never a dead door. */
    const exe = terminal.resolveBin();
    if (!exe) {
        return {
            status: 503,
            body: {
                ok: false, error: 'opencode is not installed on this machine',
                forum: forumEvidence && forumEvidence.error ? forumEvidence.error : 'forum gave no answer'
            }
        };
    }
    let chain = CHAIN.slice();
    if (named && named.indexOf('/') > 0 && !/^e2e(\/|$)/i.test(named)) {
        chain = [named].concat(CHAIN.filter(m => m !== named));
    }
    const attempts = [];
    for (const model of chain) {
        let r;
        log('chain attempt ' + model + ' (t+' + (Date.now() - t0) + 'ms)');
        try {
            r = await terminal.runOpencode(exe, prompt, model, CHAT_TIMEOUT_MS);
        } catch (e) {
            r = { ok: false, error: String((e && e.message) || e) };
        }
        const out = r && r.output ? String(r.output).trim() : '';
        const dead = !out || DEAD_ANSWER.test(out.slice(0, 200));
        log('chain result ' + model + ' in ' + ((r && r.ms) || 0) + 'ms dead=' + dead +
            (dead ? ' err=' + ((out ? out.slice(0, 120) : (r && r.error)) || 'empty') : ''));
        attempts.push({
            model: model, ok: !dead, ms: (r && r.ms) || 0,
            error: dead ? (out ? out.slice(0, 200) : ((r && r.error) || 'empty answer')) : null
        });
        if (!dead) {
            return {
                status: 200, prompt: prompt, model: model, output: out,
                ms: (r && r.ms) || 0, usage: (r && r.usage) || null,
                attempts: attempts,
                cross_check: {
                    via: 'runOpencode-chain', winner: model, winnerScore: null,
                    members: attempts.slice(),
                    forum_error: forumEvidence && (forumEvidence.error || (forumEvidence.ok === false ? 'no answer' : null))
                }
            };
        }
    }
    log('chat FAILED after ' + (Date.now() - t0) + 'ms: every model in the chain failed');
    return {
        status: 503,
        body: {
            ok: false, error: 'every model in the chain failed',
            attempts: attempts,
            forum: forumEvidence || null
        }
    };
}

/* ---------------- doors ---------------- */
function statusBody() {
    return {
        ok: true,
        stream: 'sara-model-forum',      /* how chat is served: forum + Sara Modal scorer */
        models: CHAIN.slice(),
        forum: { via: 'sara_model_forum.cjs', scorer: 'sara_merge.cjs',
                 per_member_timeout_ms: FORUM_TIMEOUT_MS,
                 active: (function () { try { return forum.activeModels() || []; } catch (e) { return []; } })() },
        pid: process.pid,
        uptime_s: Math.round((Date.now() - T0) / 1000),
        lan: null,                        /* filled by the portal's own lanIp if asked */
        mode: 'forum-sequential+run-chain-fallback',
        gateway: null,                    /* the old serve-gateway is not part of this */
        oc_api: null,
        queue: { depth: depth, max: MAX_QUEUE },
        ports: PORTS
    };
}

let setsCache = { at: 0, ids: null };

/* The catalogue the other doors already serve: every member and default of every
   set in model-sets.json (the same file sara_model_forum and /api/model read),
   plus this gateway's e2e aliases. Cached 60s -- a /v1/models call must not
   spawn opencode, and sets files change on owner action, not per request. */
function setCatalogue() {
    const now = Date.now();
    if (setsCache.ids && now - setsCache.at < 60000) return setsCache.ids;
    const ids = [];
    const push = (m) => {
        const id = String(m || '').trim();
        if (id && ids.indexOf(id) === -1) ids.push(id);
    };
    try {
        const sets = registry.readModelSets() || {};
        for (const s of Object.values(sets)) {
            if (!s) continue;
            push(s.default);
            if (Array.isArray(s.models)) for (const m of s.models) push(m);
            if (s.aliases && typeof s.aliases === 'object') {
                for (const t of Object.values(s.aliases)) push(t);
            }
        }
    } catch (e) { /* sets unreadable: the static ids below still answer */ }
    try {
        const am = forum.activeModels();
        if (Array.isArray(am)) for (const m of am) push(m);
    } catch (e) { /* optional: forum's own fallback chain still answers */ }
    setsCache = { at: now, ids: ids };
    return ids;
}

function modelsBody() {
    const raw = ['e2e-merged', 'e2e-qwen'].concat(setCatalogue()).concat(CHAIN);
    const ids = [];
    for (const id of raw) { if (id && ids.indexOf(id) === -1) ids.push(id); }
    return {
        object: 'list',
        data: ids.map(id => ({
            id: id, object: 'model',
            owned_by: /^e2e/.test(id) ? 'e2e-gateway'
                : (id.indexOf('opencode/') === 0 ? 'opencode' : 'model-set')
        }))
    };
}

function completionBody(r) {
    return {
        id: 'chatcmpl-e2e-' + Date.now(),
        object: 'chat.completion',
        created: Math.floor(Date.now() / 1000),
        model: r.model,
        choices: [{
            index: 0,
            message: { role: 'assistant', content: r.output },
            finish_reason: 'stop'
        }],
        usage: {
            prompt_tokens: Math.ceil(r.prompt.length / 4),
            completion_tokens: Math.ceil(r.output.length / 4),
            total_tokens: Math.ceil((r.prompt.length + r.output.length) / 4)
        },
        /* non-standard, harmless, useful: who answered, how the Sara Modal
           scorer judged the forum, and how long the whole turn took */
        ms: r.ms,
        e2e: { served_by: 'e2e_gateway.cjs', cross_check: r.cross_check || null, attempts: r.attempts }
    };
}

/* ---------------- http ---------------- */
function sendJson(res, status, obj) {
    const body = JSON.stringify(obj);
    res.writeHead(status, {
        'content-type': 'application/json; charset=utf-8',
        'content-length': Buffer.byteLength(body),
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'content-type',
        'access-control-allow-methods': 'GET,POST,OPTIONS',
        'cache-control': 'no-store'
    });
    res.end(body);
}

function sendSse(res, chunks) {
    res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache',
        'access-control-allow-origin': '*',
        connection: 'keep-alive'
    });
    for (const c of chunks) res.write(c);
    res.end();
}

function readJsonBody(req, cap) {
    return new Promise((resolve) => {
        let size = 0;
        const parts = [];
        req.on('data', (d) => {
            size += d.length;
            if (size > cap) { resolve(null); req.destroy(); return; }
            parts.push(d);
        });
        req.on('end', () => {
            if (!parts.length) return resolve({});
            try { resolve(JSON.parse(Buffer.concat(parts).toString('utf8'))); }
            catch (e) { resolve(null); }
        });
        req.on('error', () => resolve(null));
    });
}

function promptFrom(body) {
    if (!body) return '';
    if (typeof body.prompt === 'string' && body.prompt.trim()) return body.prompt.trim();
    if (typeof body.question === 'string' && body.question.trim()) return body.question.trim();
    if (Array.isArray(body.messages)) {
        for (let i = body.messages.length - 1; i >= 0; i--) {
            const m = body.messages[i];
            if (m && m.role === 'user' && typeof m.content === 'string' && m.content.trim()) {
                return m.content.trim();
            }
        }
        const last = body.messages[body.messages.length - 1];
        if (last && typeof last.content === 'string') return last.content.trim();
    }
    return '';
}

async function handle(req, res) {
    if (req.method === 'OPTIONS') {
        res.writeHead(204, {
            'access-control-allow-origin': '*',
            'access-control-allow-headers': 'content-type',
            'access-control-allow-methods': 'GET,POST,OPTIONS'
        });
        return res.end();
    }
    let pathname = '/';
    try { pathname = new URL(req.url, 'http://127.0.0.1').pathname; } catch (e) { /* keep / */ }

    if (req.method === 'GET') {
        if (pathname === '/status') return sendJson(res, 200, statusBody());
        if (pathname === '/v1/models') return sendJson(res, 200, modelsBody());
        if (pathname === '/' || pathname === '/health' || pathname === '/healthz') {
            return sendJson(res, 200, {
                ok: true, service: 'e2e-gateway', ports: PORTS,
                pid: process.pid, uptime_s: Math.round((Date.now() - T0) / 1000),
                chat: 'POST /v1/chat/completions (opencode run, serialised)'
            });
        }
        return sendJson(res, 404, { ok: false, error: 'not found: ' + pathname });
    }

    if (req.method === 'POST' && (pathname === '/v1/chat/completions' || pathname === '/chat')) {
        const body = await readJsonBody(req, 1024 * 1024);
        if (body === null) return sendJson(res, 400, { ok: false, error: 'invalid JSON body' });
        const prompt = promptFrom(body);
        if (!prompt) return sendJson(res, 400, { ok: false, error: 'no prompt: send messages[] or prompt' });
        const wantStream = body.stream === true;
        const r = await chatEnqueue(prompt.slice(0, 8000), String(body.model || ''));
        if (r.status !== 200) return sendJson(res, r.status, r.body);
        if (wantStream) {
            /* One honest chunk after the real answer: a client that asked for SSE
               gets SSE framing, not a JSON body wearing the wrong content-type. */
            const chunk = JSON.stringify({
                id: 'chatcmpl-e2e-' + Date.now(), object: 'chat.completion.chunk',
                created: Math.floor(Date.now() / 1000), model: r.model,
                choices: [{ index: 0, delta: { role: 'assistant', content: r.output }, finish_reason: null }]
            });
            return sendSse(res, [
                'data: ' + chunk + '\n\n',
                'data: [DONE]\n\n'
            ]);
        }
        return sendJson(res, 200, completionBody(r));
    }

    return sendJson(res, 404, { ok: false, error: 'not found: ' + req.method + ' ' + pathname });
}

/* ---------------- boot ---------------- */
function serve(port, label) {
    const srv = http.createServer((req, res) => {
        handle(req, res).catch((e) => {
            try { sendJson(res, 500, { ok: false, error: String((e && e.message) || e) }); }
            catch (e2) { /* headers already sent; drop */ }
        });
    });
    srv.on('error', (e) => {
        console.error('[e2e] ' + label + ' :' + port + ' failed: ' + e.message);
        process.exit(1);   /* start_all/ensure see not-ready and retry after the port frees */
    });
    srv.listen(port, '127.0.0.1', () => {
        console.log('[e2e] ' + label + ' listening 127.0.0.1:' + port + ' pid=' + process.pid);
    });
    return srv;
}

process.on('uncaughtException', (e) => {
    console.error('[e2e] uncaught: ' + ((e && e.stack) || e));
    process.exit(1);       /* die loud; the supervisor's job is to bring up a clean one */
});
process.on('unhandledRejection', (e) => {
    console.error('[e2e] unhandled rejection: ' + ((e && e.stack) || e));
});

serve(PORTS.cross, 'cross');
serve(PORTS.merge, 'merge');
serve(PORTS.unified, 'unified');
log('e2e_gateway up: chain=' + CHAIN.join(',') +
    ' timeout=' + CHAT_TIMEOUT_MS + 'ms queue<=' + MAX_QUEUE);
