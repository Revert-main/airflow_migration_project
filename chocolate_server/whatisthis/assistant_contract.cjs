'use strict';

/**
 * assistant_contract — the versioned, machine-readable surface of the assistant page.
 *
 * The page at /assistant has two API prefixes. /api/wt is the original one and must keep
 * working; /api/page is the page's own name and is deliberately narrower (it carries
 * /web, which /api/wt does not). Both are registered from one handler, so a client only
 * needs one description of a route, not two divergent ones.
 *
 * This module is that description. It is pure data: no I/O, no server state, no secrets,
 * and it works identically in Node and in a browser. Keeping the contract here instead
 * of behind a live HTTP endpoint has a practical reason on this machine — the portal is
 * a long-running `node server.cjs`, so a new route would not exist until a restart. A
 * published file is available to every caller immediately and can be checked against the
 * real Express registration by a test, which is stronger than a hand-written doc.
 *
 * Nothing here grants access. Every route still passes through the portal's fileAuth
 * gate; a token is only needed from outside the LAN and is supplied by the caller at
 * request time, never stored in this file.
 *
 * Run the registration check with:
 *   node data/cd_airflow.cjs -k -t 120 assistant_contract_test.cjs
 */

const VERSION = '1.0.0';
const PAGE = '/api/page';
const LEGACY = '/api/wt';

/* 'shared' routes answer on both prefixes; 'page-only' routes answer on PAGE alone.
   That distinction is load-bearing: it is what stops /api/page from becoming a second
   name for the whole old API. */
const SCOPES = Object.freeze({ SHARED: 'shared', PAGE_ONLY: 'page-only' });

function freezeDeep(value) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
        Object.freeze(value);
        for (const key of Object.keys(value)) freezeDeep(value[key]);
    }
    return value;
}

function route(id, method, path, info) {
    return freezeDeep(Object.assign({
        id,
        method,
        path,
        auth: 'fileAuth',
        scope: SCOPES.SHARED,
        effect: 'read',
        summary: ''
    }, info || {}));
}

/** Every route the assistant page API owns, in registration order. */
const ROUTES = Object.freeze([
    route('health', 'GET', '/health', {
        summary: 'Index, backends, model list and memory health in one answer.'
    }),
    route('sources', 'GET', '/sources', {
        summary: 'Indexed source roots and manifest build time.'
    }),
    route('attach', 'POST', '/attach', {
        effect: 'mutate',
        body: ['session', 'files[].name', 'files[].rel', 'files[].base64|text'],
        summary: 'Add text files to one conversation only; never writes to the machine index.'
    }),
    route('attachList', 'GET', '/attach', {
        params: ['session'],
        summary: 'List attachments held for one session.'
    }),
    route('attachClear', 'POST', '/attach/clear', {
        effect: 'mutate',
        body: ['session'],
        summary: 'Drop one session of attachments.'
    }),
    route('registry', 'GET', '/registry', {
        summary: 'Identity, sources, available models and model sets.'
    }),
    route('preference', 'POST', '/registry/preference', {
        effect: 'mutate',
        body: ['modelId'],
        summary: 'Persist a model id or a model set name.'
    }),
    route('status', 'GET', '/status', {
        summary: 'The status card: six sections, each with its side picker, its status value and the option lists.'
    }),
    route('statusScan', 'GET', '/status/scan', {
        effect: 'read',
        summary: 'Measure Windows and the Linux side for real; answers with facts per side plus the combined status per section.'
    }),
    route('statusSave', 'POST', '/status/save', {
        effect: 'mutate',
        body: ['settings.{sideKey|statusKey}', 'key|value'],
        summary: 'Save hand-picked status settings only; refuses any key outside the status card.'
    }),
    route('reindex', 'POST', '/reindex', {
        effect: 'mutate',
        summary: 'Rebuild the file index; expensive, never implicit.'
    }),
    route('search', 'GET', '/search', {
        params: ['q', 'k', 'path', 'line', 'snippets'],
        summary: 'Ranked local search, or one exact file and line when path and line are given.'
    }),
    route('web', 'GET', '/web', {
        scope: SCOPES.PAGE_ONLY,
        params: ['q'],
        summary: 'Online search only; registered on /api/page, never on /api/wt.'
    }),
    route('ask', 'POST', '/ask', {
        effect: 'model',
        body: ['question|q', 'attach', 'topK', 'recallK', 'useMemory'],
        summary: 'One answer with citations; waits for the whole model response.'
    }),
    route('askStream', 'POST', '/ask/stream', {
        effect: 'stream',
        body: ['question|q', 'attach', 'topK', 'useMemory'],
        emits: ['sources', 'stage', 'delta', 'done', 'error'],
        summary: 'The same answer as SSE: sources first, then tokens, then done.'
    }),
    route('memory', 'GET', '/memory', {
        params: ['q'],
        summary: 'Stored turns and the health of the memory store.'
    }),
    route('memoryForget', 'POST', '/memory/forget', {
        effect: 'destructive',
        body: ['day'],
        summary: 'Delete memory for one named day. Requires an explicit day.'
    }),
    route('memoryPrune', 'POST', '/memory/prune', {
        effect: 'destructive',
        summary: 'Apply the retention policy. Requires an explicit call.'
    }),
    route('reset', 'POST', '/reset', {
        effect: 'none',
        summary: 'Start a new turn. Deliberately does not clear memory.'
    }),
    route('studioStages', 'GET', '/studio/stages', {
        summary: 'The five making-things stages and their prerequisites.'
    }),
    route('studioRun', 'GET', '/studio/run', {
        params: ['run'],
        summary: 'What one studio run has produced so far.'
    }),
    route('studioStage', 'POST', '/studio/:stage', {
        effect: 'model',
        template: ['stage'],
        body: ['question|q'],
        summary: 'Run one studio stage, with its prerequisite enforced by the server.'
    }),
    route('opencodeModels', 'GET', '/opencode/models', {
        summary: 'Gateway models, the usable subset and alias resolution table.'
    }),
    route('opencodeRun', 'POST', '/opencode/run', {
        effect: 'model',
        body: ['prompt', 'model'],
        summary: 'Run one opencode prompt with an explicit provider/model. No shell, no default model.'
    })
]);

