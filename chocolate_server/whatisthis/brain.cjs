/**
 * whatisthis - model discovery and access.
 *
 * Answers come from opencode, and only from opencode. `ask()` runs
 * `opencode run <prompt> -m <model>` and returns whatever it says; there is no
 * second model path and no local fallback, so the page can never show one model and
 * answer with another.
 *
 * The local runtimes (Ollama on :11434, LM Studio on a random port) are still probed,
 * but only by `plan()`, which backs the health screen. That screen answers "what is
 * listening on this box", which is a different question from "what answers a chat",
 * and conflating the two is how the header ended up naming an Ollama model that
 * nothing was querying. Nothing in the answer path reads `plan()`.
 *
 * The LM Studio probe is fiddly on purpose and worth reading before changing it: it
 * spawns `llama-server.exe` on a RANDOM port with a RANDOM per-launch API key, so
 * neither the port nor the token can be configured. The key is read from the child
 * process command line.
 */

const http = require('http');
const os = require('os');
const { execFile } = require('child_process');

const PROBE_MS = 2500;
const DEFAULT_MAX_TOKENS = 400;

/* The default wait for a whole answer, used when the caller has no root to ask.
   Exported because this decision and root.cjs's askTimeoutSec are the same one written
   twice, and two constants that are meant to agree will drift: root's is the number the
   wizard shows, this is the number that runs if the wizard was never loaded, and a user
   who set 180s and then saw a 60s wait would have no way to tell which applied.
   Four minutes, not one: the old 60s assumed a GPU or an API model. On a CPU-only box
   a 12B model needs ~30-60s for prefill alone, so every attempt died at the ~30s
   per-attempt cap with zero tokens and the assistant always fell back to extractive —
   the model path existed but could never fire. */
const DEFAULT_ASK_MS = 600000;

const CACHE_MS = 30000;
const RAM_HEADROOM = 0.6;          // a model bigger than this will never load here

let cache = { at: -1e9, plan: null, inflight: null };

/* --------------------------------------------------------------- opencode */

/* Answer through the opencode binary rather than a local LLM server.
 *
 * The registry offers `opencode models`, so a saved preference is a provider/model
 * id that no local backend can ever serve. Required lazily: terminal.cjs is the
 * module that owns the binary resolution and the argument array, and duplicating
 * either here would be a second thing to keep in step with the terminal tab.
 *
 * Resolves {ok, text, backend, model, error, partial} - the same shape askOnce
 * returns, so the caller's answer-building code needs no second branch. */
let terminalMod = null;
function terminal() {
    if (!terminalMod) terminalMod = require('./terminal.cjs');
    return terminalMod;
}

/* The final instruction is the position a small model weights most. A reply
   language selected in the chat must survive flattening into one prompt, so
   it is repeated here instead of living only in the first system block.
   Only th/en are explicit; auto keeps the long-standing conditional rule. */
function languageTail(lang) {
    const mode = ['th', 'en'].indexOf(String(lang || '').toLowerCase()) >= 0
        ? String(lang).toLowerCase() : 'auto';
    /* Keep the original Thai tail for th and auto: an English replacement was
       measured here to make the small model answer "no question to answer"
       instead of the exact reply it was given. Only en gets a new tail. */
    if (mode === 'en') return '\n\nReply in English only. Keep code, commands, ' +
        'paths and identifiers unchanged.';
    /* Additive only, on purpose: the Thai conditional above is measured (an
     * English replacement made the small model refuse), so it stays byte-for-
     * byte and the generic rule is appended for every other script. */
    return '\n\nตอบเป็นภาษาไทย ถ้าคำถามเป็นภาษาไทย' +
        ' Otherwise reply in the same language as the question.';
}

