'use strict';
/*
 * mint: the Windows portal's half of the two-endpoint convention.
 *
 * Two machines, one URL each -- http://localhost:80 here, http://localhost:80
 * over there -- and both of them answer with the values of *both* machines, so
 * it does not matter which one you are on. This box keeps its own routes: they
 * are registered first and always win. Everything it does not have is asked of
 * mint, through mint's port 80 (airflow_local.py on that box), never through
 * its front door directly, so that the wiring is the same URL on both sides.
 *
 * What may be asked for is a list mint publishes at GET /forge/routes,
 * refreshed once a minute, and not "whatever mint happens to answer". Two
 * reasons it is a list:
 *
 *   1. This server is published to the internet through ngrok. Mint's front
 *      door carries a proxy to the opencode gateway, which has no
 *      authentication of its own. A catch-all here would hand the internet a
 *      path to it. Only mint's own routes are forwarded -- that is the union,
 *      and it is nothing more than the union.
 *   2. POST is never forwarded. /engine/restart, /maxtool/run and the rest of
 *      mint's POST_ONLY table stay on mint, where reaching them means being on
 *      the LAN. The list mint publishes is the GET half only, by construction
 *      (t_forge_routes in whatisthis_web.py).
 *
 * Every request is tagged X-From-Portal: 1 on the way out. Mint's front door
 * checks that header before it forwards anything to the portal, and that is
 * what stops the two proxies from calling each other in a circle: a request
 * that came from here is never sent back. The header is also why this module
 * stands down entirely if it ever sees one coming in.
 */

const http = require('http');
const { URL } = require('url');

/* Mint's address, as a list, not a single value.
 *
 * Mint's address has moved twice: onto the Hyper-V default switch
 * (192.168.137.0/24) on 2026-10-21, and back onto the VMware NAT network
 * (192.168.108.0/24) on 2026-10-22, when its NIC was found to have no
 * connectionType at all and was therefore bridged into the Hyper-V switch --
 * where a link flap left the guest with no route out of its own subnet. It is
 * 192.168.108.128 now, the address the rest of the project already assumed.
 *
 * The list stays a list, because a DHCP address can move again on the next
 * guest boot, and a portal that only knows one address then loses every mint
 * route at once: the route list comes from mint, so an unreachable mint means an
 * empty list, which means every proxied path answers 404 and the page looks
 * broken rather than unreachable.
 *
 * So: try the candidates in order, remember the one that answered, and keep
 * using it until it stops answering. MINT_ENDPOINT still wins when it is set,
 * and MINT_ENDPOINTS can override the whole list.
 */
const MINT_CANDIDATES = (process.env.MINT_ENDPOINTS || [
    process.env.MINT_ENDPOINT,
    'http://192.168.108.128:80',
    'http://mint:80',
].filter(Boolean).join(',')).split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
const MINT = MINT_CANDIDATES[0];
const LIST_PATH = '/forge/routes';
const TTL_MS = 60000;             // mint's route list changes when a page does
const LIST_TIMEOUT_MS = 10000;
const BACKOFF_MS = 15000;         // do not ask a mint that just failed again
const PROXY_TIMEOUT_MS = 90000;   // mint's slowest JSON route measured ~32s

// --- Rate limit / circuit breaker config ---
const RATE_LIMIT_STATUS = new Set([429, 502, 503, 504, 509]); // statuses that mean "slow down"
const MAX_RETRIES = 2;                                         // retries on rate-limited responses
const INITIAL_BACKOFF_MS = 800;                                // base backoff for retries (with jitter)
const MAX_BACKOFF_MS = 8000;                                   // cap
const CIRCUIT_THRESHOLD = 5;                                   // consecutive 5xx/429 before opening
const CIRCUIT_RESET_MS = 30000;                                // half-open after this
const MAX_CONCURRENT = 6;                                      // max in-flight proxied requests to mint

// Request headers that must not cross the machine boundary.
const DROP_REQ = new Set([
    'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization',
    'te', 'trailers', 'transfer-encoding', 'upgrade', 'host',
    'content-length', 'cookie', 'authorization', 'accept-encoding',
]);

// Response headers that must not come back.
const DROP_RES = new Set([
    'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization',
    'te', 'trailers', 'transfer-encoding', 'upgrade',
]);

let cache = { at: 0, get: null, prefixes: [], error: 'not fetched yet' };
let loading = null;
let nextRetry = 0;
/* The candidate that answered last. Kept so a working mint is not re-probed
   once a minute for the sake of a stale first entry. */
let activeMint = MINT_CANDIDATES[0];

