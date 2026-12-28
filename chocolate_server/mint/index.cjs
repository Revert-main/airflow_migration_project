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
    /* 2026-12-24: measured live — no mint candidate answers HTTP right now
       (196.128 = Mint's current VMnet position per system_Memory 12; the
       192.168.108.x NAT leases are dead again). List stays short so a full
       sweep fails in ~24s instead of 50s; the winner is remembered when the
       guest comes back. */
    'http://192.168.196.128:80',
    /* 192.168.108.236 candidate dropped 2026-12-28: owner retired the 108
       subnet and it answers nothing (measured: ping/80 closed). */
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

/* Mint's front door reaches the browser through this proxy, so it never passes
   the portal's HTML injector. Thai text still needs the same font guard as the
   rest of this origin. Inject only that pair here (server-side, no token in the
   page) and leave the VM's own theme/i18n wiring alone. */
function withThaiTextOnly(html) {
    if (!/thai-text\.css/.test(html)) {
        const css = '<link rel="stylesheet" href="/thai-text.css">';
        html = /<\/head>/i.test(html)
            ? html.replace(/<\/head>(?![\s\S]*<\/head>)/i, css + '\n</head>')
            : css + '\n' + html;
    }
    if (!/thai-text\.js/.test(html)) {
        const js = '<script src="/thai-text.js"></script>';
        html = /<\/body>/i.test(html)
            ? html.replace(/<\/body>(?![\s\S]*<\/body>)/i, js + '\n</body>')
            : html + '\n' + js;
    }
    return html;
}

/* The front door's model card is a snapshot and its MCP buttons are a demo
   toggle. Mint's own w.html cannot be edited from this box (WSL/SSH are not
   reachable), so the portal adds the missing behaviour at the response boundary.
   The patch reads the same live endpoints the assistant uses and never changes
   a status by hand: a button refresh reads /api/mcp-status again. */
const LOCALHTML_AUTO_PATHS = new Set(['/localhtml', '/lh', '/w', '/bigbuckbunny']);
function withLocalhtmlAuto(html, path) {
    if (!LOCALHTML_AUTO_PATHS.has(path) || /data-localhtml-auto="1"/.test(html)) return html;
    const patch = `<script data-localhtml-auto="1">
(function () {
  'use strict';
  function one(s, r) { return (r || document).querySelector(s); }
  function all(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function key(card) { var k = one('.k', card); return k ? k.textContent.trim().toLowerCase() : ''; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function autoModel() {
    var card = all('#cards .c').filter(function (c) { return key(c) === 'model'; })[0];
    if (!card || card.getAttribute('data-auto-model')) return;
    fetch('/wtagent/models/route', { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j || !j.ok || !j.model || card.getAttribute('data-auto-model')) return;
        card.setAttribute('data-auto-model', '1');
        var v = one('.v', card), n = one('.n', card);
        if (v) { v.textContent = 'AUTO · ' + String(j.model).replace(/^opencode\\//, ''); v.className = 'v ok'; }
        if (n) n.textContent = (j.via ? j.via + ' · ' : '') + 'auto-selected';
        card.title = 'Auto-resolved by /wtagent/models/route';
        card.style.cursor = 'pointer';
        card.onclick = function () { window.open('/assistant/chat', '_blank'); };
      }).catch(function () {});
  }

  var gear = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" stroke="currentColor" stroke-width="2"/></svg>';
  function render(j) {
    var host = one('#mcp-icons');
    if (!host || !j || !Array.isArray(j.connected)) return;
    if (!one('#mcp-summary')) {
      var s = document.createElement('div');
      s.id = 'mcp-summary'; s.className = 'n';
      host.parentNode.insertBefore(s, host);
    }
    var groups = [
      ['connected', 'ONLINE', 'ok', 'status-online'],
      ['pending', 'PENDING', 'warn', 'status-pending'],
      ['failed', 'OFFLINE', 'no', 'status-offline'],
      ['disabled', 'DISABLED', 'dim', 'status-disabled']
    ];
    var rows = [];
    groups.forEach(function (g) {
      (j[g[0]] || []).forEach(function (name) {
        rows.push('<div class="c"><div class="k">' + esc(name) + '</div>' +
          '<div class="v" style="text-align:center;color:#5eead4">' + gear + '</div>' +
          '<div class="n"><button type="button" class="status-btn ' + g[3] +
          '" onclick="toggleMCPStatus()" title="Refresh live MCP status">' + g[1] + '</button></div></div>');
      });
    });
    host.innerHTML = rows.join('');
    var sum = one('#mcp-summary');
    if (sum) sum.textContent = j.connected.length + ' ONLINE · ' + (j.failed || []).length +
      ' OFFLINE · ' + (j.pending || []).length + ' PENDING · ' + (j.disabled || []).length +
      ' DISABLED · live from /api/mcp-status';
  }
  function refresh() {
    return fetch('/api/mcp-status', { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { render(j); return j; }).catch(function () {});
  }
  window.toggleMCPStatus = function () { return refresh(); };

  var runs = 0;
  function tick() { autoModel(); refresh(); if (++runs < 3) setTimeout(tick, 1200); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tick);
  else tick();
})();
</script>`;
    return /<\/body>/i.test(html)
        ? html.replace(/<\/body>(?![\s\S]*<\/body>)/i, patch + '\n</body>')
        : html + '\n' + patch;
}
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
    /* A remembered page was captured before this fix; apply the same guard on
       the way out so a stale copy cannot bring back the broken Thai text. */
    res.end(/text\/html/i.test(e.type)
        ? withLocalhtmlAuto(withThaiTextOnly(e.body.toString('utf8')), mintPathOnly(req))
        : e.body);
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
    /* The guest's live address first (owner order 2026-12-24): the lease file
       names the IP that is actually answering right now, ahead of the static
       candidates that went stale when DHCP moved the guest to 196.130. */
    const dyn = (() => {
        try { const ip = require('../mint_ip.cjs').leaseIp(); return ip ? ['http://' + ip + ':80'] : []; }
        catch (_) { return []; }
    })();
    const order = [activeMint].concat(dyn, MINT_CANDIDATES.filter((m) => m !== activeMint && dyn.indexOf(m) < 0));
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
            console.log('[mint] route list: ' + r.get.size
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

                if (req.method === 'HEAD') {
                    res.writeHead(status, back);
                    up.resume();
                    return res.end();
                }
                const ct = String(back['content-type'] || '');
                const declared = Number(back['content-length'] || 0);
                if (/text\/html/i.test(ct) && (!declared || declared <= 1048576)) {
                    /* Buffer only small HTML pages so the front door gets the
                       same Thai font guard as every other page on this origin. */
                    const chunks = [];
                    up.on('data', (c) => chunks.push(c));
                    up.on('end', () => {
                        const headers = Object.assign({}, back);
                        delete headers['content-length'];
                        res.writeHead(status, headers);
                        res.end(withLocalhtmlAuto(
                            withThaiTextOnly(Buffer.concat(chunks).toString('utf8')),
                            mintPathOnly(req)));
                        resolve();
                    });
                    up.on('error', resolve);
                    return;
                }
                res.writeHead(status, back);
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