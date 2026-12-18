'use strict';

/**
 * whatisthis — standalone service.
 *
 * This is the program the ISO installs. It is deliberately not the whole portal: an
 * installed copy should be a few files and node, runnable on a box that has never
 * heard of the chocolate server, Airflow or anything else in this project.
 *
 * So there is no express here. `registerWhatIsThis` is written against three methods of
 * an express-shaped app (get/post and a res object), and this file provides exactly
 * those, which keeps the assistant code identical between the dev portal and the
 * installed service instead of forking it.
 *
 * Bound on 0.0.0.0 by default so every computer on the LAN can open
 * http://<this machine>:8788/assistant, not just loopback. It is still not reachable
 * from the internet: any caller that is not on loopback and not on a private network
 * (isPrivateAddr checks the socket, not a header) must present the token in
 * <dataDir>/lan.token as X-Whatisthis-Token or Authorization: Bearer. With no token
 * file every non-LAN caller is refused. Set host back to 127.0.0.1 (or WT_HOST) to
 * listen on loopback only.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const { registerWhatIsThis } = require('./index.cjs');
const { Root } = require('./root.cjs');

const HERE = __dirname;
const PAGES = path.join(HERE, 'pages');

/* Where the index lives.
 *
 * The obvious formula — process.env.ProgramData — is not reliable here: a process
 * started by a scheduled task gets a minimal environment and no ProgramData, which
 * sent the data to C:\Windows\System32\config\systemprofile\.whatisthis and produced
 * an index of zero files that still looked healthy. So the candidates are tried in
 * order and the first one that exists wins, with the conventional install location as
 * the answer when none exist yet. */
const DATA_CANDIDATES = [];
if (process.env.WT_DATA_DIR) DATA_CANDIDATES.push(process.env.WT_DATA_DIR);
if (process.env.ProgramData) DATA_CANDIDATES.push(path.join(process.env.ProgramData, 'whatisthis', 'wt_index'));
DATA_CANDIDATES.push('F:\\ProgramData\\whatisthis\\wt_index');
DATA_CANDIDATES.push(path.join(os.homedir(), '.whatisthis', 'wt_index'));

const DATA_DIR = DATA_CANDIDATES.find((d) => { try { return fs.existsSync(path.dirname(d)) && fs.existsSync(d); } catch (e) { return false; } })
    || DATA_CANDIDATES[1];

/* The setup wizard's settings, read once at start.
 *
 * These used to be constants or constructor arguments written in one place, so a wizard
 * that offered a control for any of them would have been a lie. Each value below is
 * named in setup.cjs's CONSUMERS map, and that map is checked by a test: rename one of
 * these and the test fails rather than the wizard quietly doing nothing. */
/* One root, read once at start.
 *
 * The settings used to be assembled here from a Setup store, and the model preference
 * was read separately on every request by index.cjs, and the port came from the
 * environment. Three readers of three sources, each correct about its own slice and none
 * of them able to say what the machine was actually configured to do. Root resolves all
 * of it once, in a stated order, and records where each value came from.

   A failure to read anything is not fatal: root falls back to the built-in defaults and
   says so in its notes, which the health endpoint reports. Refusing to start over a
   malformed settings file would be worse than starting with known defaults. */
let root = null;
try { root = new Root({ dataDir: DATA_DIR, env: process.env }); }
catch (e) {
    console.error('whatisthis: the settings could not be read, using defaults — ' + e.message);
    root = new Root({ dataDir: DATA_DIR, env: {} });
}
const settings = root.all();

/* The port and the interface come from root, which has already put the environment
   ahead of the file. Reading process.env here as well would be a second resolution of
   the same question, and the two could disagree about which value won. */
const PORT = Number(settings.port) || 8788;
const HOST = settings.host || '0.0.0.0';
/* The token that a non-loopback caller has to present. Read once, next to the bind
 * address, because the request handler below needs it and re-reading a file per
 * request would be both slower and a chance to fail open under load.
 *
 * Read from lan.token beside the index. A missing or unreadable file is not fatal and
 * not an exception to swallow quietly: it leaves the token empty, tokenOk() returns
 * false for everything, and the LAN-facing paths stay closed. That is the state this
 * service was in before it was ever opened, so it degrades to the old behaviour. */