// Circuit breaker state
let cbFailures = 0;
let cbOpenAt = 0;
let cbState = 'closed';  // 'closed' | 'open' | 'half-open'

// Concurrency semaphore
let inflight = 0;
const waitQueue = [];  // {resolve, reject, req, res, next, retries}


/* Short alias /lh + a small in-memory stale cache. A slow Mint, a transient
   502, or an open circuit must not turn a dashboard into a dead page. Nothing
   is written to disk and no secret is logged. */
const STALE_MAX_BYTES = 262144;
const STALE_TTL_MS = 6 * 60 * 60 * 1000;
const stale = new Map();
function mintPath(req) {
    if (req.path === '/lh') return '/localhtml' + req.originalUrl.slice(req.path.length);
    return req.originalUrl;
}
function mintPathOnly(req) { return req.path === '/lh' ? '/localhtml' : req.path; }
function staleKey(req) { return req.method + ' ' + mintPathOnly(req); }
function rememberResponse(req, up, headers) {
    if (req.method !== 'GET') return;
    const chunks = [];
    let size = 0;
    let over = false;
    up.on('data', (c) => {
        if (over) return;
        size += c.length;
        if (size > STALE_MAX_BYTES) { over = true; chunks.length = 0; return; }
        chunks.push(c);
    });
    up.on('end', () => {
        if (over || !chunks.length) return;
        stale.set(staleKey(req), {
            body: Buffer.concat(chunks),
            type: String(headers['content-type'] || 'text/html; charset=utf-8'),
            at: Date.now()
        });
        if (stale.size > 40) stale.delete(stale.keys().next().value);
    });
}
function serveStale(req, res) {
    if (res.headersSent) return false;
    const e = stale.get(staleKey(req));
    if (!e || Date.now() - e.at > STALE_TTL_MS) return false;
    res.writeHead(200, {
        'content-type': e.type,
        'cache-control': 'no-store',
        'x-mint-stale': '1'
    });
    res.end(e.body);
    return true;
}

function acquireSlot(fn) {
    return new Promise((resolve, reject) => {
        if (inflight < MAX_CONCURRENT) {
            inflight++;
            fn().then(resolve, reject).finally(releaseSlot);
        } else {
            waitQueue.push({ resolve, reject, fn });
        }
    });
}

function releaseSlot() {
    inflight = Math.max(0, inflight - 1);
    if (waitQueue.length > 0 && inflight < MAX_CONCURRENT) {
        const next = waitQueue.shift();
        inflight++;
        next.fn().then(next.resolve, next.reject).finally(releaseSlot);
    }
}

function cbRecordSuccess() {
    cbFailures = 0;
    cbState = 'closed';
}

function cbRecordFailure() {
    cbFailures++;
    // A failed probe in half-open must re-open the circuit with a fresh
    // timer. Without this branch the state stayed 'half-open' forever,
    // cbAllowRequest() returned false for every later request, and every
    // mint route answered "mint circuit open" 503 until a portal restart
    // (seen 2026-10-16 after the /api/config loop on mint ran 5 failures
    // through it).
    if (cbState === 'half-open') {
        cbState = 'open';
        cbOpenAt = Date.now();
        console.log('[mint] probe failed -> circuit OPEN again (reset '
            + CIRCUIT_RESET_MS + 'ms)');
        return;
    }
    if (cbFailures >= CIRCUIT_THRESHOLD && cbState === 'closed') {
        cbState = 'open';
        cbOpenAt = Date.now();
        console.log('[mint] circuit OPEN after ' + cbFailures + ' consecutive failures');
    }
}

function cbAllowRequest() {
    if (cbState === 'closed') return true;
    if (cbState === 'open' && Date.now() - cbOpenAt >= CIRCUIT_RESET_MS) {
        cbState = 'half-open';
        console.log('[mint] circuit HALF-OPEN (probe allowed)');
        return true;
    }
    return false;
}

function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
}

function fetchListFrom(base) {
    return new Promise((resolve) => {
        let req;
        try {
            req = http.get(base + LIST_PATH, { timeout: LIST_TIMEOUT_MS },
                (res) => {
                    let buf = '';
                    res.setEncoding('utf8');
                    res.on('data', (d) => { buf += d; });
                    res.on('end', () => {
                        if (res.statusCode !== 200) {
                            return resolve({ ok: false, error: 'HTTP ' + res.statusCode });
                        }
                        let body;
                        try {
                            body = JSON.parse(buf);
                        } catch (e) {
                            return resolve({ ok: false, error: 'not JSON' });
                        }
                        if (!Array.isArray(body.get)) {
                            return resolve({ ok: false, error: 'no "get" list' });
                        }
                        resolve({
                            ok: true,
                            get: new Set(body.get),
                            prefixes: Array.isArray(body.prefixes) ? body.prefixes : [],
                        });
                    });
                    res.on('error', (e) => resolve({ ok: false, error: String(e.message || e) }));
                });
        } catch (e) {
            return resolve({ ok: false, error: String(e.message || e) });
        }
        req.on('timeout', () => req.destroy(new Error('timeout after '
            + LIST_TIMEOUT_MS + 'ms')));
        req.on('error', (e) => resolve({ ok: false, error: String(e.message || e) }));
    });
}

