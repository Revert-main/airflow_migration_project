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
    /* Checked before the run, because a typo should say so instead of burning an agent
       loop. Only when the list is actually known: an unreachable gateway is not evidence
       that a model is missing, and the run below is the real test. */
    if (served && served.indexOf(id) === -1) {
        return { ok: false, error: 'opencode ไม่มีโมเดลนี้แล้ว: ' + id, tried: ['opencode: unknown model'] };
    }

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
        + '\n\nตอบเป็นภาษาไทย ถ้าคำถามเป็นภาษาไทย';
    if (prompt.length > 24000) {
        return { ok: false, error: 'คำถามยาวเกินขีดจำกัดสำหรับ opencode (24000 ตัวอักษร)', tried: ['opencode: prompt too long'] };
    }
    /* The last prompt, on disk, every time.
     *
     * A model that answers by copying its instructions cannot be argued with from the
     * log: the log says the answer was wrong, not what it was working from. This box has
     * a small model that does exactly that on long prompts, so the prompt is written where
     * it can be read and compared. Same machine, same file the conversation memory already
     * goes to, and it is overwritten rather than appended. */
    try {
        require('fs').writeFileSync(require('path').join(require('os').homedir(),
            'airflow_migration_project', 'infinity_memory', 'last_prompt.txt'), prompt, 'utf8');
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
    const streamed = await gwAsk(prompt, id, o, budget);
    if (streamed.ok) return { ok: true, text: streamed.text, backend: 'opencode', model: id, via: 'gateway' };
    if (String(streamed.partial || '').trim()) {
        return {
            ok: false, partial: String(streamed.partial).trim(), error: streamed.error,
            tried: ['opencode gateway: ' + (streamed.error || 'cut off')]
        };
    }
    if (!streamed.retryable) {
        return { ok: false, error: streamed.error || 'opencode ไม่ได้ตอบ', tried: ['opencode gateway: ' + (streamed.error || 'failed')] };
    }

    const r = await t.runOpencode(bin, prompt, id);
    if (!r.ok) return { ok: false, error: r.error, partial: r.partial ? String(r.partial).trim() : '', tried: ['opencode: ' + (r.error || 'failed')] };
    const text = String(r.output || '').trim();
    if (!text) return { ok: false, error: 'opencode ไม่ได้ตอบอะไร', tried: ['opencode: empty output'] };
    return { ok: true, text, backend: 'opencode', model: id, via: 'cli' };
}

/* ------------------------------------------------------------------ gateway */

/* The opencode the portal already runs, reached directly instead of through its own
 * proxy. Talking to itself over HTTP would work and would be silly. */
const GW = { host: '127.0.0.1', port: 4096 };
const GW_DIR = (() => {
    try {
        return encodeURIComponent(require('path').join(__dirname, '..', '..').replace(/\\/g, '/'));
    } catch (e) { return ''; }
})();

/* `directory` is not optional on the session routes: without it the gateway resolves
 * the workspace from the server process, which is C:\Windows\system32 under the
 * installed service, and the model then answers about the wrong tree. */
function gwPath(p) {
    return GW_DIR ? p + (p.indexOf('?') < 0 ? '?' : '&') + 'directory=' + GW_DIR : p;
}

/* One request to the gateway. Not `requestJson`: that helper picks GET or POST from
 * whether it was given a body, and cleaning up the throwaway session needs a DELETE. */
function gw(method, p, body, timeoutMs) {
    return new Promise(resolve => {
        const payload = body === undefined ? null : JSON.stringify(body);
        const headers = {};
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
                finish({ status: res.statusCode || 0, json, raw });
            });
        });
        req.on('error', e => finish({ status: 0, error: e.message }));
        req.on('timeout', () => { req.destroy(); finish({ status: 0, error: 'timeout' }); });
        if (payload) req.write(payload);
        req.end();
    });
}

/* "opencode/space-bunny-free" is the shape the registry stores. The gateway wants the
 * two halves apart, and only if there are two halves to split: an id with no provider
 * in it is left out entirely so the gateway uses whatever it is configured with, which
 * is the old behaviour rather than a guess. */
function gwModel(id) {
    const s = String(id || '').trim();
    const i = s.indexOf('/');
    if (i < 1) return null;
    return { providerID: s.slice(0, i), modelID: s.slice(i + 1) };
}

/* Every model the gateway can serve, as `provider/model`. Null when the gateway is not
 * answering, which is not the same as an empty list: one means "ask it", the other means
 * "there is nothing to ask". */
let gwModelCache = { at: -1e9, ids: null };
async function gatewayModels() {
    if (gwModelCache.ids && Date.now() - gwModelCache.at < 300000) return gwModelCache.ids;
    const r = await gw('GET', '/config/providers', undefined, 8000);
    if (r.status !== 200 || !r.json || !Array.isArray(r.json.providers)) return null;
    const ids = [];
    for (const p of r.json.providers) {
        for (const k of Object.keys((p && p.models) || {})) ids.push(String(p.id) + '/' + k);
    }
    gwModelCache = { at: Date.now(), ids };
    return ids;
}

/* Ask through the gateway and hand each piece of the answer to onDelta as it lands.
 *
 * The filter is the interesting part. /event is global: it carries every session on the
 * box, including the popup chat in another tab, and it echoes the question back as a
 * text part before the answer exists. So the assistant message id is taken from the
 * message.updated event that opens the reply, and only text parts belonging to that
 * message are streamed. Filtering on role alone is not enough — the part events for a
 * run carry no role at all on this gateway version. */
function gwAsk(prompt, modelId, o, budgetMs) {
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

    if (!backends.length) notes.push('no language model available — answers will be quoted straight from the knowledge index');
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
    tried = (oc.tried || []).concat(['opencode: ' + (oc.error || 'no answer')]);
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
    DEFAULT_MAX_TOKENS, DEFAULT_ASK_MS
};

// time: real 2026-10-07T10:36:26.040Z  |  warped 2026-10-07T10:36:26.277Z (+00:00:00.149)  |  5.0x  |  saved 0.149s  |  real 00:00:00.075  |  modelled 00:00:00.224  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
