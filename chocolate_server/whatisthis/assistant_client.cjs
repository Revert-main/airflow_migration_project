'use strict';

/**
 * assistant_client — a small, strict client for the assistant page API.
 *
 * Two jobs, and only these two:
 *
 *   1. Easy to connect. One constructor, one origin, optional token. Every method maps to
 *      a named route from assistant_contract.cjs, so a caller never has to remember whether
 *      a path lives on /api/page or /api/wt, or which verb it uses.
 *   2. Safe to build on. Errors are typed, a failed `ok:false` body is an error, an SSE
 *      stream is parsed across chunk boundaries, retries are limited to idempotent GETs,
 *      and no method ever chooses a model on the caller's behalf. A token is never included
 *      in an error message or a debug dump.
 *
 * This is a client library, not a new server surface. It works against the portal that is
 * already running; no route was added and no service needs restarting. The only external
 * dependency is `fetch`, which Node 18+ and every current browser provide.
 *
 * Quick start:
 *   const { createAssistantClient } = require('./chocolate_server/whatisthis/assistant_client.cjs');
 *   const assistant = createAssistantClient();
 *   const health = await assistant.health();
 *   const answer = await assistant.ask('where is the iso built?');
 *
 * Advanced:
 *   const stream = await assistant.askStream({ question: 'explain the dag', onEvent(e, d) {
 *     if (e === 'delta') process.stdout.write(d.text);
 *     if (e === 'sources') console.error(d.hits.length + ' sources');
 *   }});
 *   const model = await assistant.resolveModel('ThisAirflow/big-pickle');
 *   const result = await assistant.run({ prompt: 'summarise RUNBOOK.md', model });
 *
 * Run the offline suite with:
 *   node data/cd_airflow.cjs -k -t 120 assistant_contract_test.cjs
 */

const contract = require('./assistant_contract.cjs');

/** Every failure this library raises, with a stable code a caller can branch on. */
class AssistantError extends Error {
    /**
     * @param {string} code
     * @param {string} message
     * @param {{status?:number|null, route?:string|null, retryable?:boolean, step?:string|null, cause?:unknown}} [info]
     */
    constructor(code, message, info) {
        super(message);
        this.name = 'AssistantError';
        this.code = code;
        this.status = info && info.status != null ? info.status : null;
        this.route = info && info.route ? info.route : null;
        this.retryable = !!(info && info.retryable);
        this.step = info && info.step ? info.step : null;
        if (info && 'cause' in info) this.cause = info.cause;
    }
}

const RETRY_STATUS = new Set([429, 502, 503, 504]);

function messageOf(payload, fallback) {
    if (payload && typeof payload === 'object') {
        const e = payload.error || payload.message;
        if (e && typeof e === 'string' && e.trim()) return e.trim();
    }
    return fallback;
}

function sleep(ms, impl) {
    if (!ms) return Promise.resolve();
    return new Promise((resolve) => (impl || setTimeout)(resolve, ms));
}

/** Join an external abort signal with a per-call deadline.
 *  `dispose()` must always run, or a completed call leaves a live timer behind. */
function withDeadline(signal, timeoutMs) {
    const controller = new AbortController();
    let timer = null;
    let timedOut = false;
    const forward = () => controller.abort(signal.reason);
    if (signal) {
        if (signal.aborted) controller.abort(signal.reason);
        else signal.addEventListener('abort', forward, { once: true });
    }
    if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
        timer = setTimeout(() => {
            timedOut = true;
            controller.abort(new Error('request timed out after ' + timeoutMs + 'ms'));
        }, timeoutMs);
    }
    return {
        signal: controller.signal,
        abort: () => controller.abort(new Error('stream stopped by caller')),
        timedOut: () => timedOut,
        dispose() {
            if (timer) clearTimeout(timer);
            if (signal) signal.removeEventListener('abort', forward);
        }
    };
}

/**
 * Parse Server-Sent Events without assuming a chunk is one event.
 * The portal sends `event: <name>` / `data: <json>` pairs separated by a blank line, and
 * TCP may split or merge them anywhere. Multi-line `data` is joined with a newline, and
 * comment/heartbeat lines are ignored, per the SSE format.
 *
 * @param {AsyncIterable<string|Uint8Array>|string} source
 * @returns {AsyncGenerator<{event:string,data:any,raw:string}>}
 */