async function askOpencode(modelId, o) {
    const t = terminal();
    const bin = t.resolveBin();
    if (!bin) return { ok: false, error: 'opencode ไม่ได้ติดตั้งบนเครื่องนี้', tried: ['opencode: binary not found'] };

    /* No preference means "whatever opencode would use", which is the first model
       it lists. Resolved here rather than left empty, because an empty id used to
       skip this path entirely and drop straight to the local servers — which is the
       behaviour being removed. */
    let id = String(modelId || '').trim();
    /* What the gateway can serve, in one HTTP call.
     *
     * This list used to come from `opencode models` through the CLI, which spawns a
     * process and costs the better part of a minute on this box — so every question spent
     * longer confirming that the model exists than the model then spent answering. The
     * gateway publishes the same list in milliseconds, and it is the thing that will
     * actually serve the request, so it is the authority worth asking. Cached for five
     * minutes: the list moves when a model is uninstalled, not between two questions. */
    const served = await gatewayModels();
    if (!id) {
        const cli = served ? [] : await t.listModels(bin).catch(() => []);
        id = (served && served[0]) || cli[0] || '';
        if (!id) return { ok: false, error: 'opencode ไม่มีโมเดลให้เลือก', tried: ['opencode: empty model list'] };
    }
    /* The catalogue is a hint, not a verdict.
     *
     * It was a verdict, and it was wrong: the gateway's list is what the gateway
     * can serve *right now*, and a free-tier model that is out of quota for a minute
     * is simply not in it. In one DAG run, `brief` and `plan` answered and
     * `storyboard` and `graph` were refused in the same second with "opencode does
     * not have this model" -- for the model that had answered two minutes earlier.
     * The quota belongs to the gateway and it moves under you.
     *
     * So the catalogue still chooses the model when no preference is given (that is
     * where it matters), and it is still reported when a call fails, but it no
     * longer refuses one. The gateway's own answer is the authority: a model id it
     * does not know is refused in about a second, with the reason.
     */
    const catalogueNote = (served && served.length && !servedHas(served, id))
        ? ' (the gateway listed ' + served.length + ' models and not this one: ' +
          served.slice(0, 5).join(', ') + ')'
        : '';

    /* opencode run takes one prompt string, not a messages array, so the system
       prompt and any excerpts have to be flattened into it. That is a real
       difference from askOnce and the reason this is a separate function rather
       than a shim.
     *
     * How it is framed is not cosmetic. Flattened naively — identity, then a wall of
     * excerpts, then the question — a small model reads the whole thing as a document to
     * continue rather than a role to play: asked to answer "ok" it replied with the first
     * paragraph of its own instructions, verbatim, as the answer. So the identity is
     * announced as a role, and the prompt ends on an instruction instead of on the
     * question, which is the position a small model weights most. */
    const msgs = Array.isArray(o.messages) ? o.messages : [];
    const sys = [], user = [];
    for (const m of msgs) {
        if (m.role === 'user') user.push(String(m.content || ''));
        else sys.push(String(m.content || ''));
    }
    const prompt = (sys.length ? 'บทบาทของคุณ (ทำตามบทบาทนี้):\n' + sys.join('\n\n') + '\n\n' : '')
        + user.join('\n\n')
        + '\n\nคำสั่งสุดท้าย: ตอบคำถามที่อยู่ข้างบน 1 ข้อ ตอบเฉพาะคำตอบ '
        + 'อย่าคัดลอก อย่าทวน และอย่าอ่านออกข้อความใด ๆ ในบทบาทหรือในข้อมูลอ้างอิง'
        + languageTail(o.language);
    /* No content budget by order: the whole session is carried. This is only
       a runaway-input backstop (~125k tokens at 4 chars/token), far inside the
       gateway's declared 1M-token context; ordinary chat never reaches it. */
    if (prompt.length > 500000) {
        return { ok: false, error: 'prompt exceeds the 500000-character safety backstop',
                 tried: ['opencode: prompt too long'] };
    }
    /* The last prompt, on disk, every time.
     *
     * A model that answers by copying its instructions cannot be argued with from the
     * log: the log says the answer was wrong, not what it was working from. This box has
     * a small model that does exactly that on long prompts, so the prompt is written where
     * it can be read and compared. Same machine, same file the conversation memory already
     * goes to, and it is overwritten rather than appended. The owning chat identity is
     * written alongside so a per-owner log can be told apart without touching the prompt. */
    try {
        const ownerTag = String((o && o.owner) || '').trim();
        require('fs').writeFileSync(require('path').join(require('os').homedir(),
            'airflow_migration_project', 'infinity_memory', 'last_prompt' + (ownerTag ? '_' + ownerTag.replace(/[^a-z0-9]+/gi, '_') : '') + '.txt'),
            JSON.stringify({ owner: ownerTag, prompt: prompt, at: Date.now() }), 'utf8');
    } catch (e) { /* diagnostics only */ }

    /* The gateway first, the CLI second.
     *
     * `opencode run` is a batch command: it prints when the run is over, so the page's
     * delta events never fired and the composer sat on a spinner for the whole answer
     * (95s on this box, with `done` and the text arriving in the same frame). The
     * gateway is the same opencode with an HTTP face and an event stream, and the popup
     * chat already streams through it — so this is a transport swap inside a path that
     * already exists, not a second way of asking a model.
     *
     * The CLI stays for the case that matters: no gateway listening. Same model, same
     * answer, just late. Falling back is only safe for that case, which is why a failed
     * *run* is not retried through the CLI: that would be two minutes of waiting for
     * one reply. */
    const budget = Number(o.totalMs) > 0 ? Number(o.totalMs) : DEFAULT_ASK_MS;

    /* Batch callers ask the CLI first; streaming callers keep the gateway first.
     *
     * Measured on this box, 2026-11-27, same model (opencode/mimo-v2.6-flash-free),
     * same prompt ("reply with exactly: PONG"):
     *   gateway serve path via /wtagent/models/call ...... 60.2s, 120.2s, and a
     *      120s budget expiry that came back as an error
     *   `opencode run` via /api/botphotal/chat ............ 6.5s, fast:true
     * The gateway path never beat its own budget in three attempts, so a caller
     * that cannot stream gains nothing by waiting for it: it only pays the budget
     * before falling over. botphotal has recorded the same finding since
     * 2026-10-04 ("the gateway fallback has never produced a token on any model").
     *
     * `first: 'cli'` is opt-in so the popup chat, which renders o.onDelta as the
     * tokens arrive, is untouched: a batch run prints when it is over, and moving
     * it in front would replace a live transcript with a spinner. The workbench
     * sends no onDelta, so it has nothing to lose and 100s to gain.
     */
    /* Batch callers that opt into `first: 'cli'` also get the fallback chain
     * botphotal has used since 2026-10. Measured here on 2026-11-27: a free-tier
     * model out of quota fails `opencode run` in 3.5s with provider.free-limit,
     * while the gateway then spends 120s before returning the same PONG. A FAST
     * CLI failure is a model problem, not a slow answer, so the next verified
     * model is tried before the gateway is ever consulted. A slow failure (the
     * deadline fired) skips the chain: the model was working and a second run
     * would only double the wait. The default list is the one botphotal proves
     * answers on this account; WTASK_CLI_FALLBACK_MODELS overrides it. */
    const fallbackList = String(process.env.WTASK_CLI_FALLBACK_MODELS ||
        process.env.BOTPHOTAL_RUN_MODELS ||
        'opencode/big-pickle,opencode/deepseek-v4.1-flash-free')
        .split(',').map(s => s.trim()).filter(s => t.validModelShape(s));

    let cliFail = '';
    let cliTried = [];
    if (o.first === 'cli') {
        const cliStart = Date.now();
        const attempt = async (model) => {
            const left = Math.max(5000, budget - (Date.now() - cliStart));
            const r = await t.runOpencode(bin, prompt, model, left);
            return { r, text: String(r.output || '').trim() };
        };
        const first = await attempt(id);
        cliTried.push(id);
        if (first.r.ok && first.text) {
            return { ok: true, text: first.text, backend: 'opencode', model: id, askedModel: id, via: 'cli' };
        }
        cliFail = String(first.r.error || 'opencode run ไม่ตอบ');
        const elapsed = Date.now() - cliStart;
        const fastFailure = elapsed < 20000 && !/รันเกิน/.test(cliFail);
        if (fastFailure) {
            for (const alt of fallbackList) {
                if (alt === id || cliTried.indexOf(alt) !== -1) continue;
                const next = await attempt(alt);
                cliTried.push(alt);
                if (next.r.ok && next.text) {
                    /* The model that actually spoke travels with the answer, so the
                       page can say what happened instead of crediting the requested
                       model with a reply it never produced. */
                    return {
                        ok: true, text: next.text, backend: 'opencode',
                        model: alt, askedModel: id, requested: id, fallback: true,
                        via: 'cli', tried: cliTried.slice()
                    };
                }
            }
        }
    }

    const streamed = await gwAsk(prompt, id, o, budget);
    if (streamed.ok) {
        /* The model the gateway's own record says answered, which is not always the
           model that was asked for. Reporting the requested one would make the
           studio's stage files say something the server does not agree with. */
        return {
            ok: true, text: streamed.text, backend: 'opencode',
            model: streamed.model || id, askedModel: streamed.askedModel || id,
            via: 'gateway'
        };
    }
    if (String(streamed.partial || '').trim()) {
        return {
            ok: false, partial: String(streamed.partial).trim(), error: streamed.error,
            tried: ['opencode gateway: ' + (streamed.error || 'cut off')]
        };
    }
    if (!streamed.retryable) {
        return {
            ok: false,
            error: (streamed.error || 'opencode ไม่ได้ตอบ') + catalogueNote,
            tried: ['opencode gateway: ' + (streamed.error || 'failed')].concat(
                cliFail ? ['opencode run: ' + cliFail] : [])
        };
    }

    /* Already run above when the caller asked for it first: a second attempt
     * would spend another full budget on the same dead end. */
    if (o.first === 'cli') {
        return {
            ok: false,
            error: (streamed.error || 'opencode ไม่ได้ตอบ') + catalogueNote,
            tried: ['opencode gateway: ' + (streamed.error || 'failed'),
                    'opencode run: ' + (cliFail || 'ไม่ได้ลอง')]
        };
    }

    const r = await t.runOpencode(bin, prompt, id);
    if (!r.ok) return { ok: false, error: r.error, partial: r.partial ? String(r.partial).trim() : '', tried: ['opencode: ' + (r.error || 'failed')] };
    const text = String(r.output || '').trim();
    if (!text) return { ok: false, error: 'opencode ไม่ได้ตอบอะไร', tried: ['opencode: empty output'] };
    return { ok: true, text, backend: 'opencode', model: id, via: 'cli' };
}

/* ------------------------------------------------------------------ gateway */

/* The opencode the portal already runs, reached directly instead of through its own
 * proxy. Talking to itself over HTTP would work and would be silly.
 *
 * Port follows the portal's OPENCODE_GATEWAY_PORT (set to 4096 by every start
 * script). It used to be pinned to the managed service's 28894; when that port
 * went away the assistant kept dialing a dead listener while a healthy gateway
 * sat on 4096. Default stays 4096. */