/* Ask each candidate in turn and take the first that answers with a real route
   list. The winner becomes the active mint, so a portal that booted while mint
   was rebooting recovers on the next tick instead of staying empty forever. */
async function fetchList() {
    const order = [activeMint].concat(MINT_CANDIDATES.filter((m) => m !== activeMint));
    const errors = [];
    for (const base of order) {
        const r = await fetchListFrom(base);
        if (r.ok) {
            if (base !== activeMint) {
                console.log('[mint] active endpoint moved to ' + base);
                activeMint = base;
            }
            cache = {
                at: Date.now(),
                get: r.get,
                prefixes: r.prefixes,
                error: null,
            };
            console.log('[mint] route list: ' + r.get.length
                + ' routes + ' + r.prefixes.length
                + ' prefixes from ' + base);
            return cache;
        }
        errors.push(base + ' (' + r.error + ')');
    }
    cache.error = 'no candidate answered: ' + errors.join('; ');
    console.log('[mint] route list failed: ' + cache.error);
    return cache;
}

function ensureFresh() {
    if (loading) return loading;
    loading = fetchList().finally(() => { loading = null; });
    return loading;
}

async function ready() {
    const now = Date.now();
    if (cache.get && now - cache.at < TTL_MS) return true;
    if (now < nextRetry) return !!cache.get;
    await ensureFresh();
    if (!cache.get) {
        nextRetry = Date.now() + BACKOFF_MS;
        return false;
    }
    nextRetry = 0;
    return true;
}

async function proxyWithRetry(req, res, retries = 0) {
    if (!cbAllowRequest()) {
        if (req.method === 'GET' && serveStale(req, res)) return;
        return res.status(503).json({
            ok: false, error: 'mint circuit open', retryAfterMs: CIRCUIT_RESET_MS
        });
    }

    const target = activeMint + mintPath(req);
    const outHeaders = {};
    for (const [name, value] of Object.entries(req.headers)) {
        if (DROP_REQ.has(name.toLowerCase())) continue;
        outHeaders[name] = value;
    }
    outHeaders.host = new URL(activeMint).host;
    outHeaders['x-from-portal'] = '1';
    outHeaders['accept-encoding'] = 'identity';
    // Keep-alive for connection reuse (important for rate limit avoidance)
    outHeaders.connection = 'keep-alive';

    return new Promise((resolve) => {
        let upstream;
        try {
            upstream = http.request(target, {
                method: req.method,
                headers: outHeaders,
            }, (up) => {
                const back = {};
                for (const [name, value] of Object.entries(up.headers)) {
                    if (DROP_RES.has(name.toLowerCase())) continue;
                    back[name] = value;
                }
                const status = up.statusCode || 502;

                // Rate limited? Retry with backoff.
                if (RATE_LIMIT_STATUS.has(status) && retries < MAX_RETRIES) {
                    const wait = Math.min(
                        INITIAL_BACKOFF_MS * Math.pow(2, retries) + Math.random() * 200,
                        MAX_BACKOFF_MS
                    );
                    console.log('[mint] rate limited ' + status + ' on ' + req.method + ' ' + req.originalUrl
                        + ' — retry ' + (retries + 1) + '/' + MAX_RETRIES + ' after ' + Math.round(wait) + 'ms');
                    up.resume(); // consume body
                    setTimeout(() => {
                        proxyWithRetry(req, res, retries + 1).then(resolve);
                    }, wait);
                    return;
                }

                // 5xx also counts for circuit breaker; serve a remembered
                // copy instead of a broken dashboard when one is available.
                if (status >= 500) {
                    cbRecordFailure();
                    if (req.method === 'GET' && serveStale(req, res)) {
                        up.resume();
                        return resolve();
                    }
                } else {
                    cbRecordSuccess();
                    rememberResponse(req, up, back);
                }

                res.writeHead(status, back);
                if (req.method === 'HEAD') {
                    up.resume();
                    return res.end();
                }
                up.pipe(res);
                up.on('end', resolve);
                up.on('error', resolve);
            });
        } catch (e) {
            if (res.headersSent) return resolve();
            cbRecordFailure();
            if (req.method === 'GET' && serveStale(req, res)) return resolve();
            if (!res.headersSent) {
                res.status(502).json({ ok: false, error: 'mint unreachable',
                                       detail: String(e.message || e), mint: MINT });
            }
            return resolve();
        }
        upstream.setTimeout(PROXY_TIMEOUT_MS, () => {
            upstream.destroy(new Error('mint timed out after '
                + PROXY_TIMEOUT_MS + 'ms'));
        });
        upstream.on('error', (e) => {
            if (res.headersSent) return resolve();
            cbRecordFailure();
            if (req.method === 'GET' && serveStale(req, res)) return resolve();
            console.log('[mint] proxy failed ' + req.method + ' '
                + req.originalUrl + ': ' + e.message);
            if (res.headersSent) return res.end();
            res.status(502).json({ ok: false, error: 'mint unreachable',
                                   detail: String(e.message || e), mint: MINT });
            resolve();
        });
        req.pipe(upstream);
    });
}