async function* parseSSE(source) {
    const decoder = new TextDecoder();
    let buffer = '';
    let name = 'message';
    let lines = [];

    const dispatch = function* () {
        if (!lines.length && name === 'message') return;
        const raw = lines.join('\n');
        let data = raw;
        try { data = JSON.parse(raw); } catch (e) { /* a non-JSON event is still an event */ }
        yield { event: name, data, raw };
        name = 'message';
        lines = [];
    };

    const consume = function* (text) {
        buffer += text;
        let at;
        while ((at = buffer.indexOf('\n')) !== -1) {
            let line = buffer.slice(0, at);
            buffer = buffer.slice(at + 1);
            if (line.endsWith('\r')) line = line.slice(0, -1);
            if (line === '') {
                yield* dispatch();
                continue;
            }
            if (line.charAt(0) === ':') continue;
            const colon = line.indexOf(':');
            const field = colon === -1 ? line : line.slice(0, colon);
            let value = colon === -1 ? '' : line.slice(colon + 1);
            if (value.charAt(0) === ' ') value = value.slice(1);
            if (field === 'event') name = value || 'message';
            else if (field === 'data') lines.push(value);
            /* id and retry are deliberately ignored: this client does not resume a
               stream, and pretending it could would be a false promise. */
        }
    };

    if (typeof source === 'string') {
        yield* consume(source);
    } else {
        for await (const chunk of source) {
            yield* consume(typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true }));
        }
        yield* consume(decoder.decode());
    }
    yield* dispatch();
}

/** A client instance. Options are plain data so they are easy to build from config. */
class AssistantClient {
    /** @param {{baseUrl?:string, prefix?:string, token?:string, headers?:Record<string,string>,
     *          fetchImpl?:Function, timeoutMs?:number, retries?:number, retryDelayMs?:number,
     *          sleepImpl?:Function}} [opt] */
    constructor(opt) {
        const o = opt || {};
        this.baseUrl = String(o.baseUrl || 'http://127.0.0.1').replace(/\/+$/, '');
        this.prefix = o.prefix || contract.PAGE;
        this.token = o.token || '';
        this.headers = Object.assign({}, o.headers || {});
        this.fetchImpl = o.fetchImpl || ((typeof globalThis.fetch === 'function'
            ? globalThis.fetch.bind(globalThis) : null));
        if (typeof this.fetchImpl !== 'function') {
            throw new AssistantError('NO_FETCH', 'fetch is not available; pass fetchImpl');
        }
        this.timeoutMs = Number.isFinite(o.timeoutMs) ? o.timeoutMs : 180000;
        this.retries = Math.max(0, Math.min(3, Number(o.retries) || 0));
        this.retryDelayMs = Number.isFinite(o.retryDelayMs) ? o.retryDelayMs : 250;
        this.sleepImpl = o.sleepImpl || null;
    }

    /** The published surface. No network, so it is safe to call in a tight loop. */
    describe() { return contract.describe(); }

    /** Headers with the token removed, for logs and error reports. */
    safeHeaders() {
        const copy = Object.assign({}, this.headers);
        if (this.token) copy['x-web-token'] = '[redacted]';
        return copy;
    }

    _requestInit(id, opt, withBody) {
        const r = contract.get(id);
        if (!r) throw new AssistantError('UNKNOWN_ROUTE', 'unknown assistant route: ' + String(id), { route: String(id) });
        const o = opt || {};
        const path = contract.url(id, {
            params: o.params,
            prefix: o.prefix || this.prefix,
            legacy: !!o.legacy
        });
        const headers = Object.assign({ accept: 'application/json, text/event-stream' }, this.headers);
        if (this.token) headers['x-web-token'] = this.token;
        let body;
        if (withBody && o.body != null) {
            headers['content-type'] = 'application/json';
            body = JSON.stringify(o.body);
        }
        return {
            url: this.baseUrl + path,
            init: { method: o.method || r.method, headers, body, credentials: 'same-origin' },
            route: r.id
        };
    }