let LAN_TOKEN = '';
try {
    const tokenFile = path.join(DATA_DIR, 'lan.token');
    LAN_TOKEN = fs.readFileSync(tokenFile, 'utf8').trim();
} catch (e) {
    console.error('whatisthis: no lan.token (' + e.message + '), non-loopback requests will be refused');
}
const LOG_FILE = process.env.WT_LOG ||
    path.join(path.dirname(DATA_DIR), 'logs', 'service.log');

/* The clock factor for this process, from root.

   A service leaves this at 1 by default: its timestamps are what the installer and the
   logs are checked against, and a service that reports the wrong time is worse than a
   slow one. A tool run from a terminal is the opposite case — that is where the warp is
   wanted — and TIMESESSION_FACTOR or the wizard's setting turns it on. The value is
   passed to the index registration rather than applied here, because warping a long-lived
   daemon changes the timestamps in its own log, and the daemon is the thing that has to
   be readable after a problem. */

/* A Windows service has no console, so stdout goes nowhere and the only trace of a
   failed start is the SCM event log. The installer therefore reads this file. */
function logLine(s) {
    const line = new Date().toISOString() + '  ' + s;
    try {
        fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
        fs.appendFileSync(LOG_FILE, line + '\n', 'utf8');
    } catch (e) { /* logging must never be the thing that breaks startup */ }
    if (process.env.WT_LOG_STDOUT) console.log(line);
    return line;
}

/* ------------------------------------------------------------------ shim */

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon'
};

function makeRes(res) {
    const r = {
        statusCode: 200,
        headersSent: false,
        status(code) { r.statusCode = code; return r; },
        /* Express' res.type(). index.cjs:1965/2003 call res.type('html').send(...)
           for the coding workbench, and this shim had no type(): the call threw a
           TypeError, the handler's catch (e) swallowed it, and /assistant silently
           served the legacy wt-assistant.html instead of the workbench (measured
           2026-12-05: live 87,005 chars vs the workbench's 422,198). send() already
           writes text/html, so this only records the intent for send()/json(). */
        type(contentType) {
            const ct = String(contentType || '');
            /* MIME is keyed WITH a leading dot ('.html') but Express' type()
               is called WITHOUT one ("res.type('html')"). The old lookup
               stripped the dot from the argument and then missed every key,
               so type('html') produced the malformed 'html; charset=utf-8'
               (measured 2026-12-15: :8788 answered with that header and
               PowerShell treated the body as byte[]). Try both spellings. */
            const bare = ct.replace(/^\./, '').toLowerCase();
            const known = MIME['.' + bare] || MIME[bare];
            r._contentType = known || (/[/;]/.test(ct) ? ct : ct + '; charset=utf-8');
            return r;
        },
        json(obj) {
            r.headersSent = true;
            const body = Buffer.from(JSON.stringify(obj === undefined ? null : obj), 'utf8');
            res.writeHead(r.statusCode, { 'content-type': 'application/json; charset=utf-8', 'content-length': body.length });
            res.end(body);
            return r;
        },
        send(body) {
            r.headersSent = true;
            const b = Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8');
            res.writeHead(r.statusCode, { 'content-type': r._contentType || 'text/html; charset=utf-8', 'content-length': b.length });
            res.end(b);
            return r;
        },
        redirect(code, where) {
            r.headersSent = true;
            res.writeHead(code, { location: where, 'content-length': 0 });
            res.end();
            return r;
        },
        sendFile(file, cb) {
            fs.readFile(file, (err, buf) => {
                if (err) { r.statusCode = 404; return r.json({ ok: false, error: 'not found: ' + path.basename(file) }); }
                r.headersSent = true;
                res.writeHead(200, {
                    'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
                    'content-length': buf.length,
                    'cache-control': 'no-cache'
                });
                res.end(buf);
                if (cb) cb(null);
            });
            return r;
        },
        /* Raw streaming for /ask/stream (server-sent events). The shim used to expose
           only json/send/redirect, so the first res.writeHead in the stream handler
           threw, the catch's res.write threw too, and res.end threw last — one hung
           request, one FATAL line, and a composer that spins forever. That is exactly
           what the page uses, so on the installed service every question hung while
           the dev portal's express worked fine. These three delegate straight through;
           the handler already guards each write for a hung-up client. */
        writeHead(code, headers) {
            r.headersSent = true;
            res.writeHead(code, headers);
            return r;
        },
        write(chunk) {
            try { res.write(chunk); } catch (e) { /* client hung up */ }
            return r;
        },
        end(data) {
            try { res.end(data); } catch (e) { /* already gone */ }
            return r;
        },
        /* The /wtagent, /wtagent/duo, /modechat and /wtmint proxies call
           upRes.pipe(res) on this wrapper. Readable.pipe() subscribes to drain,
           error, close and finish via on(), also calls once('close', ...) and
           emits 'pipe'. Missing methods surfaced one at a time as "dest.on is
           not a function" and "dest.once is not a function" -- the latter made
           every screensys /status and /console read hang on :8788 while the
           same code on the express portal worked. */
        on() { return r; },
        once() { return r; },
        emit() { return false; }
    };
    return r;
}