function proxy(req, res) {
    proxyWithRetry(req, res).catch(() => {}); // errors handled inside
}

async function mintRoutes(req, res, next) {
    // Reads only, never a request that already came from mint, and only paths
    // mint itself publishes. Everything else is this box's business or 404.
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (req.headers['x-from-portal']) return next();
    if (!(await ready())) return next();
    const p = mintPathOnly(req);
    const listed = cache.get.has(p)
        || cache.prefixes.some((pre) => p.startsWith(pre));
    if (!listed) return next();

    // Queue if at concurrency limit
    if (inflight >= MAX_CONCURRENT) {
        return new Promise((resolve, reject) => {
            waitQueue.push({ resolve, reject, fn: () => proxy(req, res) });
        });
    }

    await proxy(req, res);
}

/* The one POST this portal carries for mint, and only by name.
 *
 * The desk panel is mint's page (its GETs arrive through mintRoutes above,
 * from the list mint publishes) and it posts its triggers to its own origin.
 * mintRoutes forwards no POST at all -- deliberately, and that rule stays:
 * it is what keeps mint's POST_ONLY table off the internet tunnel. So the
 * desk's trigger is one explicit route on the portal (server.cjs, fileAuth
 * first), and this is its transport -- the same request, headers, retries and
 * circuit handling as the GET path, aimed at whichever mint answered last.
 * Adding this makes nothing else forwardable: a caller can reach exactly the
 * one path server.cjs names. */
async function forwardPost(req, res) {
    if (req.headers['x-from-portal']) {
        if (!res.headersSent) {
            res.status(404).json({ ok: false,
                                   error: 'loop guard: request already came from mint' });
        }
        return;
    }
    try {
        await ready();   // picks the mint that answers; a failed refresh leaves the last working one in place
    } catch (e) {
        // ready() reports its own failures and leaves the last endpoint in
        // place -- the proxy below still has somewhere to aim.
        console.log('[mint] forwardPost ready() failed: ' + (e && e.message || e));
    }
    /* proxyWithRetry, not proxy(): proxy() is the fire-and-forget wrapper that
     * returns undefined, and `.catch()` on undefined threw inside this async
     * function, whose rejection then took the whole process down (measured
     * 2026-11-16 00:38:57 -- err log: "Cannot read properties of undefined",
     * Node v26 kills on unhandled rejection). The promise gets a real handler
     * here, and if the proxy itself blows up before answering, the caller gets
     * a 502 with the reason instead of a connection that dies in silence. */
    proxyWithRetry(req, res).catch((err) => {
        console.log('[mint] forwardPost proxy failed: ' + (err && err.message || err));
        if (!res.headersSent) {
            res.status(502).json({ ok: false,
                                   error: 'mint proxy failed: ' + (err && err.message || err) });
        } else {
            res.end();
        }
    });
}

function registerMint(app) {
    // Registered where server.cjs puts it: after every route this portal owns
    // (so a path both machines have resolves to the portal here and to mint
    // there, and neither side's own links break) and before the 404 handler
    // (so "nobody has it" is still an answer).
    app.use((req, res, next) => {
        mintRoutes(req, res, next).catch(next);
    });
    console.log('[mint] proxy to ' + activeMint + ' (list ' + LIST_PATH
        + ', GET only, ttl ' + TTL_MS + 'ms, concurrency=' + MAX_CONCURRENT
        + ', candidates=' + MINT_CANDIDATES.join(' ') + ')');
}

module.exports = { registerMint, forwardPost };