    /** Call one named route and return its parsed JSON body.
     *  An `ok:false` body is an error even when the HTTP status is 200: several routes
     *  report refusal that way, and a caller must not mistake it for a result. */
    async request(id, opt) {
        const o = opt || {};
        const { url, init, route: routeId } = this._requestInit(id, o, true);
        const attempts = init.method === 'GET' ? 1 + this.retries : 1;
        let last;

        for (let attempt = 0; attempt < attempts; attempt++) {
            const deadline = withDeadline(o.signal, Number.isFinite(o.timeoutMs) ? o.timeoutMs : this.timeoutMs);
            try {
                const response = await this.fetchImpl(url, Object.assign({}, init, { signal: deadline.signal }));
                const text = typeof response.text === 'function' ? await response.text() : '';
                let payload = null;
                if (text) { try { payload = JSON.parse(text); } catch (e) { payload = null; } }
                if (!response.ok) {
                    throw new AssistantError(
                        'HTTP',
                        messageOf(payload, 'assistant returned HTTP ' + response.status),
                        { status: response.status, route: routeId, retryable: RETRY_STATUS.has(response.status) }
                    );
                }
                if (payload && payload.ok === false) {
                    throw new AssistantError('NOT_OK', messageOf(payload, 'assistant refused ' + routeId),
                        { status: response.status, route: routeId });
                }
                return payload;
            } catch (e) {
                if (e instanceof AssistantError && e.code !== 'HTTP' && e.code !== 'NOT_OK') throw e;
                last = e;
                /* Never retry a POST: /ask, /run and /attach are not idempotent, and a
                   duplicate model call is far worse than a failed one. */
                const retryable = e instanceof AssistantError
                    ? e.retryable
                    : (deadline.timedOut() ? false : true);
                if (!retryable || attempt + 1 >= attempts) {
                    if (e instanceof AssistantError) throw e;
                    if (deadline.timedOut()) {
                        throw new AssistantError('TIMEOUT',
                            'request timed out on ' + routeId + ' after ' + this.timeoutMs + 'ms',
                            { route: routeId, cause: e });
                    }
                    if (o.signal && o.signal.aborted) {
                        throw new AssistantError('ABORTED', 'request aborted on ' + routeId,
                            { route: routeId, cause: e });
                    }
                    throw new AssistantError('NETWORK', 'cannot reach assistant on ' + routeId + ': ' + e.message,
                        { route: routeId, cause: e });
                }
                await sleep(this.retryDelayMs, this.sleepImpl);
            } finally {
                deadline.dispose();
            }
        }
        throw new AssistantError('NETWORK', 'request failed on ' + routeId, { route: routeId, cause: last });
    }

    /** Consume an SSE route. `onEvent(name, data, state)` may return false to stop early.
     *  The returned `text` is the concatenation of every `delta` event; `done` is the
     *  server's final citation/label payload, untouched. */
    async stream(id, opt) {
        const o = Object.assign({}, typeof id === 'string' ? (opt || {}) : (id || {}));
        const routeId = typeof id === 'string' ? id : 'askStream';
        /* The shortcuts speak `question`; the generic request speaks `body`. Accept both
           so `askStream({ question })` and `stream('askStream', { body })` are the same call. */
        if (o.body == null && (o.question != null || o.q != null)) {
            o.body = { question: o.question || o.q, attach: o.attach, topK: o.topK, useMemory: o.useMemory };
        }
        const { url, init, route } = this._requestInit(routeId, o, true);
        init.headers.accept = 'text/event-stream';
        const deadline = withDeadline(o.signal, Number.isFinite(o.timeoutMs) ? o.timeoutMs : this.timeoutMs);
        try {
            const response = await this.fetchImpl(url, Object.assign({}, init, { signal: deadline.signal }));
            if (!response.ok) {
                const text = typeof response.text === 'function' ? await response.text() : '';
                let payload = null;
                try { payload = JSON.parse(text); } catch (e) { /* plain error body */ }
                throw new AssistantError('HTTP',
                    messageOf(payload, 'assistant returned HTTP ' + response.status),
                    { status: response.status, route });
            }
            const type = String((response.headers && response.headers.get &&
                response.headers.get('content-type')) || '');
            if (type && !/text\/event-stream/i.test(type) && !/application\/json/i.test(type)) {
                throw new AssistantError('BAD_STREAM',
                    'expected an event stream from ' + route + ', got ' + type, { route });
            }
            const source = response.body ||
                (typeof response.text === 'function' ? await response.text() : '');
            const events = [];
            let text = '';
            let done = null;
            let error = null;
            let stopped = false;
            for await (const ev of parseSSE(source)) {
                events.push({ event: ev.event, data: ev.data });
                if (ev.event === 'delta' && ev.data && typeof ev.data.text === 'string') text += ev.data.text;
                else if (ev.event === 'done') done = ev.data;
                else if (ev.event === 'error') error = ev.data;
                if (typeof o.onEvent === 'function' && o.onEvent(ev.event, ev.data, { text, events }) === false) {
                    /* Breaking the async iterator cancels the response body. Do not also
                       abort the fetch here: on a real ReadableStream that races the reader
                       and surfaces an AbortError for what was a deliberate, clean stop. */
                    stopped = true;
                    break;
                }
            }
            return { ok: !error, route, text, events, done, error, stopped };
        } catch (e) {
            if (e instanceof AssistantError) throw e;
            if (deadline.timedOut()) {
                throw new AssistantError('TIMEOUT', 'stream timed out on ' + route, { route, cause: e });
            }
            if (o.signal && o.signal.aborted) {
                throw new AssistantError('ABORTED', 'stream aborted on ' + route, { route, cause: e });
            }
            throw new AssistantError('NETWORK', 'cannot stream assistant on ' + route + ': ' + e.message,
                { route, cause: e });
        } finally {
            deadline.dispose();
        }
    }

