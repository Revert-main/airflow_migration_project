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

const MINT = (process.env.MINT_ENDPOINT || 'http://192.168.108.128:80')
    .replace(/\/+$/, '');
const LIST_PATH = '/forge/routes';
const TTL_MS = 60000;            // mint's route list changes when a page does
const LIST_TIMEOUT_MS = 10000;
const BACKOFF_MS = 15000;        // do not ask a mint that just failed again
const PROXY_TIMEOUT_MS = 90000;  // mint's slowest JSON route measured ~32s

// Request headers that must not cross the machine boundary. Credentials in
// particular: mint has its own gate and does not need this box's session
// cookie, and sending it would spread a portal login to a host that has not
// asked for one.
const DROP_REQ = new Set([
    'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization',
    'te', 'trailers', 'transfer-encoding', 'upgrade', 'host',
    'content-length', 'cookie', 'authorization', 'accept-encoding',
]);

// Response headers that must not come back. content-length is kept: the body
// is passed through untouched, so the count still holds.
const DROP_RES = new Set([
    'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization',
    'te', 'trailers', 'transfer-encoding', 'upgrade',
]);

let cache = { at: 0, get: null, prefixes: [], error: 'not fetched yet' };
let loading = null;
let nextRetry = 0;

function fetchList() {
    return new Promise((resolve) => {
        const finish = (err) => {
            if (err) cache.error = String(err.message || err);
            resolve(cache);
        };
        let settled = false;
        const once = (err) => {
            if (settled) return;
            settled = true;
            finish(err);
        };
        let req;
        try {
            req = http.get(MINT + LIST_PATH, { timeout: LIST_TIMEOUT_MS },
                (res) => {
                    let buf = '';
                    res.setEncoding('utf8');
                    res.on('data', (d) => { buf += d; });
                    res.on('end', () => {
                        if (res.statusCode !== 200) {
                            return once(new Error('HTTP ' + res.statusCode));
                        }
                        let body;
                        try {
                            body = JSON.parse(buf);
                        } catch (e) {
                            return once(new Error('not JSON'));
                        }
                        if (!Array.isArray(body.get)) {
                            return once(new Error('no "get" list'));
                        }
                        cache = {
                            at: Date.now(),
                            get: new Set(body.get),
                            prefixes: Array.isArray(body.prefixes)
                                ? body.prefixes : [],
                            error: null,
                        };
                        console.log('[mint] route list: ' + body.get.length
                            + ' routes + ' + cache.prefixes.length
                            + ' prefixes from ' + MINT);
                        once(null);
                    });
                    res.on('error', once);
                });
        } catch (e) {
            return once(e);
        }
        req.on('timeout', () => req.destroy(new Error('timeout after '
            + LIST_TIMEOUT_MS + 'ms')));
        req.on('error', once);
    });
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

function proxy(req, res) {
    const target = MINT + req.originalUrl;
    const outHeaders = {};
    for (const [name, value] of Object.entries(req.headers)) {
        if (DROP_REQ.has(name.toLowerCase())) continue;
        outHeaders[name] = value;
    }
    outHeaders.host = new URL(MINT).host;
    outHeaders['x-from-portal'] = '1';
    outHeaders['accept-encoding'] = 'identity';
    outHeaders.connection = 'close';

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
            res.writeHead(up.statusCode || 502, back);
            if (req.method === 'HEAD') {
                up.resume();
                return res.end();
            }
            up.pipe(res);
        });
    } catch (e) {
        if (!res.headersSent) {
            res.status(502).json({ ok: false, error: 'mint unreachable',
                                   detail: String(e.message || e), mint: MINT });
        }
        return;
    }
    upstream.setTimeout(PROXY_TIMEOUT_MS, () => {
        upstream.destroy(new Error('mint timed out after '
            + PROXY_TIMEOUT_MS + 'ms'));
    });
    upstream.on('error', (e) => {
        console.log('[mint] proxy failed ' + req.method + ' '
            + req.originalUrl + ': ' + e.message);
        if (res.headersSent) return res.end();
        res.status(502).json({ ok: false, error: 'mint unreachable',
                               detail: String(e.message || e), mint: MINT });
    });
    req.pipe(upstream);
}

async function mintRoutes(req, res, next) {
    // Reads only, never a request that already came from mint, and only paths
    // mint itself publishes. Everything else is this box's business or 404.
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (req.headers['x-from-portal']) return next();
    if (!(await ready())) return next();
    const p = req.path;
    const listed = cache.get.has(p)
        || cache.prefixes.some((pre) => p.startsWith(pre));
    if (!listed) return next();
    proxy(req, res);
}

function registerMint(app) {
    // Registered where server.cjs puts it: after every route this portal owns
    // (so a path both machines have resolves to the portal here and to mint
    // there, and neither side's own links break) and before the 404 handler
    // (so "nobody has it" is still an answer).
    app.use((req, res, next) => {
        mintRoutes(req, res, next).catch(next);
    });
    console.log('[mint] proxy to ' + MINT + ' (list ' + LIST_PATH
        + ', GET only, ttl ' + TTL_MS + 'ms)');
}

module.exports = { registerMint };