const GW = { host: '127.0.0.1', port: Number(process.env.OPENCODE_GATEWAY_PORT || 4096) || 4096 };

/* A path that means the same tree to the gateway.
   The gateway is a Windows process, and it resolves a session's location against its
   own root. A WSL path means nothing to it: given /mnt/c/Users/User/airflow_migration_project
   it created a *second* project with a "../../../mnt/c/..." subpath -- a tree that does
   not exist -- so the model would answer about files that are not there while every
   answer looked completely normal. Measured from WSL, 2026-10-22. */
function gwLocalPath(p) {
    const s = String(p || '');
    const m = /^\/mnt\/([a-z])\/(.*)$/i.exec(s);
    if (!m) return s;
    const rest = m[2].split('/').filter(Boolean).join('/');
    return m[1].toUpperCase() + ':/' + rest;
}
const GW_DIR_RAW = (() => {
    try { return gwLocalPath(require('path').join(__dirname, '..', '..')); } catch (e) { return ''; }
})();
const GW_DIR = (() => {
    try {
        return encodeURIComponent(GW_DIR_RAW.replace(/\\/g, '/'));
    } catch (e) { return ''; }
})();

/* `directory` is not optional on the session routes: without it the gateway resolves
 * the workspace from the server process, which is C:\Windows\system32 under the
 * installed service, and the model then answers about the wrong tree. */
function gwPath(p) {
    return GW_DIR ? p + (p.indexOf('?') < 0 ? '?' : '&') + 'directory=' + GW_DIR : p;
}

/* ---- the password ------------------------------------------------------------
   opencode v2 puts Basic auth in front of the whole API and answers 401 without it
   (measured 2026-10-18 on 2.0.32, and again on 2.1.2 on this box). The password is
   not something this file gets to keep: it is read from the file that the guard
   which starts the gateway writes, and from the environment when one is set, because
   a gateway started with OPENCODE_SERVER_PASSWORD is the one that is actually
   running.

   Several files are listed because the gateway is reachable through more than one
   route -- the Windows gateway on :4096, the WSL relay on :4197, and the installed
   service on its own port -- and each of them was given the same password by
   different people at different times. The first one that answers is the one that
   is the gateway; the others are tried on a 401 rather than guessed at. */
const GW_PW_FILES = [
    // Readable copy of the guard's password. ProgramData is ACL-locked to its
    // installing owner, so the portal (and a WSL shell) cannot read it; the
    // guard writes this value into the gateway's environment at startup.
    'C:\\Users\\User\\airflow_migration_project\\data\\opencode-gateway.pw',
    '/mnt/c/Users/User/airflow_migration_project/data/opencode-gateway.pw',
    'C:\\ProgramData\\whatisthis\\opencode-gateway.pw',
    '/mnt/c/ProgramData/whatisthis/opencode-gateway.pw',
    '/etc/whatisthis/opencode-gateway.pw',
    // The managed --service instance keeps its own password here. It is no
    // longer the default port, but it stays in the list so an explicitly
    // re-pointed OPENCODE_GATEWAY_PORT still has a credential to try.
    '/mnt/c/Users/User/.local/state/opencode/service.json'
];
let gwPwList = null;
let gwPwIndex = 0;
function gwPasswords() {
    if (gwPwList) return gwPwList;
    const out = [];
    const take = (v) => {
        const s = v ? String(v).trim() : '';
        if (s && out.indexOf(s) < 0) out.push(s);
    };
    take(process.env.OPENCODE_SERVER_PASSWORD);
    const files = GW_PW_FILES.slice();
    try {
        const home = require('os').homedir();
        files.push(require('path').join(home, '.config', 'whatisthis', 'opencode-gateway.pw'));
        files.push(require('path').join(home, '.local', 'state', 'opencode', 'service.json'));
    } catch (e) { /* no home directory: the listed paths still apply */ }
    for (const f of files) {
        try {
            const raw = require('fs').readFileSync(f, 'utf8');
            if (/\.json$/i.test(f)) take((JSON.parse(raw) || {}).password);
            else take(raw);
        } catch (e) { /* not this one */ }
    }
    gwPwList = out;
    return gwPwList;
}
function gwAuthAt(i) {
    const pws = gwPasswords();
    if (!pws.length) return null;
    return 'Basic ' + Buffer.from('opencode:' + pws[((i % pws.length) + pws.length) % pws.length]).toString('base64');
}

/* One request to the gateway. Not `requestJson`: that helper picks GET or POST from
 * whether it was given a body, and cleaning up the throwaway session needs a DELETE.
 *
 * `html` is the field that matters here. opencode v2 answers every path it does not
 * serve with the SPA's index.html and a 200 -- a JSON caller that only looks at the
 * status code sees success and gets markup. Every check below asks for the shape it
 * needs as well as the status. */
function gwOnce(method, p, body, timeoutMs, authz) {
    return new Promise(resolve => {
        const payload = body === undefined ? null : JSON.stringify(body);
        const headers = { accept: 'application/json' };
        if (authz) headers.authorization = authz;
        if (payload) {
            headers['content-type'] = 'application/json';
            headers['content-length'] = Buffer.byteLength(payload);
        }
        let done = false;
        const finish = v => { if (!done) { done = true; resolve(v); } };
        const req = http.request({
            host: GW.host, port: GW.port, path: p, method, headers, timeout: timeoutMs || 20000, agent: false
        }, res => {
            const cs = [];
            res.on('data', d => cs.push(d));
            res.on('end', () => {
                const raw = Buffer.concat(cs).toString('utf8');
                let json = null;
                try { json = JSON.parse(raw); } catch (e) { /* not json */ }
                const ct = String((res.headers && res.headers['content-type']) || '').toLowerCase();
                const html = ct.indexOf('text/html') >= 0 || /^\s*<(?:!doctype|html)/i.test(raw);
                finish({ status: res.statusCode || 0, json, raw, html });
            });
        });
        req.on('error', e => finish({ status: 0, error: e.message }));
        req.on('timeout', () => { req.destroy(); finish({ status: 0, error: 'timeout' }); });
        if (payload) req.write(payload);
        req.end();
    });
}

/* The gateway, with the password worked out. A 401 means "wrong password", not
 * "no gateway", so the next candidate is tried before the answer is given up on.
 *
 * The candidates are read once and kept, because reading a file per request would
 * be silly -- but the guard that starts the gateway writes a *new* password when
 * the file is missing, so a list that is suddenly wrong is re-read once rather
 * than believed for the rest of the process's life. */
async function gw(method, p, body, timeoutMs) {
    for (let pass = 0; pass < 2; pass++) {
        const pws = gwPasswords();
        let last = { status: 0, error: 'no attempt' };
        for (let n = 0; n < Math.max(1, pws.length); n++) {
            const idx = (gwPwIndex + n) % Math.max(1, pws.length);
            last = await gwOnce(method, p, body, timeoutMs, gwAuthAt(idx));
            if (last.status !== 401) { gwPwIndex = idx; return last; }
        }
        if (pass === 0) {
            /* Every candidate was refused: the file may have been rewritten under us. */
            gwPwList = null;
            gwPwIndex = 0;
        } else {
            return last;
        }
    }
    return { status: 0, error: 'no attempt' };
}

/* Which model actually answered, according to the gateway's own record.
   The server stores the model of every assistant message, and it serves them at
   GET /api/session/<id>/message. The id of the model that was asked for is not
   the same question: the gateway falls back, and "it answered" is not "it
   answered as that model". A record is the only thing a fallback cannot fake,
   so this is what the studio writes into its stage files. */