    /* ----------------------------------------------------------- named shortcuts */

    health() { return this.request('health'); }
    sources() { return this.request('sources'); }
    registry() { return this.request('registry'); }
    memory(q) { return this.request('memory', { params: q ? { q } : {} }); }
    search(q, opt) {
        const o = opt || {};
        return this.request('search', Object.assign({}, o, {
            params: Object.assign({ q }, o.params || {})
        }));
    }
    web(q) { return this.request('web', { params: { q } }); }
    attach(session, files) {
        return this.request('attach', { body: { session, files } });
    }
    attachments(session) { return this.request('attachList', { params: { session } }); }
    clearAttachments(session) { return this.request('attachClear', { body: { session } }); }
    preference(modelId) { return this.request('preference', { body: { modelId } }); }
    reindex() { return this.request('reindex'); }

    /** Ask one question. Pass `{ question, attach, topK, useMemory }` or a plain string. */
    ask(question, opt) {
        const o = typeof question === 'string' ? { question } : (question || {});
        return this.request('ask', { body: o });
    }

    /** Ask with progress events. Pass `{ question, onEvent, attach, ... }`. */
    askStream(question, opt) {
        const o = typeof question === 'string' ? { question } : (question || {});
        if (typeof opt === 'function') o.onEvent = opt;
        return this.stream('askStream', o);
    }

    models() { return this.request('opencodeModels'); }

    /** Resolve an alias to a real provider/model id without ever choosing a substitute.
     *  An unknown alias, an unlisted id or (by default) a model the gateway cannot serve
     *  is a typed error, not a quiet fallback to another model. */
    async resolveModel(name, opt) {
        const o = opt || {};
        const asked = String(name || '').trim();
        if (!asked) throw new AssistantError('INVALID_ARGUMENT', 'a model id is required; none is assumed');
        const info = await this.models();
        const aliases = info && info.aliases && typeof info.aliases === 'object' ? info.aliases : {};
        const target = aliases[asked] || asked;
        const listed = ((info && info.models) || []).indexOf(target) !== -1 ||
            ((info && info.usable) || []).indexOf(target) !== -1;
        const usable = ((info && info.usable) || []).indexOf(target) !== -1;
        if (!listed || (o.requireUsable !== false && !usable)) {
            throw new AssistantError('MODEL_NOT_USABLE',
                'model ' + asked + (target !== asked ? ' resolves to ' + target : '') +
                (listed ? ' but the gateway does not report it as usable' : ' is not in the gateway list'),
                { route: 'opencodeModels' });
        }
        return target;
    }

    /** Run one opencode prompt. `model` is mandatory and is resolved through the live
     *  gateway list first, so a typo fails locally instead of starting a different model. */
    async run(opt) {
        const o = opt || {};
        const prompt = String(o.prompt || '').trim();
        if (!prompt) throw new AssistantError('INVALID_ARGUMENT', 'prompt is required');
        if (prompt.length > 4000) throw new AssistantError('INVALID_ARGUMENT', 'prompt must be 4000 characters or fewer');
        const model = await this.resolveModel(o.model, { requireUsable: o.requireUsable !== false });
        return this.request('opencodeRun', { body: { prompt, model, ...(o.extra || {}) } });
    }

    /** Run steps in order with a shared context. Each step is `{ name, call(client, ctx) }`.
     *  A failure names the step, so a composed job reports where it stopped instead of
     *  surfacing an anonymous error from three calls deep. */
    async sequence(steps, initial) {
        const ctx = Object.assign({}, initial || {});
        ctx.results = {};
        for (const step of steps || []) {
            try {
                ctx.results[step.name] = await step.call(this, ctx);
            } catch (e) {
                throw new AssistantError('STEP_FAILED', 'step ' + step.name + ' failed: ' + e.message,
                    { step: step.name, cause: e });
            }
        }
        return ctx;
    }
}

function createAssistantClient(opt) { return new AssistantClient(opt); }

module.exports = {
    AssistantClient,
    AssistantError,
    createAssistantClient,
    parseSSE,
    contract
};

// time: real 2026-12-26T13:03:20.024Z  |  warped 2026-12-26T13:03:20.355Z (+00:00:00.152)  |  5.0x  |  saved 0.152s  |  real 00:00:00.076  |  modelled 00:00:00.228  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