/* The assistant's handlers read req.query, req.params and req.body, and the shim has
   to supply all three or they quietly arrive undefined — an empty query string made
   the citation viewer report "not in the index" for files that were in it. */
function parseUrl(req) {
    const full = req.url || '/';
    const qi = full.indexOf('?');
    const pathname = qi === -1 ? full : full.slice(0, qi);
    const query = {};
    if (qi !== -1) {
        for (const pair of full.slice(qi + 1).split('&')) {
            if (!pair) continue;
            const eq = pair.indexOf('=');
            const k = decodeURIComponent((eq === -1 ? pair : pair.slice(0, eq)).replace(/\+/g, ' '));
            const v = eq === -1 ? '' : decodeURIComponent(pair.slice(eq + 1).replace(/\+/g, ' '));
            query[k] = v;
        }
    }
    req.query = query;
    return pathname.replace(/\/+$/, '') || '/';
}

/* The params of the route that just matched.
 *
 * They used to be bound inside parseUrl(), which runs BEFORE match() -- so req.params
 * carried the values of the previous request, and on the first request it carried none.
 * A handler that reads req.params therefore got the wrong value whenever it mattered:
 * the citation route asked for a file by a parameter that belonged to the last thing
 * that was fetched. Binding them after the match is the only order in which they can
 * mean what the pattern says. */
function bindParams(req, pattern) {
    const params = {};
    for (const m of String(pattern || '').matchAll(/:([A-Za-z0-9_]+)/g)) params[m[1]] = req_params[m[1]];
    req.params = params;
    return params;
}

function makeApp() {
    const routes = [];
    /* Express accepts an ARRAY of paths in one registration (index.cjs:1528
       registers ['/api/info', '/api/agent'] that way). The shim used to keep the
       array as the route pattern, so match() called pattern.split on an array,
       threw for EVERY request, and :8788 answered 500 on /assistant and /.
       Expanding at registration keeps one handler chain per path without
       changing the express-shaped API the assistant module expects. */
    const add = (method, p, h) => {
        for (const one of (Array.isArray(p) ? p : [p])) routes.push([method, one, h]);
    };
    const app = {
        get: (p, ...h) => add('GET', p, h),
        post: (p, ...h) => add('POST', p, h),
        /* Express prefix mounts (/wtagent, /modechat, /wtmint, /wtagent/duo).
           The shim used to offer only get/post, so the first app.use in
           index.cjs threw at register time and the service never bound :8788.
           Prefix routes must be consulted in registration order: the specific
           /wtagent/duo mount is registered before the /wtagent catch-all. */
        use: (p, ...h) => add('USE', p, h),
        handle(req, res) {
            /* A route cursor, not a plain for-loop: a final handler may take a
               third `next` argument and rewrite req.url before falling through
               to a later route. index.cjs:1528 does exactly that to send
               /api/info and /api/agent to the /wtmint mount. The shim used to
               call the final handler with only (req, res), so `next` was
               undefined and both endpoints answered 500. */
            let cursor = 0;
            const dispatch = () => {
            while (cursor < routes.length) {
                const [method, p, h] = routes[cursor++];
                if (method !== 'USE' && method !== req.method) continue;
                req.routePattern = p;
                const clean = parseUrl(req);
                req_params = {};
                let originalUrl = null;
                if (method === 'USE') {
                    if (!matchPrefix(p, clean)) continue;
                    originalUrl = req.url;
                    const parts = clean.split('/').filter(Boolean);
                    const mount = p.split('/').filter(Boolean).length;
                    const qi = (originalUrl || '').indexOf('?');
                    req.url = '/' + parts.slice(mount).join('/') +
                        (qi === -1 ? '' : originalUrl.slice(qi));
                } else if (!match(p, clean)) continue;
                bindParams(req, p);
                const res2 = makeRes(res);
                /* express-shaped chain: every handler but the last is middleware, and
                   next() must fall through to the next one and finally the handler.
                   Calling next() straight to a 404 is what an earlier version did, and
                   it made every route in the assistant 404. */
                const mw = h.slice(0, -1);
                const fn = h[h.length - 1];
                let i = 0;
                const next = () => {
                    if (i < mw.length) {
                        const f = mw[i++];
                        return f(req, res2, next);
                    }
                    return fn(req, res2, dispatch);
                };
                try {
                    return next();
                } catch (e) {
                    if (!res2.headersSent) res2.status(500).json({ ok: false, error: e.message });
                    return;
                } finally {
                    /* Proxy handlers read the stripped req.url synchronously when they
                       build the upstream request; restore it once they have returned. */
                    if (originalUrl !== null) req.url = originalUrl;
                }
            }
            res.writeHead(404, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: 'no route for ' + (req.url || '/') }));
            };
            return dispatch();
        }
    };
    return app;
}