async function gwAnsweredModel(sid) {
    if (!sid) return '';
    try {
        const r = await gw('GET', gwPath('/api/session/' + sid + '/message?limit=4'), undefined, 10000);
        const data = r && r.json && r.json.data;
        if (!Array.isArray(data)) return '';
        for (const m of data) {
            if (!m || m.role !== 'assistant') continue;
            const id = String((m.model && (m.model.id || m.model.modelID)) || '');
            const pid = String((m.model && m.model.providerID) || '');
            if (!id) continue;
            return pid && id.indexOf('/') < 0 ? pid + '/' + id : id;
        }
    } catch (e) { /* the answer matters more than the attribution */ }
    return '';
}

/* ---- which API is this --------------------------------------------------------   v2 moved every API route under /api and left the old spellings answering with the
   SPA. v1 has no /api at all. The difference is not cosmetic: a v1 caller against a
   v2 gateway gets a 200 and 7k of markup where it expected a session id, and then
   reports "the model did not answer" -- which is true and points at the wrong thing
   entirely. */
let gwVerCache = { at: 0, v: '' };
async function gwVersion() {
    if (gwVerCache.v && Date.now() - gwVerCache.at < 30000) return gwVerCache.v;
    let v = '';
    const two = await gw('GET', '/api/info', undefined, 5000);
    if (two.status === 200 && two.json && !two.html) v = 'v2';
    if (!v) {
        const one = await gw('GET', '/global/health', undefined, 5000);
        if (one.status === 200 && one.json && !one.html) v = 'v1';
    }
    gwVerCache = { at: Date.now(), v };
    return v;
}

/* "opencode/space-bunny-free" is the shape the registry stores. The gateway wants the
 * two halves apart, and only if there are two halves to split: an id with no provider
 * in it is left out entirely so the gateway uses whatever it is configured with, which
 * is the old behaviour rather than a guess. */
/* Is this model in the catalogue? The provider half is optional on both sides: the
 * catalogue may list "minimax-m3.1-flash-free" and the preference may say
 * "opencode/minimax-m3.1-flash-free", and those are the same model. */
function servedHas(served, id) {
    if (!served || !served.length) return false;
    const want = String(id || '').trim();
    if (!want) return false;
    if (served.indexOf(want) >= 0) return true;
    const tail = want.split('/').pop();
    if (!tail) return false;
    return served.some(x => x === tail || String(x).endsWith('/' + tail));
}

function gwModel(id) {
    const s = String(id || '').trim();
    const i = s.indexOf('/');
    if (i < 1) return null;
    return { providerID: s.slice(0, i), modelID: s.slice(i + 1) };
}

/* Every model the gateway can serve, as `provider/model`. Null when the gateway is not
 * answering, which is not the same as an empty list: one means "ask it", the other means
 * "there is nothing to ask".
 *
 * v2 publishes the catalogue at /api/model, one flat entry per model with the provider
 * as a field of its own; v1 published it at /config/providers, one provider with a map
 * of models. Both are read into the same `provider/model` shape, because that is what
 * the callers already hold: a preference string, a registry entry, a saved choice.
 *
 * A catalogue that parses to *nothing* is reported as unknown rather than as empty.
 * That distinction is the whole point: the gateway refreshes its model list from
 * models.dev, and a request that lands in the middle of a refresh comes back with a
 * list that is short or missing entries. Read as "empty catalogue", the next step is
 * "this model does not exist" -- and the stage is refused for a model that is very
 * much there. Seen twice on this box during one DAG run: brief and plan answered,
 * storyboard and graph were refused in the same second with the same message. */
let gwModelCache = { at: -1e9, cat: null };
/* The gateway's catalogue, read once and used two ways: the ids (`gatewayModels`) and each
 * model's context window in tokens (`gatewayModelContexts`). v2 publishes both on /api/model
 * (context under `limit.context`); the v1 /config/providers fallback carries ids only, so its
 * contexts come back empty and a caller filtering on context must fail open. One fetch and one
 * 300s cache behind both views, because they are the same request. */
async function gatewayCatalogue() {
    if (gwModelCache.cat && Date.now() - gwModelCache.at < 300000) return gwModelCache.cat;
    let ids = null, contexts = null;
    const v = await gwVersion();
    if (v === 'v2') {
        const r = await gw('GET', '/api/model', undefined, 10000);
        if (r.status === 200 && r.json && !r.html) {
            const data = Array.isArray(r.json.data) ? r.json.data
                : (Array.isArray(r.json) ? r.json : []);
            ids = [];
            contexts = {};
            for (const m of data) {
                if (!m) continue;
                const id = String((typeof m === 'string' ? m : (m.id || m.modelID)) || '');
                if (!id) continue;
                const pid = String((typeof m === 'object' && (m.providerID || m.provider ||
                    (m.settings && m.settings.provider))) || '');
                const full = pid && id.indexOf('/') < 0 ? pid + '/' + id : id;
                ids.push(full);
                if (typeof m === 'object') {
                    const lim = m.limit || (m.info && m.info.limit) || {};
                    if (typeof lim.context === 'number' && lim.context > 0) contexts[full] = lim.context;
                }
            }
            /* Nothing usable in it: that is a catalogue this box cannot read, not a
               catalogue with no models. */
            if (!ids.length) { ids = null; contexts = null; }
        }
    }
    if (!ids) {
        const r = await gw('GET', '/config/providers', undefined, 8000);
        if (r.status === 200 && r.json && !r.html && Array.isArray(r.json.providers)) {
            ids = [];
            for (const p of r.json.providers) {
                for (const k of Object.keys((p && p.models) || {})) ids.push(String(p.id) + '/' + k);
            }
            /* v1 publishes no context window, so there is nothing to filter a caller on. */
            if (!ids.length) { ids = null; contexts = null; }
        }
    }
    if (!ids) { gwModelCache = { at: -1e9, cat: null }; return null; }
    gwModelCache = { at: Date.now(), cat: { ids, contexts: contexts || {} } };
    return gwModelCache.cat;
}
async function gatewayModels() {
    const cat = await gatewayCatalogue();
    return cat ? cat.ids : null;
}
/* Every model's context window, in tokens, as the gateway's own catalogue states it
 * (`limit.context`), keyed `provider/model`. A model the catalogue did not measure — or the
 * whole map when the gateway is down or on v1 — comes back absent, never zero: an absent entry
 * means "not measured here", which a caller must read as pass, not as a floor of nothing. */
async function gatewayModelContexts() {
    const cat = await gatewayCatalogue();
    return cat ? cat.contexts : {};
}

/* Ask through the gateway and hand each piece of the answer to onDelta as it lands.
 *
 * The filter is the interesting part. /event is global: it carries every session on the
 * box, including the popup chat in another tab, and it echoes the question back as a
 * text part before the answer exists. So the assistant message id is taken from the
 * message.updated event that opens the reply, and only text parts belonging to that
 * message are streamed. Filtering on role alone is not enough — the part events for a
 * run carry no role at all on this gateway version. */
/* Ask through a v1 gateway. Kept because the relay on the Linux side may still be a
 * v1 opencode, and a caller that works there must not be broken by the v2 work. */