const BY_ID = Object.freeze(ROUTES.reduce((acc, r) => { acc[r.id] = r; return acc; }, {}));

/** A stable description a caller can print, cache or compare across machines. */
function describe() {
    return freezeDeep({
        contract: 'assistant',
        version: VERSION,
        page: PAGE,
        legacy: LEGACY,
        auth: 'fileAuth: LAN or loopback by default; x-web-token from outside the LAN',
        scopes: SCOPES,
        routes: ROUTES
    });
}

/** Look up one route by its id. Returns undefined rather than throwing: callers decide
 *  whether an unknown id is a local bug or a server that is older than their client. */
function get(id) {
    return BY_ID[String(id || '')] || undefined;
}

/** Build a path with template and query parameters filled in.
 *  A missing template parameter throws: silently replacing `:stage` with an empty string
 *  would POST to a different route and report a server error for a client mistake. */
function url(id, opt) {
    const r = get(id);
    if (!r) throw new Error('unknown assistant route: ' + String(id));
    const o = opt || {};
    const params = Object.assign({}, o.params || {});
    let pathname = r.path;
    for (const name of r.template || []) {
        const value = String(params[name] == null ? '' : params[name]);
        if (!value) throw new Error('missing template parameter: ' + name);
        if (!/^[A-Za-z0-9_-]{1,64}$/.test(value)) throw new Error('unsafe template parameter: ' + name);
        pathname = pathname.replace(':' + name, encodeURIComponent(value));
        delete params[name];
    }
    const pairs = [];
    for (const key of Object.keys(params)) {
        const value = params[key];
        if (value == null || value === '') continue;
        pairs.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(value)));
    }
    const query = pairs.length ? '?' + pairs.join('&') : '';
    return (o.prefix || (o.legacy ? LEGACY : PAGE)) + pathname + query;
}

module.exports = freezeDeep({
    VERSION, PAGE, LEGACY, SCOPES, ROUTES, describe, get, url
});

// time: real 2026-12-16T04:04:03.159Z  |  warped 2026-12-16T04:04:21.812Z (+00:00:10.438)  |  5.0x  |  saved 10.438s  |  real 00:00:05.219  |  modelled 00:00:15.657  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