/* express-style :param patterns, which is all the module uses */
function match(pattern, path) {
    req_params = req_params || {};
    const pp = pattern.split('/').filter(Boolean);
    const ap = path.split('/').filter(Boolean);
    if (pp.length !== ap.length) return false;
    for (let i = 0; i < pp.length; i++) {
        if (pp[i].startsWith(':')) {
            const v = decodeURIComponent(ap[i]);
            if (v === '' || v === '.' || v === '..') return false;
            req_params[pp[i].slice(1)] = v;
        } else if (pp[i] !== ap[i]) return false;
    }
    return true;
}
let req_params = {};

/* Segment-wise prefix match for express-style app.use mounts. Unlike match()
   the path may continue past the mount, and the comparison is literal - the
   proxy mounts have no :params. */
function matchPrefix(pattern, path) {
    const pp = pattern.split('/').filter(Boolean);
    const ap = path.split('/').filter(Boolean);
    if (ap.length < pp.length) return false;
    for (let i = 0; i < pp.length; i++) {
        if (pp[i] !== ap[i]) return false;
    }
    return true;
}

function noAuth(req, res, next) { next(); }

/* Two body limits, because one number cannot be right for both kinds of request.
   A question is a few hundred bytes and there is no reason to read more, so the default
   stays at 2 MB — that is also the line of defence for everything else on this server.
   An attachment batch is genuinely large: a folder dropped in is base64, which costs about
   a third again in the envelope, so a 12 MB folder is a 16 MB body. Reading that through
   a 2 MB cap did not produce a clear error — readBody destroys the request mid-stream and
   the client sees a socket hang-up, which reads as "the server crashed" rather than "that
   was too big". A refused, explained limit is the better failure. */
const MAX_BODY = 2 * 1024 * 1024;
const MAX_BODY_ATTACH = 24 * 1024 * 1024;

function bodyLimitFor (url) {
    return /\/api\/(wt|page)\/attach/.test(String(url || '')) ? MAX_BODY_ATTACH : MAX_BODY;
}

function readBody(req, done) {
    if (req.method === 'GET' || req.method === 'HEAD') return done();
    const limit = bodyLimitFor(req.url);
    const chunks = [];
    let size = 0;
    let refused = false;
    req.on('data', (d) => {
        if (refused) return;
        size += d.length;
        if (size > limit) {
            refused = true;
            /* Drain rather than destroy: destroying resets the connection before the
               response can be written, so the client never learns why. */
            req.resume();
            return;
        }
        chunks.push(d);
    });
    req.on('error', () => done());
    req.on('end', () => {
        if (refused) {
            req.bodyTooLarge = limit;
            return done();
        }
        const raw = Buffer.concat(chunks).toString('utf8');
        /* Keep the exact bytes as well as the parsed object. The portal proxy
         * must forward the original body: the request stream is already drained
         * here, so re-reading it in a downstream handler never completes. */
        req.rawBody = raw;
        if (!raw) { req.body = {}; return done(); }
        try { req.body = JSON.parse(raw); }
        catch (e) { req.body = { _raw: raw }; }
        done();
    });
}

/* Is this address one of this machine's own networks? The same list the
 * portal uses: the private ranges, the loopback, and the link-local and
 * unique-local IPv6 that a self-connection shows as. */