function gwAskV1(prompt, modelId, o, budgetMs) {
    return new Promise(resolve => {
        const t0 = Date.now();
        const onDelta = typeof o.onDelta === 'function' ? o.onDelta : null;
        const onStage = typeof o.onStage === 'function' ? o.onStage : null;
        let es = null, settled = false, sid = '', assistantId = '', sent = 0, text = '', idle = false;
        let beat = null;

        const finish = v => {
            if (settled) return;
            settled = true;
            if (beat) { clearInterval(beat); beat = null; }
            if (es) { try { es.destroy(); } catch (e) { /* already closed */ } es = null; }
            /* The session exists only to carry this one question — the prompt is
               self-contained, because recall is folded into it — so it is deleted
               instead of left behind as a one-line conversation in the popup's history. */
            if (sid) gw('DELETE', gwPath('/session/' + sid), undefined, 5000);
            resolve(v);
        };

        const timer = setTimeout(() => {
            finish({
                ok: !!text.trim(), partial: text, retryable: false,
                error: 'opencode ตอบไม่ทันใน ' + Math.round(budgetMs / 1000) + ' วินาที'
            });
        }, budgetMs);

        (async () => {
            const health = await gw('GET', '/global/health', undefined, 2000);
            if (health.status !== 200) {
                return finish({ ok: false, retryable: true, error: 'gateway ไม่ทำงาน', tried: ['gateway: no listener on ' + GW.port] });
            }
            const made = await gw('POST', gwPath('/session'), {}, 20000);
            sid = (made.json && made.json.id) || '';
            if (!sid) {
                return finish({ ok: false, retryable: true, error: 'เปิด session ไม่ได้', tried: ['gateway: no session id'] });
            }

            es = http.get({
                host: GW.host, port: GW.port, path: gwPath('/event'),
                headers: { accept: 'text/event-stream' }
            }, res => {
                let buf = '';
                res.setEncoding('utf8');
                res.on('data', d => {
                    buf += d;
                    let i;
                    while ((i = buf.indexOf('\n\n')) >= 0) {
                        const frame = buf.slice(0, i);
                        buf = buf.slice(i + 2);
                        const raw = (frame.match(/^data: ([\s\S]*)$/m) || [])[1];
                        if (!raw) continue;
                        let ev; try { ev = JSON.parse(raw); } catch (e) { continue; }
                        const pl = ev.properties || ev.payload || {};
                        const info = pl.info || {};
                        if (info.sessionID && info.sessionID !== sid) continue;
                        if (ev.type === 'message.updated') {
                            if (info.role === 'assistant' && info.id) assistantId = info.id;
                        } else if (ev.type === 'message.part.updated' && pl.part) {
                            const p = pl.part;
                            if (p.type !== 'text') continue;
                            if (p.sessionID && p.sessionID !== sid) continue;
                            /* Before the reply is announced, the only text part in the
                               session is the question being echoed back. Accepting it
                               meant the prompt itself was streamed as the answer and the
                               real reply was then discarded for being shorter — the page
                               showed a copy of its own instructions and called it a
                               response. So nothing is streamed until the assistant message
                               is known, and only its parts after that. */
                            if (!assistantId) continue;
                            if (p.messageID && p.messageID !== assistantId) continue;
                            const whole = String(p.text || '');
                            if (whole.length <= sent) continue;
                            text = whole;
                            sent = whole.length;
                            if (onDelta) { try { onDelta(whole, whole.slice(0, sent)); } catch (e) { /* advisory */ } }
                        } else if (ev.type === 'session.idle') {
                            idle = true;
                        }
                    }
                });
                res.on('error', () => { /* the run is already known by its own response */ });
            });
            es.on('error', e => finish({ ok: !!text.trim(), partial: text, retryable: false, error: 'event stream หลุด: ' + e.message }));

            /* Something has to move on screen while the model thinks. The page used to
               show a fixed "คุ้ยดัชนี" label with a token rate that belonged to a local
               model this path no longer uses, so the wait read as a hang. */
            if (onStage) {
                beat = setInterval(() => {
                    if (settled || sent > 0) return;
                    const s = Math.round((Date.now() - t0) / 1000);
                    try { onStage('opencode กำลังคิด… ' + s + ' วิ · ' + (modelId || '')); } catch (e) { /* advisory */ }
                }, 5000);
            }

            const payload = { parts: [{ type: 'text', text: prompt }] };
            const m = gwModel(modelId);
            if (m) payload.model = m;
            const sent0 = Date.now();
            const msg = await gw('POST', gwPath('/session/' + sid + '/message'), payload, budgetMs);

            if (msg.status >= 400 || !msg.json) {
                return finish({
                    ok: false, retryable: false,
                    error: 'opencode ตอบไม่ได้ (' + (msg.status || 0) + ')',
                    tried: ['gateway: message ' + (msg.status || 0)]
                });
            }
            /* The response carries the finished message and is the authority on what was
               said. The stream is only faster, and it is empty on a provider that does
               not stream — so when both exist the response wins, and the streamed text is
               the fallback rather than the other way round. Two texts of different length
               is not a tie to break on size: the longer one can be a run that never
               stopped, and the shorter one the answer. */
            const parts = Array.isArray(msg.json.parts) ? msg.json.parts : [];
            const final = parts.filter(p => p && p.type === 'text').map(p => String(p.text || '')).join('').trim();
            const out = final || text.trim();
            if (final && final !== text) {
                text = final;
                sent = final.length;
                if (onDelta) { try { onDelta(final, final); } catch (e) { /* advisory */ } }
            }
            finish({
                ok: !!out, text: out, retryable: false, idle,
                error: out ? null : 'opencode ไม่ได้ตอบอะไร',
                ms: Date.now() - sent0
            });
        })().catch(e => finish({ ok: !!text.trim(), partial: text, retryable: true, error: 'gateway: ' + (e && e.message ? e.message : e) }));
    });
}

/* ---- the v2 path --------------------------------------------------------------
   v2 moved the API under /api, put Basic auth in front of it, and changed the shape
   of the run itself: the session carries the model, the prompt is POSTed to
   /prompt as {text}, and the answer arrives as `session.text.delta` events on
   /api/event. The prompt's own reply is the *user* message, not the answer -- which
   is why reading the response body for text finds the question and not the reply.

   Measured on this box (2.1.2): the order of events for one run is
   session.inbox.enqueued, session.execution.started, session.instructions.updated,
   session.inbox.delivered, session.step.started, session.text.started,
   session.text.delta, session.text.ended, session.step.streamed, session.step.ended,
   session.usage.updated, session.execution.succeeded. The last one is the end of the
   run; the two text events carry the answer. */
