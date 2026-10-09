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
 * No token, by design: it binds 127.0.0.1 only. A machine-local assistant that asked
 * for a password before answering a question about your own files would be a worse
 * product, and this service is not reachable from the network.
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
DATA_CANDIDATES.push('C:\\ProgramData\\whatisthis\\wt_index');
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
const HOST = settings.host || '127.0.0.1';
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
            res.writeHead(r.statusCode, { 'content-type': 'text/html; charset=utf-8', 'content-length': b.length });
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
        }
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
    const params = {};
    for (const m of String(req.routePattern || '').matchAll(/:([A-Za-z0-9_]+)/g)) params[m[1]] = req_params[m[1]];
    req.params = params;
    return pathname.replace(/\/+$/, '') || '/';
}

function makeApp() {
    const routes = [];
    const app = {
        get: (p, ...h) => routes.push(['GET', p, h]),
        post: (p, ...h) => routes.push(['POST', p, h]),
        handle(req, res) {
            for (const [method, p, h] of routes) {
                if (method !== req.method) continue;
                req.routePattern = p;
                const clean = parseUrl(req);
                req_params = {};
                if (!match(p, clean)) continue;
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
                    return fn(req, res2);
                };
                try {
                    return next();
                } catch (e) {
                    if (!res2.headersSent) res2.status(500).json({ ok: false, error: e.message });
                }
            }
            res.writeHead(404, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: 'no route for ' + (req.url || '/') }));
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
        if (!raw) { req.body = {}; return done(); }
        try { req.body = JSON.parse(raw); }
        catch (e) { req.body = { _raw: raw }; }
        done();
    });
}

/* ------------------------------------------------------------------ boot */

function main() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    logLine('starting whatisthis (pid ' + process.pid + ')');
    const app = makeApp();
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
                { id: 'portal', label: 'portal', href: 'http://127.0.0.1/portal', group: 'portal', desc: 'หน้าหลัก SARA portal' },
                { id: 'hub', label: 'hub', href: 'http://127.0.0.1/hub', group: 'portal', desc: 'รวมการ์ดเครื่องมือ' },
                { id: 'ytmusic', label: 'ytmusic', href: 'http://127.0.0.1/ytmusic', group: 'portal', desc: 'ค้นเพลง + ดู MV' },
                { id: 'setup', label: 'setup', route: '/setup', group: 'assistant', desc: 'หน้าตั้งค่า Bot-Joy' },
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

    const server = http.createServer((req, res) => {
        req_params = {};
        const host = String(req.headers.host || '').split(':')[0];
        if (host && host !== '127.0.0.1' && host !== 'localhost') {
            res.writeHead(403, { 'content-type': 'application/json' });
            return res.end(JSON.stringify({ ok: false, error: 'this service is local only' }));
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
module.exports = { makeApp, makeRes, match };

// time: real 2026-10-07T10:36:26.057Z  |  warped 2026-10-07T10:36:26.328Z (+00:00:00.183)  |  5.0x  |  saved 0.183s  |  real 00:00:00.092  |  modelled 00:00:00.275  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