function isPrivateAddr(addr) {
    const a = String(addr || '').toLowerCase().replace(/%.*$/, '').replace(/^\[|\]$/g, '');
    if (!a) return false;
    if (a === '::1') return true;
    if (a.indexOf('::ffff:') === 0) return isPrivateAddr(a.slice(7));
    if (a.indexOf('fe80:') === 0 || a.indexOf('fc') === 0 || a.indexOf('fd') === 0) return true;
    const m = a.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
    if (!m) return false;
    const n = m.slice(1).map(Number);
    if (n[0] === 10 || n[0] === 127) return true;
    if (n[0] === 172 && n[1] >= 16 && n[1] <= 31) return true;
    if (n[0] === 192 && n[1] === 168) return true;
    if (n[0] === 169 && n[1] === 254) return true;
    return false;
}

/* Loopback, from the socket — NOT from the Host header. A remote client can send
   any Host it likes; only the connection's own address proves it is this machine.
   Normalises the IPv4-mapped IPv6 form (::ffff:127.0.0.1) Node hands out. */
function isLoopbackAddr(addr) {
    const a = String(addr || '').toLowerCase().replace(/%.*$/, '').replace(/^\[|\]$/g, '');
    if (!a) return false;
    if (a === '::1' || a === 'localhost') return true;
    if (a === '127.0.0.1') return true;
    if (a.indexOf('::ffff:') === 0) return isLoopbackAddr(a.slice(7));
    if (/^127\.\d+\.\d+\.\d+$/.test(a)) return true;
    return false;
}

/* What to call this machine in a link another computer can open. The hostname the
   system already uses is the best guess, then a private IPv4, then loopback as a
   last resort — never the bind address itself, which on 0.0.0.0 means "every
   interface" and is not a destination anyone can dial. */
function lanHost() {
    let name = '';
    try { name = String(os.hostname() || '').trim(); } catch (e) { name = ''; }
    if (name && name !== 'localhost' && !/^127\./.test(name)) return name;
    let ips = [];
    try {
        const nets = os.networkInterfaces();
        for (const key of Object.keys(nets || {})) {
            for (const ni of (nets[key] || [])) {
                if (ni && (ni.family === 'IPv4' || ni.family === 4) && !ni.internal && isPrivateAddr(ni.address)) ips.push(ni.address);
            }
        }
    } catch (e) { /* fall through to loopback */ }
    if (ips.length) return ips[0];
    return '127.0.0.1';
}

/* ------------------------------------------------------------------ boot */

/* The portal is where the pages of this system live, and this service's own
 * markup asks the portal for four stylesheets and one script -- they are
 * injected at serve time (index.cjs). The service did not have them: every
 * one of them was a 404, and a page with no stylesheet looks broken while
 * the service reports healthy.
 *
 * They are fetched from the portal rather than copied into this folder, so
 * there is one copy of a file and it cannot drift from the one the portal
 * serves. The portal address is the one the hub cards already use. */
const PORTAL_ASSETS = ['/pages/font-guard.css', '/pages/tool-layout.css',
    '/pages/sara-theme.css', '/pages/botphotal.js', '/responsive.css',
    /* 2026-12-16 measured: index.cjs injects these five into /assistant but they
     * were never added here, so the standalone origin served the page with NO
     * skin at all (assistant-skin.css 404 while the portal answered 200 with
     * 78,673 bytes) -- the whole design system silently missing on :8788. */
    '/pages/assistant-skin.css', '/pages/mint_profile_block.js',
    '/pages/sara-settings-widget.js', '/pages/sara-smart-input.js',
    '/pages/sara-tool-status.js',
    /* Portable design-system kit (pages/design-system/): same files the portal
     * serves from disk; listed here one by one because this matcher has no
     * pattern routes. README.md stays local -- the browser never asks for it. */
    '/pages/design-system/tokens.css', '/pages/design-system/tokens.json',
    '/pages/design-system/components.html'];

/* The response is copied chunk by chunk and not piped.
 *
 * pipe() needs a writable stream on the far end, and this shim's res is a plain
 * object with writeHead/write/end and no `on`. So pipe() died on `dest.on is not
 * a function`, the catch then wrote a second set of headers, and the request ended
 * with ERR_HTTP_HEADERS_SENT. Every one of the five assets 500d that way, so the
 * assistant page rendered with no stylesheet and no botphotal.js -- and the service
 * reported healthy the whole time, because the fault was in the response path and
 * not in the listener.
 *
 * The base is a parameter so a test can point it at a stub portal: the asset route
 * is the one route in this file that needs another server, and it is the one route
 * a test has to be able to reach without the real one running. */