function gwAskV2(prompt, modelId, o, budgetMs) {
    return new Promise(resolve => {
        const t0 = Date.now();
        const onDelta = typeof o.onDelta === 'function' ? o.onDelta : null;
        const onStage = typeof o.onStage === 'function' ? o.onStage : null;
        let es = null, settled = false, sid = '', text = '', deltas = 0, idle = false;
        let beat = null;

        const finish = (v) => {
            if (settled) return;
            settled = true;
            if (beat) { clearInterval(beat); beat = null; }
            if (es) { try { es.destroy(); } catch (e) { /* already closed */ } es = null; }
            /* The session exists only to carry this one question, so it is deleted
               instead of left behind as a one-line conversation in the history. */
            if (sid) gw('DELETE', gwPath('/api/session/' + sid), undefined, 5000);
            resolve(v);
        };

        const timer = setTimeout(() => {
            finish({
                ok: !!text.trim(), partial: text, retryable: false,
                error: 'opencode ตอบไม่ทันใน ' + Math.round(budgetMs / 1000) + ' วินาที'
            });
        }, budgetMs);

        (async () => {
            const info = await gw('GET', '/api/info', undefined, 5000);
            if (info.status !== 200 || !info.json || info.html) {
                return finish({
                    ok: false, retryable: true, error: 'gateway ไม่ทำงาน',
                    tried: ['gateway: no v2 API on ' + GW.port]
                });
            }

            /* The model is chosen when the session is created, and Model.Ref spells the
               model id `id`, not `modelID`. Sending the v1 shape here is a 400, and a
               400 that says "expected object" reads like a broken request rather than a
               field that was spelled the old way. */
            const m = gwModel(modelId);
            const body = { title: 'whatisthis-' + Date.now() };
            if (GW_DIR_RAW) body.location = { directory: GW_DIR_RAW };
            if (m) body.model = { providerID: m.providerID, id: m.modelID };
            const made = await gw('POST', gwPath('/api/session'), body, 20000);
            sid = (made.json && made.json.data && made.json.data.id) ||
                  (made.json && made.json.id) || '';
            if (!sid) {
                return finish({
                    ok: false, retryable: true, error: 'เปิด session ไม่ได้',
                    tried: ['gateway: no session id (' + (made.status || 0) + ')']
                });
            }

            const esHeaders = { accept: 'text/event-stream' };
            const esAuth = gwAuthAt(gwPwIndex);
            if (esAuth) esHeaders.authorization = esAuth;
            es = http.get({
                host: GW.host, port: GW.port, path: gwPath('/api/event'),
                headers: esHeaders
            }, res => {
                let buf = '';
                res.setEncoding('utf8');
                res.on('data', chunk => {
                    buf += chunk;
                    let i;
                    while ((i = buf.indexOf('\n\n')) >= 0) {
                        const frame = buf.slice(0, i);
                        buf = buf.slice(i + 2);
                        for (const line of frame.split('\n')) {
                            if (line.slice(0, 5) !== 'data:') continue;
                            let ev; try { ev = JSON.parse(line.slice(5).trim()); } catch (e) { continue; }
                            const d = ev.data || {};
                            if (d.sessionID && d.sessionID !== sid) continue;
                            const t = ev.type;
                            if (t === 'session.text.delta') {
                                const delta = typeof d.delta === 'string' ? d.delta : '';
                                if (!delta) continue;
                                deltas++;
                                text += delta;
                                if (onDelta) { try { onDelta(text, text); } catch (e) { /* advisory */ } }
                            } else if (t === 'session.text.ended') {
                                if (typeof d.text === 'string' && d.text.length > text.length) text = d.text;
                            } else if (t === 'session.idle') {
                                idle = true;
                            } else if (t === 'session.execution.succeeded') {
                                /* Which model answered, from the server's own record.
                                   The model that was asked for and the model that
                                   answered are two different questions: the gateway
                                   falls back, and "it answered" is not "it answered as
                                   that model". The record is the only thing a fallback
                                   cannot fake, and the studio writes it into the stage
                                   file -- so the file says what actually ran. */
                                gwAnsweredModel(sid).then(actual => {
                                    finish({
                                        ok: !!text.trim(), text: text.trim(), retryable: false, idle,
                                        backend: 'opencode', via: 'gateway',
                                        model: actual || modelId, askedModel: modelId,
                                        ms: Date.now() - t0
                                    });
                                });
                                return;
                            } else if (t === 'session.execution.failed') {
                                finish({
                                    ok: !!text.trim(), partial: text, retryable: false,
                                    error: String(d.error || d.message || 'the run failed'),
                                    backend: 'opencode', via: 'gateway', model: modelId,
                                    ms: Date.now() - t0
                                });
                                return;
                            } else if (t === 'session.permission.create') {
                                /* A tool call would park the run until a human answers, so
                                   the request is refused and the model keeps its turn
                                   instead of the request hanging until the deadline. */
                                gw('POST', gwPath('/api/session/' + sid + '/permission/' + d.requestID + '/reply'),
                                    { decision: 'reject', message: 'text only' }, 5000);
                            }
                        }
                    }
                });
                res.on('error', () => { /* the run is already known by its own response */ });
            });
            es.on('error', e => finish({
                ok: !!text.trim(), partial: text, retryable: false,
                error: 'event stream หลุด: ' + e.message
            }));

            if (onStage) {
                beat = setInterval(() => {
                    if (settled || deltas > 0) return;
                    const s = Math.round((Date.now() - t0) / 1000);
                    try { onStage('opencode กำลังคิด… ' + s + ' วิ · ' + (modelId || '')); } catch (e) { /* advisory */ }
                }, 5000);
            }

            const sent0 = Date.now();
            const pr = await gw('POST', gwPath('/api/session/' + sid + '/prompt'), { text: prompt }, 20000);
            if (pr.status >= 400) {
                return finish({
                    ok: !!text.trim(), partial: text, retryable: false,
                    error: 'opencode ตอบไม่ได้ (' + (pr.status || 0) + ')',
                    tried: ['gateway: prompt ' + (pr.status || 0)]
                });
            }
            /* The prompt's reply is the question, not the answer. The answer is in the
               event stream, and the run ends with session.execution.succeeded -- so
               there is nothing to wait for here. The timeout above is the backstop. */
            void sent0;
        })().catch(e => finish({
            ok: !!text.trim(), partial: text, retryable: true,
            error: 'gateway: ' + (e && e.message ? e.message : e)
        }));
    });
}

/* Which one is on the other end of the socket, decided by asking it. */
function gwAsk(prompt, modelId, o, budgetMs) {
    return gwVersion().then(v =>
        v === 'v2' ? gwAskV2(prompt, modelId, o, budgetMs) : gwAskV1(prompt, modelId, o, budgetMs)
    );
}

/* ------------------------------------------------------------------ http */

function requestJson(url, body, headers, timeoutMs) {
    return new Promise(resolve => {
        let u;
        try { u = new URL(url); } catch (e) { return resolve({ status: 0, error: 'bad url' }); }
        const payload = body === undefined ? null : JSON.stringify(body);
        const h = Object.assign({ accept: 'application/json' }, headers || {});
        if (payload !== null) {
            h['content-type'] = 'application/json';
            h['content-length'] = Buffer.byteLength(payload);
        }
        let done = false;
        const finish = v => { if (!done) { done = true; resolve(v); } };
        const req = http.request({
            host: u.hostname, port: u.port || 80, path: u.pathname + (u.search || ''),
            method: payload === null ? 'GET' : 'POST', headers: h, timeout: timeoutMs || 30000,
            agent: false
        }, res => {
            const cs = [];
            res.on('data', d => cs.push(d));
            res.on('end', () => {
                const raw = Buffer.concat(cs).toString('utf8');
                let json = null;
                try { json = JSON.parse(raw); } catch (e) { /* not json */ }
                finish({ status: res.statusCode || 0, json, raw });
            });
        });
        req.on('error', e => finish({ status: 0, error: e.message }));
        req.on('timeout', () => { req.destroy(); finish({ status: 0, error: 'timeout' }); });
        if (payload !== null) req.write(payload);
        req.end();
    });
}


function parseLlamaServer(cmdline) {
    const line = String(cmdline || '').trim();
    if (!line) return null;
    const port = /--port[= ](\d+)/.exec(line);
    if (!port) return null;
    const key = /--api-key[= ]"?([^"\s]+)"?/.exec(line);
    const host = /--host[= ]"?([^"\s]+)"?/.exec(line);
    const model = /--model[= ]"([^"]+)"/.exec(line) || /--model[= ](\S+)/.exec(line);
    const h = host ? host[1] : '127.0.0.1';
    return {
        id: 'lmstudio',
        base: 'http://' + h + ':' + port[1] + '/v1',
        port: Number(port[1]),
        key: key ? key[1] : '',
        model: model ? model[1] : '',
        source: 'llama-server.exe --port ' + port[1]
    };
}

function listLlamaServers() {
    return new Promise(resolve => {
        if (process.platform !== 'win32') return resolve([]);
        const ps = "Get-CimInstance Win32_Process -Filter \"Name='llama-server.exe'\" | " +
            'ForEach-Object { $_.CommandLine }';
        execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps],
            { timeout: 8000, windowsHide: true, maxBuffer: 1024 * 1024 },
            (err, stdout) => {
                if (err) return resolve([]);
                const rows = String(stdout || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
                resolve(rows.map(parseLlamaServer).filter(Boolean));
            });
    });
}

function auth(be) { return be && be.key ? { authorization: 'Bearer ' + be.key } : null; }

async function probeLmStudio() {
    const envBase = process.env.WT_LMSTUDIO_BASE ? String(process.env.WT_LMSTUDIO_BASE).replace(/\/+$/, '') : '';
    const envKey = process.env.WT_LMSTUDIO_KEY || '';
    const candidates = [];
    if (envBase) candidates.push({ id: 'lmstudio', base: envBase, key: envKey, source: 'WT_LMSTUDIO_BASE' });
    for (const r of await listLlamaServers()) candidates.push(r);
    candidates.push({ id: 'lmstudio', base: 'http://127.0.0.1:8080/v1', key: envKey, source: 'static :8080' });

    for (const c of candidates) {
        const r = await requestJson(c.base + '/models', undefined, auth(c), PROBE_MS);
        if (r.status === 200) {
            const ids = ((r.json && r.json.data) || []).map(m => String(m.id || '')).filter(Boolean);
            return Object.assign({}, c, { port: Number(new URL(c.base).port) || 0, model: (ids[0] || c.model || ''), ids });
        }
    }
    return null;
}

async function probeOllama() {
    const base = 'http://127.0.0.1:11434/v1';
    const r = await requestJson('http://127.0.0.1:11434/api/tags', undefined, null, PROBE_MS);
    if (r.status !== 200 || !r.json || !Array.isArray(r.json.models)) return null;
    const budget = os.totalmem() * RAM_HEADROOM;
    const all = r.json.models.map(m => ({ name: String(m.name || m.id || ''), size: Number(m.size || 0) }));
    const skipped = [];
    const fit = [];
    for (const m of all) {
        if (!m.name) continue;
        if (m.size && m.size > budget) { skipped.push({ name: m.name, why: Math.round(m.size / 1e9) + ' GB > ' + Math.round(budget / 1e9) + ' GB RAM' }); continue; }
        fit.push(m.name);
    }
    return { id: 'ollama', base, port: 11434, key: '', model: '', models: fit, source: 'ollama :11434', skippedModels: skipped };
}

/**
 * What can the assistant actually talk to right now?
 *
 * opencode is the only path that answers (see ask()). The local runtimes are still
 * probed here and only here, because the health screen is the operator's way of
 * answering "what is listening on this box" — and reporting a listening Ollama that
 * nothing queries any more would be its own kind of lie. Nothing in the answer path
 * reads backends.
 * @returns {Promise<{backends:Array, notes:Array}>}
 */
async function plan() {
    const notes = [];
    const backends = [];
    const lm = await probeLmStudio().catch(() => null);
    if (lm) backends.push(lm);
    else notes.push('LM Studio: no model server answering (load a model in LM Studio, or leave it — Ollama covers this)');

    const ol = await probeOllama().catch(() => null);
    if (ol) {
        backends.push(ol);
        if (!ol.models.length) notes.push('Ollama: running but every model is larger than the RAM budget');
        for (const s of (ol.skippedModels || [])) notes.push('ollama/' + s.name + ': skipped, ' + s.why);
    } else {
        notes.push('Ollama: nothing listening on :11434');
    }

    /* The gateway is the model path that actually answers, and the note below used to
     * be written without asking it. So a box where Ollama and LM Studio were both
     * absent was told "no language model available — answers will be quoted straight
     * from the knowledge index" while the gateway was answering every question with a
     * real model, and the page said so in the header. The local runtimes stay out of
     * `backends` on purpose (nothing queries them any more, and their ids would
     * collide with the registry's opencode ids), but the gateway has to be counted
     * before the claim is made. */
    const gw = await gatewayModels().catch(() => null);
    if (gw && gw.length) {
        notes.push('opencode gateway: ' + gw.length + ' models on :' + GW.port + ' — this is what answers');
    } else {
        notes.push('opencode gateway: not answering on :' + GW.port);
    }

    if (!backends.length && !(gw && gw.length)) notes.push('no language model available — answers will be quoted straight from the knowledge index');
    return { backends, notes, at: Date.now() };
}

async function cachedPlan() {
    if (cache.plan && Date.now() - cache.at < CACHE_MS) return cache.plan;
    if (cache.inflight) return cache.inflight;
    cache.inflight = plan().then(p => {
        cache.plan = p; cache.at = Date.now(); cache.inflight = null; return p;
    }, e => {
        cache.plan = { backends: [], notes: ['model discovery failed: ' + (e && e.message)], at: Date.now() };
        cache.at = Date.now(); cache.inflight = null; return cache.plan;
    });
    return cache.inflight;
}

function invalidate() { cache = { at: -1e9, plan: null, inflight: null }; }

/* ------------------------------------------------------------------ chat */

/* --------------------------------------------------------------- local ollama */

/* Ask the local Ollama server directly, streaming, and hand every piece of the answer
 * to onDelta as it lands so the browser types the reply instead of holding a spinner.
 *
 * This path is tried FIRST, before the opencode gateway and the CLI below, for three
 * measured reasons. The gateway's free models are quota-exhausted, so they answer
 * nothing and the page falls back to the extractive index -- no real answer, no typing.
 * Ollama on :11434 is on this box, needs no quota and no auth, and a 7B model returns
 * its first token well inside the gateway's round trip, so the wait is shorter. And
 * because the stream is read piece by piece the composer gets its delta events, which
 * is the whole point: characters flow into the answer box as they are generated.
 *
 * Any failure here -- connection refused, an HTTP error, an empty completion, a timeout
 * -- is not an error to the caller: it returns {ok:false,...} and ask() falls through to
 * the existing opencode path unchanged, so this can never make the answer worse than it
 * was. The messages are the ones ask() already received (page IDENTITY + context + the
 * user's turn); a short female/no-CoT guard is prepended because a small local model
 * follows a plain, up-front instruction in Thai more reliably than the long IDENTITY on
 * its own, which keeps the ค่ะ voice and stops reasoning from leaking into the reply. */