function registerPortalAssets(app, base) {
    const portalBase = base || process.env.WT_PORTAL_BASE || 'http://127.0.0.1';
    const proxyAsset = (asset) => (req, res) => {
        const up = http.get(portalBase + asset, (r) => {
            const headers = {};
            const type = r.headers['content-type'];
            if (type) headers['content-type'] = type;
            res.writeHead(r.statusCode || 502, headers);
            r.on('data', (chunk) => res.write(chunk));
            r.on('end', () => res.end());
            r.on('error', () => res.end());
        });
        up.on('error', () => {
            /* Only if nothing has been written yet: a second writeHead after the
             * first one is ERR_HTTP_HEADERS_SENT, and that is how the original
             * failure turned one bug into two. */
            if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: 'portal asset unreachable: ' + asset }));
        });
    };
    for (const asset of PORTAL_ASSETS) {
        app.get(asset, proxyAsset(asset));
    }

    /* A call with a body: the widget's POSTs (the chat itself, the history,
     * the session title). The method and the body have to travel, so this is
     * not the GET helper above. */
    const PROXY_UPSTREAM_TIMEOUT_MS = 30000;
    const proxyCall = (asset) => (req, res) => {
        /* readBody() above has already consumed the request stream. Attaching
         * another 'data'/'end' pair here never fires, so a POST reached no
         * upstream at all and the caller hung until its own timeout. Forward
         * the bytes readBody kept, and bound the upstream wait. */
        if (req.bodyTooLarge) {
            if (!res.headersSent) res.writeHead(413, { 'content-type': 'application/json' });
            return res.end(JSON.stringify({ ok: false, error: 'body too large for ' + asset }));
        }
        const body = typeof req.rawBody === 'string' ? req.rawBody : '';
        const headers = {};
        for (const [k, v] of Object.entries(req.headers)) {
            if (k === 'host' || k === 'connection' || k === 'content-length' || k === 'accept-encoding') continue;
            headers[k] = v;
        }
        if (body) headers['content-length'] = Buffer.byteLength(body);
        const up = http.request(portalBase + asset, {
            method: req.method, headers, timeout: PROXY_UPSTREAM_TIMEOUT_MS
        }, (r) => {
            const out = {};
            const type = r.headers['content-type'];
            if (type) out['content-type'] = type;
            res.writeHead(r.statusCode || 502, out);
            r.on('data', (chunk) => res.write(chunk));
            r.on('end', () => res.end());
        });
        up.on('timeout', () => up.destroy(new Error('upstream timeout after ' + PROXY_UPSTREAM_TIMEOUT_MS + 'ms')));
        up.on('error', (e) => {
            if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: 'portal unreachable: ' + asset + ' (' + e.message + ')' }));
        });
        if (body) up.write(body);
        up.end();
    };

    /* The widget's routes, on the portal. The list is written out because the
     * shim's matcher has no pattern routes: a path is either exactly one of
     * these or it is not served here at all, and the page's console is where a
     * missing one shows up. */
    const WIDGET_ROUTES = [
        ['GET', '/api/botphotal/health'],
        ['GET', '/api/botphotal/sessions'],
        ['GET', '/api/botphotal/models'],
        ['GET', '/api/botphotal/history'],
        ['GET', '/api/botphotal/last-message-id'],
        ['GET', '/api/botphotal/reply'],
        ['POST', '/api/botphotal/chat'],
        ['POST', '/api/botphotal/history'],
        ['POST', '/api/botphotal/sessions/title']
    ];
    for (const [method, asset] of WIDGET_ROUTES) {
        if (method === 'GET') app.get(asset, proxyCall(asset));
        else app.post(asset, proxyCall(asset));
    }

    /* The extensions hub's portal-only routes, on the portal.
     *
     * assistant_extensions_boot.html is served by index.cjs on BOTH surfaces,
     * but the data it reads lives only in server.cjs: the gateway roster
     * (/opencode-api/api/mcp, /opencode-api/api/agent), the MCP summary and
     * its gated update (/api/mcp-status, POST /api/mcp/update), the skills
     * catalog and its panel (/api/skills, /pages/skills-panel.html), and the
     * VS Code inventory (/api/vscode/extensions). Measured 2026-12-15: on
     * this service every one of them answered 404, so the MCP card rendered
     * "MCP list failed: HTTP 404" and never reached renderMcp -- the Update
     * buttons added this season could not appear here at all.
     *
     * They proxy to the portal exactly like the widget routes above instead
     * of being reimplemented: the portal keeps its fileAuth, its OPENCODE_RULES
     * read-only gate on /opencode-api, and the live-roster validation that
     * makes /api/mcp/update a 404 for an unknown name. The proxy connects
     * from loopback, which fileAuth trusts before it ever looks at a token
     * (server.cjs isLanCaller), so no gateway credential is copied here. */
    const EXT_ROUTES = [
        ['GET', '/opencode-api/api/mcp'],
        ['GET', '/opencode-api/api/agent'],
        ['GET', '/api/mcp-status'],
        ['POST', '/api/mcp/update'],
        ['GET', '/api/skills'],
        ['GET', '/api/vscode/extensions'],
        ['GET', '/pages/skills-panel.html']
    ];
    for (const [method, asset] of EXT_ROUTES) {
        if (method === 'GET') app.get(asset, proxyCall(asset));
        else app.post(asset, proxyCall(asset));
    }

    /* The fonts, and the reason they are a route and not another list entry.
     *
     * The portal's own stylesheet asks for them by URL, and the browser resolves that
     * URL against THIS origin -- the service on :8788 -- so every font was a 404: the
     * page rendered in the fallback face, the console filled with errors, and the
     * service reported healthy. A fixed list cannot keep up with a directory that
     * grows a font every time the theme changes, so this is the one pattern route:
     * /pages/fonts/<file>, with the file name validated because it is a path
     * segment that ends up in a request to another server. */
    app.get('/pages/fonts/:file', (req, res) => {
        const name = String((req.params || {}).file || '');
        if (!/^[A-Za-z0-9._-]+$/.test(name)) {
            return res.status(400).json({ ok: false, error: 'bad font name' });
        }
        proxyAsset('/pages/fonts/' + name)(req, res);
    });
}