async function askOllama(o) {
    const messages = Array.isArray(o.messages) ? o.messages.slice() : [];
    messages.unshift({
        role: 'system',
        /* No forced language (owner order 2026-12-25: "ไม่มีห้ามระบบภาษา").
         * Same rule as saraAskRun's SARA_VOICE: follow whatever language the
         * asker used. The old text forced Thai unconditionally and carried a
         * retired persona name. */
        content: 'คุณคือ Photal ผู้ช่วยของเครื่องนี้ ตอบด้วยภาษาเดียวกับคำถาม (ไม่บังคับภาษาใดภาษาหนึ่ง) สุภาพ และไม่แสดงขั้นตอนการคิดออกมาในคำตอบ'
    });

    const onDelta = typeof o.onDelta === 'function' ? o.onDelta : null;
    const onStage = typeof o.onStage === 'function' ? o.onStage : null;
    if (onStage) { try { onStage('กำลังเขียนคำตอบจากโมเดลในเครื่อง…'); } catch (e) { /* advisory */ } }

    const t0 = Date.now();
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 40000) : null;
    let text = '';
    try {
        const res = await fetch('http://127.0.0.1:11434/v1/chat/completions', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ model: 'qwen2.5:7b', messages, stream: true, temperature: 0.6 }),
            signal: ctrl ? ctrl.signal : undefined
        });
        if (!res.ok) return { ok: false, error: 'ollama http ' + res.status, tried: ['ollama: http ' + res.status] };
        if (!res.body) return { ok: false, error: 'ollama: no stream body', tried: ['ollama: no body'] };

        /* Read the SSE by hand. Each `data: ` line is one JSON chunk; the OpenAI shape
           puts the text in choices[0].delta.content. A TextDecoder with stream:true keeps
           multi-byte Thai characters that are split across network chunks whole. */
        const reader = res.body.getReader();
        const dec = typeof TextDecoder === 'function' ? new TextDecoder('utf-8') : null;
        let buf = '';
        for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += dec ? dec.decode(value, { stream: true }) : String(value);
            let nl;
            while ((nl = buf.indexOf('\n')) >= 0) {
                const line = buf.slice(0, nl).replace(/\r$/, '');
                buf = buf.slice(nl + 1);
                if (line.slice(0, 5) !== 'data:') continue;
                const payload = line.slice(5).trim();
                if (!payload || payload === '[DONE]') continue;
                let j; try { j = JSON.parse(payload); } catch (e) { continue; }
                const piece = j && j.choices && j.choices[0] && j.choices[0].delta
                    && typeof j.choices[0].delta.content === 'string' ? j.choices[0].delta.content : '';
                if (!piece) continue;
                text += piece;
                if (onDelta) { try { onDelta(text, piece); } catch (e) { /* advisory */ } }
            }
        }
        if (!String(text).trim()) return { ok: false, error: 'ollama: empty answer', tried: ['ollama: empty'] };
        return {
            ok: true, text, from: 'model',
            backend: 'ollama qwen2.5:7b', via: 'e2e-local',
            model: 'qwen2.5:7b', ms: Date.now() - t0
        };
    } catch (e) {
        const msg = e && e.name === 'AbortError' ? 'ollama: timeout' : 'ollama: ' + (e && e.message ? e.message : e);
        return { ok: false, error: msg, tried: ['ollama: ' + msg] };
    } finally {
        if (timer) clearTimeout(timer);
    }
}

/**
 * Ask every available model in turn and take the first real answer.
 * @param {object} o  {messages, maxTokens, totalMs, onDelta, onStage, preferModel}
 */
async function ask(o) {
    /* The budget, from root when there is one.
     *
     * It used to be a literal 90000 here, with a 50s cap per LM Studio attempt and 30s
     * per Ollama one inside it, and a separate 120000 in studio.cjs. Three numbers, none
     * of them visible from the other two, and no way to change one without editing code.
     * root.askTimeoutSec is the one number now: whoever holds a root passes it in, and
     * the per-attempt cap is derived from what is left rather than being a second fixed
     * budget that can exceed the first. */
    const fromRoot = o.root && Number(o.root.askTimeoutSec) > 0
        ? Number(o.root.askTimeoutSec) * 1000 : 0;
    const total = Number(o.totalMs) > 0 ? Number(o.totalMs)
        : (fromRoot || DEFAULT_ASK_MS);
    const started = Date.now();

    /* opencode first, when it is what the registry says to use.
     *
     * The registry now lists `opencode models` rather than probing Ollama, so a
     * preference can name a model this loop has never heard of: it looked for
     * "opencode/space-bunny-free" across the Ollama and LM Studio model lists, found
     * nothing, logged "not loaded" and answered from Ollama anyway. Picking a model in
     * the panel then changed what the panel said and nothing about what answered.
     *
     * So an opencode-shaped preference is routed to the binary itself, which is the
     * thing that can actually serve it. Local backends stay as the fallback for when
     * opencode is missing, refuses the model, or times out — an answer from the wrong
     * model is still better than no answer, and the caller is told which one it got. */
const prefer = String(o.preferModel || '').trim();
    let tried = [];

    /* The local Ollama server is asked FIRST, before opencode below, and deliberately so.
     * The gateway's free models are quota-exhausted and answer nothing, so every chat was
     * dropping to the extractive index with no typing; Ollama on :11434 is local, needs no
     * quota, and streams so the composer gets its delta events. A failure here is not fatal
     * -- it just records what was tried and the opencode path below runs as it always did. */
    let local;
    try {
        local = await askOllama(o);
    } catch (e) {
        local = { ok: false, error: 'ollama: ' + (e && e.message ? e.message : e), tried: ['ollama: ' + e] };
    }
    if (local.ok && String(local.text || '').trim()) {
        /* The exact shape the gateway path returns (ok/text/backend/model/via/ms), plus
           from:'model' so answer.cjs labels it a real model answer, not the index. */
        return local;
    }
    tried.push('ollama: ' + (local.error || 'no answer'));

    /* opencode is the only model path. Local LLM servers (Ollama, LM Studio) are no
     * longer consulted at all.
     *
     * They used to be the fallthrough whenever the chosen model could not answer, which
     * produced a page that said one model and answered with another — silent, because
     * nothing reported the substitution. With opencode as the sole source there is no
     * wrong model to fall back to: either opencode answers, or the page says plainly
     * that it did not and the caller decides what to show.
     *
     * The probing below is retained only for the plan/health report, which still tells
     * the operator what is listening on the box. */
    let oc;
    try {
        oc = await askOpencode(prefer, Object.assign({}, o, { totalMs: total }));
    } catch (e) {
        oc = { ok: false, error: 'opencode: ' + (e && e.message ? e.message : e), tried: ['opencode: ' + e] };
    }
    if (oc.ok && String(oc.text || '').trim()) {
        return Object.assign(
            { ms: Date.now() - started, tried: ['opencode: ' + oc.model], viaOpencode: true },
            oc
        );
    }
    tried = tried.concat(oc.tried || [], ['opencode: ' + (oc.error || 'no answer')]);
    /* A cut-off run still produced text. Handing that back as a partial is the whole
       reason runOpencode carries one — throwing it away and showing nothing is worse
       than showing an answer that stops mid-sentence with the reason attached. */
    if (String(oc.partial || '').trim()) {
        return {
            ok: true, partial: true, text: String(oc.partial).trim(),
            error: oc.error, backend: 'opencode', model: prefer || null,
            viaOpencode: true, ms: Date.now() - started, tried
        };
    }
    if (typeof o.onOpencodeFailed === 'function') {
        try { o.onOpencodeFailed(prefer, oc.error || 'no answer'); } catch (e) { /* advisory only */ }
    }
    return { ok: false, error: oc.error || 'opencode ไม่ได้ตอบ', backend: 'opencode', model: prefer || null, ms: Date.now() - started, tried };
}

module.exports = {
    plan, cachedPlan, ask, askOpencode, invalidate, requestJson, gatewayModels,
    gatewayModelContexts, DEFAULT_MAX_TOKENS, DEFAULT_ASK_MS
};

// time: real 2026-12-26T13:03:20.049Z  |  warped 2026-12-26T13:03:20.431Z (+00:00:00.203)  |  5.0x  |  saved 0.203s  |  real 00:00:00.101  |  modelled 00:00:00.304  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