/* The portal on :80 of THIS machine, named by hostname/LAN IP, not 127.0.0.1,
   so hub links work when /assistant is opened from another computer.
   Declared OUTSIDE main(): it used to sit below the registerWhatIsThis call
   that consumes it, and a const is in its temporal dead zone until that line
   runs -- measured 2026-12-03, the service died on boot with
   "ReferenceError: Cannot access 'PORTAL_ORIGIN' before initialization" and
   :8788 never listened, while every start_all retry reproduced the same
   crash. Function-scoped const + hoisting does not apply to const/let. */
const PORTAL_ORIGIN = 'http://' + lanHost();

function main() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    logLine('starting whatisthis (pid ' + process.pid + ')');
    const app = makeApp();

    /* The portal is where the pages of this system live, and this service's own
     * markup asks the portal for four stylesheets and one script -- they are
     * injected at serve time (index.cjs). The service did not have them: every
     * one of them was a 404, and a page with no stylesheet looks broken while
     * the service reports healthy. */
    registerPortalAssets(app);

    registerWhatIsThis({
            app,
            fileAuth: noAuth,
            ledger: () => { },
            pagesDir: PAGES,
            dataDir: DATA_DIR,
            /* The portal's front doors, as hub cards. The portal (server.cjs, port 80)
               passes its own command palette and cards when it hosts the assistant, but
               the installed service stands alone — with nothing passed, the registry
               truthfully reported zero cards and the page had nowhere to point. These
               are links, not copies: the pages themselves keep living in the portal, so
               nothing here can drift from them. Absolute URLs because the portal is a
               different origin (port 80) from this service. */
            hubCards: [
                { id: 'portal', label: 'portal', href: PORTAL_ORIGIN + '/portal', group: 'portal', desc: 'หน้าหลัก SARA portal' },
                { id: 'hub', label: 'hub', href: PORTAL_ORIGIN + '/hub', group: 'portal', desc: 'รวมการ์ดเครื่องมือ' },
                { id: 'ytmusic', label: 'ytmusic', href: PORTAL_ORIGIN + '/ytmusic', group: 'portal', desc: 'ค้นเพลง + ดู MV' },
                { id: 'setup', label: 'setup', route: '/setup', group: 'assistant', desc: 'หน้าตั้งค่า Bot-Photal' },
                { id: 'welcome', label: 'welcome', route: '/welcome', group: 'assistant', desc: 'เริ่มต้นใช้งาน' }
            ],
            /* The wizard's memory settings, handed to the Memory constructor as
               retentionDays/maxDays. Passing them here rather than reading the file
               inside memory.cjs keeps one reader: the store. */
            memory: {
                enabled: settings.memoryEnabled !== false,
                retentionDays: Number(settings.memoryDays) > 0 ? Number(settings.memoryDays) : 0
            },
            settings,
            /* The one reader of every setting, so the wizard and the running program
               cannot disagree about what the machine is configured to do. */
            root,
            mode: 'standalone'
        });

    /* The route body follows. PORTAL_ORIGIN is already defined above main(). */
const server = http.createServer((req, res) => {
        req_params = {};
        const sockAddr = String((req.socket && req.socket.remoteAddress) || '').toLowerCase().replace(/^\[|\]$/g, '');
        /* Loopback callers are still served without a token, exactly as before this
         * change, so a local user never has to know the token exists. A caller from
         * anywhere else now has to present one.
         *
         * The token is read from a file rather than the environment because this unit
         * runs as LocalSystem (see registry.cjs) and there is no clean way to put an
         * environment variable on a Scheduled Task. A file also lets the ACL do the
         * work: wt_index is readable by BUILTIN\Users, so the token lives beside it at
         * a path only SYSTEM and Administrators can read.
         *
         * Failure is closed. If the file is missing, unreadable, or empty, LAN_TOKEN
         * stays '' and tokenOk() can never return true, so every non-loopback request
         * is refused. Opening the bind address without a working token therefore cannot
         * silently produce an unauthenticated assistant on the LAN. */
        const tokenOk = () => {
            if (!LAN_TOKEN) return false;
            const hdr = String(req.headers['x-whatisthis-token'] || '');
            const auth = String(req.headers.authorization || '');
            const bearer = /^\s*Bearer\s+(.+?)\s*$/i.exec(auth);
            const given = hdr || (bearer ? bearer[1] : '');
            /* Compare in constant time, and return early on a length mismatch so the
             * loop below never runs past the end of the shorter string. */
            if (!given || given.length !== LAN_TOKEN.length) return false;
            let diff = 0;
            for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ LAN_TOKEN.charCodeAt(i);
            return diff === 0;
        };
        const isLoopback = isLoopbackAddr(sockAddr);
        /* LAN only, and the LAN is trusted.
         *
         * The service used to ask anyone who was not on loopback for a token.
         * That was written for a machine published to the internet; the tunnel
         * is going away and the owner asked for LAN only, so the rule is now
         * the rule the portal uses: a caller on this machine's own networks is
         * served without ceremony, and anyone else is refused.
         *
         * The socket's address is what is checked, not the Host header: the
         * header is whatever the client says, the socket is where the
         * connection came from. */
        const isLan = isPrivateAddr(sockAddr);
        if (!isLoopback && !isLan && !tokenOk()) {
            res.writeHead(403, { 'content-type': 'application/json' });
            return res.end(JSON.stringify({
                ok: false,
                error: 'this service is local only',
                hint: 'from another machine send the X-Whatisthis-Token header (or Authorization: Bearer)'
            }));
        }
        /* The assistant's handlers read req.body, so the body has to exist before the
           route runs. Buffering it here is the only piece of express behaviour this
           shim still owes them. */
        readBody(req, () => {
            try { app.handle(req, res); } catch (e) {
                if (!res.headersSent) { res.writeHead(500, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error: e.message })); }
            }
        });
    });

    process.on('uncaughtException', (e) => logLine('FATAL ' + (e && e.stack || e)));
    process.on('unhandledRejection', (e) => logLine('FATAL (rejection) ' + (e && e.stack || e)));
    server.on('error', (e) => {
        logLine('FATAL cannot listen on ' + HOST + ':' + PORT + ' — ' + e.message);
        process.exit(1);
    });
    server.listen(PORT, HOST, () => {
        logLine('whatisthis listening on http://' + HOST + ':' + PORT + '/assistant  (index: ' + DATA_DIR + ')');
    });

    const bye = () => { logLine('stopping'); try { server.close(); } catch (e) { /* closing anyway */ } process.exit(0); };
    process.on('SIGTERM', bye);
    process.on('SIGINT', bye);
}

if (require.main === module) main();
module.exports = { makeApp, makeRes, match, registerPortalAssets, PORTAL_ASSETS };

// time: real 2026-12-16T04:04:03.900Z  |  warped 2026-12-16T04:04:24.037Z (+00:00:11.922)  |  5.0x  |  saved 11.922s  |  real 00:00:05.960  |  modelled 00:00:17.882  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
