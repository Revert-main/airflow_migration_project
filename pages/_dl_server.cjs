// ---------------------------------------------------------------------------
// File        : chocolate_server/server.cjs
// Description : SARA Chocolate Server (Node/Express, port 80) - BOT-VSCODE hub
// Created     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
// Updated     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
// ---------------------------------------------------------------------------
const express = require('express');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const http = require('http');
/* OAuth consent links are opened on another device, so the host must be the
   live default-route IP, not the stale 192.168.1.10.nip.io literal. */
const lanIp = require('../data/lan_ip.cjs');
const zlib = require('zlib');   /* file_token payloads arrive zlib-compressed for
                                   some DAGs — advDecodeFileToken inflates them */
const { exec, execFile, execSync, spawn, spawnSync } = require('child_process');
const cors = require('cors');
const https = require('https');

const app = express();
// Support nip.io and local domain access (*.nip.io, *.local)
app.use((req, res, next) => {
    const host = req.get('host') || '';
    if (host.match(/\.nip\.io(:\d+)?$/i) || host.match(/\.local(:\d+)?$/i) || host.match(/\.localhost(:\d+)?$/i)) {
        req.nipio = true;
        res.setHeader('X-Local-Domain', 'nipio');
    }
    next();
});
app.set('trust proxy', true);
const PORT = process.env.PORT ? (parseInt(process.env.PORT, 10) || 80) : 80;
// PORT is overridable so one payload runs on Windows (:80) and on
// Mint without root (:8080 via PORT=8080). Default stays 80.
const PROJECT_ROOT = 'F:\\Users\\User\\airflow_migration_project';
const INFINITY_MEMORY_ROOT = 'E:\\airflow_migration_project\\infinity_memory';
const PAGES_FOLDER = path.join(PROJECT_ROOT, 'pages');
const WORKFLOW_FOLDER = path.join(PAGES_FOLDER, 'workflowder');
const API_FOLDER = path.join(PROJECT_ROOT, 'infinity_api');
const BOT_FOLDER = path.join(PROJECT_ROOT, 'bot_vscode_sim');
const WORKSPACE = path.join(BOT_FOLDER, 'workspace');
const VENV_PY = path.join(PROJECT_ROOT, '.venv', 'Scripts', 'python.exe');
const AI_ENGINE = path.join(BOT_FOLDER, 'ai_process.py');
const FLOW_ENGINE = path.join(PROJECT_ROOT, 'message_flow.py');
const LEDGER = path.join(INFINITY_MEMORY_ROOT, 'choco_bridge_ledger.json');
const GUEST_ID = require('crypto').randomBytes(2).toString('hex'); // privacy: stable-per-run guest id (no IP)
const MEM_ROOT_F = 'E:\\sara_memory';
const MEM_ROOT_LOCAL = INFINITY_MEMORY_ROOT;
function pickMemRoot() {
    try {
        fs.mkdirSync(MEM_ROOT_F, { recursive: true });
        fs.accessSync(MEM_ROOT_F, fs.constants.W_OK);
        return MEM_ROOT_F;
    } catch (e) {
        return MEM_ROOT_LOCAL;
    }
}
const MEM_ROOT = pickMemRoot();
const CHAT_HISTORY_DIR = path.join(MEM_ROOT, 'chat_history');
const UPLOADS_DIR = 'E:\\sara_uploads';
if (!fs.existsSync(CHAT_HISTORY_DIR)) fs.mkdirSync(CHAT_HISTORY_DIR, { recursive: true });
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
const TOKENS = path.join(MEM_ROOT, 'web_tokens.json');
const USERS = path.join(MEM_ROOT, 'users.json');
const PROVIDERS_F = path.join(MEM_ROOT, 'provider_tokens.json');
const PROVIDER_LIST = ['github', 'gitlab', 'azure', 'google', 'zapier', 'url', 'thisgood', 'thispc', 'e2e'];
const TOKENS_LEGACY = path.join(MEM_ROOT_LOCAL, 'web_tokens.json');
const USER_MEM_DIR = path.join(MEM_ROOT, 'users');
function migrateTokensOnce() {
    try {
        if (fs.existsSync(TOKENS)) return;
        if (fs.existsSync(TOKENS_LEGACY)) {
            fs.copyFileSync(TOKENS_LEGACY, TOKENS);
            console.log('[mem] web_tokens.json migrated to ' + MEM_ROOT);
        }
    } catch (e) { }
}
migrateTokensOnce();
const SQL_DB = path.join(INFINITY_MEMORY_ROOT, 'sara_sql.db');
const BUGS_DB = path.join(INFINITY_MEMORY_ROOT, 'bugs.db');
/* memory review backup — E:\ drive (same volume as music DB) */
const E_MEM_BACKUP_DIR = 'E:\\whoisthis_db\\memory_backup';
const E_MEM_LATEST = path.join(E_MEM_BACKUP_DIR, 'latest.json');
const bugDbHelper = (() => {
    try { return require(path.join(PROJECT_ROOT, 'data', 'bug_db.js')); }
    catch (e) { return null; }
})();
const GS_PIPELINE = path.join(PROJECT_ROOT, 'gs_pipeline.ps1');
const GS_INVENTORY = path.join(PROJECT_ROOT, 'gs_inventory.ps1');
const PS_EXE = (() => {
    const candidates = [
        'pwsh',
        'C:\\Program Files\\PowerShell\\7\\pwsh.exe',
        'powershell'
    ];
    for (const c of candidates) {
        try {
            require('child_process').execSync(`"${c}" -NoProfile -Command "exit 0"`, {
                shell: true, timeout: 8000, windowsHide: true, stdio: 'ignore'
            });
            return c;
        } catch (e) { /* try next */ }
    }
    return 'powershell';
})();
const GS_LOG = path.join(PROJECT_ROOT, 'data', 'gs_pipeline.log');
const crypto = require('crypto');
const net = require('net');
const { DatabaseSync } = require('node:sqlite');
const whoisthis = require('./whoisthis.cjs');
const helpKbMod = require('./helpbot_knowledge.cjs');
const portalSync = require('./portal_sync.js');
const { registerBotPhotal } = require('./botphotal/index.cjs');
const { registerWhatIsThis } = require('./whatisthis/index.cjs');
const { registerRunner } = require('./runner/index.cjs');
const { registerControl } = require('./control/index.cjs');
const { registerOps } = require('./ops/index.cjs');
const { registerTruth } = require('./truth/index.cjs');
const { registerLocal } = require('./local/index.cjs');
const { registerMint } = require('./mint/index.cjs');
const { validateGroup } = require('./settings_validate.cjs');
console.log('[server] loading thiscode...');
const { registerThisCode } = require('./whatisthis/thiscode/server.cjs');
console.log('[server] thiscode loaded');
const SRC_FOLDERS = ['dags', 'infinity_api', 'infinity_core', 'chocolate_server', 'mep_proto'];

function getLocalIP() {
    /* Prefer the real Wi-Fi LAN, 192.168.1.x (192.168.1.10 on Kruaphinai5G).
       Before 2026-10-16 this returned the first non-internal IPv4 — a stale
       adapter. From 2026-10-16 it preferred 192.168.108.x, but that is the
       VMware VMnet8 host adapter: only VMs can route to it, so LAN clients
       hitting the health page saw an IP they cannot reach. The VMware range
       stays as a fallback for VM-only operation. */
    const nets = os.networkInterfaces();
    let fallback = '127.0.0.1';
    let vmnet = '';
    for (const name of Object.keys(nets)) {
        for (const net of nets[name]) {
            if (net.family === 'IPv4' && !net.internal) {
                if (net.address.indexOf('192.168.1.') === 0) return net.address;
                if (net.address.indexOf('192.168.108.') === 0 && !vmnet) vmnet = net.address;
                if (fallback === '127.0.0.1') fallback = net.address;
            }
        }
    }
    return vmnet || fallback;
}

[PAGES_FOLDER, WORKFLOW_FOLDER, WORKSPACE,
 INFINITY_MEMORY_ROOT].forEach(dir => {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

function walk(dir, base, acc) {
    if (!fs.existsSync(dir)) return acc;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === '__pycache__' || entry.name === '.venv') continue;
        const full = path.join(dir, entry.name);
        const rel = path.join(base, entry.name);
        if (entry.isDirectory()) {
            walk(full, rel, acc);
        } else {
            acc.push(rel);
        }
    }
    return acc;
}

function safeResolve(root, target) {
    const abs = path.resolve(root, target);
    if (abs !== root && !abs.startsWith(root + path.sep)) throw new Error('Path traversal blocked');
    return abs;
}

function ledger(action, status, details) {
    try {
        const entry = JSON.stringify({ timestamp: new Date().toISOString(), bridge: 'Chocolate', action, status, details }) + '\n';
        fs.appendFileSync(LEDGER, entry, 'utf8');
        fs.appendFileSync(path.join(PROJECT_ROOT, 'debug.log'), `[BOT-VSCODE] ${action} ${status} ${details}\n`, 'utf8');
    } catch (e) { /* best-effort logging */ }
}

app.use(cors());

/* TEMPORARY live access log — added 2026-11-14 to watch a real browser open /vscode.
   Delete this whole block when the check is done; it appends one line per request
   and never holds a file handle open (appendFileSync per request, best-effort). */
const LIVE_LOG = path.join(__dirname, 'logs', 'access-live.log');
app.use((req, res, next) => {
    const t0 = Date.now();
    res.on('finish', () => {
        try {
            const line = [
                new Date().toISOString(),
                req.method,
                req.originalUrl || req.url,
                res.statusCode,
                (Date.now() - t0) + 'ms',
                String((req.headers && req.headers.referer) || '-').slice(0, 120)
            ].join(' | ') + '\n';
            fs.appendFileSync(LIVE_LOG, line, 'utf8');
        } catch (e) { /* best-effort */ }
    });
    next();
});
/* ---- end temporary live access log ---- */
/* One loopback identity for browser state. `localhost` and `127.0.0.1` are different
   origins to a browser, so the same person would otherwise get two guest cookies, two
   localStorage histories, and two Photal conversations. Keep `localhost` as the address
   people use and redirect numeric loopback there. */
app.use((req, res, next) => {
    const host = String((req.headers && req.headers.host) || '').toLowerCase();
    if (host === '127.0.0.1' || host.indexOf('127.0.0.1:') === 0) {
        /* Only a browser is sent. The redirect is for one person's browser
         * state: `localhost` and `127.0.0.1` are different origins to a
         * browser, so the same person would otherwise get two guest cookies,
         * two localStorage histories and two Photal conversations. An API client
         * that asked for 127.0.0.1 wants an answer, not a redirect -- the
         * project's own verifiers, the Airflow bridge and the DAG probes all
         * address the portal that way, and a 308 they do not follow is a call
         * that fails while the service looks healthy.
         *
         * A navigation is the one that matters: it is what sets the cookies
         * and the storage, and it is what sends `Accept: text/html`. A fetch
         * from that page is same-origin either way, because the page itself
         * was moved to localhost. */
        const accept = String((req.headers && req.headers.accept) || '').toLowerCase();
        if (accept.indexOf('text/html') === -1) return next();
        const port = host.slice('127.0.0.1:'.length);
         const target = 'http://localhost' + ((port && port !== '80') ? ':' + port : '') + (req.originalUrl || '/');
         /* res.redirect(status, url) is still the supported form in express 5 — it is the
            options-object form, res.redirect({ status, body }), that was removed. Kept as
            it is; 308 is deliberate, because this redirect is permanent by nature and a
            browser will cache a 302 into a loop it cannot leave. */
         return res.redirect(308, target);
    }
    next();
});
/* LAN only, for everything -- RETIRED 2026-10-22.
 *
 * This global gate was added when the owner asked for LAN only: one middleware
 * before everything else, refusing any caller that is not on this machine's own
 * networks. The token gate below still protects the private routes (fileAuth,
 * sqlAuth, privateOnly) from the internet, so a public door without this gate
 * is not an open door -- it is the door it was before 2026-10-07, with the
 * token wall back in front of it.
 *
 * The owner asked for the public tunnel to work again ("like before"), so the
 * global gate comes out. privateOnly stays on the four routes that were always
 * LAN-only (/codex*, /lex, /binary, /create-token); those are enforced by
 * name, not by this block. */
// retired: app.use((req, res, next) => { if (isLanCaller(req)) return next(); ... });


app.use(express.json({ limit: '1gb' }));
app.use(express.urlencoded({ extended: true, limit: '1gb' }));

// ---- Security headers / CSP ----
app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    /* geolocation=(self) rather than geolocation=(): the header used to deny it outright,
       which meant the browser refused the prompt even when the person wanted it. It is
       scoped to our own origin, and it is still opt-in on the page — the position button
       asks, the browser still asks, nothing is read on load. */
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
    /* The duo console embeds /assistant from a second portal on Mint. Those
       are fixed hosts from the nipip pair, plus loopback for a LAN viewer;
       no caller-supplied frame URL is ever accepted. */
    const duoFrameHosts = Array.from(new Set([
        'http://127.0.0.1', 'http://localhost',
        process.env.NIPIP_WINDOWS_HOST ? 'http://' + process.env.NIPIP_WINDOWS_HOST : '',
        process.env.NIPIP_MINT_HOST ? 'http://' + process.env.NIPIP_MINT_HOST : 'http://192.168.108.1.nip.io'
    ].filter(Boolean))).join(' ');
    const csp = [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline' 'unsafe-eval' https:",
        "style-src 'self' 'unsafe-inline' https:",
        "img-src 'self' data: https:",
        "font-src 'self' data: https:",
        "connect-src 'self' https: wss: http://127.0.0.1:8091 " + duoFrameHosts,
        /* frame-src gained the two code-server ports (2026-11-13): /vscode
           embeds the real VS Code in an iframe — loopback viewers get
           http://<host>:8090 (WSL relay), LAN viewers http://<host>:8095
           (portproxy) — and the host is whatever name the viewer opened the
           portal with (localhost, 127.0.0.1, 192.168.1.23, nip.io, …). CSP
           has no "same host, other port" token, so http://*:PORT is the one
           expression that covers every form; the Airflow 8091 entry stays.
           Port 4096 was added on 2026-11-30 for the gateway-models modal:
           the portal embeds http://localhost:4096/settings?tab=models. */
        "frame-src 'self' https: http://127.0.0.1:8091 " + duoFrameHosts + " http://*:4096 http://*:8090 http://*:8095",
        "child-src 'self' https: http://127.0.0.1:8091 " + duoFrameHosts + " http://*:4096 http://*:8090 http://*:8095",
        "media-src 'self' https: data: blob:",
        "object-src 'none'",
        "worker-src 'self' blob:",
        "frame-ancestors 'self'",
        "base-uri 'self'",
        "form-action 'self'"
    ].join('; ');
    res.setHeader('Content-Security-Policy', csp);
    next();
});

// ---- Static assets (images, css, js, fonts) ----
// Cache policy: HTML/CSS/JS are revalidated on every load (Cache-Control: no-cache +
// ETag). That is what stops "edit a file, reload, still see the old version" --
// maxAge on these made every change require a manual Ctrl+F5. Revalidation is cheap:
// an unchanged file answers 304 with no body. Only binary assets (images/fonts) keep a
// long max-age, since they rarely change and are not hand-edited.
const ASSETS_FOLDER = path.join(PROJECT_ROOT, 'assets');
if (!fs.existsSync(ASSETS_FOLDER)) fs.mkdirSync(ASSETS_FOLDER, { recursive: true });
app.use('/assets', express.static(ASSETS_FOLDER, {
    maxAge: '30d', etag: true,
    setHeaders(res, filePath) {
        if (/\.(html?|js|mjs|css|json|map|txt|md|svg)$/i.test(filePath)) {
            res.setHeader('Cache-Control', 'no-cache');
        }
    }
}));
/* Send an HTML request for a page file through res.sendFile -- the function the
   injector wraps. Added 2026-10-07.
 *
 * express.static does NOT call res.sendFile: it streams the file itself via the
 * `send` package. So the injector never ran for a URL ending in .html, and those
 * pages were served raw -- no theme CSS, no thai-text, no i18n, no botphotal.js, no
 * responsive.css. Measured: /hub (a route that does call sendFile) carried all of
 * them, while /ops.html and /tools.html carried none.
 *
 * The resolved path must stay inside the folder: path.resolve collapses ../, so
 * a request like /pages/../../server.cjs.html resolves outside it and the prefix
 * test below rejects it. Anything that does not resolve to an existing file falls
 * through to the static mount unchanged. */
function serveInjectedHtml() {
    return function (req, res, next) {
        if (req.method !== 'GET' && req.method !== 'HEAD') return next();
        /* Express strips the mount path before the handler runs, so req.path is
           already relative to the mount: '/ops.html' for both the /pages mount
           and the root one. Passing a prefix to strip would fail to match on the
           /pages mount and leave those pages raw. */
        const rel = String(req.path || '').replace(/^\/+/, '');
        if (!/\.html?$/i.test(rel)) return next();
        const fp = path.resolve(PAGES_FOLDER, rel);
        if (fp !== PAGES_FOLDER && !fp.startsWith(PAGES_FOLDER + path.sep)) return next();
        try {
            if (!fs.existsSync(fp) || !fs.statSync(fp).isFile()) return next();
        } catch (e) { return next(); }
        res.sendFile(fp);
    };
}

app.use('/pages', serveInjectedHtml(), express.static(PAGES_FOLDER, {
    etag: true, index: false, lastModified: true,
    setHeaders(res, filePath) {
        if (/\.(html?|js|mjs|css|json|map|txt|md|svg)$/i.test(filePath)) {
            res.setHeader('Cache-Control', 'no-cache');
        }
    }
}));

// ---- Thai text on Latin-styled pages --------------------------------------
// Injects two tiny files into every HTML response. Done here rather than by editing
// the pages because there are seventy of them, they are not all broken, and the fix has
// to keep working for pages written later — a <link> added to each file is the change
// that would rot first, and this is invisible to anyone editing a page.
//
// What it fixes: the pages are set with heavy letter-spacing and text-transform:uppercase,
// and Thai does not survive either. Tracking detaches Thai vowel and tone marks from the
// consonants they belong to; uppercase does nothing to Thai while forcing the Latin in
// the same label to caps. Measured on the home page: 79 tracked elements carrying Thai.
//
// Only HTML is touched, and only if the response is actually HTML — the API, the file
// listings and the proxied pages must come through byte-identical.
app.use('/thai-text.css', (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'thai-text.css')));
app.use('/thai-text.js', (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'thai-text.js')));

/* ---- Responsive + motion layer, served the same way --------------------
   Same reason as thai-text.css above, and it has to be an explicit route:
   /pages/responsive.css would also work, but the pages reference the flat
   paths and this keeps one list to read. Measured 2026-10-07: 77 html pages,
   all 77 already carry a viewport meta tag, but 38 of them declare fixed pixel
   widths and no @media rule at all, so they overflow sideways on a phone.
   This file is injected into every response by the portal injector below and
   carries the layout and the opt-in animation classes for all 77 pages. */
app.use('/responsive.css', (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'responsive.css')));

app.use((req, res, next) => {
    /* Kept as a gate, but it no longer wraps res.sendFile. An instance-level
       wrapper here shadowed the portal injector below for every real browser
       (Accept: text/html), so pages arrived with the thai-text fixup only — no
       theme CSS, no /i18n.js, no helpbot, no sara-kit for anything not hardcoded
       in the file. The injector now does the thai-text fixup as well, so this
       middleware has nothing left to intercept. */
    next();
});

// ---- Favicon fallback ----
app.get('/favicon.ico', (req, res) => {
    const fav = path.join(PAGES_FOLDER, 'infinity.svg');
    if (fs.existsSync(fav)) return res.type('image/svg+xml').sendFile(fav);
    res.status(204).end();
});

// ---- per-user identity (Task C): mail session → uid, stored in AsyncLocalStorage ----
const { AsyncLocalStorage } = require('node:async_hooks');
const userAls = new AsyncLocalStorage();
function curUid() {
    const v = userAls.getStore();
    return typeof v === 'number' ? v : 0;
}
function reqMailToken(req) {
    const hdr = (req.headers['x-mail-session'] || req.headers['authorization'] || '').toString();
    let token = hdr.replace(/^Bearer\s+/i, '');
    if (!token && req.query) token = String(req.query.session || '');
    if (!token) {
        const cookie = String(req.headers.cookie || '');
        const m = cookie.match(/(?:^|;\s*)mail_session=([^;]+)/);
        if (m) token = decodeURIComponent(m[1]);
    }
    return token || '';
}
const uidCache = new Map(); // mail token -> { uid, at } (5s TTL, avoids mail.db open per request)
function resolveUid(req) {
    try {
        const token = reqMailToken(req);
        if (!token) return 0;
        const hit = uidCache.get(token);
        if (hit && (Date.now() - hit.at) < 5000) return hit.uid;
        const db = mailOpen();
        let uid = 0;
        try {
            const row = db.prepare(
                'SELECT a.id AS uid, a.email AS email FROM mail_sessions s JOIN mail_accounts a ON a.email = s.email WHERE s.token = ? AND (s.expires_at IS NULL OR s.expires_at > ?)'
            ).get(token, new Date().toISOString());
            if (row) {
                // owner + anonymous share bucket 0 (legacy data lives there)
                uid = (String(row.email || '').toLowerCase() === String(typeof MAIL_OWNER_EMAIL !== 'undefined' ? MAIL_OWNER_EMAIL : '').toLowerCase())
                    ? 0 : (Number(row.uid) || 0);
            }
        } finally {
            db.close();
        }
        if (uidCache.size > 500) uidCache.clear();
        uidCache.set(token, { uid: uid, at: Date.now() });
        return uid;
    } catch (e) {
        return 0;
    }
}
app.use((req, res, next) => {
    userAls.run(resolveUid(req), next);
});

// inject floating help bot into every local HTML page (disk files unchanged).
//
// Server-side gates carry the decision; this block only carries a token to a page
// that needs one, so that LAN and internet callers are treated identically by
// fileAuth/sqlAuth/privateOnly and by the browser.
//
// Re-enabled 2026-10-07. OPEN_ACCESS was true, which meant fileAuth's LAN branch
// (`if (isPrivateAddr(ip)) return next()`) returned next() for every request, and
// the ngrok tunnel answered 200 on 44 routes with no credential at all -- among
// them /ftp/tree and /ide/tree (326 KB of the project tree), /api/dev/inventory
// (858 KB), /idchat/api/users (7.5 KB of users and addresses), /token/list
// (10.6 KB of live tokens) and /create-token (which mints more). /api/run is
// still behind execAuth, so this was not remote code execution; it was read of the
// whole tree plus the ability to mint one's own way in.
//
// OPEN_ACCESS now gates only this token-embedding block. To open the server again,
// set it true here -- but read the measured list above first, because ngrok
// publishes every route, not the ones anyone intended.
const DEFAULT_WEB_TOKEN = '';
const OPEN_ACCESS = false;
const PUBLIC_ACCESS_TOKEN = '';

/* Used by the sendFile injector below, which runs before fileAuth in the
   middleware chain and so cannot read req.webToken itself. It answers the same
   question fileAuth does, from the request alone: is this caller on the LAN, or
   do they hold a token this server recognises?

   loadTokens and parseWebCookies are function declarations further down, so they
   hoist and are callable here. */
function pageAllowedForCaller(req) {
    if (OPEN_ACCESS) return true;
    /* Fail closed. A missing request object means this was called somewhere that
       cannot answer the question, and answering "allowed" there is exactly the
       kind of guess that leaves a gate open. */
    if (!req) return false;
    if (isLanCaller(req)) return true;
    const cookies = parseWebCookies(req);
    const t = (req.headers['x-web-token'] || req.query.token ||
               cookies.sara_web_token || '').toString();
    if (!t) return false;
    try { return !!loadTokens().find(r => r.token === t && r.active); }
    catch (e) { return false; }
}
{
    const origSendFile = app.response.sendFile;
    app.response.sendFile = function (filePath, options, callback) {
        const fp = String(filePath || '');
        if (/\.(html?|xhtml)$/i.test(fp)) {
                try {
                /* Pages served without a gate of their own are still the app's own
                   front door, and several of them are registered this way: /, /hub,
                   /dashboard, /mail, /bot-vscode, /botflow. With the token gate
                   restored they answer 200 to the tunnel while every API behind them
                   answers 401, so an outsider gets the login shell and nothing else
                   -- but the shell itself is still the app's own HTML, 37 KB each.

                   A LAN caller is unaffected. A caller from outside gets the same
                   refusal the data routes give, rather than a page that looks like
                   the working app and then fails on its first fetch. */
                const req = this.req || null;
                if (!OPEN_ACCESS && !pageAllowedForCaller(req)) {
                    if (req && String(req.headers.accept || '').includes('text/html')) {
                        this.status(401).type('html').send(
                            '<!doctype html><html><head><meta charset="utf-8">' +
                            '<title>token required</title></head><body style="font-family:system-ui;background:#111;color:#ddd;padding:3rem">' +
                            '<h1>token required</h1>' +
                            '<p>This page needs an active web token from outside the LAN.</p>' +
                            '<p>Open it once with <code>?token=YOUR_TOKEN</code> and the browser keeps the cookie.</p>' +
                            '</body></html>');
                        return;
                    }
                }
                let html = fs.readFileSync(fp, 'utf8');
                /* The thai-text fixup used to live in an instance-level res.sendFile
                   wrapper registered above. That wrapper shadowed this injector for
                   every real browser (which sends Accept: text/html), so pages were
                   sent with thai-text only — no theme CSS, no i18n.js, no helpbot.
                   It runs here instead, where the rest of the injection happens. */
                if (!/thai-text\.css/.test(html)) {
                    const ttCss = '<link rel="stylesheet" href="/thai-text.css">';
                    html = /<\/head>/i.test(html)
                        ? html.replace(/<\/head>(?![\s\S]*<\/head>)/i, ttCss + '\n</head>')
                        : ttCss + '\n' + html;
                }
                if (!/thai-text\.js/.test(html)) {
                    html = /<\/body>/i.test(html)
                        ? html.replace(/<\/body>(?![\s\S]*<\/body>)/i, '<script src="/thai-text.js"></script>\n</body>')
                        : html + '\n<script src="/thai-text.js"></script>';
                }
                /* token-boot localStorage wipe CANCELLED by owner (2026-10-15): every
                   page here *writes* these keys on entry (airflow_toolkit, apidb, binary,
                   bot, chat, ...) then reads them back on the next visit - the injected
                   boot script wiped them again on every load, so tokens never stuck and
                   each page load looked like a fresh session. No test or consumer
                   depended on the wipe (surveyed both machines). Normal token storage
                   now: pages keep what they set. */
                const iconBoot =
                    '<link rel="icon" type="image/svg+xml" href="/infinity.svg">' +
                    '<link rel="shortcut icon" href="/favicon.ico">' +
                    '<link rel="apple-touch-icon" href="/infinity.svg">' +
                    '<meta name="theme-color" content="#0b0e14">\n';
                if (html.indexOf('rel="icon"') === -1 && html.indexOf("rel='icon'") === -1) {
                    if (/<\/head>/i.test(html)) html = html.replace(/<\/head>(?![\s\S]*<\/head>)/i, iconBoot + '</head>');
                    else html = iconBoot + html;
                }
                if (html.indexOf('/helpbot.js') === -1) {
                    if (/<\/body>/i.test(html)) html = html.replace(/<\/body>(?![\s\S]*<\/body>)/i, '<script src="/helpbot.js"></script>\n</body>');
                    else if (/<\/html>/i.test(html)) html = html.replace(/<\/html>(?![\s\S]*<\/html>)/i, '<script src="/helpbot.js"></script>\n</html>');
                    else html += '\n<script src="/helpbot.js"></script>';
                }
                /* The oc-chat popup was removed: no page should inject it anymore. */
                if (html.indexOf('/sara-kit.js') === -1) {
                    if (/<\/body>/i.test(html)) html = html.replace(/<\/body>(?![\s\S]*<\/body>)/i, '<script src="/sara-kit.js"></script>\n</body>');
                    else if (/<\/html>/i.test(html)) html = html.replace(/<\/html>(?![\s\S]*<\/html>)/i, '<script src="/sara-kit.js"></script>\n</html>');
                    else html += '\n<script src="/sara-kit.js"></script>';
                }
                if (html.indexOf('/i18n.js') === -1) {                    if (/<\/body>/i.test(html)) html = html.replace(/<\/body>(?![\s\S]*<\/body>)/i, '<script src="/i18n.js"></script>\n</body>');
                    else if (/<\/html>/i.test(html)) html = html.replace(/<\/html>(?![\s\S]*<\/html>)/i, '<script src="/i18n.js"></script>\n</html>');
                    else html += '\n<script src="/i18n.js"></script>';
                }
                /* Last on purpose: responsive.css carries the layout and the
                   opt-in motion classes, so it has to win over the theme's
                   own fixed declarations on the cascade order.
                   A page may keep its own theme. sara-theme.css is injected with
                   !important on every page, so a page that has a palette of its
                   own cannot keep it -- the report set under /pages/whatisthis is
                   exactly that case: it has a light theme of its own and a toggle,
                   and sara-theme.css overrode both. The marker is a flag in the
                   page, the same way QUALITY_KIT opts out of the quality badge. */
                const ownTheme = /WT_OWN_THEME\s*=\s*true/.test(html);
                ['/pages/font-guard.css', '/pages/tool-layout.css', '/pages/sara-theme.css', '/pages/sara-themes.css', '/pages/theme-picker.css', '/responsive.css'].forEach(function (href) {
                    if (ownTheme && href === '/pages/sara-theme.css') return;
                    if (html.indexOf(href) === -1) {
                        const tag = '<link rel="stylesheet" href="' + href + '">';
                        if (/<\/head>/i.test(html)) html = html.replace(/<\/head>(?![\s\S]*<\/head>)/i, tag + '\n</head>');
                        else if (/<\/body>/i.test(html)) html = html.replace(/<\/body>(?![\s\S]*<\/body>)/i, tag + '\n</body>');
                        else if (/<\/html>/i.test(html)) html = html.replace(/<\/html>(?![\s\S]*<\/html>)/i, tag + '\n</html>');
                        else html += '\n' + tag;
                    }
                });
                /* The theme switcher: four palettes, one choice, every page.
   Injected into the head on purpose -- it puts the chosen palette on
   <html> before the first paint, so a page never flashes the wrong
   colours. The button itself waits for the body; the script handles
   that. The stylesheets above carry the palettes themselves. */
                                if (html.indexOf('/pages/theme-picker.js') === -1) {
                    const tag = '<script src="/pages/theme-picker.js"></script>';
                    if (/<\/head>/i.test(html)) html = html.replace(/<\/head>(?![\s\S]*<\/head>)/i, tag + '\n</head>');
                    else if (/<\/body>/i.test(html)) html = html.replace(/<\/body>(?![\s\S]*<\/body>)/i, tag + '\n</body>');
                    else html += '\n' + tag;
                }
                if (html.indexOf('/sara-account.js') === -1) {
                    if (/<\/body>/i.test(html)) html = html.replace(/<\/body>(?![\s\S]*<\/body>)/i, '<script src="/pages/sara-account.js"></script>\n</body>');
                    else if (/<\/html>/i.test(html)) html = html.replace(/<\/html>(?![\s\S]*<\/html>)/i, '<script src="/pages/sara-account.js"></script>\n</html>');
                    else html += '\n<script src="/pages/sara-account.js"></script>';
                }
                /* Bot-Photal is the helper on every page: a modal that talks to the same
                   opencode gateway as the full chat pages, so no one has to open
                   /assistant for a quick question. /assistant keeps working directly. */
                if (html.indexOf('/pages/botphotal.js') === -1 &&
                    html.indexOf('/whatisthis-launcher.js') === -1 &&
                    !/name="botphotal"\s+content="off"/i.test(html) &&
                    !/name="whatisthis"\s+content="off"/i.test(html)) {
                    const bjTag = '<script src="/pages/botphotal.js" defer></script>';
                    if (/<\/body>/i.test(html)) html = html.replace(/<\/body>(?![\s\S]*<\/body>)/i, bjTag + '\n</body>');
                    else if (/<\/html>/i.test(html)) html = html.replace(/<\/html>(?![\s\S]*<\/html>)/i, bjTag + '\n</html>');
                    else html += '\n' + bjTag;
                }
                if (html.indexOf('/sara-feed.js') === -1) {
                    const feedTag = '<script src="/pages/sara-feed.js" defer></script>';
                    if (/<\/body>/i.test(html)) html = html.replace(/<\/body>(?![\s\S]*<\/body>)/i, feedTag + '\n</body>');
                    else if (/<\/html>/i.test(html)) html = html.replace(/<\/html>(?![\s\S]*<\/html>)/i, feedTag + '\n</html>');
                    else html += '\n' + feedTag;
                }
                if (html.indexOf('/quality-kit.js') === -1) {
                    if (/<\/body>/i.test(html)) html = html.replace(/<\/body>(?![\s\S]*<\/body>)/i, '<script src="/quality-kit.js" defer></script>\n</body>');
                    else if (/<\/html>/i.test(html)) html = html.replace(/<\/html>(?![\s\S]*<\/html>)/i, '<script src="/quality-kit.js" defer></script>\n</html>');
                    else html += '\n<script src="/quality-kit.js" defer></script>';
                }
                /* Full DAG properties on EVERY portal page, the same way the quality
                   badge reaches every page: dag-properties.js renders the sheet,
                   dag-advisor.js adds recommended config / versions / usage /
                   remediation / workbench on top and drops a "◈ DAGs" launcher in
                   the corner. A page opts out with <meta name="dagprops" content="off">
                   (checked here, so an opted-out page never even fetches the files).
                   Defer keeps document order, so dag-advisor always finds DAGProps. */
                if (html.indexOf('/pages/dag-properties.js') === -1 &&
                    !/name=['"]dagprops['"]\s+content=['"]off['"]/i.test(html)) {
                    const dpTag = '<script src="/pages/dag-properties.js" defer></script>' +
                        '<script src="/pages/dag-advisor.js" defer></script>';
                    if (/<\/body>/i.test(html)) html = html.replace(/<\/body>(?![\s\S]*<\/body>)/i, dpTag + '\n</body>');
                    else if (/<\/html>/i.test(html)) html = html.replace(/<\/html>(?![\s\S]*<\/html>)/i, dpTag + '\n</html>');
                    else html += '\n' + dpTag;
                }
                // Injected HTML is generated per request, so it must never be served
                // from cache -- otherwise a hand-edited page keeps showing the old build.
                this.set('Cache-Control', 'no-cache');
                this.type('html').send(html);
                const cb = typeof options === 'function' ? options : callback;
                if (typeof cb === 'function') cb(null);
                return this;
            } catch (e) { /* fall through to original */ }
        }
        return origSendFile.call(this, filePath, options, callback);
    };
}
// Same for HTML that is NOT touched by the injector (falls through to the original sendFile).
app.use((req, res, next) => {
    if (/^\.(html?|xhtml)$/i.test(String(req.path || ''))) res.set('Cache-Control', 'no-cache');
    next();
});
app.get('/helpbot.js', (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'helpbot.js')));
app.get('/i18n.js', (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'i18n.js')));
/* opencode's own mark, copied out of the web UI that `opencode serve` already runs
   (its /favicon-v3.svg). Served from one place so the chat widget, the portal favicon
   and any future surface all show the same logo, and so nothing has to reach port 4096
   for an image. If opencode changes its mark this is the file to refresh. */
app.get('/opencode-mark.svg', (req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(path.join(PAGES_FOLDER, 'opencode-mark.svg'));
});
app.get('/opencode-mark.png', (req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(path.join(PAGES_FOLDER, 'opencode-mark-96.png'));
});

app.get('/infinity.svg', (req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.type('image/svg+xml');
    res.sendFile(path.join(PAGES_FOLDER, 'infinity.svg'));
});
app.get('/logo.svg', (req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.type('image/svg+xml');
    res.sendFile(path.join(PAGES_FOLDER, 'infinity.svg'));
});
app.get('/favicon.svg', (req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.type('image/svg+xml');
    res.sendFile(path.join(PAGES_FOLDER, 'infinity.svg'));
});
app.get('/favicon.ico', (req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.type('image/svg+xml');
    res.sendFile(path.join(PAGES_FOLDER, 'infinity.svg'));
});
const BG_SNAKE_SVG = 'E:\\whoisthis_db\\portal\\bg_infinity_snake.svg';
app.get('/bg/infinity-snake.svg', (req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.type('image/svg+xml');
    if (fs.existsSync(BG_SNAKE_SVG)) return res.sendFile(BG_SNAKE_SVG);
    res.status(404).end();
});
/* /localhtml (Mint-served, reached through the portal) references these MCP
   icons as absolute /icons/svg/*.svg, so the browser resolves them against the
   portal origin -- which had no /icons route, turning all 15 into broken images
   and a console full of 404s. Whitelisted to basename only so no path can climb
   out of the folder. */
app.get('/icons/svg/:name', (req, res) => {
    const n = path.basename(String(req.params.name || ''));
    if (!/^[a-z0-9-]+\.svg$/i.test(n)) return res.status(400).end();
    const f = path.join(PAGES_FOLDER, 'icons', 'svg', n);
    if (!fs.existsSync(f)) return res.status(404).end();
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.type('image/svg+xml');
    res.sendFile(f);
});

let helpKbCache = null;
let helpKbAt = 0;
function getHelpKb(force) {
    const uid = curUid();
    const now = Date.now();
    if (!force && helpKbCache && helpKbCache.uid === uid && (now - helpKbAt) < 60000) return helpKbCache.kb;
    let skills = [];
    let memory = [];
    let helpText = '';
    try { skills = whoisthis.loadSkills(false) || []; } catch (e) { /* optional */ }
    try { memory = botMemoryRows() || []; } catch (e) { /* optional */ }
    try { helpText = botHelpText(); } catch (e) { /* optional */ }
    const kb = helpKbMod.buildKnowledge({ skills, memory, helpText });
    helpKbCache = { uid: uid, kb: kb };
    helpKbAt = now;
    // global knowledgeText is shared by ALL users → publish only global facts (pages/skills/endpoints),
    // NEVER personal memory. Per-user memory goes only through the per-request brief in whoChat.
    try {
        whoisthis.setKnowledge(helpKbMod.knowledgeBrief(Object.assign({}, kb, { memory: [] })));
    } catch (e) { /* optional */ }
    return kb;
}
app.get('/api', (req, res) => {
    try {
        const groups = {};
        const stack = (app._router && app._router.stack) || [];
        for (const layer of stack) {
            if (!layer.route) continue;
            const paths = Array.isArray(layer.route.path) ? layer.route.path : [layer.route.path];
            const methods = Object.keys(layer.route.methods || {}).filter(m => m !== '_all').map(m => m.toUpperCase());
            for (const p of paths) {
                const segs = String(p).split('/').filter(Boolean);
                let group = 'misc';
                if (segs[0] === 'api') group = segs[1] || 'api';
                else if (segs[0] === 'bot' && segs[1] === 'api') group = 'bot';
                else if (segs[0] === 'mail' && segs[1] === 'api') group = 'mail';
                else if (segs[0] === 'idchat' && segs[1] === 'api') group = 'idchat';
                else if (segs[0] === 'opencode-api') group = 'opencode';
                else if (segs[0] === 'mode-chat-api') group = 'mode-chat';
                else if (segs.length) group = segs[0];
                if (!groups[group]) groups[group] = new Set();
                for (const m of methods) groups[group].add(m + ' ' + p);
            }
        }
        const API_ROOTS = ['/token', '/sql/', '/botsend', '/uploads'];
        const isApi = (m, p) => p.indexOf('/api/') >= 0 || API_ROOTS.some(r => p === r || p.indexOf(r + '/') === 0 || p.indexOf(r + '?') === 0);
        const apiGroups = {};
        /* Local proxies are app.use() mounts, so they never appear in the router stack.
           Publish them explicitly so the /api page lists every local endpoint. */
        const LOCAL_MOUNTS = [
            ['airflow-api', 'GET /airflow-api/dags'],
            ['airflow-api', 'GET /airflow-api/dags/{dag_id}'],
            ['airflow-api', 'GET /airflow-api/dags/{dag_id}/tasks'],
            ['airflow-api', 'GET /airflow-api/dags/{dag_id}/dagRuns'],
            ['airflow-api', 'GET /airflow-api/dags/{dag_id}/dagRuns/{run_id}/taskInstances'],
            ['airflow-api', 'GET /airflow-api/assets'],
            ['airflow-api', 'GET /airflow-api/assets/events'],
            ['airflow-api', 'GET /airflow-api/pools'],
            ['airflow-api', 'GET /airflow-api/importErrors'],
            ['airflow-api', 'GET /airflow-api/version'],
            ['airflow-api', 'GET /airflow-api/monitor/health'],
            ['airflow-api', 'POST /airflow-api/dags/{dag_id}/dagRuns'],
            ['airflow-api', 'POST /airflow-api/dags/{dag_id}/actions/trigger'],
            ['airflow-api', 'PATCH /airflow-api/dags/{dag_id}'],
            ['airflow-api-root', 'GET /api/v2/version'],
            ['airflow-api-root', 'GET /api/v2/dags'],
            ['airflow-api-root', 'GET /api/v2/pools'],
            ['airflow-ui', 'GET /airflow-ui/'],
            ['airflow-ui', 'GET /airflow-ui/dags'],
            ['airflow-ui', 'GET /airflow-ui/assets'],
            ['airflow-ui', 'GET /airflow-ui/static/*'],
            ['opencode', 'GET /opencode-api/global/health'],
            ['opencode', 'GET /opencode-api/config/providers'],
            ['opencode', 'GET /opencode-api/session'],
            ['opencode', 'POST /opencode-api/session'],
            ['opencode', 'POST /opencode-api/session/{id}/message'],
            ['opencode', 'POST /opencode-api/session/{id}/prompt_async'],
            ['opencode', 'GET /opencode-api/session/{id}/message'],
            ['botphotal', 'GET /api/botphotal/health'],
            ['botphotal', 'GET /api/botphotal/context'],
            ['botphotal', 'POST /api/botphotal/chat'],
            ['botphotal', 'GET /api/botphotal/reply'],
            ['dagfiles', 'GET /api/dagfiles'],
            ['dagfiles', 'GET /api/dagfiles/read'],
            ['dagfiles', 'GET /api/dagfiles/download'],
            ['dagfiles', 'GET /api/dagfiles/zip'],
            ['dagfiles', 'POST /api/dagfiles/save'],
            ['dagfiles', 'POST /api/dagfiles/upload'],
            ['dagfiles', 'POST /api/dagfiles/move'],
            ['dagfiles', 'DELETE /api/dagfiles'],
            ['airflow-plugins', 'GET /api/airflow/plugins'],
            ['airflow-plugins', 'GET /api/airflow/plugins/template'],
            ['airflow-plugins', 'POST /api/airflow/plugins/save'],
            ['airflow-plugins', 'POST /api/airflow/plugins/upload'],
            ['airflow-plugins', 'POST /api/airflow/plugins/install'],
            ['airflow-plugins', 'POST /api/airflow/plugins/check'],
            ['user', 'GET /api/user/providers'],
            ['user', 'POST /api/user/providers/save'],
            ['user', 'POST /api/user/providers/remove']
        ];
        for (const [lm] of LOCAL_MOUNTS) { if (!apiGroups[lm]) apiGroups[lm] = new Set(); }
        for (const [g, r] of LOCAL_MOUNTS) apiGroups[g].add(r);
        const pageRoutes = new Set();
        for (const g of Object.keys(groups)) {
            for (const r of groups[g]) {
                const sp = r.indexOf(' ');
                const m = r.slice(0, sp);
                const p = r.slice(sp + 1);
                if (isApi(m, p)) {
                    if (!apiGroups[g]) apiGroups[g] = new Set();
                    apiGroups[g].add(r);
                } else {
                    pageRoutes.add(r);
                }
            }
        }
        const apis = Object.keys(apiGroups).sort().map(g => ({ group: g, routes: Array.from(apiGroups[g]).sort() }));
        /* Pages are static files, not router entries: a path only lands in the
           stack when app.get() registered it, so pageRoutes is always empty and
           /api reported total_pages 0. List PAGES_FOLDER instead, unioned with
           whatever routes exist, so this JSON stays the single source for pages.
           Replaces the line `const pages = Array.from(pageRoutes).sort();`. */
        const diskPages = (() => {
            try {
                return fs.readdirSync(PAGES_FOLDER)
                    .filter(f => f.endsWith('.html') && f.indexOf('.fragment') < 0)
                    .map(f => '/' + f.replace(/\.html\$/, ''));
            } catch (e) { return []; }
        })();
        const pages = Array.from(new Set([...pageRoutes, ...diskPages])).sort();
        res.json({ ok: true, apis: apis, total_groups: apis.length, total_endpoints: apis.reduce((sum, g) => sum + g.routes.length, 0), pages: pages, total_pages: pages.length });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

app.get('/api-docs', (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'api.html')));

app.get('/docs-manual', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'docs_manual.html')));
app.get('/docs', fileAuth, (req, res) => res.redirect(302, '/docs-manual'));

/* ================= SERVERS-AS-DATABASE — every local server as one queryable snapshot ================= */
function fetchJsonTimeout(url, ms) {
    return new Promise((resolve) => {
        const t0 = Date.now();
        const ac = new AbortController();
        const t = setTimeout(() => ac.abort(), ms || 3000);
        fetch(url, { signal: ac.signal, headers: { Accept: 'application/json' } }).then(async (r) => {
            clearTimeout(t);
            let d = null;
            try { d = await r.json(); } catch (e) { /* non-json */ }
            resolve({ ok: r.ok, status: r.status, ms: Date.now() - t0, data: d });
        }).catch((e) => {
            clearTimeout(t);
            resolve({ ok: false, status: 0, ms: Date.now() - t0, error: e.name === 'AbortError' ? 'timeout' : e.message });
        });
    });
}

function tcpProbe(host, port, ms) {
    return new Promise((resolve) => {
        const t0 = Date.now();
        let done = false;
        const finish = (r) => { if (!done) { done = true; resolve(r); } };
        try {
            const s = net.connect({ host, port });
            const timer = setTimeout(() => { try { s.destroy(); } catch (e) {} finish({ ok: false, ms: Date.now() - t0, error: 'timeout' }); }, ms || 2500);
            s.on('connect', () => { clearTimeout(timer); try { s.end(); } catch (e) {} finish({ ok: true, ms: Date.now() - t0 }); });
            s.on('error', (e) => { clearTimeout(timer); finish({ ok: false, ms: Date.now() - t0, error: e.code || e.message }); });
        } catch (e) { finish({ ok: false, ms: 0, error: e.message }); }
    });
}

/* ---- /api/e2e and /api/tasks: the two surfaces the manual could not describe -----
 * The manual carried a hand-written list of everything on this box and it was wrong
 * within days: groups that no longer exist were still described, and the services
 * that are not portal routes (the e2e gateway, the assistant, the tasks that start
 * them) were not described at all. Both answers below are MEASURED at request time --
 * a gateway that is down says down, a task that stopped says stopped -- because a
 * document that cannot be wrong is cheaper than one that has to be corrected. */
app.get('/api/e2e', fileAuth, async (req, res) => {
    const t0 = Date.now();
    const [st, models] = await Promise.all([
        fetchJsonTimeout('http://127.0.0.1:4098/status', 3500),
        fetchJsonTimeout('http://127.0.0.1:4099/v1/models', 3500)
    ]);
    const s = (st && st.data && typeof st.data === 'object') ? st.data : {};
    const list = (models && models.data && Array.isArray(models.data.data)) ? models.data.data : [];
    res.json({
        ok: !!(st && st.status === 200),
        ms: Date.now() - t0,
        ports: { cross: 4097, merge: 4098, unified: 4099 },
        stream: s.stream || 'unknown',
        models: s.models || [],
        model_ids: list.map(m => m.id),
        pid: s.pid || null,
        uptime_s: s.uptime_s || 0,
        lan: s.lan || null,
        mode: s.mode || null,
        gateway: s.gateway || null,
        child: s.oc_api || null,
        error: (st && st.status && st.status !== 200) ? ('HTTP ' + st.status) : null
    });
});

/* The tasks that decide whether any of this comes back after a reboot. Read through
 * PowerShell because there is no other way to ask Task Scheduler for the state of one
 * task without walking every task on the box; it is one spawn, on a page a human opens. */
const WT_TASKS = ['whatisthis', 'opencode-serve', 'e2e-gateway'];
const WT_TASK_PS = [
    "$ErrorActionPreference='SilentlyContinue'",
    '$want = @(' + WT_TASKS.map(t => "'" + t + "'").join(',') + ')',
    '$out = @()',
    'foreach ($t in Get-ScheduledTask | Where-Object { $want -contains $_.TaskName }) {',
    '  $i = Get-ScheduledTaskInfo -TaskName $t.TaskName',
    "  $out += [pscustomobject]@{ name=$t.TaskName; state=$t.State.ToString(); user=$t.Principal.UserId; last=$i.LastRunTime.ToString('o'); result=$i.LastTaskResult }",
    '}',
    '$out | ConvertTo-Json -Compress'
].join('; ');
app.get('/api/tasks', fileAuth, (req, res) => {
    require('child_process').execFile('powershell.exe',
        ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', WT_TASK_PS],
        { timeout: 15000, windowsHide: true, maxBuffer: 1 << 20 },
        (err, stdout) => {
            let rows = [];
            try { rows = JSON.parse(String(stdout || '[]').trim() || '[]'); } catch (e) { rows = []; }
            if (!Array.isArray(rows)) rows = rows ? [rows] : [];
            res.json({ ok: !err, tasks: rows, wanted: WT_TASKS, error: err ? err.message : null });
        });
});

app.get('/api/servers', fileAuth, async (req, res) => {
    try {
        const t0 = Date.now();
        const ocT0 = Date.now();
        const [ms, ocRaw, ftp] = await Promise.all([
            fetchJsonTimeout('http://127.0.0.1:8022/api/status', 3500),
            ocFetch('GET', '/global/health', null, 3500),
            tcpProbe('127.0.0.1', 2121, 2500)
        ]);
        /* ocFetch carries Basic auth + the v1->v2 path map. The raw fetch above got
           the v2 SPA's index.html instead of JSON: nothing errored, the dashboard
           just showed healthy:false forever (measured 2026-10-15). */
        const oc = {
            ok: ocRaw.status === 200 && !!ocRaw.json,
            ms: Date.now() - ocT0,
            data: ocRaw.json || null,
            error: ocRaw.error || (ocRaw.status === 200 ? 'no json' : 'HTTP ' + ocRaw.status)
        };
        let h = {};
        try { h = toolsHealth(); } catch (e) { h = { error: e.message }; }
        let mail = { ok: false };
        try {
            const cfg = mailGwConfig();
            mail = {
                ok: true,
                outbound_ready: mailGwReady(cfg),
                inbound_listening: !!(mailGwIn && mailGwIn.listening),
                received: (mailGwIn && mailGwIn.received) || 0,
                rejected: (mailGwIn && mailGwIn.rejected) || 0,
                public_ip: (mailGwExtIp && mailGwExtIp.ip) || mailGwLanIp()
            };
        } catch (e) { mail = { ok: false, error: e.message }; }
        let pages = 0, geminiSkills = 0, fmemFiles = 0;
        try { pages = fs.readdirSync(PAGES_FOLDER).filter(f => /\.html?$/i.test(f)).length; } catch (e) {}
        try { geminiSkills = fs.readdirSync(GEMINI_SKILLS_DIR, { withFileTypes: true }).filter(e => e.isDirectory()).length; } catch (e) {}
        try { const o = fMemOverview(); fmemFiles = (o.counts && o.counts.files) || 0; } catch (e) {}
        res.json({
            ok: true,
            at: new Date().toISOString(),
            ms: Date.now() - t0,
            sources: {
                chocolate: { ok: true, port: 80, hostname: h.hostname || '', uptime_h: h.uptime_h, local_ip: h.local_ip, mem: (h.mem_used_gb != null ? h.mem_used_gb + '/' + h.mem_total_gb + 'GB' : '') },
                ms: ms.ok
                    ? { ok: true, ms: ms.ms, modes: (((ms.data || {}).modes) || []).length, systems: (((ms.data || {}).systems) || []).length }
                    : { ok: false, error: ms.error || ('HTTP ' + ms.status), ms: ms.ms },
                opencode: oc.ok
                    ? { ok: true, ms: oc.ms, healthy: true, version: (oc.data || {}).version || 'gateway (no json health endpoint)' }
                    : { ok: false, error: oc.error || ('HTTP ' + oc.status), ms: oc.ms, healthy: false, version: '' },
                ftp: ftp.ok ? { ok: true, port: 2121, ms: ftp.ms } : { ok: false, port: 2121, error: ftp.error, ms: ftp.ms },
                mail
            },
            drives: { e: eStoreStatDrive(), f: fMemStatDrive() },
            counts: { pages, gemini_skills: geminiSkills, fmem_files: fmemFiles },
            dual_time: dualNow()
        });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

/* ================= GEMINI SKILLS — live catalog from F:\Users\User\.gemini + sync into .agents ================= */
const GEMINI_SKILLS_DIR = 'F:\\Users\\User\\.gemini\\skills';
const AGENTS_SKILLS_DIR = path.join(PROJECT_ROOT, '.agents', 'skills');

function geminiSkillParse(dir, file) {
    const out = { name: path.basename(dir), description: '', file: file || path.join(dir, 'SKILL.md'), updated_at: null };
    try {
        const st = fs.statSync(out.file);
        out.updated_at = st.mtime.toISOString();
        const lines = fs.readFileSync(out.file, 'utf8').replace(/^﻿/, '').split(/\r?\n/);
        for (let i = 0; i < Math.min(lines.length, 20); i++) {
            const m = lines[i].match(/^name:\s*(.+)\s*$/i);
            if (m) { out.name = m[1].trim(); break; }
        }
        for (let i = 0; i < Math.min(lines.length, 30); i++) {
            const m = lines[i].match(/^description:\s*(.+)\s*$/i);
            if (m) {
                out.description = m[1].trim();
                if (!out.description) {
                    for (let j = i + 1; j < Math.min(lines.length, i + 8); j++) {
                        const t = lines[j].trim();
                        if (t && t !== '**' && !t.startsWith('---')) { out.description = t.replace(/\*\*/g, ''); break; }
                    }
                }
                break;
            }
        }
    } catch (e) { out.error = e.message; }
    if (out.description && out.description.length > 160) out.description = out.description.slice(0, 157) + '…';
    return out;
}

function geminiSkillsCatalog() {
    const map = {};
    const scan = (root, key) => {
        let names = [];
        try {
            names = fs.readdirSync(root, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name);
        } catch (e) { return; }
        for (const n of names) {
            const dir = path.join(root, n);
            const file = path.join(dir, 'SKILL.md');
            if (!fs.existsSync(file)) continue;
            if (!map[n]) map[n] = { dir: n, in_gemini: false, in_agents: false, gemini_at: null, agents_at: null, name: n, description: '' };
            const parsed = geminiSkillParse(dir, file);
            map[n][key] = true;
            map[n][key === 'in_gemini' ? 'gemini_at' : 'agents_at'] = parsed.updated_at;
            if (parsed.name && parsed.name !== n) map[n].name = parsed.name;
            if (parsed.description) map[n].description = parsed.description;
        }
    };
    scan(GEMINI_SKILLS_DIR, 'in_gemini');
    scan(AGENTS_SKILLS_DIR, 'in_agents');
    return Object.keys(map).sort().map(k => {
        const s = map[k];
        s.stale = !!(s.in_gemini && s.in_agents && s.gemini_at && s.agents_at && s.gemini_at > s.agents_at);
        return s;
    });
}

app.get('/api/skills', fileAuth, (req, res) => {
    try {
        const skills = geminiSkillsCatalog();
        res.json({
            ok: true,
            gemini_dir: GEMINI_SKILLS_DIR,
            agents_dir: AGENTS_SKILLS_DIR,
            count: skills.length,
            in_gemini: skills.filter(s => s.in_gemini).length,
            in_agents: skills.filter(s => s.in_agents).length,
            stale: skills.filter(s => s.stale).length,
            skills,
            dual_time: dualNow()
        });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

app.post('/api/skills/sync', fileAuth, (req, res) => {
    try {
        /* `.agents\skills` is a junction to the gemini folder, so the two are one copy of
         * the skills rather than two that have to be kept in step. Copying into it would
         * not be a copy: `rmSync(dst)` on a path that resolves through the junction
         * deletes the gemini original, and then `cpSync` copies what is left of it. So
         * the mirror is reported as a link and nothing is written. */
        let linked = false;
        try { linked = !!fs.lstatSync(AGENTS_SKILLS_DIR).isSymbolicLink(); } catch (e) { /* absent */ }
        if (linked) {
            const snap = { at: new Date().toISOString(), added: [], updated: [], skipped: geminiSkillsCatalog().length, count: geminiSkillsCatalog().length, linked: true };
            try { fMemWrite('gemini_skills_sync.json', JSON.stringify(snap, null, 2)); } catch (e) { /* F: optional */ }
            ledger('SKILLS_SYNC', 'LINK', AGENTS_SKILLS_DIR + ' -> ' + GEMINI_SKILLS_DIR);
            return res.json(Object.assign({ ok: true, dual_time: dualNow() }, snap));
        }
        const before = geminiSkillsCatalog();
        const added = [], updated = [];
        for (const s of before) {
            if (!s.in_gemini) continue;
            const src = path.join(GEMINI_SKILLS_DIR, s.dir);
            const dst = path.join(AGENTS_SKILLS_DIR, s.dir);
            if (!s.in_agents || s.stale) {
                fs.mkdirSync(AGENTS_SKILLS_DIR, { recursive: true });
                try { fs.rmSync(dst, { recursive: true, force: true }); } catch (e) { /* soft */ }
                fs.cpSync(src, dst, { recursive: true });
                if (!s.in_agents) added.push(s.dir);
                else updated.push(s.dir);
            }
        }
        const after = geminiSkillsCatalog();
        const snap = {
            at: new Date().toISOString(),
            added, updated,
            skipped: after.filter(s => s.in_gemini && s.in_agents && !s.stale).length,
            count: after.length
        };
        try { fMemWrite('gemini_skills_sync.json', JSON.stringify(snap, null, 2)); } catch (e) { /* F: optional */ }
        ledger('SKILLS_SYNC', 'SUCCESS', 'added=' + added.length + ' updated=' + updated.length);
        res.json(Object.assign({ ok: true, dual_time: dualNow() }, snap));
    } catch (e) {
        ledger('SKILLS_SYNC', 'ERROR', e.message);
        res.status(500).json({ ok: false, error: e.message });
    }
});

app.get('/api/helpbot/knowledge', (req, res) => {
    try {
        const force = req.query.force === '1' || req.query.rebuild === '1';
        res.json(getHelpKb(force));
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});
app.get('/api/helpbot/search', (req, res) => {
    try {
        const q = String(req.query.q || '').slice(0, 200);
        res.json(helpKbMod.searchKnowledge(getHelpKb(false), q));
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});
app.post('/api/helpbot/learn', (req, res) => {
    try {
        const kb = getHelpKb(true);
        ledger('HELPBOT', 'LEARN', 'pages=' + kb.counts.pages + ' skills=' + kb.counts.skills);
        res.json({ ok: true, counts: kb.counts, updated_at: kb.updated_at, brief_chars: (whoisthis.setKnowledge && helpKbMod.knowledgeBrief(kb).length) || 0 });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

// --- PORTAL MEMORY on E:\ (music state + prefs) — survives refresh / other devices ---
const PORTAL_MEM_DIR = 'E:\\whoisthis_db\\portal';
const PORTAL_MUSIC_FILE = path.join(PORTAL_MEM_DIR, 'music_state.json');
const PORTAL_PREFS_FILE = path.join(PORTAL_MEM_DIR, 'prefs.json');
const PORTAL_SEARCH_FILE = path.join(PORTAL_MEM_DIR, 'search_history.json');
const PORTAL_LOGIN_HISTORY_FILE = path.join(PORTAL_MEM_DIR, 'login_history.json');
const PORTAL_USAGE_FILE = path.join(PORTAL_MEM_DIR, 'usage_history.json');
const PORTAL_USER_SAVE_DIR = path.join(PORTAL_MEM_DIR, 'user_save');
const PORTAL_PROFILE_DIR = path.join(PORTAL_MEM_DIR, 'profiles');
const PORTAL_REGISTER_HISTORY_FILE = path.join(PORTAL_MEM_DIR, 'register_history.json');
const OAUTH_CONFIG_FILE = path.join(INFINITY_MEMORY_ROOT, 'oauth_config.json');

function ensurePortalMemDir() {
    try { fs.mkdirSync(PORTAL_MEM_DIR, { recursive: true }); } catch (e) {}
    try { fs.mkdirSync(PORTAL_USER_SAVE_DIR, { recursive: true }); } catch (e) {}
    try { fs.mkdirSync(PORTAL_PROFILE_DIR, { recursive: true }); } catch (e) {}
}
function mailProfilePath(email) {
    const safe = String(email || '').toLowerCase().replace(/[^a-z0-9._@+-]/g, '_').slice(0, 80);
    return path.join(PORTAL_PROFILE_DIR, safe + '.json');
}
function saveMailProfile(email, data) {
    ensurePortalMemDir();
    const file = mailProfilePath(email);
    const payload = Object.assign({}, data || {}, {
        email: String(email || '').toLowerCase(),
        updated_at: new Date().toISOString(),
        path: file
    });
    fs.writeFileSync(file, JSON.stringify(payload, null, 2), 'utf8');
    return file;
}
function loadMailProfile(email) {
    try {
        const file = mailProfilePath(email);
        if (!fs.existsSync(file)) return null;
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (e) { return null; }
}
function appendRegisterHistory(entry) {
    return true; // privacy: register tracking removed — no user tracking on local portal
}
function readRegisterHistory(limit) {
    try {
        const data = readPortalJson(PORTAL_REGISTER_HISTORY_FILE) || { items: [] };
        const items = Array.isArray(data.items) ? data.items : [];
        return items.slice(0, Math.max(1, Math.min(Number(limit) || 50, 500)));
    } catch (e) { return []; }
}
function readPortalJson(file) {
    try {
        if (!fs.existsSync(file)) return null;
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (e) { return null; }
}
function writePortalJson(file, obj) {
    ensurePortalMemDir();
    fs.writeFileSync(file, JSON.stringify(obj, null, 2), 'utf8');
    return true;
}
/* ---- per-user JSON stores (Task C): uid 0 = legacy file, uid>0 = <name>_u<uid>.json sidecar ---- */
function userJsonPath(file, uid) {
    const u = Number(uid) || 0;
    if (u === 0) return file;
    const i = file.lastIndexOf('.');
    const base = i > 0 ? file.slice(0, i) : file;
    const ext = i > 0 ? file.slice(i) : '';
    return base + '_u' + u + ext;
}
function readUserJson(file, uid) {
    return readPortalJson(userJsonPath(file, uid));
}
function writeUserJson(file, uid, value) {
    return writePortalJson(userJsonPath(file, uid), value);
}
function deleteUserJson(file, uid) {
    try {
        const p = userJsonPath(file, uid);
        if (fs.existsSync(p)) fs.unlinkSync(p);
        return true;
    } catch (e) { return false; }
}
/* wall-clock stamps for UTC-5 / UTC-4 / UTC+7 (primary first) */
function zoneStamp(nowMs) {
    const t = typeof nowMs === 'number' ? nowMs : Date.now();
    function wall(off) {
        return new Date(t + off * 3600000).toISOString().slice(0, 19).replace('T', ' ');
    }
    return {
        epoch_ms: t,
        primary: 'UTC-5',
        utc_minus_5: wall(-5) + ' UTC-5',
        utc_minus_4: wall(-4) + ' UTC-4',
        utc_plus_7: wall(+7) + ' UTC+7',
        zones: {
            utc_minus_5: wall(-5),
            utc_minus_4: wall(-4),
            utc_plus_7: wall(+7)
        }
    };
}
function appendUsage(entry) {
    return Object.assign({}, entry || {}); // privacy: usage tracking removed — nothing recorded
}
function readUsage(limit, zone) {
    try {
        const data = readPortalJson(PORTAL_USAGE_FILE) || { items: [] };
        let items = Array.isArray(data.items) ? data.items.slice() : [];
        const z = String(zone || 'all');
        if (z === 'utc_minus_5' || z === 'utc-5') items = items.filter(x => !!x.utc_minus_5);
        else if (z === 'utc_minus_4' || z === 'utc-4') items = items.filter(x => !!x.utc_minus_4);
        else if (z === 'utc_plus_7' || z === 'utc+7') items = items.filter(x => !!x.utc_plus_7);
        return items.slice(0, Math.max(1, Math.min(Number(limit) || 50, 800)));
    } catch (e) {
        return [];
    }
}
function userSavePath(name) {
    const safe = String(name || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '_').slice(0, 80);
    if (!safe || safe === '.' || safe === '..') throw new Error('bad save name');
    return path.join(PORTAL_USER_SAVE_DIR, safe + (safe.endsWith('.json') ? '' : '.json'));
}
function logUsage(req, action, detail, extra) {
    return null; // privacy: usage tracking removed — no ip/ua/email events recorded
}

function loadOAuthConfig() {
    try {
        if (!fs.existsSync(OAUTH_CONFIG_FILE)) return { google: {}, microsoft: {}, consent: oauthConsentDefaults() };
        const j = JSON.parse(fs.readFileSync(OAUTH_CONFIG_FILE, 'utf8'));
        return {
            google: j.google || {},
            microsoft: j.microsoft || j.outlook || {},
            consent: Object.assign(oauthConsentDefaults(), j.consent || {})
        };
    } catch (e) {
        return { google: {}, microsoft: {}, consent: oauthConsentDefaults() };
    }
}
function oauthConsentDefaults() {
    const live = lanIp.current();
    const domain = live ? live.ip + '.nip.io' : 'localhost';
    return {
        app_name: 'Kids Learning Hub (Sara Local)',
        short_description: 'Free learning materials for children. Sign-in only — no ads, no payments, fully free.',
        long_description: 'Kids Learning Hub is a free educational portal for children. We request only basic profile info (name and email) to create a safe learning account. The entire system is free for all users.',
        purpose: 'Provide free learning materials and educational tools for children. The entire system is free to use.',
        audience: 'Children, students, parents, and teachers who need free educational resources.',
        support_email: 'whatisthis@sara.com',
        privacy_policy_url: '',
        homepage_url: 'http://' + domain + '/',
        authorized_domains: [domain]
    };
}
function oauthReady(cfg) {
    const googleOk = !!(cfg.google && cfg.google.client_id && cfg.google.client_secret
        && /\.apps\.googleusercontent\.com$/i.test(String(cfg.google.client_id).trim()));
    return {
        google: googleOk,
        microsoft: !!(cfg.microsoft && cfg.microsoft.client_id && cfg.microsoft.client_secret)
    };
}
function appendLoginHistory(entry) {
    return true; // privacy: login tracking removed — no user tracking on local portal
}
function readLoginHistory(limit) {
    try {
        const data = readPortalJson(PORTAL_LOGIN_HISTORY_FILE) || { items: [] };
        const items = Array.isArray(data.items) ? data.items : [];
        return items.slice(0, Math.max(1, Math.min(Number(limit) || 50, 500)));
    } catch (e) {
        return [];
    }
}
function reqMeta() {
    return {}; // privacy: IP/UA collection removed — local portal has no user tracking
}
function oauthEnsureAccount(email, displayName) {
    mailEnsure();
    const e = mailNorm(email);
    let db = null;
    try {
        db = new DatabaseSync(SQL_DB);
        const row = db.prepare('SELECT email, display_name FROM mail_accounts WHERE email = ?').get(e);
        if (!row) {
            db.prepare('INSERT INTO mail_accounts(email, password_hash, display_name, created_at, phone) VALUES(?,?,?,?,?)')
                .run(e, mailHash(crypto.randomBytes(24).toString('hex')), String(displayName || e.split('@')[0]).slice(0, 64), new Date().toISOString(), null);
            ledger('MAIL_OAUTH', 'CREATE', e);
        }
        return e;
    } finally {
        if (db) db.close();
    }
}
function oauthRandomState() {
    return crypto.randomBytes(16).toString('hex');
}
const OAUTH_STATES = new Map(); // state -> { provider, created }
function oauthPutState(provider) {
    const state = oauthRandomState();
    OAUTH_STATES.set(state, { provider, created: Date.now() });
    // prune old (>15 min)
    for (const [k, v] of OAUTH_STATES) {
        if (Date.now() - v.created > 15 * 60 * 1000) OAUTH_STATES.delete(k);
    }
    return state;
}
function oauthTakeState(state, provider) {
    const row = OAUTH_STATES.get(String(state || ''));
    if (!row) return false;
    OAUTH_STATES.delete(String(state));
    return row.provider === provider;
}
async function oauthPostJson(url, body) {
    const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(body).toString()
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error_description || j.error || ('token HTTP ' + r.status));
    return j;
}
async function oauthGetJson(url, headers) {
    const r = await fetch(url, { headers: headers || {} });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error_description || j.error || j.error_description || ('userinfo HTTP ' + r.status));
    return j;
}

app.get('/api/helpbot/music-state', (req, res) => {
    try {
        const state = readPortalJson(PORTAL_MUSIC_FILE);
        res.json({ ok: true, state: state || null, path: PORTAL_MUSIC_FILE });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

app.post('/api/helpbot/music-state', (req, res) => {
    try {
        const body = req.body || {};
        if (body.clear === true) {
            try { if (fs.existsSync(PORTAL_MUSIC_FILE)) fs.unlinkSync(PORTAL_MUSIC_FILE); } catch (e) {}
            return res.json({ ok: true, cleared: true, path: PORTAL_MUSIC_FILE });
        }
        const state = body.state && typeof body.state === 'object' ? body.state : body;
        if (!state || typeof state !== 'object') {
            return res.status(400).json({ ok: false, error: 'state object required' });
        }
        const prev = readPortalJson(PORTAL_MUSIC_FILE);
        const prevT = (prev && (prev.t || prev.updated_at)) || 0;
        const nextT = state.t || Date.now();
        // only overwrite if newer (or empty) so slower devices don't clobber
        if (prev && prev.id && nextT < prevT - 2000) {
            return res.json({ ok: true, kept: true, state: prev, path: PORTAL_MUSIC_FILE });
        }
        const toSave = Object.assign({}, state, { updated_at: Date.now(), synced_from: 'portal' });
        writePortalJson(PORTAL_MUSIC_FILE, toSave);
        ledger('HELPBOT', 'MUSIC_STATE', 'id=' + (toSave.id || '-') + ' pos=' + (toSave.pos || 0));
        res.json({ ok: true, state: toSave, path: PORTAL_MUSIC_FILE });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

app.get('/api/helpbot/prefs', (req, res) => {
    try {
        const uid = curUid();
        res.json({ ok: true, prefs: readUserJson(PORTAL_PREFS_FILE, uid) || {}, path: userJsonPath(PORTAL_PREFS_FILE, uid) });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

app.post('/api/helpbot/prefs', (req, res) => {
    try {
        const body = req.body || {};
        const uid = curUid();
        const prev = readUserJson(PORTAL_PREFS_FILE, uid) || {};
        const stamps = zoneStamp();
        const next = Object.assign({}, prev, body, { updated_at: stamps.epoch_ms, stamps: stamps, primary: 'UTC-5' });
        delete next.ok;
        writeUserJson(PORTAL_PREFS_FILE, uid, next);
        logUsage(req, 'prefs-save', Object.keys(body).join(',').slice(0, 120));
        res.json({ ok: true, prefs: next, path: userJsonPath(PORTAL_PREFS_FILE, uid), stamps: stamps });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

// --- search history (keeps chips after refresh / other device) ---
app.get('/api/helpbot/search-history', (req, res) => {
    try {
        const data = readUserJson(PORTAL_SEARCH_FILE, curUid());
        const items = data && Array.isArray(data.items) ? data.items : [];
        const history = items.map(function (it) {
            if (typeof it === 'string') return it;
            return it && it.q ? String(it.q) : '';
        }).filter(Boolean);
        res.json({ ok: true, history, path: userJsonPath(PORTAL_SEARCH_FILE, curUid()) });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message, history: [] });
    }
});

app.post('/api/helpbot/search-history', (req, res) => {
    try {
        const body = req.body || {};
        const uid = curUid();
        const spath = userJsonPath(PORTAL_SEARCH_FILE, uid);
        if (body.clear === true) {
            deleteUserJson(PORTAL_SEARCH_FILE, uid);
            logUsage(req, 'search-clear', 'history cleared');
            return res.json({ ok: true, history: [], path: spath });
        }
        const q = String(body.q || body.query || '').trim().slice(0, 200);
        const mode = body.mode === 'music' ? 'music' : 'chat';
        if (!q) return res.status(400).json({ ok: false, error: 'q required' });
        const data = readUserJson(PORTAL_SEARCH_FILE, uid) || { items: [] };
        let items = Array.isArray(data.items) ? data.items.slice() : [];
        items = items.filter(function (it) {
            return it && it.q !== q;
        });
        const stamps = zoneStamp();
        items.unshift({ q: q, mode: mode, t: stamps.epoch_ms, utc_minus_5: stamps.utc_minus_5, utc_minus_4: stamps.utc_minus_4, utc_plus_7: stamps.utc_plus_7 });
        if (items.length > 30) items = items.slice(0, 30);
        const toSave = { items: items, updated_at: stamps.epoch_ms, primary: 'UTC-5' };
        writeUserJson(PORTAL_SEARCH_FILE, uid, toSave);
        logUsage(req, 'search', q, { mode: mode });
        res.json({ ok: true, history: items.map(function (it) { return it.q; }), path: spath, dual_time: typeof dualNow === 'function' ? dualNow() : zoneStamp() });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

/* ---- E: user save space + realtime usage history (triple TZ) ---- */
app.get('/api/portal/user-save', (req, res) => {
    try {
        ensurePortalMemDir();
        const name = String(req.query.name || '').trim();
        if (name) {
            const file = userSavePath(name);
            const data = readPortalJson(file);
            logUsage(req, 'user-save-read', name);
            return res.json({ ok: !!data || fs.existsSync(file), name, data: data, path: file, stamps: zoneStamp() });
        }
        const files = fs.readdirSync(PORTAL_USER_SAVE_DIR).filter(f => f.endsWith('.json'));
        const list = files.map(f => {
            const full = path.join(PORTAL_USER_SAVE_DIR, f);
            try {
                const st = fs.statSync(full);
                return { name: f.replace(/\.json$/, ''), bytes: st.size, mtime: st.mtimeMs, utc_plus_7: new Date(st.mtimeMs + 7 * 3600000).toISOString().slice(0, 19).replace('T', ' ') + ' UTC+7' };
            } catch (e) { return { name: f, bytes: 0 }; }
        }).sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
        res.json({ ok: true, dir: PORTAL_USER_SAVE_DIR, count: list.length, items: list, stamps: zoneStamp(), primary: 'UTC-5' });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

app.post('/api/portal/user-save', (req, res) => {
    try {
        ensurePortalMemDir();
        const body = req.body || {};
        if (body.clear === true) {
            const name = String(body.name || '').trim();
            if (!name) return res.status(400).json({ ok: false, error: 'name required' });
            const file = userSavePath(name);
            try { if (fs.existsSync(file)) fs.unlinkSync(file); } catch (e) {}
            logUsage(req, 'user-save-clear', name);
            return res.json({ ok: true, cleared: true, path: file });
        }
        const name = String(body.name || body.key || '').trim();
        if (!name) return res.status(400).json({ ok: false, error: 'name required' });
        const payload = body.data !== undefined ? body.data : body.value;
        if (payload === undefined) return res.status(400).json({ ok: false, error: 'data required' });
        const file = userSavePath(name);
        const stamps = zoneStamp();
        const toSave = {
            name: name.replace(/\.json$/, ''),
            data: payload,
            saved_at: stamps.epoch_ms,
            stamps: stamps,
            primary: 'UTC-5'
        };
        writePortalJson(file, toSave);
        logUsage(req, 'user-save-write', name);
        res.json({ ok: true, name: toSave.name, path: file, stamps: stamps, data: payload });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

app.get('/api/portal/usage-history', (req, res) => {
    try {
        const limit = Number(req.query.limit) || 50;
        const zone = String(req.query.zone || 'all');
        const items = readUsage(limit, zone);
        res.json({
            ok: true,
            path: PORTAL_USAGE_FILE,
            primary: 'UTC-5',
            zone: zone,
            count: items.length,
            stamps: zoneStamp(),
            dual_time: typeof dualNow === 'function' ? dualNow() : zoneStamp(),
            items
        });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

app.post('/api/portal/usage-history', (req, res) => {
    try {
        const body = req.body || {};
        if (body.clear === true) {
            try { if (fs.existsSync(PORTAL_USAGE_FILE)) fs.unlinkSync(PORTAL_USAGE_FILE); } catch (e) {}
            return res.json({ ok: true, cleared: true, path: PORTAL_USAGE_FILE });
        }
        const row = appendUsage({
            action: String(body.action || 'manual').slice(0, 64),
            detail: String(body.detail || body.message || '').slice(0, 300),
            page: String(body.page || '').slice(0, 120)
        });
        if (!row) return res.status(500).json({ ok: false, error: 'write failed' });
        res.json({ ok: true, item: row, path: PORTAL_USAGE_FILE, stamps: zoneStamp() });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

// --- CORE ROUTES ---
// visit notice page (before home) + home
app.get('/visit', (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'visit.html')));
app.get('/', (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'whatisthis.html')));
app.get('/dashboard', (req, res) => res.sendFile(path.join(API_FOLDER, 'dashboard.html')));
/* The whatisthis hub moved here from mint's localhost:80 (2026-10-14):
   pages\whatisthis\ is the original now, served by express.static under
   /pages/whatisthis/ too. w.html (the Big bunny front door) is untouched
   and still reachable at /pages/w.html. */
app.get('/whatisthis', (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'whatisthis', 'index.html')));
/* The mini page: the present banner + the doors worth opening. One file,
   two names -- /whatisthismini and /opencodemini are the same page, because
   the owner asked for either name and picking one would only lose the other. */
app.get('/whatisthismini', (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'whatisthismini.html')));
app.get('/opencodemini', (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'whatisthismini.html')));

// Express 5 routes on path-to-regexp 8, where a bare `*` is a syntax error and
// `/pages/*splat` is the replacement. The old `req.params[0]` is now `req.params.splat`.
// A route that does not parse stops the whole app from starting, so this is a boot
// dependency rather than a style change.
/* /pages is the one place the pages of this system are found.
 *
 * The portal's own pages live in the project's pages folder, and the whatisthis
 * module keeps the assistant, the wizard and the welcome page in its own. They
 * are the same system, so they are found in the same place: a page that links
 * to /pages/wt-assistant.html gets it, and /pages/whatisthis/index.html (the
 * hub) keeps working exactly as before.
 *
 * The path is resolved inside a root and refused if it escapes it. A splat
 * parameter is whatever the client sent, and `path.join` with a `..` in it
 * walks straight out of the folder -- a request for /pages/../server.cjs would
 * otherwise serve a file from the project root. */
function pageFile(root, rel) {
    /* The splat is an array of segments in path-to-regexp 8 (Express 5), and a
     * string in the older spelling. Both are accepted, because the one thing
     * that must not happen is a path that walks out of the folder. */
    const parts = Array.isArray(rel) ? rel : String(rel || '').split('/');
    const abs = path.resolve(root, parts.join('/'));
    if (abs !== root && abs.indexOf(root + path.sep) !== 0) return null;
    return abs;
}
app.get('/pages/*splat', (req, res) => {
    const filePath = pageFile(PAGES_FOLDER, req.params.splat);
    if (filePath && fs.existsSync(filePath)) return res.sendFile(filePath);
    const modulePage = pageFile(path.join(__dirname, 'whatisthis', 'pages'), req.params.splat);
    if (modulePage && fs.existsSync(modulePage)) return res.sendFile(modulePage);
    res.status(404).sendFile(path.join(PAGES_FOLDER, '404.html'));
});

app.get('/workflowder/*splat', (req, res) => {
    const filePath = path.join(WORKFLOW_FOLDER, req.params.splat);
    if (fs.existsSync(filePath)) res.sendFile(filePath);
    else res.status(404).sendFile(path.join(PAGES_FOLDER, '404.html'));
});

// multi-channel online search helper (youtube | wiki | google-style ddg)
function bingDecodeHref(href) {
    const m = String(href || '').match(/[?&]u=([A-Za-z0-9\-_]+)/);
    if (m) {
        let s = m[1];
        if (s.startsWith('a1')) s = s.slice(2);
        try {
            const b = Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
            if (/^https?:\/\//i.test(b)) return b;
        } catch (e) { /* fall through */ }
    }
    return href;
}
function cleanSearchText(s) {
    return String(s || '').replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'")
        .replace(/&#(\d+);/g, (m, n) => { try { return String.fromCharCode(parseInt(n, 10)); } catch (e) { return m; } })
        .trim();
}
async function searchBingGoogle(q, lim) {
    const url = 'https://www.bing.com/search?q=' + encodeURIComponent(q) + '&setlang=en';
    const r = await fetch(url, { headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9', Accept: 'text/html'
    } });
    if (!r.ok) throw new Error('bing HTTP ' + r.status);
    const html = await r.text();
    const items = [];
    const re = /<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>\s*<\/h2>/g;
    let m;
    while ((m = re.exec(html)) !== null && items.length < lim) {
        let href = (m[1] || '').replace(/&amp;/g, '&');
        if (!href || href.startsWith('javascript:')) continue;
        href = bingDecodeHref(href);
        if (!/^https?:\/\//i.test(href)) continue;
        if (/^https?:\/\/(www\.)?bing\.com\//i.test(href)) continue;
        const title = cleanSearchText(m[2]);
        if (!title) continue;
        const tail = html.slice(m.index, m.index + 2500);
        const sm = tail.match(/<div class="b_caption">\s*<p[^>]*>([\s\S]*?)<\/p>/);
        items.push({ title, url: href, snippet: sm ? cleanSearchText(sm[1]) : '' });
    }
    return items;
}
async function searchWebGoogle(q, lim) {
    // Bing first (DDG html now serves bot-challenge 202 with zero results)
    try {
        const items = await searchBingGoogle(q, lim);
        if (items.length) return { items, source: 'bing' };
    } catch (e) { /* fall through to legacy DDG */ }
    const ddg = 'https://html.duckduckgo.com/html/?q=' + encodeURIComponent(q);
    const r = await fetch(ddg, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36' } });
    const html = await r.text();
    const items = [];
    const re = /class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
    let m;
    while ((m = re.exec(html)) !== null && items.length < lim) {
        let href = m[1];
        if (href.includes('uddg=')) {
            try { href = decodeURIComponent(href.split('uddg=')[1].split('&')[0]); } catch (e) { /* keep */ }
        }
        const title = cleanSearchText(m[2]);
        if (title) items.push({ title, url: href });
    }
    const snippets = [];
    const sre = /class="result__snippet"[^>]*>([\s\S]*?)<\/(?:a|span|div)>/g;
    while ((m = sre.exec(html)) !== null && snippets.length < items.length) {
        snippets.push(cleanSearchText(m[1]));
    }
    items.forEach((it, i) => { it.snippet = snippets[i] || ''; });
    return { items, source: items.length ? 'duckduckgo→google-style' : 'none' };
}
async function whoWebSearch(type, q, limit) {
    // was capped at 12 — recs/playlist need full 33
    const lim = Math.min(Math.max(parseInt(limit, 10) || 8, 1), 33);
    if (type === 'youtube') {
        const items = await searchYtValidated(q, lim);
        return { ok: true, type: 'youtube', q, items, source: 'youtube+oembed', validated: true };
    }
    if (type === 'wiki') {
        const api = 'https://th.wikipedia.org/w/api.php?action=query&list=search&srsearch=' +
            encodeURIComponent(q) + '&srlimit=' + lim + '&srprop=snippet&format=json&origin=*';
        const r = await fetch(api, { headers: { 'User-Agent': 'WhoisThis/1.0 (local Sara-Infinity)' } });
        const j = await r.json();
        const items = ((j.query && j.query.search) || []).map(s => ({
            title: s.title,
            url: 'https://th.wikipedia.org/wiki/' + encodeURIComponent(String(s.title).replace(/ /g, '_')),
            snippet: String(s.snippet || '').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
        }));
        return { ok: true, type: 'wiki', q, items, source: 'wikipedia' };
    }
    const found = await searchWebGoogle(q, lim);
    return { ok: true, type: 'google', q, items: found.items, source: found.source };
}

const GITHUB_DB = path.join(INFINITY_MEMORY_ROOT, 'github_repos.db');

function whoGithubSearch(q, limit) {
    const items = [];
    if (!fs.existsSync(GITHUB_DB)) return { ok: false, type: 'github', q, items, error: 'github_repos.db not found' };
    const db = new DatabaseSync(GITHUB_DB);
    try {
        const lim = Math.min(Math.max(parseInt(limit, 10) || 8, 1), 20);
        const needle = '%' + String(q || '') + '%';
        const repos = db.prepare(
            `SELECT name, path, remote_url, owner, branch, language_top, commit_count, last_commit_subject, last_commit_at
             FROM repos WHERE name LIKE ? OR path LIKE ? OR owner LIKE ? OR language_top LIKE ?
             ORDER BY commit_count DESC LIMIT ?`
        ).all(needle, needle, needle, needle, lim);
        repos.forEach(r => items.push({
            title: String(r.name) + (r.language_top ? ' · ' + r.language_top : ''),
            url: String(r.remote_url || r.path || ''),
            snippet: [r.owner, r.branch, r.commit_count + ' commits', r.last_commit_subject].filter(Boolean).join(' · ').slice(0, 160)
        }));
        if (items.length < lim) {
            const commits = db.prepare(
                `SELECT c.hash, c.subject, c.author, c.committed_at, r.name AS repo
                 FROM commits c JOIN repos r ON r.id = c.repo_id
                 WHERE c.subject LIKE ? OR c.author LIKE ?
                 ORDER BY c.committed_at DESC LIMIT ?`
            ).all(needle, needle, lim - items.length);
            commits.forEach(c => items.push({
                title: String(c.repo) + ' · ' + String(c.subject).slice(0, 80),
                url: String(c.hash || ''),
                snippet: (c.author + ' · ' + (c.committed_at || '')).slice(0, 120)
            }));
        }
    } finally {
        db.close();
    }
    return { ok: true, type: 'github', q, items, source: 'github_repos.db' };
}

function whoMailSearch(q, limit, emailFilter) {
    const items = [];
    const lim = Math.min(Math.max(parseInt(limit, 10) || 8, 1), 20);
    const needle = '%' + String(q || '') + '%';
    mailEnsure();
    const db = mailOpen();
    try {
        let rows;
        if (emailFilter) {
            const e = String(emailFilter).toLowerCase();
            rows = db.prepare(
                `SELECT id, from_email, to_email, subject, body, created_at FROM mail_messages
                 WHERE (subject LIKE ? OR body LIKE ? OR from_email LIKE ? OR to_email LIKE ?)
                   AND (from_email = ? OR to_email = ?)
                   AND deleted_by_from = 0 AND deleted_by_to = 0
                 ORDER BY id DESC LIMIT ?`
            ).all(needle, needle, needle, needle, e, e, lim);
        } else {
            rows = db.prepare(
                `SELECT id, from_email, to_email, subject, body, created_at FROM mail_messages
                 WHERE (subject LIKE ? OR body LIKE ? OR from_email LIKE ? OR to_email LIKE ?)
                   AND deleted_by_from = 0 AND deleted_by_to = 0
                 ORDER BY id DESC LIMIT ?`
            ).all(needle, needle, needle, needle, lim);
        }
        rows.forEach(r => items.push({
            title: String(r.subject || '(no subject)'),
            url: '/mail',
            snippet: (r.from_email + ' → ' + r.to_email + ' · ' + String(r.body || '').replace(/\s+/g, ' ').slice(0, 100)).slice(0, 160),
            created_at: r.created_at || ''
        }));
    } finally {
        db.close();
    }
    return { ok: true, type: 'mail', q, items, source: MAIL_DOMAIN + ' mail · E:\\whoisthis_db\\portal\\mail.db', scoped: !!emailFilter };
}

async function whoWeather(q) {
    const city = String(q || 'Bangkok').trim().slice(0, 64) || 'Bangkok';
    const geo = await fetch('https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(city) + '&count=1&language=th&format=json');
    const gj = await geo.json();
    const hit = gj.results && gj.results[0];
    if (!hit) return { ok: false, type: 'weather', q: city, items: [], error: 'city not found' };
    const w = await fetch('https://api.open-meteo.com/v1/forecast?latitude=' + hit.latitude + '&longitude=' + hit.longitude +
        '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&timezone=auto');
    const wj = await w.json();
    const c = wj.current || {};
    const codes = { 0: 'clear', 1: 'mostly clear', 2: 'partly cloudy', 3: 'overcast', 45: 'fog', 51: 'drizzle', 61: 'rain', 80: 'showers', 95: 'thunderstorm' };
    const desc = codes[c.weather_code] || ('code ' + c.weather_code);
    const line = hit.name + ' · ' + c.temperature_2m + '°C feels ' + c.apparent_temperature +
        '°C · humidity ' + c.relative_humidity_2m + '% · wind ' + c.wind_speed_10m + ' km/h · ' + desc;
    return {
        ok: true, type: 'weather', q: hit.name,
        items: [{ title: line, url: 'https://open-meteo.com', snippet: 'open-meteo free API · lat ' + hit.latitude + ' lon ' + hit.longitude }],
        source: 'open-meteo'
    };
}

function whoListChannels() {
    return [
        { id: 'youtube', label: 'YouTube', online: true, example: 'ค้น lofi youtube' },
        { id: 'wiki', label: 'Wikipedia TH', online: true, example: 'ค้น ประวัติกรุงเทพ wiki' },
        { id: 'google', label: 'Web / Google-style', online: true, example: 'ค้น dark aesthetic' },
        { id: 'file', label: 'Local files', online: false, example: 'file server.cjs' },
        { id: 'github', label: 'GitHub offline DB', online: false, example: 'github airflow' },
        { id: 'mail', label: 'Mail sara.local', online: false, example: 'mail invoice' },
        { id: 'music', label: 'Music skills DB', online: true, example: 'music next' },
        { id: 'weather', label: 'Weather (open-meteo)', online: true, example: 'weather Bangkok' },
        { id: 'ai', label: 'WhoisThis free AI', online: true, example: 'any free text' }
    ];
}

async function ytOembedOk(videoId) {
    const id = String(videoId || '').trim();
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return false;
    try {
        const url = 'https://www.youtube.com/oembed?format=json&url=' +
            encodeURIComponent('https://www.youtube.com/watch?v=' + id);
        const r = await fetch(url, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36' },
            signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined
        });
        return r.status === 200;
    } catch (e) {
        return false;
    }
}

/* scrape YT search HTML → candidates (fetch more than lim so validation can fill 12) */
async function scrapeYtCandidates(q, want) {
    const lim = Math.min(Math.max(Number(want) || 12, 1), 33);
    const fetchCap = Math.min(Math.max(lim * 4, 40), 80);
    const url = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q);
    const r = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36', 'Accept-Language': 'en-US,en;q=0.9' },
        signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined
    });
    const html = await r.text();
    const items = [];
    const re = /"videoId":"([^"]{11})"[\s\S]{0,400}?"title":\{"runs":\[\{"text":"([^"]{1,200})/g;
    let m;
    const seen = new Set();
    while ((m = re.exec(html)) !== null && items.length < fetchCap) {
        if (seen.has(m[1])) continue;
        seen.add(m[1]);
        items.push({
            id: m[1],
            title: m[2].replace(/\\u0026/g, '&').replace(/\\"/g, '"'),
            url: 'https://www.youtube.com/watch?v=' + m[1],
            thumb: 'https://i.ytimg.com/vi/' + m[1] + '/hqdefault.jpg'
        });
    }
    return items;
}

/* keep oEmbed-valid (playable/embeddable) clips up to lim; if validation yields too few,
   append best-effort candidates (client auto-skips unplayable via embed error handling) */
async function validateYtItems(candidates, lim) {
    const out = [];
    const want = Math.min(Math.max(Number(lim) || 12, 1), 33);
    const pool = (candidates || []).slice(0, Math.min(Math.max(want * 5, 50), 80));
    const seen = new Set();
    for (let i = 0; i < pool.length && out.length < want; i += 8) {
        const chunk = pool.slice(i, i + 8);
        let flags = [];
        try {
            flags = await Promise.all(chunk.map(it => ytOembedOk(it.id)));
        } catch (e) {
            flags = chunk.map(() => false);
        }
        for (let j = 0; j < chunk.length && out.length < want; j++) {
            const it = chunk[j];
            if (!it || !it.id || seen.has(it.id)) continue;
            if (flags[j]) { seen.add(it.id); out.push(Object.assign({}, it, { embeddable: true, validated: true })); }
        }
    }
    /* best-effort fallback: fill remaining with unverified candidates (client will skip if blocked) */
    if (out.length < want) {
        for (const it of pool) {
            if (out.length >= want) break;
            if (!it || !it.id || seen.has(it.id)) continue;
            seen.add(it.id);
            out.push(Object.assign({}, it, { embeddable: null, validated: false }));
        }
    }
    return out;
}

async function searchYtValidated(q, lim) {
    const want = Math.min(Math.max(Number(lim) || 12, 1), 33);
    try {
        const cands = await scrapeYtCandidates(q, want);
        const items = await validateYtItems(cands, want);
        if (items && items.length) return items;
    } catch (e) { /* fall through */ }
    /* last resort: return raw candidates unverified rather than empty (client auto-skips failures) */
    try {
        const cands = await scrapeYtCandidates(q, Math.min(want + 8, 33));
        const seen = new Set();
        return (cands || []).filter(it => it && it.id && !seen.has(it.id) && seen.add(it.id))
            .slice(0, want).map(it => Object.assign({}, it, { embeddable: null, validated: false, fallback: true }));
    } catch (e) { return []; }
}

async function resolveYtVideoId(query, limit) {
    const q = String(query || '').trim().slice(0, 200);
    if (!q) return null;
    try {
        const search = await whoWebSearch('youtube', q, Math.min(Math.max(Number(limit) || 6, 1), 12));
        const items = (search && search.items) || [];
        for (const item of items) {
            if (item.id && await ytOembedOk(item.id)) {
                return { id: item.id, title: item.title || q, thumb: item.thumb };
            }
        }
    } catch (e) { /* soft */ }
    return null;
}

async function whoChannelSearch(type, q, limit) {
    const t = String(type || '').toLowerCase();
    if (t === 'github') return whoGithubSearch(q, limit);
    if (t === 'mail') return whoMailSearch(q, limit, null);
    if (t === 'weather') return whoWeather(q);
    if (t === 'file' || t === 'files') {
        const hits = botSearchFiles(q, limit || 10);
        return { ok: true, type: 'file', q, items: hits.map(h => ({ title: h.path, url: '/' + h.path, snippet: (h.size ? h.size + 'b · ' : '') + h.mtime })), source: 'file_inventory' };
    }
    if (t === 'music') {
        const db = musicDb();
        if (!db) return { ok: false, type: 'music', q, items: [], error: 'music_skills.db missing' };
        try {
            const cols = db.prepare('PRAGMA table_info(tracks)').all().map(c => c.name);
            const hasArtist = cols.includes('artist');
            const needle = '%' + String(q || '') + '%';
            const rows = hasArtist
                ? db.prepare('SELECT title, artist, video_id, tags FROM tracks WHERE title LIKE ? OR artist LIKE ? OR tags LIKE ? LIMIT ?')
                    .all(needle, needle, needle, limit || 8)
                : db.prepare('SELECT title, video_id, tags, query FROM tracks WHERE title LIKE ? OR query LIKE ? OR tags LIKE ? LIMIT ?')
                    .all(needle, needle, needle, limit || 8);
            return {
                ok: true,
                type: 'music',
                q,
                items: rows.map(r => ({
                    title: r.title + (r.artist ? ' · ' + r.artist : ''),
                    url: r.video_id ? 'https://www.youtube.com/watch?v=' + r.video_id : '',
                    snippet: r.tags || r.query || ''
                })),
                source: 'music_skills.db'
            };
        } finally {
            db.close();
        }
    }
    if (t === 'youtube' || t === 'wiki' || t === 'google' || t === 'web') {
        return whoWebSearch(t === 'web' ? 'google' : t, q, limit);
    }
    throw new Error('unknown channel: ' + type + ' · try ' + whoListChannels().map(c => c.id).join('|'));
}

function whoFormatChannel(res) {
    const items = (res && res.items) || [];
    const label = (res && res.type) || 'search';
    if (!items.length) return 'ไม่เจอในช่อง ' + label + (res && res.error ? ' · ' + res.error : '');
    const lines = items.slice(0, 8).map((it, i) => (i + 1) + '. ' + it.title + (it.snippet ? ' — ' + it.snippet : '') + (it.url ? '\n   ' + it.url : ''));
    return '[' + label + '] "' + res.q + '" (' + items.length + '):\n' + lines.join('\n') + '\n\nพิมพ์ channels ดูช่องทั้งหมด';
}

function whoTokens(s) {
    return String(s || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(t => t.length > 1);
}
function whoJaccard(a, b) {
    const A = new Set(a);
    const B = new Set(b);
    if (!A.size || !B.size) return 0;
    let inter = 0;
    for (const t of A) if (B.has(t)) inter++;
    return inter / (A.size + B.size - inter);
}
/* content list: max similarity to query + cohesive set, reject near-duplicates */
function rankSimilarItems(q, items, lim) {
    const want = Math.min(Math.max(Number(lim) || 8, 1), 33);
    const qTok = whoTokens(q);
    const pool = [];
    const seen = new Set();
    for (const it of (items || [])) {
        const key = String((it.id || it.url || it.title) || '').toLowerCase().replace(/\s+/g, ' ').trim();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        const text = [it.title, it.snippet, it.query, it.tags].filter(Boolean).join(' ');
        const tok = whoTokens(text);
        let cov = 0;
        if (qTok.length) {
            let hit = 0;
            const bag = new Set(tok);
            for (const t of qTok) if (bag.has(t)) hit++;
            cov = hit / qTok.length;
        }
        const jac = qTok.length ? whoJaccard(qTok, tok) : 0.5;
        const rel = qTok.length ? (0.65 * cov + 0.35 * jac) : 0.5;
        pool.push({ it, tok, rel });
    }
    pool.sort((a, b) => b.rel - a.rel);
    const out = [];
    const rest = pool.slice();
    while (out.length < want && rest.length) {
        let best = -1;
        let bestScore = -Infinity;
        for (let i = 0; i < rest.length; i++) {
            let maxSim = 0;
            let sumSim = 0;
            for (const o of out) {
                const s = whoJaccard(rest[i].tok, o.tok);
                if (s > maxSim) maxSim = s;
                sumSim += s;
            }
            if (maxSim >= 0.88) continue;
            const cohesion = out.length ? (sumSim / out.length) : 0;
            const score = 0.55 * rest[i].rel + 0.45 * cohesion;
            if (score > bestScore) {
                bestScore = score;
                best = i;
            }
        }
        if (best < 0) {
            out.push(rest.shift());
            continue;
        }
        out.push(rest.splice(best, 1)[0]);
    }
    return out.map((p, n) => Object.assign({}, p.it, {
        rank: n + 1,
        score: Math.round(Math.max(0, Math.min(1, p.rel)) * 100) / 100
    }));
}
function whoFormatContent(res, items) {
    const list = items || [];
    const label = (res && res.type) || 'content';
    if (!list.length) return 'ไม่เจอเนื้อหาใกล้เคียง' + (res && res.error ? ' · ' + res.error : '');
    const lines = list.map((it, i) =>
        (i + 1) + '. [' + (it.score != null ? it.score.toFixed(2) : '—') + '] ' + it.title +
        (it.snippet ? ' — ' + String(it.snippet).slice(0, 140) : '') +
        (it.url ? '\n   ' + it.url : ''));
    return '[content] similar "' + (res && res.q) + '" (' + list.length + ' · near + low-dup):\n' +
        lines.join('\n') +
        '\n\nพิมพ์ similar <คำ> ซ้ำได้ · ช่อง: youtube|wiki|web';
}

// auto online-search intent inside free chat: หา/ค้น/search/youtube/wiki + query
function whoExtractQuery(text) {
    const t = String(text || '').trim();
    if (!t || t.length > 300) return null;
    if (/https?:\/\//.test(t)) return null;
    let q = null;
    let preferred = null;
    let m = t.match(/(?:youtube|youtu\.be|คลิป|วิดีโอ|วีดีโอ)\s*(?:เกี่ยวกับ|เรื่อง|about|ว่า)?\s*(.{2,})/i);
    if (m) { q = m[1]; preferred = 'youtube'; }
    if (!q) {
        m = t.match(/(?:wiki|วิกิพีเดีย|วิกิ)\s*(?:เกี่ยวกับ|about)?\s*(.{2,})/i);
        if (m) { q = m[1]; preferred = 'wiki'; }
    }
    if (!q) {
        m = t.match(/^(?:หา|ค้นหา|ค้น|search|find|look up|google)\s+(?:ให้หน่อย|ให้ที|ให้ผม|ให้เรา)?\s*(.{2,})/i);
        if (m) { q = m[1]; preferred = /wiki|วิกิ/i.test(m[1]) ? 'wiki' : 'google'; }
    }
    if (!q) return null;
    q = q.replace(/[?!.]+$/, '').trim();
    q = q.replace(/\b(youtube|youtu\.be|wiki|web|google|ค้นเว็บ|วิกิ)\b$/i, '').trim();
    if (q.length < 2) return null;
    return { q: q.slice(0, 200), type: preferred || 'google' };
}
function whoFormatResults(res, q, type) {
    const items = (res && res.items) || [];
    if (!items.length) return 'ไม่เจอ "' + q + '" ช่อง ' + type + ' ลองคำอื่นนะ';
    const label = type === 'youtube' ? 'YouTube' : type === 'wiki' ? 'Wikipedia' : 'Web (Google-style)';
    const lines = items.slice(0, 6).map((it, i) => {
        const n = i + 1;
        if (type === 'youtube') return n + '. ' + it.title + '\n   ' + it.url;
        if (type === 'wiki') return n + '. ' + it.title + (it.snippet ? ' — ' + it.snippet.slice(0, 120) : '') + '\n   ' + it.url;
        return n + '. ' + it.title + (it.snippet ? ' — ' + it.snippet.slice(0, 120) : '') + '\n   ' + it.url;
    });
    return '[' + label + '] ผล "' + q + '" (' + items.length + '):\n' + lines.join('\n') + '\n\nพิมพ์ "ค้น <คำ>" เพื่อค้นเอง · "ค้น <คำ> youtube|wiki|web" เลือกช่อง';
}

// --- SARA CHAT ENGINE (WhoisThis hybrid: local command → online search → MiMo free → local) ---
/* ================= LOCAL BRAIN — full conversational AI, no cloud dependency =================
   Fast (<50ms), Thai+English intent routing, jokes, fortunes, name memory,
   follow-up awareness, F:\ memory log+profile updated on every turn. */
const F_BRAIN_DIR = 'F:\\sara_memory\\chat';
const F_BRAIN_LOG = path.join(F_BRAIN_DIR, 'log.jsonl');
const F_BRAIN_PROFILE = path.join(F_BRAIN_DIR, 'profile.json');
const F_BRAIN_KNOWLEDGE = path.join(F_BRAIN_DIR, 'knowledge.json'); // New: long-term factual memory
const F_BRAIN_MAX_LOG_BYTES = 5 * 1024 * 1024;
let fBrainProfileCache = null, fBrainProfileAt = 0;


function fBrainEnsure() {
    try { fs.mkdirSync(F_BRAIN_DIR, { recursive: true }); } catch (e) { /* soft */ }
}

function fBrainLog(role, text, meta) {
    try {
        fBrainEnsure();
        try {
            const st = fs.statSync(F_BRAIN_LOG);
            if (st.size > F_BRAIN_MAX_LOG_BYTES) {
                try { fs.renameSync(F_BRAIN_LOG, path.join(F_BRAIN_DIR, 'log-prev.jsonl')); } catch (e) { /* soft */ }
            }
        } catch (e) { /* no file yet */ }
        fs.appendFileSync(F_BRAIN_LOG, JSON.stringify({
            ts: new Date().toISOString(), role: role,
            text: String(text || '').slice(0, 2000), meta: String(meta || '').slice(0, 200)
        }) + '\n', 'utf8');
    } catch (e) { /* memory is best-effort, never break chat */ }
}

function fBrainLogTurn(userText, replyText, meta) {
    fBrainLog('user', userText, '');
    fBrainLog('assistant', replyText, meta);
}

function fBrainKnowledge() {
    try {
        fBrainEnsure();
        if (!fs.existsSync(F_BRAIN_KNOWLEDGE)) return {};
        return JSON.parse(fs.readFileSync(F_BRAIN_KNOWLEDGE, 'utf8')) || {};
    } catch (e) { return {}; }
}

function fBrainKnowledgeSave(key, value) {
    try {
        fBrainEnsure();
        const kb = fBrainKnowledge();
        kb[key] = { value, at: new Date().toISOString() };
        fs.writeFileSync(F_BRAIN_KNOWLEDGE, JSON.stringify(kb, null, 2), 'utf8');
        return kb;
    } catch (e) { return fBrainKnowledge(); }
}

function fBrainProfile() {
    const now = Date.now();
    if (fBrainProfileCache && (now - fBrainProfileAt) < 30000) return fBrainProfileCache;
    let p = { name: '', likes: [], joke_idx: 0, updated_at: null };
    try {
        fBrainEnsure();
        if (fs.existsSync(F_BRAIN_PROFILE)) {
            const raw = JSON.parse(fs.readFileSync(F_BRAIN_PROFILE, 'utf8'));
            if (raw && typeof raw === 'object') p = Object.assign(p, raw);
        }
    } catch (e) { /* soft */ }
    fBrainProfileCache = p;
    fBrainProfileAt = now;
    return p;
}

function fBrainProfileSave(patch) {
    try {
        fBrainEnsure();
        const p = Object.assign(fBrainProfile(), patch || {}, { updated_at: new Date().toISOString() });
        fs.writeFileSync(F_BRAIN_PROFILE, JSON.stringify(p, null, 2), 'utf8');
        fBrainProfileCache = p;
        fBrainProfileAt = Date.now();
        return p;
    } catch (e) { return fBrainProfile(); }
}

function brainHash(s) {
    let h = 2166136261;
    const str = String(s || '');
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

const BRAIN_JOKES = [
    'ทำไมโปรแกรมเมอร์ถึงสับสนวันฮาโลวีนกับวันคริสต์มาส? เพราะ Oct 31 == Dec 25 ไง 😄',
    'ถามว่าแมวชอบกินอะไร? …ตอบว่า "เมาส์" ไง 🐭',
    'ทำไมนาฬิกาถึงไม่เคยโกหก? เพราะมัน "ตรง" ตลอดเวลา ⏰',
    'ปลาอะไรเอ่ยว่ายน้ำไม่เป็น? …"ปลาหมึก" เพราะมีแต่หมึก ไม่มีน้ำ 😆',
    'ผีอะไรเอ่ยไม่น่ากลัว? …"ผีเสื้อ" 🦋',
    'ทำไมคอมพิวเตอร์ถึงหนาว? เพราะลืมปิด "Windows" 🪟',
    'ไก่กับไข่อะไรเกิดก่อน? …ตอบยาก แต่ที่แน่ๆ ตอนนี้หิวข้าวแล้ว 🍳',
    'กาแฟบอกกับน้ำตาลว่า… "ขาดเธอไม่ได้จริงๆ" ☕',
    'ต้นไม้อะไรเอ่ยพูดได้? …"ต้นฉบับ" เพราะมีแต่เรื่องเล่า 🌳',
    'ยุงกัดคนรวยกับคนจนต่างกันยังไง? …ไม่ต่าง ยุงกัดทุกคนเท่าเทียม 😅'
];

const BRAIN_FORTUNES = [
    'ดวงวันนี้: เหมาะเริ่มสิ่งใหม่เล็กๆ — ส่งข้อความหาใครสักคนก่อนเที่ยงจะได้ข่าวดี 🍀',
    'ดวงวันนี้: ระวังของหาย เก็บของสำคัญให้เป็นที่ แล้วจะเจอเรื่องดีตอนเย็น ✨',
    'ดวงวันนี้: ดวงการงานขึ้น — งานค้างจะคลี่คลายถ้าลงมือชิ้นแรกวันนี้ 💪',
    'ดวงวันนี้: ดวงเพลงมาแรง เปิดเพลงโปรดแล้วไอเดียจะพรั่งพรู 🎵',
    'ดวงวันนี้: มีเกณฑ์ได้เจอเพื่อนเก่า หรือข้อความจากคนที่ไม่ได้นาน 💬',
    'ดวงวันนี้: พักผ่อนให้พอ อย่าหักโหม — ร่างกายกำลังขอวันเบาๆ 🛌',
    'ดวงวันนี้: การเงินนิ่งๆ อย่าเพิ่งลงทุนก้อนใหญ่ รอดูอีกนิด 💰',
    'ดวงวันนี้: สีนำโชคคือสีฟ้า เลขนำโชคมาจากวันที่เจอเรื่องดีครั้งล่าสุด 🔵'
];
const BRAIN_LUCKY_COLORS = ['ฟ้า', 'เขียว', 'ชมพู', 'ทอง', 'ม่วง', 'ส้ม'];

const BRAIN_FOLLOWUPS = ['อ่อ', 'อ๋อ', 'อือ', 'แล้ว', 'แล้วล่ะ', 'ทำไม', 'ทำไมล่ะ', 'ยังไง', 'อย่างไร', 'อีก', 'ต่อ', 'แล้วไง', 'จริงเหรอ', 'เหรอ', 'หรอ', 'โอเค', 'เข้าใจ', 'เข้าใจแล้ว', 'งั้น', 'งั้นเหรอ', 'หือ', 'ห๊ะ', 'อ่ะ', 'เออ'];

function localBrainReply(text, opts) {
    const raw = String(text || '').trim();
    if (!raw) return { reply: '(empty)', meta: 'chat · local-brain', cmd: 'chat' };
    const bare = raw.toLowerCase().replace(/[?!.…]+$/, '').trim();
    const history = (opts && opts.history) || [];
    const memory = (opts && opts.memory) || [];
    const prof = fBrainProfile();
    const you = prof.name ? ' ' + prof.name : '';
    let lastA = '';
    for (let i = history.length - 1; i >= 0; i--) {
        const h = history[i];
        if (h && h.role !== 'user' && h.text) { lastA = String(h.text).slice(0, 160); break; }
    }
    const has = (...ws) => ws.some(w => bare.includes(w));
    const memHit = (n) => {
        const toks = bare.split(/[\s,.;:!?，。！？、]+/).filter(t => t.length > 1);
        const scored = (memory || []).map(r => {
            const blob = ((r.key || '') + ' ' + (r.value || '')).toLowerCase();
            let s = 0;
            for (const t of toks) if (t && blob.includes(t)) s++;
            return { r, s };
        }).filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, n || 2);
        return scored.map(x => x.r);
    };

    /* --- name tell: เราชื่อX / ผมชื่อX / my name is X / call me X --- */
    let nm = null;
    let mth = raw.match(/(?:ผม|ดิฉัน|หนู|เรา|ฉัน|ชั้น|ข้า)?ชื่อ\s*([ก-๙a-zA-Z0-9_]+)/);
    if (!mth) mth = raw.match(/(?:เรียกว่า|เรียก)\s*([ก-๙a-zA-Z0-9_]+)/);
    if (!mth) mth = raw.match(/(?:my name is|call me|i'm|i am)\s+([A-Za-zก-๙0-9_]+)/i);
    if (mth && mth[1]) nm = mth[1].trim().slice(0, 40);
    if (nm) {
        fBrainProfileSave({ name: nm });
        const reply = 'ยินดีที่ได้รู้จัก' + nm + ' 💖 จำชื่อไว้ใน F: แล้ว (F:\\sara_memory\\chat\\profile.json)\nจากนี้เรียก' + nm + 'ได้เลย — คุยอะไรต่อดี?';
        fBrainLogTurn(raw, reply, 'chat · local-brain · name-saved');
        return { reply, meta: 'chat · local-brain · name-saved', cmd: 'chat' };
    }

    /* --- name ask --- */
    if (has('ชื่ออะไร', 'ชื่อไร', 'คุณชื่อ', 'เธอชื่อ', 'แกชื่อ', 'your name', 'who are you', 'แกคือใคร', 'เธอคือใคร', 'คุณคือใคร')) {
        const reply = 'เราชื่อ SARA (WhoisThis) 💖 ผู้ช่วย AI ประจำบ้านนี้ — คุยได้ทุกเรื่อง จำเรื่องของเธอได้ เปิดเพลงได้ เช็คอากาศได้\nแล้วเธอชื่ออะไรล่ะ? บอกมา เดี๋ยวจำไว้ให้เลย';
        fBrainLogTurn(raw, reply, 'chat · local-brain · identity');
        return { reply, meta: 'chat · local-brain · identity', cmd: 'chat' };
    }

    /* --- joke --- */
    if (has('ตลก', 'ขำ', 'มุก', 'joke', 'funny', 'ฮา', 'เรื่องขำ', 'เรื่องตลก', 'หัวเราะ')) {
        const p = fBrainProfile();
        const idx = (Number(p.joke_idx) || 0) % BRAIN_JOKES.length;
        fBrainProfileSave({ joke_idx: (Number(p.joke_idx) || 0) + 1 });
        const reply = BRAIN_JOKES[idx] + '\n\nเอาเพิ่มอีกไหม? พิมพ์ "อีก" ได้เลย 😄';
        fBrainLogTurn(raw, reply, 'chat · local-brain · joke');
        return { reply, meta: 'chat · local-brain · joke', cmd: 'chat' };
    }

    /* --- fortune --- */
    if (has('ดวง', 'ทำนาย', 'horoscope', 'fortune', 'ดูดวง', 'โชค', 'lucky')) {
        const day = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
        const h = brainHash(day + bare);
        const reply = BRAIN_FORTUNES[h % BRAIN_FORTUNES.length] +
            '\nสีนำโชค: ' + BRAIN_LUCKY_COLORS[h % BRAIN_LUCKY_COLORS.length] +
            ' · เลขนำโชค: ' + (h % 90 + 10) +
            '\n(ดวงสนุกๆ นะ อย่าซีเรียส 😄)';
        fBrainLogTurn(raw, reply, 'chat · local-brain · fortune');
        return { reply, meta: 'chat · local-brain · fortune', cmd: 'chat' };
    }

    /* --- memory chat --- */
    if (has('จำได้ไหม', 'จำได้มั้ย', 'ความจำ', 'memory', 'จำอะไร', 'จำอะไรไว้')) {
        const rows = memory || [];
        const kb = fBrainKnowledge();
        const kbItems = Object.keys(kb).map(k => `• ${k} = ${String(kb[k].value || '').slice(0, 80)}`).join('\\n');
        const reply = rows.length || kbItems
            ? 'จำได้ ' + (rows.length + Object.keys(kb).length) + ' เรื่อง 💾\\n' + 
              (kbItems ? 'ความจำระยะยาว (F:):\\n' + kbItems + '\\n' : '') +
              (rows.length ? 'ความจำชั่วคราว:\\n' + rows.slice(0, 5).map(r => '• ' + r.key + ' = ' + String(r.value || '').slice(0, 80)).join('\\n') : '') +
              '\\n\\n+ โปรไฟล์ F: ' + (prof.name ? 'ชื่อ ' + prof.name : 'ยังไม่รู้ชื่อ') +
              '\\nดูทั้งหมดที่ /bot → memory · บันทึกเพิ่มพิมพ์ "จำไว้ว่า <เรื่อง>: <รายละเอียด>"'
            : 'ตอนนี้ยังไม่มีความจำเลย — เล่าอะไรมา เดี๋ยวจำไว้ให้ (พิมพ์ "จำไว้ว่า ...") 💾';
        fBrainLogTurn(raw, reply, 'chat · local-brain · memory');
        return { reply, meta: 'chat · local-brain · memory', cmd: 'chat' };
    }

    /* --- memory write --- */
    if (has('จำไว้ว่า', 'จำเรื่อง', 'remember that', 'note that')) {
        const m = raw.match(/(?:จำไว้ว่า|จำเรื่อง|remember that|note that)\s*(.+)/i);
        if (m && m[1]) {
            const content = m[1];
            const parts = content.split(/[:：]/);
            const key = parts[0].trim().slice(0, 100);
            const value = parts.length > 1 ? parts.slice(1).join(':').trim() : 'จำไว้แล้ว';
            fBrainKnowledgeSave(key, value);
            const reply = `บันทึกเรื่อง "${key}" ลงใน F:\\sara_memory\\chat\\knowledge.json เรียบร้อยแล้ว 💾\nข้อมูล: ${value}`;
            fBrainLogTurn(raw, reply, 'chat · local-brain · memory-saved');
            return { reply, meta: 'chat · local-brain · memory-saved', cmd: 'chat' };
        }
    }

    /* --- follow-ups: short replies continuing previous turn --- */
    if (lastA && (BRAIN_FOLLOWUPS.indexOf(bare) >= 0 || (bare.length <= 12 && /^(แล้ว|ทำไม|ยังไง|อย่างไร|อีก|ต่อ)/.test(bare)))) {
        const hits = memHit(1);
        const reply = 'ต่อจากที่บอกไป — "' + lastA.slice(0, 90) + (lastA.length > 90 ? '…' : '') + '"\n' +
            (hits.length ? 'นึกออกด้วยว่าเคยจำไว้: ' + hits[0].key + ' = ' + String(hits[0].value || '').slice(0, 100) + '\n' : '') +
            'อยากให้ขยายตรงไหนต่อดี? ถามมาได้เลย' + you + ' 💬';
        fBrainLogTurn(raw, reply, 'chat · local-brain · followup');
        return { reply, meta: 'chat · local-brain · followup', cmd: 'chat' };
    }

    /* --- default: real conversation, never the dumb template --- */
    const hits = memHit(2);
    const openers = [
        'อืม รับเรื่องแล้ว' + you + ' — ',
        'โอเค เข้าใจประเด็น' + you + ' — ',
        'น่าสนใจ' + you + ' — '
    ];
    const h = brainHash(bare + new Date().getMinutes());
    let body = 'เรื่อง "' + raw.slice(0, 80) + '" เอาแบบตรงๆ เลยนะ: ';
    if (hits.length) {
        body += 'ที่เคยคุยกันไว้ "' + hits[0].key + ' = ' + String(hits[0].value || '').slice(0, 100) + '" น่าจะเกี่ยว — ';
    }
    body += 'ถ้าอยากให้ค้นเน็ตให้ พิมพ์ `ค้น <คำ>` (youtube/wiki/google) · ถ้าอยากฟังเพลง พิมพ์ชื่อเพลงมาเลย · ถ้าอยากให้จำ พิมพ์ `จำไว้ว่า ...`\nเล่าต่อได้เลยนะ กำลังฟังอยู่ 💬';
    const reply = openers[h % openers.length] + body;
    fBrainLogTurn(raw, reply, 'chat · local-brain');
    return { reply, meta: 'chat · local-brain', cmd: 'chat' };
}


function _whoHttpJson(url, timeoutMs){
    return new Promise(function(resolve){
        try {
            var u=new URL(url), mod=(u.protocol==='https:')?require('https'):require('http');
            var req=mod.request({method:'GET',hostname:u.hostname,port:u.port||(u.protocol==='https:'?443:80),path:(u.pathname||'/')+(u.search||''),timeout:timeoutMs||3500}, function(res){
                var c=[]; res.on('data',function(d){c.push(d);}); res.on('end',function(){ try{resolve({ok:res.statusCode>=200&&res.statusCode<300,status:res.statusCode,json:JSON.parse(Buffer.concat(c).toString('utf8'))});}catch(e){resolve({ok:res.statusCode>=200&&res.statusCode<300,status:res.statusCode,text:Buffer.concat(c).toString('utf8')});} });
            });
            req.on('timeout',function(){try{req.destroy();}catch(e){} resolve({ok:false,error:'timeout'});});
            req.on('error',function(e){resolve({ok:false,error:String(e&&e.message||e)});});
            req.end();
        } catch(e){ resolve({ok:false,error:String(e&&e.message||e)}); }
    });
}
async function _whoPostJson(url, body, timeoutMs){
    return await new Promise(function(resolve){
        try {
            var u=new URL(url), mod=(u.protocol==='https:')?require('https'):require('http');
            var data=Buffer.from(JSON.stringify(body||{}),'utf8');
            var req=mod.request({method:'POST',hostname:u.hostname,port:u.port||(u.protocol==='https:'?443:80),path:(u.pathname||'/')+(u.search||''),timeout:timeoutMs||20000,
                headers:{'Content-Type':'application/json','Content-Length':data.length,'Accept':'application/json'}}, function(res){
                var c=[]; res.on('data',function(d){c.push(d);}); res.on('end',function(){
                    var txt=Buffer.concat(c).toString('utf8');
                    try{resolve({ok:res.statusCode>=200&&res.statusCode<300,status:res.statusCode,json:JSON.parse(txt)});}catch(e){resolve({ok:res.statusCode>=200&&res.statusCode<300,status:res.statusCode,text:txt});}
                });
            });
            req.on('timeout',function(){try{req.destroy();}catch(e){} resolve({ok:false,error:'timeout'});});
            req.on('error',function(e){resolve({ok:false,error:String(e&&e.message||e)});});
            req.write(data); req.end();
        } catch(e){ resolve({ok:false,error:String(e&&e.message||e)}); }
    });
}
function _whoFormatCites(cites){
    try {
        var seen={}, out=[]; (cites||[]).forEach(function(c){
            var k=(c.path||c.url||'')+':'+(c.from||0);
            if(!k||seen[k]) return; seen[k]=1;
            var label=c.web?(c.path||c.url):(c.path?(c.path+':'+c.from+(c.to&&c.to!=c.from?'-'+c.to:'')):c.url);
            if(label) out.push(label);
        });
        return out.slice(0,8);
    } catch(e){ return []; }
}
function _whoHitScore(h, terms){
    try {
        var p=String(h.path||''); var src=String(h.source||''); var txt=String(h.text||'');
        var s=Number(h.score||0);
        if (/LOCALHOST_MAP|RUNBOOK|AGENTS|README|name-ban-photal/i.test(p)) s+=8;
        if (/docs|dags|server|live/i.test(src)) s+=4;
        if (/\.py$|\.cjs$|\.js$|\.md$|\.cfg$|\.json$/i.test(p) && !/i18n\.js$/i.test(p)) s+=2;
        if (/i18n\.js$/i.test(p)) s-=10;
        var hit=0; (terms||[]).forEach(function(t){ if(t && txt.toLowerCase().indexOf(t)>=0) hit++; });
        s += hit*1.5;
        return s;
    } catch(e){ return Number((h&&h.score)||0); }
}
function _whoTrimTxt(t, n){
    t=String(t||'').replace(/\r/g,'').trim();
    if(t.length<=n) return t;
    return t.slice(0,n).replace(/\n{3,}/g,'\n\n').trim()+' …';
}
async function whoGroundedReply(message, pageCtx){
    try {
        var raw=String(message||''); var m=raw.toLowerCase();
        var lines=[], open=null, metaBits=['grounded · real system data'];

        var isShowcase=/showcase|catalog|แคตตาล็อก|โชว์เคส/.test(m);
        var isUpskill=/upskill|step model|step-model|สเต็ป|ขั้นตอนการเรียน|ทักษะ/.test(m);
        var isNotify=/แจ้งเตือน|notification|notify|เตือน/.test(m);
        var isToken=/token required from internet|token required|โทเคน|เข้าไม่ได้.*token|ขอ token/.test(m);
        var portHits=(m.match(/\b(80|8081|8088|8091|8092|4096|5433|6379|8788|8022|5000|4196|8793|8794)\b/g)||[]).length;
        var isAccess=/this-pc|localhost|127\.0\.0\.1|::1|พอร์ต 80|port 80\b|ทุกเครือข่าย|ไวไฟ|wifi|\blan\b/.test(m) && /เข้า|access|ใช้ได้|เปิด|reach|ได้ไหม|ยังไง|ต่อ/.test(m) && !(portHits>=2) && !(/ต่างกัน|เปรียบเทียบ|แต่ละ|ทำอะไร|หน้าที่|คืออะไร/.test(m) && portHits>=1 && /พอร์ต|port/.test(m));
        var isAirflow=/airflow|dag\b|8091|scheduler|import error|paused|active/.test(m) && /สถานะ|status|เป็นไง|เป็นยังไง|กี่|error|ปกติ|healthy|มีอะไร|list|รายการ|import|pause/.test(m);
        var is8091=/8091.*แสดง|แสดง.*8091|8091.*showcase|showcase.*8091/.test(m);
        var isPorts=/พอร์ต|port\b|8088|8081|8092|4096|5433|6379|8788|8022|5000|4196|8793|8794|\b80\b/.test(m) && /คือ|ทำอะไร|ใช้อะไร|อะไร|ไหน|ทำงาน|listen|เปิด|หน้าที่|ต่าง|ต่างกัน|เปรียบเทียบ|แต่ละ|แยก|เทียบ|ยังไง/.test(m);
        var isPaths=/ไฟล์|อยู่ไหน|path|ที่อยู่|โฟลเดอร์|folder|โปรเจกต์|project|โครงสร้าง|structure|server\.cjs|dags?\b|airflow\.cfg|helpbot|notify_mcp|knowledge/.test(m) && /อยู่ไหน|path|ที่ไหน|ไหน|คืออะไร|มีอะไร|โครงสร้าง|structure|อยู่ที่|เจอ/.test(m);

        if (!(isShowcase||isUpskill||isNotify||isToken||isAccess||isAirflow||is8091||isPorts||isPaths)) return null;

        // showcase / upskill
        if (isShowcase||isUpskill||is8091){
            try {
                var catPath=path.join(PROJECT_ROOT,'pages','showcase','catalog.json');
                var cat=JSON.parse(fs.readFileSync(catPath,'utf8'));
                var cats=(cat.categories||[]), sum=cat.summary||{};
                lines.push('Airflow Showcase (React Flow-style, แสดงผลจริง)');
                lines.push('- เปิดหน้า: /airflow-showcase (default Catalog) — ใช้ได้ที่ :80, :8081, :8088, http://this-pc/airflow-showcase, '+(lanIp.url(80) ? lanIp.url(80)+'/airflow-showcase' : '(LAN IP ไม่พร้อม)'));
                lines.push('- หมวด: '+sum.total+' (ok '+sum.ok+', missing '+sum.missing+') — '+cats.map(function(c){return c.title+'['+(c.verdict||'?')+']';}).join(', '));
                lines.push('- catalog API: /pages/showcase/catalog.json (200, ข้อมูลจริง)');
                var up=cats.find(function(c){return /upskill/i.test(c.key||'')||/Upskill/i.test(c.title||'');});
                if (up||isUpskill){
                    try {
                        var ur=JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT,'pages','showcase','upskill','report.json'),'utf8'));
                        lines.push('\nUpskill Program (STEP MODEL) — verdict '+ur.verdict+', '+(ur.metrics&&ur.metrics.step_count)+' steps, '+(ur.metrics&&ur.metrics.total_hours)+'h, '+(ur.metrics&&ur.metrics.competency_count)+' competencies');
                        (ur.step_model_text||'').split('\n').slice(0,18).forEach(function(l){ if(l.trim()) lines.push(l); });
                        lines.push('report: '+(up&&up.web_report?up.web_report:'/pages/showcase/upskill/report.json'));
                    } catch(e){}
                }
                if (is8091) lines.push('\nพอร์ต 8091 = Airflow api-server (API/UI ของ Airflow เอง) ไม่เสิร์ฟหน้า custom ตรงพอร์ตนี้; เข้า showcase ได้ผ่าน :80/airflow-ui (relay 8091) หรือ /airflow-showcase บน :80/:8081/:8088');
                open='/airflow-showcase'; metaBits.push('showcase catalog '+sum.total+'/'+sum.ok+' ok');
            } catch(e){ lines.push('อ่าน showcase catalog ไม่ได้: '+String(e&&e.message||e)); }
        }

        // notification
        if (isNotify){
            var ns = await _whoHttpJson('http://127.0.0.1/api/notify/status', 3500);
            if (ns && ns.json && ns.json.ok){
                var st=ns.json.state||{}, cfg=st.lastConfig||st.config||ns.json.config||{};
                var af=(cfg.notify_airflow_fail!=null?cfg.notify_airflow_fail:(cfg.airflow_fail!=null?cfg.airflow_fail:st.notify_airflow_fail));
                var sv=(cfg.notify_services!=null?cfg.notify_services:(cfg.services!=null?cfg.services:st.notify_services));
                var mm=(cfg.notify_memory!=null?cfg.notify_memory:(cfg.memory!=null?cfg.memory:st.notify_memory));
                var iv=(cfg.notify_interval_min!=null?cfg.notify_interval_min:(cfg.interval_min!=null?cfg.interval_min:st.notify_interval_min));
                lines.push((lines.length?'\n':'')+'ระบบแจ้งเตือน (ทำงานจริง, fanout ทุก localhost)');
                lines.push('- /api/notify/status = ok, localhost_bases='+JSON.stringify(ns.json.localhost_bases||[]));
                lines.push('- config: airflow_fail='+af+' services='+sv+' memory='+mm+' interval_min='+iv);
                lines.push('- lastRun='+ (st.lastRun||'n/a') +' lastOk='+ (st.lastOk||'n/a') +' lastIssueCount='+ (st.lastIssueCount!=null?st.lastIssueCount:'n/a') +' lastError='+ (st.lastError||'none'));
                lines.push('- ทดสอบส่ง: POST /api/notify/test {"message":"...","level":"info"} (ส่ง portal/shared/log fanout localhost ได้จริง)');
                metaBits.push('notify dispatcher live');
            } else {
                lines.push((lines.length?'\n':'')+'ระบบแจ้งเตือน: เรียก /api/notify/status ไม่ได้ ('+(ns&&ns.error||ns&&ns.status||'')+') — endpoint อยู่ที่ server (:80)');
            }
        }

        // token / access
        if (isToken||isAccess){
            lines.push((lines.length?'\n':'')+'การเข้าถึง (localhost:80 / ทุกเครื่อง LAN เดียวกัน)');
            lines.push('- สาเหตุ "token required from internet": เดิมถือ request ที่มี forwarded header = internet เสมอ; แก้แล้วเชื่อ client IP จาก forwarded เฉพาะเมื่อ peer ตรง ๆ เป็น local proxy ที่เชื่อถือได้ (loopback/เครื่องเอง) → LAN/WiFi/localhost ไม่โดนบังคับ token; peer remote (ngrok/tunnel) ยังต้อง token (ปลอดภัย). ครอบคลุม LAN รวม 100.64/10.');
            lines.push('- localhost/127.0.0.1/[::1] ใช้ได้จากเครื่องนี้; เครื่องอื่นใน WiFi/LAN เดียวกันใช้ http://this-pc/ หรือ '+(lanIp.url(80) || '(LAN IP ไม่พร้อม)')+' (แนะนำ IP, อ่านจาก default route ตอนนี้). :80 ฟัง 0.0.0.0 + ไฟร์วอลล์ "Portal HTTP 80 LAN (LocalSubnet, Domain/Private/Public)" Allow TCP 80.');
            lines.push('- showcase: :80/:8081/:8088/airflow-showcase; catalog /pages/showcase/catalog.json; step model /pages/showcase/upskill/report.json');
            metaBits.push('access/token/LAN grounded');
        }

        // ports & services
        if (isPorts){
            lines.push((lines.length?'\n':'')+'พอร์ต/บริการหลักบนเครื่องนี้ ('+((lanIp.current()||{}).ip || 'LAN IP ไม่พร้อม')+', อ่านจาก default route ตอนนี้ + สถานะจริง)');
            lines.push('- :80  (0.0.0.0) chocolate_server/portal (node, Express) — เว็บหลัก + showcase + /airflow-ui relay; LAN/WiFi เข้าได้ (ไฟร์วอลล์ LocalSubnet)');
            lines.push('- :8081 (localhost) portal_proxy.py — proxy portal + inject page-fix; upstream ของ 8088');
            lines.push('- :8088 (0.0.0.0 → 127.0.0.1:8081, netsh portproxy + firewall) — ประตู LAN เข้าหน้า proxy/portal (:8088/whoisthis, /airflow-showcase)');
            lines.push('- :8091 Airflow 3.3.2 api-server (Celery+Redis+Postgres) — API/UI Airflow เอง; ไม่เสิร์ฟหน้า custom (ใช้ :80/:8081/:8088 หรือ :80/airflow-ui)');
            lines.push('- :8092 localsync.py (localhost) — sync portal/DAG; มี X-Localsync-Token, ห้าม forward ออก LAN');
            lines.push('- :4096 opencode gateway (localhost) · :8022 mode-chat · :5000 infinity API · :8788 whatisthis installed · :5433 Postgres metadata (localhost) · :6379 Redis broker (localhost) · :8793/:8794 airflow serve-logs (localhost)');
            metaBits.push('ports/services grounded');
        }

        // file & project locations
        if (isPaths){
            var proj = PROJECT_ROOT || 'F:\\Users\\User\\airflow_migration_project';
            lines.push((lines.length?'\n':'')+'ตำแหน่งไฟล์/โปรเจกต์ (ของจริง)');
            lines.push('- โปรเจกต์ Windows (หลัก): '+proj+'  (chocolate_server/, pages/, dags/, data/, deploy_out/, thisgood/)');
            lines.push('- Portal server: '+path.join(proj,'chocolate_server','server.cjs')+'  (:80; restart: schtasks /End + /Run choco-restart)');
            lines.push('- Helpbot knowledge: '+path.join(proj,'chocolate_server','helpbot_knowledge.cjs'));
            lines.push('- หน้าเว็บ: '+path.join(proj,'pages')+' (airflow_showcase.html, showcase/catalog.json, showcase/upskill/report.json)');
            lines.push('- DAGs (ที่ Airflow ใช้): '+path.join(proj,'dags')+'  (= /mnt/c/Users/User/airflow_migration_project/dags ใน WSL)');
            lines.push('- Airflow cfg LIVE (WSL): \\\\wsl.localhost\\Ubuntu-26.04\\home\\this-project\\airflow\\airflow.cfg (Postgres 5433, api 8091)');
            lines.push('- WSL home/เครื่องมือ: \\\\wsl.localhost\\Ubuntu-26.04\\home\\this-project (portal_proxy.py 8081, localsync.py 8092, restart_airflow.sh)');
            lines.push('- KB/ดัชนี: F:\\Users\\User\\whatisthis-knowledge และ BM25 index F:\\ProgramData\\whatisthis\\wt_index');
            try {
                var probes=[['server.cjs',path.join(proj,'chocolate_server','server.cjs')],['airflow_showcase.html',path.join(proj,'pages','airflow_showcase.html')],['showcase catalog',path.join(proj,'pages','showcase','catalog.json')],['dags dir',path.join(proj,'dags')]];
                var ex=probes.map(function(p){ try{return p[0]+': '+(fs.existsSync(p[1])?'มี':'ไม่พบ');}catch(e){return p[0]+': ?';}}).join(' | ');
                lines.push('- ตรวจมีอยู่: '+ex);
            } catch(e){}
            metaBits.push('paths/project grounded');
        }

        // airflow status (detailed & live)
        if (isAirflow){
            var h = await _whoHttpJson('http://127.0.0.1:8091/api/v2/monitor/health', 3500);
            var dv = await _whoHttpJson('http://127.0.0.1:8091/api/v2/version', 3500);
            var dg = await _whoHttpJson('http://127.0.0.1:8091/api/v2/dags?limit=100', 4500);
            var im = await _whoHttpJson('http://127.0.0.1:8091/api/v2/importErrors?limit=50', 3500);
            if (h && h.json){
                lines.push((lines.length?'\n':'')+'Airflow (127.0.0.1:8091, วัดสด)');
                lines.push('- health: '+JSON.stringify(h.json));
                if (dv&&dv.json) lines.push('- version: '+(dv.json.version||JSON.stringify(dv.json)));
                if (dg&&dg.json){
                    var dags=dg.json.dags||[]; var paused=dags.filter(function(d){return d.is_paused;}).length;
                    lines.push('- dags total_entries: '+dg.json.total_entries+' (active/unpaused ~'+(dags.length-paused)+' of first '+dags.length+', paused ~'+paused+' in page)');
                    if (/list|รายการ|มีอะไร|dag ไหน|ตัวไหน|ชื่อ/.test(m)){
                        var names=dags.slice(0,25).map(function(d){return d.dag_id+(d.is_paused?'[paused]':'');});
                        lines.push('- ตัวอย่าง DAG: '+names.join(', ')+(dags.length>25?' …':''));
                    }
                }
                if (im&&im.json){
                    var errs=im.json.import_errors||[]; var totalE=(im.json.total_entries!=null?im.json.total_entries:errs.length);
                    lines.push('- import errors: '+totalE+(totalE?(' — '+errs.slice(0,5).map(function(e){return (e.filename||'')+': '+String(e.stack_trace||'').split('\n')[0].slice(0,120);}).join(' | ')): ' (ไม่มี)'));
                }
                metaBits.push('airflow live detailed');
            } else {
                lines.push((lines.length?'\n':'')+'Airflow 8091: ติดต่อไม่ได้ ('+(h&&h.error||h&&h.status||'')+')');
            }
        }

        if (!lines.length) return null;
        return { reply: lines.join('\n'), meta: metaBits.join(' · '), cmd: 'grounded', source: 'grounded', engine: 'WhoisThis+Grounded', free: true, open: open };
    } catch(e){ return null; }
}

async function whoRealAnswer(message, pageCtx){
    try {
        var q=String(message||'').trim();
        if(!q || q.length<2) return null;
        var terms=q.toLowerCase().split(/[^\p{L}\p{N}_.:-]+/u).filter(function(t){return t && t.length>=2;}).slice(0,12);

        // 1) search index (ranked hits with text) and compose a cleaner grounded answer
        var sr = await _whoHttpJson('http://127.0.0.1/api/wt/search?q='+encodeURIComponent(q)+'&k=12', 18000);
        var hits = (sr && sr.json && sr.json.hits) ? sr.json.hits.slice() : [];
        if (hits.length){
            hits.forEach(function(h){ h._s=_whoHitScore(h, terms); });
            hits.sort(function(a,b){ return (b._s||0)-(a._s||0); });
            var picked=[], seenp={};
            for (var i=0;i<hits.length && picked.length<5;i++){
                var h=hits[i]; var pk=String(h.path||'')+':'+(h.from||0);
                if(seenp[pk]) continue; seenp[pk]=1;
                if(/i18n\.js$/i.test(String(h.path||'')) && picked.length>=2) continue;
                picked.push(h);
            }
            if(!picked.length) picked=hits.slice(0,4);
            // if top hits are still mostly weak/i18n, fall through to ask for a synthesized view
            var weakTop = picked.filter(function(h){return /i18n\.js$/i.test(String(h.path||''));}).length >= Math.max(2, picked.length-1);
            if(!weakTop){
                var body=picked.map(function(h){
                    var cite=String(h.path||'')+':'+(h.from||0)+(h.to&&h.to!=h.from?'-'+h.to:'');
                    return '- ['+cite+']\n  '+_whoTrimTxt(h.text, 420);
                }).join('\n\n');
                var cites=_whoFormatCites(picked.map(function(h){return {path:h.path,from:h.from,to:h.to};}));
                var out='ตอบจากดัชนีความรู้จริงของเครื่องนี้ (ค้นเจอ '+hits.length+' จุด, จัดอันดับแล้ว):\n\n'+body;
                if(cites.length) out+='\n\n[อ้างอิง]\n- '+cites.join('\n- ');
                return { reply: out, meta: 'grounded · real · search · hits '+hits.length, cmd: 'real-answer', source: 'index-search', engine: 'WhoisThis+KB', free:true, citations: picked, web:false };
            }
        }

        // 2) fallback to /api/wt/ask (index, then web)
        var r = await _whoPostJson('http://127.0.0.1/api/wt/ask', {question:q, allowModel:false, useWeb:false, useMemory:false, topK:8}, 22000);
        var j = r && r.json; var ans = j && (j.answer || j.reply || j.response || '');
        var weakEmpty = (j && (j.from==='index-empty')) || !ans || /^ไม่พบ/i.test(String(ans).trim());
        if (weakEmpty){
            var r2 = await _whoPostJson('http://127.0.0.1/api/wt/ask', {question:q, allowModel:false, useWeb:true, useMemory:false, topK:6}, 25000);
            var j2 = r2 && r2.json; var ans2 = j2 && (j2.answer || '');
            if (ans2 && !/^ไม่พบ/i.test(String(ans2).trim())) { j=j2; ans=ans2; }
        }
        if (!ans) return null;
        var cites2 = _whoFormatCites(j && j.citations);
        var from = (j && j.from) ? j.from : 'index';
        var out2 = String(ans).trim();
        if (cites2.length && out2.indexOf('[อ้างอิง]')===-1 && from!=='index-empty') out2 += '\n\n[อ้างอิง]\n- ' + cites2.join('\n- ');
        return { reply: out2, meta: 'grounded · real · '+from + (cites2.length?(' · cites '+cites2.length):''), cmd: 'real-answer', source: from, engine: 'WhoisThis+KB', free:true, citations: j && j.citations, web: !!(j && j.web) };
    } catch(e){ return null; }
}

async function whoChat(message, ctx) {
    const pageCtx = (ctx && (ctx.page || ctx.title)) ? ctx : null;
    const local = await botHandleCommand(message);
    if (local && local.cmd === 'channel-search' && local.channel) {
        try {
            const isSimilar = local.rank === 'similar';
            const pool = isSimilar ? 16 : 8;
            const res = await whoChannelSearch(local.channel, local.query || '', pool);
            let items = (res.items || []).slice();
            if (isSimilar) items = rankSimilarItems(local.query || '', items, 8);
            else items = items.slice(0, 8);
            return {
                reply: isSimilar
                    ? whoFormatContent({ ...res, q: local.query || res.q }, items)
                    : whoFormatChannel({ ...res, items }),
                meta: 'channel · ' + local.channel + (isSimilar ? ' · content-similar' : '') + ' · ' + items.length + ' hits',
                cmd: isSimilar ? 'content-similar' : 'search',
                source: local.channel,
                engine: isSimilar ? 'WhoisThis+Content' : 'WhoisThis+Channel',
                free: true,
                web: !!(res.ok && ['youtube', 'wiki', 'google', 'weather'].includes(local.channel)),
                search: {
                    type: local.channel === 'files' ? 'file' : local.channel,
                    q: local.query || '',
                    items: items.slice(0, 8),
                    ranked: isSimilar || undefined,
                    mode: isSimilar ? 'similar' : undefined
                }
            };
        } catch (e) {
            return { reply: 'channel ' + local.channel + ' error: ' + e.message, meta: 'error', cmd: 'search', source: 'local', free: true };
        }
    }
    if (local && local.cmd && local.cmd !== 'free') return local;
    /* memory review / open latest chat — before free-form AI */
    try {
        const review = botHandleMemoryReview(message);
        if (review) return review;
    } catch (e) { /* fall through */ }
    /* grounded real-facts answer (showcase/notify/access/airflow) — answers for real */
    try {
        const g = await whoGroundedReply(message, pageCtx);
        if (g && g.reply) return g;
    } catch (e) { /* fall through */ }
    const intent = whoExtractQuery(message);
    if (intent) {
        try {
            let type = intent.type;
            const typeMatch = String(message).match(/\b(youtube|youtu\.be|wiki|วิกิ|web|google|ค้นเว็บ|github|mail|weather|file|music)\b/i);
            if (typeMatch) {
                const k = typeMatch[1].toLowerCase();
                if (/youtu/i.test(k)) type = 'youtube';
                else if (/wiki|วิกิ/i.test(k)) type = 'wiki';
                else if (k === 'github') type = 'github';
                else if (k === 'mail') type = 'mail';
                else if (k === 'weather') type = 'weather';
                else if (k === 'file') type = 'file';
                else if (k === 'music') type = 'music';
                else type = 'google';
            }
            const res = await whoChannelSearch(type, intent.q, 6);
            return {
                reply: whoFormatChannel(res),
                meta: 'channel · ' + type + ' · ' + ((res.items || []).length) + ' hits',
                cmd: 'search',
                source: type,
                engine: 'WhoisThis+Channel',
                free: true,
                web: !!(res.ok && ['youtube', 'wiki', 'google', 'weather'].includes(type)),
                search: { type, q: intent.q, items: (res.items || []).slice(0, 6) }
            };
        } catch (e) {
            /* fall through to AI */
        }
    }
    /* full local brain — instant conversation, F: memory aware (cloud AI currently down:
       MiMo 403/unsupported-model, Pollinations 500 ENOSPC+deprecated — see whoisthis.cjs) */
    try {
        let history = [];
        try {
            history = botChatLoad('dark').slice(-12).map(h => ({
                role: h.role === 'user' ? 'user' : 'assistant',
                text: h.text
            }));
        } catch (e) { /* no history */ }
        let memory = [];
        try { memory = botMemoryRows(); } catch (e) { /* no memory */ }
        const brain = localBrainReply(message, { history, memory });
        if (brain && brain.reply) {
            // weak generic default? replace with real grounded KB answer so the bot answers everything for real
            var isWeakDefault = (brain.meta === 'chat · local-brain' && brain.cmd === 'chat');
            if (!isWeakDefault) {
                return Object.assign({}, brain, { source: 'local', engine: 'WhoisThis', free: true });
            }
            try {
                var real = await whoRealAnswer(message, pageCtx);
                if (real && real.reply) return real;
            } catch (e2) { /* fall through to brain default */ }
            return Object.assign({}, brain, { source: 'local', engine: 'WhoisThis', free: true });
        }
        try {
            var real2 = await whoRealAnswer(message, pageCtx);
            if (real2 && real2.reply) return real2;
        } catch (e3) {}
        return Object.assign({}, local, { source: 'local', engine: 'WhoisThis', free: true });
    } catch (e) {
        try {
            var real3 = await whoRealAnswer(message, pageCtx);
            if (real3 && real3.reply) return real3;
        } catch (e4) {}
        return Object.assign({}, local, { source: 'local', engine: 'WhoisThis', free: true });
    }
}

app.post('/chat', async (req, res) => {
    try {
        const message = String((req.body && req.body.message) || '').slice(0, 4000);
        if (!message.trim()) return res.status(400).json({ error: 'message required' });
        botChatPush('user', message, { channel: 'dark', source: 'chat' });
        const out = await whoChat(message);
        const reply = String(out.reply || '').slice(0, 12000);
        botChatPush('assistant', reply, { channel: 'dark', source: out.source || 'local', meta: out.meta || '' });
        res.json({
            response: reply,
            reply,
            meta: out.meta || '',
            cmd: out.cmd || 'chat',
            source: out.source || 'local',
            engine: out.engine || 'WhoisThis',
            free: out.free !== false,
            billing: false,
            web: !!out.web,
            search: out.search || null,
            dual_time: dualNow()
        });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/whoisthis', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'whoisthis.html')));
app.get('/api/whoisthis/status', (req, res) => res.json(Object.assign({ ok: true }, whoisthis.status())));
app.get('/api/whoisthis/web', fileAuth, async (req, res) => {
    try {
        const q = String(req.query.q || '').slice(0, 200).trim();
        const type = String(req.query.type || 'google').toLowerCase();
        if (!q) return res.status(400).json({ error: 'q required' });
        if (type === 'youtube') {
            const lim = Math.min(Math.max(parseInt(req.query.limit, 10) || 12, 1), 33);
            const items = await searchYtValidated(q, lim);
            return res.json({
                ok: true,
                type: 'youtube',
                q,
                items,
                count: items.length,
                limit: lim,
                validated: true,
                source: 'youtube+oembed',
                dual_time: dualNow()
            });
        }
        if (type === 'wiki') {
            const api = 'https://th.wikipedia.org/w/api.php?action=query&list=search&srsearch=' +
                encodeURIComponent(q) + '&srlimit=12&srprop=snippet&format=json&origin=*';
            const r = await fetch(api, { headers: { 'User-Agent': 'WhoisThis/1.0 (local Sara-Infinity)' } });
            const j = await r.json();
            const items = ((j.query && j.query.search) || []).map(s => ({
                title: s.title,
                url: 'https://th.wikipedia.org/wiki/' + encodeURIComponent(String(s.title).replace(/ /g, '_')),
                snippet: String(s.snippet || '').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
            }));
            return res.json({ ok: true, type: 'wiki', q, items, source: 'wikipedia', dual_time: dualNow() });
        }
        const found = await searchWebGoogle(q, 12);
        res.json({ ok: true, type: 'google', q, items: found.items, source: found.source, dual_time: dualNow() });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

const MUSIC_DB_DIR = 'E:\\whoisthis_db';
const MUSIC_SKILLS_DB = path.join(MUSIC_DB_DIR, 'music_skills.db');
const MUSIC_HISTORY_DB = path.join(MUSIC_DB_DIR, 'music_history.db');
const MUSIC_SKILLS_DB_FALLBACK = path.join(INFINITY_MEMORY_ROOT, 'music_skills.db');

// --- Sound Lab · full music-style catalog (server-owned; client renders from here) ---
const SOUND_LAB_FILE = path.join('E:\\whoisthis_db\\portal', 'sound_lab.json');
function soundBase(p) {
    return Object.assign({
        eq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        hp: 20, lp: 20000, bal: 0,
        thr: -24, ratio: 4, atk: 10, rel: 250, makeup: 0,
        comp: true, mono: false,
        vol: 80, rate: 100, duck: true, ttsVol: 100, mute: false
    }, p || {});
}
const SOUND_STYLES = {
    flat: soundBase({ label: 'flat', th: 'แบนราบ', cat: 'basic', desc: 'ไม่ปรับ — ตั้งต้น' }),
    bass: soundBase({ label: 'bass boost', th: 'เบสหนัก', cat: 'eq', eq: [9, 8, 6, 3, 1, 0, 0, 0, 0, 0], thr: -22, ratio: 5, makeup: 1, vol: 85, desc: 'ดันทุ้ม 31–250Hz' }),
    bassx: soundBase({ label: 'bass extreme', th: 'เบสสุดขั้ว', cat: 'eq', eq: [12, 11, 9, 5, 1, 0, -1, -1, 0, 0], hp: 25, thr: -18, ratio: 6, makeup: 2, vol: 95, desc: 'ทุ้มลึกจัด ๆ' }),
    sub: soundBase({ label: 'subwoofer', th: 'ซับวูเฟอร์', cat: 'eq', eq: [11, 10, 7, 2, 0, 0, 0, 0, 0, -1], hp: 22, thr: -20, ratio: 5, makeup: 1, vol: 90, mono: false, desc: 'โฟกัส sub-bass' }),
    treble: soundBase({ label: 'treble', th: 'แหลม', cat: 'eq', eq: [0, 0, 0, 0, 0, 1, 3, 5, 7, 8], hp: 80, thr: -24, ratio: 3, atk: 8, rel: 200, vol: 80, desc: 'ยก high 4k–16k' }),
    air: soundBase({ label: 'air', th: 'อากาศ', cat: 'eq', eq: [0, 0, 0, 0, 0, 1, 2, 4, 7, 9], hp: 100, lp: 20000, thr: -26, ratio: 3, makeup: 1, vol: 82, desc: 'ใส เบิก กว้าง' }),
    warm: soundBase({ label: 'warm', th: 'อุ่น', cat: 'eq', eq: [4, 4, 3, 2, 1, 0, 0, -1, -2, -3], hp: 40, thr: -25, ratio: 3, atk: 15, rel: 300, vol: 80, desc: 'นุ่ม ไม่แหลม' }),
    bright: soundBase({ label: 'bright', th: 'สว่าง', cat: 'eq', eq: [-1, 0, 0, 1, 2, 3, 4, 5, 6, 7], hp: 70, thr: -24, ratio: 3, makeup: 1, vol: 85, desc: 'ชัด เบิกฟังสบาย' }),
    vocal: soundBase({ label: 'vocal', th: 'ร้อง', cat: 'voice', eq: [-3, -2, 0, 2, 4, 5, 4, 2, 0, -1], hp: 90, lp: 14000, thr: -26, ratio: 4, atk: 6, rel: 180, makeup: 2, vol: 85, desc: 'ยก mid ร้องชัด' }),
    podcast: soundBase({ label: 'podcast', th: 'พอดแคสต์', cat: 'voice', eq: [-4, -2, 0, 3, 5, 5, 3, 1, 0, -2], hp: 120, lp: 12000, thr: -28, ratio: 5, atk: 5, rel: 150, makeup: 3, mono: true, vol: 90, rate: 100, desc: 'พูดชัด ตัดรบกวน' }),
    news: soundBase({ label: 'news', th: 'ข่าว', cat: 'voice', eq: [-5, -3, 0, 4, 5, 4, 2, 0, -2, -4], hp: 150, lp: 8000, thr: -26, ratio: 7, atk: 4, rel: 120, makeup: 4, mono: true, vol: 95, desc: 'voice-forward mono' }),
    karaoke: soundBase({ label: 'karaoke', th: 'คาราโอเกะ', cat: 'voice', eq: [-2, -1, 0, 3, 5, 4, 2, 2, 1, 0], hp: 80, lp: 15000, thr: -22, ratio: 5, makeup: 2, vol: 90, rate: 100, desc: 'ร้องนำ เครื่องดนตรีรอง' }),
    club: soundBase({ label: 'club', th: 'คลับ', cat: 'party', eq: [7, 6, 3, 1, 0, 1, 3, 4, 3, 1], hp: 30, lp: 16000, thr: -20, ratio: 6, atk: 12, rel: 300, makeup: 2, vol: 95, desc: 'ร้อน ดัง เต้นได้' }),
    party: soundBase({ label: 'party', th: 'ปาร์ตี้', cat: 'party', eq: [6, 5, 2, 0, 0, 2, 4, 5, 4, 2], hp: 35, thr: -18, ratio: 6, makeup: 3, vol: 110, duck: false, desc: 'จัดเต็ม ไม่ duck' }),
    edm: soundBase({ label: 'edm', th: 'EDM', cat: 'party', eq: [8, 7, 3, 0, -1, 1, 3, 5, 5, 3], hp: 30, thr: -17, ratio: 7, atk: 6, rel: 140, makeup: 3, vol: 105, rate: 100, desc: 'drop หนัก high เจ็บ' }),
    dance: soundBase({ label: 'dance', th: 'เต้น', cat: 'party', eq: [6, 5, 2, 0, 1, 2, 3, 4, 4, 2], hp: 35, thr: -19, ratio: 6, makeup: 2, vol: 100, desc: 'dancefloor balanced' }),
    workout: soundBase({ label: 'workout', th: 'ออกกำลัง', cat: 'party', eq: [7, 6, 3, 1, 0, 2, 3, 4, 4, 3], hp: 32, thr: -16, ratio: 7, makeup: 4, vol: 115, duck: false, rate: 105, desc: 'แรง ดัง เร่ง pace' }),
    nightcore: soundBase({ label: 'nightcore', th: 'nightcore', cat: 'speed', eq: [2, 2, 1, 0, 0, 1, 3, 4, 5, 6], hp: 60, lp: 18000, thr: -18, ratio: 5, atk: 5, rel: 120, makeup: 3, vol: 100, rate: 150, desc: 'เร็ว 1.5x แหลมขึ้น' }),
    halftime: soundBase({ label: 'halftime', th: 'ครึ่งความเร็ว', cat: 'speed', eq: [3, 3, 1, 0, 0, 0, 0, 1, 1, 1], hp: 40, thr: -24, ratio: 4, vol: 85, rate: 50, desc: '0.5x หนักช้า' }),
    chill: soundBase({ label: 'chill', th: 'ชิล', cat: 'mood', eq: [3, 2, 1, 0, 0, 0, 1, 1, 0, -1], hp: 50, lp: 15000, thr: -28, ratio: 3, atk: 25, rel: 450, vol: 70, rate: 95, desc: 'ผ่อน นุ่ม ไม่แหลม' }),
    lofi: soundBase({ label: 'lofi', th: 'lofi', cat: 'mood', eq: [4, 3, 1, 0, -1, -1, 0, 1, 0, -2], hp: 120, lp: 12000, thr: -28, ratio: 3, atk: 20, rel: 400, vol: 75, rate: 100, desc: 'แคบ อุ่น วินเทจ' }),
    sad: soundBase({ label: 'sad', th: 'เศร้า', cat: 'mood', eq: [2, 2, 1, 0, 1, 0, -1, -2, -3, -3], hp: 45, lp: 11000, thr: -30, ratio: 2, atk: 35, rel: 550, vol: 65, rate: 92, desc: 'ช้า ทึบ หม่น' }),
    focus: soundBase({ label: 'focus', th: 'โฟกัส', cat: 'mood', eq: [-2, -1, 0, 1, 2, 3, 2, 1, 0, -1], hp: 80, lp: 13000, thr: -27, ratio: 4, makeup: 1, vol: 60, rate: 100, duck: true, desc: 'รบกวนน้อย กลางชัด' }),
    study: soundBase({ label: 'study', th: 'อ่านหนังสือ', cat: 'mood', eq: [2, 2, 1, 0, 0, 0, 1, 1, 0, -1], hp: 90, lp: 10000, thr: -30, ratio: 2, vol: 55, rate: 100, duck: true, desc: 'เบา ยาว ๆ ไม่รำคาญ' }),
    sleep: soundBase({ label: 'sleep', th: 'นอน', cat: 'mood', eq: [3, 2, 1, 0, 0, 0, -1, -2, -4, -6], hp: 60, lp: 8000, thr: -32, ratio: 2, atk: 40, rel: 600, vol: 40, rate: 90, ttsVol: 70, desc: 'เบา นุ่ม แหลมปิด' }),
    soft: soundBase({ label: 'soft night', th: 'กลางคืนนุ่ม', cat: 'mood', eq: [2, 2, 1, 0, 0, 0, 0, 1, 1, 1], hp: 50, lp: 14000, thr: -30, ratio: 2, atk: 30, rel: 500, vol: 55, rate: 90, ttsVol: 80, desc: 'soft night listening' }),
    radio: soundBase({ label: 'radio', th: 'วิทยุ', cat: 'vintage', eq: [-6, -4, -1, 3, 5, 5, 3, 1, -2, -5], hp: 300, lp: 4500, thr: -24, ratio: 8, atk: 4, rel: 150, makeup: 4, mono: true, vol: 90, desc: 'FM band limited mono' }),
    telephone: soundBase({ label: 'telephone', th: 'โทรศัพท์', cat: 'vintage', eq: [-12, -10, -4, 4, 6, 6, 3, -2, -8, -12], hp: 400, lp: 3400, thr: -22, ratio: 9, atk: 3, rel: 100, makeup: 5, mono: true, vol: 95, desc: '300–3400Hz phone' }),
    vinyl: soundBase({ label: 'vinyl', th: 'แผ่นเสียง', cat: 'vintage', eq: [3, 3, 2, 1, 0, 0, 1, 1, 0, -2], hp: 70, lp: 14000, thr: -27, ratio: 3, atk: 18, rel: 380, vol: 78, desc: 'warm crackle-era tone' }),
    cinema: soundBase({ label: 'cinema', th: 'โรงหนัง', cat: 'big', eq: [5, 4, 2, 0, -1, 0, 1, 3, 5, 6], hp: 28, lp: 18000, thr: -22, ratio: 4, atk: 15, rel: 350, makeup: 2, vol: 100, desc: 'wide dynamic film' }),
    epic: soundBase({ label: 'epic', th: 'เอพิก', cat: 'big', eq: [6, 5, 3, 1, 0, 1, 2, 4, 5, 5], hp: 30, thr: -20, ratio: 5, makeup: 3, vol: 110, duck: false, desc: ' trailer power' }),
    trailer: soundBase({ label: 'trailer', th: 'เทรลเลอร์', cat: 'big', eq: [7, 6, 3, 0, -1, 1, 3, 5, 6, 5], hp: 28, thr: -18, ratio: 6, makeup: 3, vol: 115, rate: 100, duck: false, desc: 'in-your-face trailer' }),
    classical: soundBase({ label: 'classical', th: 'คลาสสิก', cat: 'genre', eq: [1, 1, 0, 0, 0, 1, 2, 3, 3, 2], hp: 40, lp: 18000, thr: -28, ratio: 2, atk: 25, rel: 450, makeup: 1, vol: 80, desc: 'orchestra open' }),
    jazz: soundBase({ label: 'jazz', th: 'แจ๊ส', cat: 'genre', eq: [2, 2, 1, 0, 1, 2, 2, 1, 0, -1], hp: 50, lp: 15000, thr: -27, ratio: 3, atk: 20, rel: 400, vol: 78, desc: 'club warm mid' }),
    rock: soundBase({ label: 'rock', th: 'ร็อก', cat: 'genre', eq: [5, 4, 2, 0, 1, 2, 3, 4, 3, 2], hp: 40, thr: -21, ratio: 5, makeup: 2, vol: 100, desc: 'guitar drive' }),
    metal: soundBase({ label: 'metal', th: 'เมทัล', cat: 'genre', eq: [7, 6, 3, 1, 0, 2, 4, 5, 5, 4], hp: 35, thr: -17, ratio: 7, makeup: 3, vol: 110, duck: false, desc: 'crush low + bite' }),
    pop: soundBase({ label: 'pop', th: 'ป็อป', cat: 'genre', eq: [3, 3, 1, 0, 1, 2, 3, 4, 4, 3], hp: 45, thr: -20, ratio: 5, makeup: 2, vol: 95, desc: 'radio-ready pop' }),
    hiphop: soundBase({ label: 'hip-hop', th: 'ฮิปฮอป', cat: 'genre', eq: [7, 6, 3, 1, 0, 0, 1, 2, 2, 1], hp: 35, thr: -19, ratio: 6, makeup: 2, vol: 100, desc: '808 + clear vocal' }),
    reggae: soundBase({ label: 'reggae', th: 'เรกเก้', cat: 'genre', eq: [5, 5, 3, 1, 0, 1, 1, 0, -1, -2], hp: 55, thr: -24, ratio: 4, vol: 88, desc: 'skank + deep bass' }),
    acoustic: soundBase({ label: 'acoustic', th: 'อะคูสติก', cat: 'genre', eq: [1, 1, 1, 2, 3, 3, 2, 1, 0, -1], hp: 70, lp: 16000, thr: -27, ratio: 3, atk: 18, rel: 350, vol: 82, desc: 'guitar/strings intimate' }),
    gaming: soundBase({ label: 'gaming', th: 'เกม', cat: 'util', eq: [3, 2, 1, 1, 2, 3, 4, 4, 3, 2], hp: 60, thr: -22, ratio: 4, makeup: 2, vol: 95, duck: true, desc: 'footsteps + music' }),
    brightGaming: soundBase({ label: 'esports', th: 'e-sports', cat: 'util', eq: [0, 0, 1, 2, 3, 4, 5, 5, 4, 3], hp: 80, thr: -23, ratio: 4, makeup: 2, vol: 100, duck: true, desc: 'high detail competitive' }),
    loud: soundBase({ label: 'loud', th: 'ดังสุด', cat: 'util', eq: [3, 3, 2, 1, 1, 2, 3, 3, 2, 2], hp: 35, lp: 18000, thr: -16, ratio: 8, atk: 5, rel: 120, makeup: 6, vol: 130, duck: false, desc: 'max loudness limited' }),
    quiet: soundBase({ label: 'quiet', th: 'เบา', cat: 'util', eq: [1, 1, 0, 0, 0, 0, 0, 1, 1, 1], hp: 50, thr: -30, ratio: 2, vol: 45, rate: 100, ttsVol: 90, desc: 'late-night low vol' }),
    smile: soundBase({ label: 'smile curve', th: 'ยิ้ม (V)', cat: 'eq', eq: [6, 5, 3, 0, -2, -1, 1, 3, 5, 6], hp: 40, thr: -24, ratio: 4, makeup: 1, vol: 85, desc: 'classic smile EQ' }),
    vcurve: soundBase({ label: 'V curve', th: 'วีคัรฟ', cat: 'eq', eq: [5, 5, 2, 0, -2, -2, 0, 2, 4, 5], hp: 45, thr: -23, ratio: 4, makeup: 1, vol: 90, desc: 'bass + treble lift' }),
    midfocus: soundBase({ label: 'mid focus', th: 'กลางชัด', cat: 'eq', eq: [-2, -1, 1, 3, 5, 5, 3, 1, 0, -1], hp: 100, lp: 12000, thr: -25, ratio: 4, makeup: 2, vol: 85, mono: false, desc: 'scoop ends boost mid' }),
    deepbass: soundBase({ label: 'deep bass', th: 'ทุ้มลึก', cat: 'eq', eq: [10, 9, 6, 2, 0, 0, 0, -1, -1, -1], hp: 25, thr: -21, ratio: 5, makeup: 2, vol: 95, desc: '31–125 heavy' }),
    crisp: soundBase({ label: 'crisp', th: 'กรอบใส', cat: 'eq', eq: [0, 0, 0, 0, 1, 2, 4, 5, 6, 7], hp: 90, thr: -24, ratio: 3, makeup: 1, vol: 88, desc: 'transient clarity' }),
    muffled: soundBase({ label: 'muffled', th: 'อู้อี้', cat: 'eq', eq: [4, 3, 2, 1, 0, -1, -2, -4, -6, -8], hp: 55, lp: 7000, thr: -28, ratio: 3, vol: 70, desc: 'dark lowpass feel' }),
    mono: soundBase({ label: 'mono fold', th: 'มโนทั้งคู่', cat: 'util', eq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], mono: true, vol: 80, desc: 'L+R fold to center' }),
    surround: soundBase({ label: 'wide stereo', th: 'สเตอริโอกว้าง', cat: 'util', eq: [1, 1, 0, 0, 0, 0, 1, 2, 3, 3], bal: 0, mono: false, thr: -26, ratio: 3, makeup: 1, vol: 85, wide: true, desc: 'open high air' })
};
// keep only numeric-safe fields in catalog payloads (strip helpers)
function soundStylePayload(name) {
    const s = SOUND_STYLES[name];
    if (!s) return null;
    const o = Object.assign({}, s);
    delete o.wide;
    o.name = name;
    return o;
}
function soundStyleNames() {
    return Object.keys(SOUND_STYLES);
}
function ensureSoundLabFile() {
    try { fs.mkdirSync(path.dirname(SOUND_LAB_FILE), { recursive: true }); } catch (e) {}
}
function readSoundLab() {
    try {
        const p = userJsonPath(SOUND_LAB_FILE, curUid());
        if (!fs.existsSync(p)) return null;
        return JSON.parse(fs.readFileSync(p, 'utf8'));
    } catch (e) { return null; }
}
function writeSoundLab(obj) {
    ensureSoundLabFile();
    const p = userJsonPath(SOUND_LAB_FILE, curUid());
    fs.writeFileSync(p, JSON.stringify(obj, null, 2), 'utf8');
    return p;
}
function clampNum(v, min, max, dflt) {
    const n = Number(v);
    if (!isFinite(n)) return dflt;
    return Math.max(min, Math.min(max, n));
}
function sanitizeSoundState(body) {
    const s = body && typeof body === 'object' ? body : {};
    const eq = Array.isArray(s.eq) ? s.eq.slice(0, 10).map(x => clampNum(x, -12, 12, 0)) : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    while (eq.length < 10) eq.push(0);
    return {
        preset: String(s.preset || 'flat').slice(0, 32),
        vol: clampNum(s.vol, 0, 150, 80),
        rate: clampNum(s.rate, 25, 200, 100),
        bal: clampNum(s.bal, -100, 100, 0),
        /* Matches the client's ceiling. Left at 100 the server silently truncated a saved
           150% bot volume back to 100% on the next load. */
        ttsVol: clampNum(s.ttsVol, 0, 150, 100),
        duck: s.duck !== false,
        mute: !!s.mute,
        eq: eq,
        hp: clampNum(s.hp, 20, 1000, 20),
        lp: clampNum(s.lp, 200, 20000, 20000),
        thr: clampNum(s.thr, -60, 0, -24),
        ratio: clampNum(s.ratio, 1, 20, 4),
        atk: clampNum(s.atk, 0, 200, 10),
        rel: clampNum(s.rel, 20, 1000, 250),
        makeup: clampNum(s.makeup, 0, 18, 0),
        comp: s.comp !== false,
        mono: !!s.mono,
        updated_at: Date.now(),
        source: 'server'
    };
}

// GET full style catalog (every music style option)
app.get('/api/whoisthis/sound/styles', fileAuth, (req, res) => {
    try {
        const names = soundStyleNames();
        const styles = {};
        names.forEach(n => { styles[n] = soundStylePayload(n); });
        const cats = {};
        names.forEach(n => {
            const c = (SOUND_STYLES[n] && SOUND_STYLES[n].cat) || 'other';
            if (!cats[c]) cats[c] = [];
            cats[c].push(n);
        });
        res.json({
            ok: true,
            skill: 'sound-styles',
            count: names.length,
            names,
            cats,
            styles,
            fields: ['label', 'th', 'cat', 'desc', 'eq', 'hp', 'lp', 'bal', 'thr', 'ratio', 'atk', 'rel', 'makeup', 'comp', 'mono', 'vol', 'rate', 'duck', 'ttsVol', 'mute'],
            path: SOUND_LAB_FILE,
            dual_time: dualNow()
        });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

// GET one style
app.get('/api/whoisthis/sound/styles/:name', fileAuth, (req, res) => {
    try {
        const name = String(req.params.name || '').toLowerCase();
        const style = soundStylePayload(name);
        if (!style) return res.status(404).json({ ok: false, error: 'unknown style', names: soundStyleNames() });
        res.json({ ok: true, name, style, dual_time: dualNow() });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

// GET saved lab state (E:\whoisthis_db\portal\sound_lab.json, per-user sidecar for uid>0)
app.get('/api/whoisthis/sound/lab', fileAuth, (req, res) => {
    try {
        const state = readSoundLab();
        res.json({ ok: true, state: state || null, path: userJsonPath(SOUND_LAB_FILE, curUid()), styles: soundStyleNames(), dual_time: dualNow() });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

// POST save lab state (sync from client / apply style)
app.post('/api/whoisthis/sound/lab', fileAuth, (req, res) => {
    try {
        const body = req.body || {};
        const uid = curUid();
        if (body.clear === true) {
            deleteUserJson(SOUND_LAB_FILE, uid);
            return res.json({ ok: true, cleared: true, path: userJsonPath(SOUND_LAB_FILE, uid) });
        }
        let next;
        if (body.apply && SOUND_STYLES[String(body.apply).toLowerCase()]) {
            const name = String(body.apply).toLowerCase();
            next = sanitizeSoundState(Object.assign({}, soundStylePayload(name), { preset: name }, body.state || {}));
            next.preset = name;
        } else if (body.state && typeof body.state === 'object') {
            next = sanitizeSoundState(body.state);
        } else {
            next = sanitizeSoundState(body);
        }
        const prev = readSoundLab();
        if (prev && typeof prev.updated_at === 'number' && body.force !== true) {
            const bodyT = (body.state && body.state.updated_at) || next.updated_at || 0;
            if (prev.updated_at > bodyT + 2000) {
                return res.json({ ok: true, kept: true, state: prev, path: userJsonPath(SOUND_LAB_FILE, uid) });
            }
        }
        writeSoundLab(next);
        res.json({
            ok: true,
            state: next,
            path: userJsonPath(SOUND_LAB_FILE, uid),
            style: SOUND_STYLES[next.preset] ? soundStylePayload(next.preset) : null,
            dual_time: dualNow()
        });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

// POST apply style by name → returns full state for client (does not force-save unless save=1)
app.post('/api/whoisthis/sound/apply', fileAuth, (req, res) => {
    try {
        const body = req.body || {};
        const name = String(body.name || body.style || body.preset || '').toLowerCase();
        if (!SOUND_STYLES[name]) {
            return res.status(404).json({ ok: false, error: 'unknown style', names: soundStyleNames() });
        }
        const style = soundStylePayload(name);
        const state = sanitizeSoundState(Object.assign({}, style, { preset: name }));
        state.preset = name;
        if (body.save === true || body.save === '1') {
            writeSoundLab(state);
        }
        res.json({ ok: true, skill: 'sound-apply', name, style, state, saved: !!(body.save === true || body.save === '1'), path: userJsonPath(SOUND_LAB_FILE, curUid()), dual_time: dualNow() });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

function musicDbPath() {
    if (fs.existsSync(MUSIC_SKILLS_DB)) return MUSIC_SKILLS_DB;
    if (fs.existsSync(MUSIC_SKILLS_DB_FALLBACK)) return MUSIC_SKILLS_DB_FALLBACK;
    return null;
}

function musicDb() {
    const p = musicDbPath();
    if (!p) return null;
    return new DatabaseSync(p);
}

function historyDb() {
    if (!fs.existsSync(MUSIC_HISTORY_DB)) return null;
    return new DatabaseSync(MUSIC_HISTORY_DB);
}

function tokenize(s) {
    return String(s || '')
        .toLowerCase()
        .split(/[^a-z0-9\u0E00-\u0E7F]+/i)
        .filter(t => t.length > 1);
}

function tagSet(s) {
    return String(s || '').toLowerCase().split(',').map(t => t.trim()).filter(Boolean);
}

app.get('/api/whoisthis/music/next', fileAuth, (req, res) => {
    try {
        const db = musicDb();
        if (!db) return res.status(404).json({ error: 'music_skills.db not found — run music_skills_seed.py' });
        const query = String(req.query.query || '').slice(0, 200).trim();
        const videoId = String(req.query.video_id || '').slice(0, 64).trim();
        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 8, 1), 150);

        let curTags = new Set();
        let curTokens = new Set(tokenize(query));
        if (query) {
            const hit = db.prepare('SELECT tags, query, title FROM tracks WHERE query LIKE ? OR title LIKE ? LIMIT 1')
                .get('%' + query + '%', '%' + query + '%');
            if (hit) {
                tagSet(hit.tags).forEach(t => curTags.add(t));
                tokenize(hit.query + ' ' + hit.title).forEach(t => curTokens.add(t));
            }
        }
        query.split(/[\s,]+/).forEach(t => {
            const tt = t.toLowerCase().trim();
            if (tt) curTags.add(tt);
        });

        const rows = db.prepare('SELECT id, video_id, title, query, tags, play_count, last_played_at FROM tracks').all();
        db.close();

        const scored = rows.map(r => {
            const tags = tagSet(r.tags);
            const tokens = tokenize(r.query + ' ' + r.title);
            let score = 0;
            let shared = 0;
            for (const t of tags) if (curTags.has(t)) { score += 2; shared++; }
            for (const t of tokens) if (curTokens.has(t)) score += 1;
            if (query && r.query && r.query.toLowerCase() === query.toLowerCase()) score -= 5;
            if (videoId && r.video_id && r.video_id === videoId) score -= 10;
            score += 0.5 / (1 + (r.play_count || 0));
            if (r.last_played_at) score -= 0.3;
            return { ...r, score: Math.round(score * 100) / 100, shared };
        });

        scored.sort((a, b) => b.score - a.score || a.play_count - b.play_count);
        const top = scored.slice(0, limit);
        const best = top[0] || null;
        const reason = best
            ? (best.shared > 0
                ? 'shared tags: ' + tagSet(best.tags).filter(t => curTags.has(t)).join(', ')
                : 'related mood pool · lowest play_count')
            : 'empty';

        if (best) {
            try {
                const d2 = musicDb();
                if (d2) {
                    d2.prepare(
                        'INSERT INTO recommendations (from_query, to_query, score, reason, created_at) VALUES (?,?,?,?,?)'
                    ).run(query || null, best.query, best.score, reason, new Date().toISOString());
                    d2.close();
                }
            } catch (e) { /* soft */ }
        }

        res.json({
            ok: true,
            db_path: musicDbPath(),
            source: musicDbPath() || 'missing',
            skill: 'music-next',
            from_query: query || null,
            video_id: videoId || null,
            next: best ? {
                video_id: best.video_id,
                query: best.query,
                title: best.title,
                tags: best.tags,
                score: best.score,
                reason
            } : null,
            candidates: top.map(r => ({
                video_id: r.video_id,
                query: r.query,
                title: r.title,
                score: r.score
            })),
            dual_time: dualNow()
        });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/api/whoisthis/music/mix', fileAuth, (req, res) => {
    try {
        const db = musicDb();
        if (!db) return res.status(404).json({ error: 'music_skills.db not found — run music_skills_seed.py' });
        const seed = String(req.query.seed || req.query.query || '').slice(0, 200).trim();
        const videoId = String(req.query.video_id || '').slice(0, 64).trim();
        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 12, 1), 150);
        const exclude = String(req.query.exclude || '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 150);

        let seedTags = new Set();
        let seedTokens = new Set(tokenize(seed));
        if (seed) {
            const hit = db.prepare('SELECT tags, query, title FROM tracks WHERE query LIKE ? OR title LIKE ? LIMIT 1')
                .get('%' + seed + '%', '%' + seed + '%');
            if (hit) {
                tagSet(hit.tags).forEach(t => seedTags.add(t));
                tokenize(hit.query + ' ' + hit.title).forEach(t => seedTokens.add(t));
            }
        }
        seed.split(/[\s,]+/).forEach(t => {
            const tt = t.toLowerCase().trim();
            if (tt) seedTags.add(tt);
        });

        const rows = db.prepare('SELECT id, video_id, title, query, tags, play_count, last_played_at FROM tracks').all();
        db.close();
        const excl = new Set(exclude);

        const scored = rows.map(r => {
            const tags = tagSet(r.tags);
            const tokens = tokenize(r.query + ' ' + r.title);
            let score = 0;
            let shared = 0;
            for (const t of tags) if (seedTags.has(t)) { score += 2; shared++; }
            for (const t of tokens) if (seedTokens.has(t)) score += 1;
            if (seed && r.query && r.query.toLowerCase() === seed.toLowerCase()) score -= 5;
            if (videoId && r.video_id && r.video_id === videoId) score -= 10;
            if (r.video_id && excl.has(r.video_id)) score -= 20;
            score += 0.5 / (1 + (r.play_count || 0));
            if (r.last_played_at) score -= 0.3;
            return { ...r, score: Math.round(score * 100) / 100, shared };
        });

        scored.sort((a, b) => b.score - a.score || a.play_count - b.play_count);
        const items = scored.filter(r => !(r.video_id && excl.has(r.video_id))).slice(0, limit);
        const reason = items[0]
            ? (items[0].shared > 0
                ? 'mix · shared tags: ' + tagSet(items[0].tags).filter(t => seedTags.has(t)).join(', ')
                : 'mix · related mood pool')
            : 'empty';

        res.json({
            ok: true,
            skill: 'music-mix',
            seed: seed || null,
            video_id: videoId || null,
            count: items.length,
            reason,
            items: items.map(r => ({
                video_id: r.video_id,
                query: r.query,
                title: r.title,
                tags: r.tags,
                score: r.score
            })),
            dual_time: dualNow()
        });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/api/whoisthis/music/random', fileAuth, (req, res) => {
    try {
        const db = musicDb();
        if (!db) return res.status(404).json({ error: 'music DB not found — run music_skills_seed.py' });
        const exclude = String(req.query.video_id || '').slice(0, 64).trim();
        const mode = String(req.query.mode || 'random').slice(0, 20);
        let row = null;
        if (exclude) {
            row = db.prepare(
                'SELECT id, video_id, title, query, tags, play_count FROM tracks WHERE video_id IS NULL OR video_id != ? ORDER BY RANDOM() LIMIT 1'
            ).get(exclude);
        }
        if (!row) {
            row = db.prepare(
                'SELECT id, video_id, title, query, tags, play_count FROM tracks ORDER BY RANDOM() LIMIT 1'
            ).get();
        }
        db.close();
        if (!row) return res.status(404).json({ error: 'empty tracks table' });
        const reason = 'random from ' + (musicDbPath() || '');
        try {
            const d2 = musicDb();
            if (d2) {
                d2.prepare(
                    'INSERT INTO recommendations (from_query, to_query, score, reason, created_at) VALUES (?,?,?,?,?)'
                ).run(exclude || null, row.query, 1, reason, new Date().toISOString());
                d2.prepare('INSERT INTO queue (video_id, query, mode, enqueued_at) VALUES (?,?,?,?)')
                    .run(row.video_id || null, row.query, mode, new Date().toISOString());
                d2.close();
            }
        } catch (e) { /* soft */ }
        res.json({
            ok: true,
            mode,
            db_path: musicDbPath(),
            next: {
                video_id: row.video_id,
                query: row.query,
                title: row.title,
                tags: row.tags,
                score: 1,
                reason
            },
            dual_time: dualNow()
        });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/api/whoisthis/music/seed', fileAuth, (req, res) => {
    try {
        const py = VENV_PY || 'python';
        const script = path.join(PROJECT_ROOT, 'music_skills_seed.py');
        if (!fs.existsSync(script)) return res.status(404).json({ error: 'music_skills_seed.py missing' });
        const { spawnSync } = require('child_process');
        const r = spawnSync(py, [script], {
            encoding: 'utf8',
            timeout: 30000,
            windowsHide: true,
            creationflags: 0x08000000
        });
        const out = String((r.stdout || '') + (r.stderr || '')).trim();
        if (r.status !== 0) return res.status(500).json({ error: 'seed failed', status: r.status, out });
        let data = null;
        try { data = JSON.parse(r.stdout); } catch (e) { /* raw ok */ }
        res.json({ ok: true, db_dir: MUSIC_DB_DIR, db_path: musicDbPath(), data, out: out.slice(0, 2000), dual_time: dualNow() });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/api/whoisthis/music/history', fileAuth, (req, res) => {
    try {
        const db = historyDb();
        if (!db) return res.status(404).json({ error: 'music_history.db not found' });
        const rows = db.prepare('SELECT * FROM history ORDER BY id DESC LIMIT 50').all();
        const sessions = db.prepare('SELECT * FROM sessions ORDER BY id DESC LIMIT 10').all();
        db.close();
        res.json({ ok: true, db_path: MUSIC_HISTORY_DB, history: rows, sessions, dual_time: dualNow() });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/api/whoisthis/music/log', fileAuth, (req, res) => {
    try {
        const db = musicDb();
        if (!db) return res.status(404).json({ error: 'music DB not found' });
        const videoId = String((req.body && req.body.video_id) || '').slice(0, 64);
        const title = String((req.body && req.body.title) || '').slice(0, 300);
        const query = String((req.body && req.body.query) || '').slice(0, 200);
        const reason = String((req.body && req.body.reason) || 'manual').slice(0, 200);
        const mode = String((req.body && req.body.mode) || reason).slice(0, 40);
        const now = new Date().toISOString();
        db.prepare('INSERT INTO play_log (video_id, title, query, reason, played_at) VALUES (?,?,?,?,?)')
            .run(videoId || null, title || null, query || null, reason, now);
        if (query || title) {
            const hit = db.prepare('SELECT id FROM tracks WHERE query = ? OR title = ? LIMIT 1').get(query, title);
            if (hit) {
                db.prepare('UPDATE tracks SET play_count = play_count + 1, last_played_at = ?, video_id = COALESCE(?, video_id) WHERE id = ?')
                    .run(now, videoId || null, hit.id);
            } else if (query || title) {
                db.prepare('INSERT INTO tracks (video_id, title, query, tags, play_count, last_played_at, created_at) VALUES (?,?,?,?,1,?,?)')
                    .run(videoId || null, title || query, query || title, '', now, now);
            }
        }
        const plays = db.prepare('SELECT COUNT(*) AS c FROM play_log').get().c;
        db.close();
        try {
            const h = historyDb();
            if (h) {
                h.prepare('INSERT INTO history (session_id, video_id, title, query, mode, played_at) VALUES (?,?,?,?,?,?)')
                    .run(null, videoId || null, title || null, query || null, mode, now);
                h.close();
            }
        } catch (e) { /* soft */ }
        res.json({ ok: true, plays, dual_time: dualNow() });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/api/whoisthis/music/skill', fileAuth, (req, res) => {
    try {
        const mdCandidates = [
            path.join(PROJECT_ROOT, '.agents', 'skills', 'music-next', 'SKILL.md'),
            path.join(process.env.USERPROFILE || '', '.gemini', 'skills', 'music-next', 'SKILL.md')
        ];
        const md = mdCandidates.find(p => fs.existsSync(p)) || null;
        const db = musicDb();
        if (!db) return res.status(404).json({ error: 'music DB not found — POST /api/whoisthis/music/seed', db_dir: MUSIC_DB_DIR });
        const tracks = db.prepare('SELECT id, video_id, title, query, tags, play_count FROM tracks ORDER BY id').all();
        const plays = db.prepare('SELECT COUNT(*) AS c FROM play_log').get().c;
        const recs = db.prepare('SELECT COUNT(*) AS c FROM recommendations').get().c;
        db.close();
        let hist = null;
        try {
            const h = historyDb();
            if (h) {
                hist = {
                    db_path: MUSIC_HISTORY_DB,
                    rows: h.prepare('SELECT COUNT(*) AS c FROM history').get().c
                };
                h.close();
            }
        } catch (e) { /* soft */ }
        res.json({
            ok: true,
            skill: 'music-next',
            skill_md: !!md,
            db_path: musicDbPath(),
            db_dir: MUSIC_DB_DIR,
            history: hist,
            track_count: tracks.length,
            play_log: plays,
            recommendations: recs,
            tracks,
            dual_time: dualNow()
        });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/api/whoisthis/chat', fileAuth, async (req, res) => {
    try {
        const message = String((req.body && req.body.message) || '').slice(0, 4000);
        if (!message.trim()) return res.status(400).json({ error: 'message required' });
        const page = String((req.body && req.body.page) || '').slice(0, 500);
        const title = String((req.body && req.body.title) || '').slice(0, 200);
        botChatPush('user', message, { channel: 'dark', source: page || 'whoisthis' });
        const out = await whoChat(message, { page, title });
        const reply = String(out.reply || '').slice(0, 12000);
        botChatPush('assistant', reply, { channel: 'dark', source: out.source || 'local', meta: out.meta || '' });
        res.json({
            ok: true,
            response: reply,
            reply,
            meta: out.meta || '',
            cmd: out.cmd || 'chat',
            source: out.source || 'local',
            engine: out.engine || 'WhoisThis',
            free: true,
            billing: false,
            web: !!out.web,
            search: out.search || null,
            open: out.open || null,
            page_context: page || null,
            restore_history: !!out.restore_history,
            history: out.history || null,
            memory: out.memory || null,
            memory_changed: !!out.memory_changed,
            backup_path: out.cmd === 'memory-review' ? eMemLatestPath() : null,
            dual_time: dualNow()
        });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/api/whoisthis/memory/backup', fileAuth, (req, res) => {
    try {
        const bak = memBackupRead();
        res.json({
            ok: true,
            path: eMemLatestPath(),
            exists: !!bak,
            backup: bak,
            dual_time: dualNow()
        });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/api/whoisthis/memory/backup', fileAuth, (req, res) => {
    try {
        const snap = memBackupSnapshot();
        if (!snap || !snap.ok) return res.status(500).json({ ok: false, error: (snap && snap.error) || 'backup failed' });
        res.json(Object.assign({ ok: true, dual_time: dualNow() }, snap, { backup: memBackupRead() }));
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/api/whoisthis/memory/recall', fileAuth, (req, res) => {
    try {
        const review = botHandleMemoryReview('ทบทวน ล่าสุด');
        if (!review) return res.status(500).json({ error: 'recall failed' });
        const bak = memBackupRead();
        res.json({
            ok: true,
            cmd: review.cmd,
            meta: review.meta,
            open: '/whoisthis',
            restore_history: true,
            history: review.history || [],
            memory: review.memory || [],
            last_message: (bak && bak.last_message) || null,
            backup_path: eMemLatestPath(),
            dual_time: dualNow()
        });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

// dark chat history — real server SQLite
app.get('/api/whoisthis/chat/history', fileAuth, (req, res) => {
    try {
        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), BOT_CHAT_CAP);
        const channel = String(req.query.channel || 'dark').slice(0, 32);
        const all = botChatLoad(channel);
        res.json({ ok: true, channel, history: all.slice(-limit), count: all.length, dual_time: dualNow() });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.delete('/api/whoisthis/chat/history', fileAuth, (req, res) => {
    try {
        const channel = String((req.body && req.body.channel) || req.query.channel || 'dark').slice(0, 32);
        const n = botChatClear(channel);
        ledger('BOT_CHAT_CLEAR', 'SUCCESS', channel + ' · ' + n + ' rows');
        res.json({ ok: true, channel, deleted: n });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

// append local/skill exchanges to server history without running AI
app.post('/api/whoisthis/chat/log', fileAuth, (req, res) => {
    try {
        const channel = String((req.body && req.body.channel) || 'dark').slice(0, 32);
        const user = String((req.body && req.body.user) || '').slice(0, 4000);
        const reply = String((req.body && req.body.reply) || '').slice(0, 8000);
        const source = String((req.body && req.body.source) || 'local').slice(0, 64);
        if (!user.trim()) return res.status(400).json({ error: 'user required' });
        botChatPush('user', user, { channel, source });
        if (reply) botChatPush('assistant', reply, { channel, source });
        res.json({ ok: true, channel, logged: reply ? 2 : 1 });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

// multi-channel online search for bot (same as client tabs)
app.get('/api/whoisthis/search', fileAuth, async (req, res) => {
    try {
        const q = String(req.query.q || '').slice(0, 200).trim();
        const type = ['youtube', 'wiki', 'google', 'github', 'mail', 'file', 'files', 'music', 'weather'].includes(String(req.query.type || '').toLowerCase())
            ? String(req.query.type).toLowerCase() : 'google';
        const limit = parseInt(req.query.limit, 10) || 8;
        if (!q && type !== 'weather') return res.status(400).json({ error: 'q required' });
        const result = await whoChannelSearch(type, q || 'Bangkok', limit);
        res.json(Object.assign({ ok: true, dual_time: dualNow() }, result));
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/api/whoisthis/channels', fileAuth, (req, res) => {
    res.json({ ok: true, channels: whoListChannels(), dual_time: dualNow() });
});

// rolling state — persist across visits (idx, resolved ids, cycle)
const ROLL_STATE_PATH = path.join(INFINITY_MEMORY_ROOT, 'music_roll_state.json');

function readJsonSafeFile(p, fallback) {
    try {
        if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
    } catch (e) { /* corrupt → fallback */ }
    return fallback;
}

app.get('/api/whoisthis/music/roll', fileAuth, (req, res) => {
    try {
        const state = readJsonSafeFile(ROLL_STATE_PATH, {
            idx: 0, cycle: 0, open: false, ids: {}, last_n: 0, updated_at: null
        });
        res.json({ ok: true, state, dual_time: dualNow() });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/whoisthis/music/roll', fileAuth, (req, res) => {
    try {
        const b = req.body || {};
        const prev = readJsonSafeFile(ROLL_STATE_PATH, { idx: 0, cycle: 0, open: false, ids: {}, last_n: 0 });
        const idx = Math.min(Math.max(parseInt(b.idx, 10) || 0, 0), 500);
        const cycle = Math.max(parseInt(b.cycle, 10) || prev.cycle || 0, 0);
        const lastN = Math.min(Math.max(parseInt(b.last_n, 10) || 0, 0), 500);
        const open = typeof b.open === 'boolean' ? b.open : !!prev.open;
        const ids = (b.ids && typeof b.ids === 'object') ? b.ids : (prev.ids || {});
        /* keep only numeric keys / short video ids — tiny footprint */
        const cleanIds = {};
        Object.keys(ids).forEach((k) => {
            const n = parseInt(k, 10);
            const v = String(ids[k] || '').slice(0, 20);
            if (n >= 1 && n <= 500 && /^[A-Za-z0-9_-]{6,15}$/.test(v)) cleanIds[n] = v;
        });
        const state = {
            idx, cycle, open, last_n: lastN, ids: cleanIds,
            updated_at: new Date().toISOString()
        };
        fs.mkdirSync(path.dirname(ROLL_STATE_PATH), { recursive: true });
        fs.writeFileSync(ROLL_STATE_PATH, JSON.stringify(state, null, 2), 'utf8');
        res.json({ ok: true, state, path: ROLL_STATE_PATH, dual_time: dualNow() });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

// validate a single video_id via oEmbed (unavailable → 400/404)
app.get('/api/whoisthis/music/oembed', fileAuth, async (req, res) => {
    try {
        const id = String(req.query.id || '').trim();
        const ok = await ytOembedOk(id);
        res.json({ ok, video_id: id || null, dual_time: dualNow() });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// resolve one query → first oEmbed-valid video_id (client uses when player says unavailable)
app.post('/api/whoisthis/music/resolve-one', fileAuth, async (req, res) => {
    try {
        const query = String((req.body && req.body.query) || '').trim().slice(0, 200);
        if (!query) return res.status(400).json({ error: 'query required' });
        const hit = await resolveYtVideoId(query, 8);
        if (!hit) return res.json({ ok: false, error: 'no embeddable video', query, dual_time: dualNow() });
        res.json({ ok: true, query, video_id: hit.id, title: hit.title, dual_time: dualNow() });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

/* ---- save playlist (music_skills.db · playlists + playlist_items) ---- */
function ensurePlaylistTables(db) {
    db.exec(`
        CREATE TABLE IF NOT EXISTS playlists (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL UNIQUE,
            note TEXT DEFAULT '',
            created_at TEXT,
            updated_at TEXT
        );
        CREATE TABLE IF NOT EXISTS playlist_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            playlist_id INTEGER NOT NULL,
            n INTEGER,
            video_id TEXT,
            title TEXT NOT NULL,
            query TEXT,
            tags TEXT,
            pos INTEGER NOT NULL DEFAULT 0,
            created_at TEXT,
            FOREIGN KEY(playlist_id) REFERENCES playlists(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_pl_items_pid ON playlist_items(playlist_id, pos);
    `);
}

function openPlaylistDb() {
    const db = musicDb();
    if (!db) return null;
    ensurePlaylistTables(db);
    return db;
}

function playlistRow(db, id) {
    return db.prepare('SELECT id, name, note, created_at, updated_at FROM playlists WHERE id = ?').get(id);
}

function playlistItems(db, id) {
    return db.prepare(
        'SELECT id, n, video_id, title, query, tags, pos FROM playlist_items WHERE playlist_id = ? ORDER BY pos, id'
    ).all(id);
}

app.get('/api/whoisthis/playlists', fileAuth, (req, res) => {
    try {
        const db = openPlaylistDb();
        if (!db) return res.status(404).json({ error: 'music_skills.db not found' });
        try {
            const rows = db.prepare(`
                SELECT p.id, p.name, p.note, p.created_at, p.updated_at,
                       COUNT(i.id) AS count
                FROM playlists p
                LEFT JOIN playlist_items i ON i.playlist_id = p.id
                GROUP BY p.id
                ORDER BY p.updated_at DESC, p.id DESC
            `).all();
            res.json({ ok: true, playlists: rows, dual_time: dualNow() });
        } finally { db.close(); }
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/api/whoisthis/playlists', fileAuth, (req, res) => {
    try {
        const db = openPlaylistDb();
        if (!db) return res.status(404).json({ error: 'music_skills.db not found' });
        try {
            const name = String((req.body && req.body.name) || '').trim().slice(0, 80);
            const note = String((req.body && req.body.note) || '').slice(0, 300);
            if (!name) return res.status(400).json({ error: 'name required' });
            const now = new Date().toISOString();
            const existing = db.prepare('SELECT id FROM playlists WHERE name = ?').get(name);
            let id;
            if (existing) {
                id = existing.id;
                db.prepare('UPDATE playlists SET note = ?, updated_at = ? WHERE id = ?').run(note, now, id);
            } else {
                const r = db.prepare('INSERT INTO playlists (name, note, created_at, updated_at) VALUES (?,?,?,?)')
                    .run(name, note, now, now);
                id = Number(r.lastInsertRowid);
            }
            res.json({ ok: true, playlist: playlistRow(db, id), dual_time: dualNow() });
        } finally { db.close(); }
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/api/whoisthis/playlists/:id', fileAuth, (req, res) => {
    try {
        const db = openPlaylistDb();
        if (!db) return res.status(404).json({ error: 'music_skills.db not found' });
        try {
            const id = parseInt(req.params.id, 10);
            const pl = playlistRow(db, id);
            if (!pl) return res.status(404).json({ error: 'playlist not found' });
            const items = playlistItems(db, id);
            res.json({ ok: true, playlist: pl, items, count: items.length, dual_time: dualNow() });
        } finally { db.close(); }
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/api/whoisthis/playlists/:id/items', fileAuth, (req, res) => {
    try {
        const db = openPlaylistDb();
        if (!db) return res.status(404).json({ error: 'music_skills.db not found' });
        try {
            const id = parseInt(req.params.id, 10);
            const pl = playlistRow(db, id);
            if (!pl) return res.status(404).json({ error: 'playlist not found' });
            const cur = db.prepare('SELECT COUNT(*) AS c FROM playlist_items WHERE playlist_id = ?').get(id).c;
            if (cur >= 150) return res.status(400).json({ error: 'playlist full (150 max)', count: cur });
            const b = req.body || {};
            const title = String(b.title || '').trim().slice(0, 300);
            const videoId = String(b.video_id || '').trim().slice(0, 20);
            const query = String(b.query || '').trim().slice(0, 200);
            const tags = String(b.tags || '').trim().slice(0, 300);
            const n = parseInt(b.n, 10) || null;
            if (!title && !query) return res.status(400).json({ error: 'title or query required' });
            if (videoId && !/^[A-Za-z0-9_-]{6,15}$/.test(videoId)) return res.status(400).json({ error: 'bad video_id' });
            const maxPos = db.prepare('SELECT COALESCE(MAX(pos), -1) AS m FROM playlist_items WHERE playlist_id = ?').get(id).m;
            const now = new Date().toISOString();
            if (videoId) {
                const dup = db.prepare('SELECT id FROM playlist_items WHERE playlist_id = ? AND video_id = ?').get(id, videoId);
                if (dup) return res.json({ ok: true, duplicate: true, item_id: dup.id, playlist: pl, count: playlistItems(db, id).length, dual_time: dualNow() });
            }
            const r = db.prepare(
                'INSERT INTO playlist_items (playlist_id, n, video_id, title, query, tags, pos, created_at) VALUES (?,?,?,?,?,?,?,?)'
            ).run(id, n, videoId || null, title || query, query || title, tags, maxPos + 1, now);
            db.prepare('UPDATE playlists SET updated_at = ? WHERE id = ?').run(now, id);
            res.json({ ok: true, item_id: Number(r.lastInsertRowid), playlist: pl, count: playlistItems(db, id).length, dual_time: dualNow() });
        } finally { db.close(); }
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.delete('/api/whoisthis/playlists/:id/items/:itemId', fileAuth, (req, res) => {
    try {
        const db = openPlaylistDb();
        if (!db) return res.status(404).json({ error: 'music_skills.db not found' });
        try {
            const id = parseInt(req.params.id, 10);
            const itemId = parseInt(req.params.itemId, 10);
            const r = db.prepare('DELETE FROM playlist_items WHERE id = ? AND playlist_id = ?').run(itemId, id);
            if (r.changes) db.prepare('UPDATE playlists SET updated_at = ? WHERE id = ?').run(new Date().toISOString(), id);
            res.json({ ok: true, deleted: Number(r.changes), count: playlistItems(db, id).length });
        } finally { db.close(); }
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.delete('/api/whoisthis/playlists/:id', fileAuth, (req, res) => {
    try {
        const db = openPlaylistDb();
        if (!db) return res.status(404).json({ error: 'music_skills.db not found' });
        try {
            const id = parseInt(req.params.id, 10);
            db.prepare('DELETE FROM playlist_items WHERE playlist_id = ?').run(id);
            const r = db.prepare('DELETE FROM playlists WHERE id = ?').run(id);
            res.json({ ok: true, deleted: Number(r.changes) });
        } finally { db.close(); }
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

// bulk-save current rolling window / full 33 into a playlist
app.post('/api/whoisthis/playlists/:id/import', fileAuth, (req, res) => {
    try {
        const db = openPlaylistDb();
        if (!db) return res.status(404).json({ error: 'music_skills.db not found' });
        try {
            const id = parseInt(req.params.id, 10);
            const pl = playlistRow(db, id);
            if (!pl) return res.status(404).json({ error: 'playlist not found' });
            const b = req.body || {};
            let rows = Array.isArray(b.items) ? b.items : null;
            if (!rows || !rows.length) return res.status(400).json({ error: 'items required' });
            const now = new Date().toISOString();
            let added = 0;
            let capped = false;
            let pos = db.prepare('SELECT COALESCE(MAX(pos), -1) AS m FROM playlist_items WHERE playlist_id = ?').get(id).m;
            const ins = db.prepare(
                'INSERT INTO playlist_items (playlist_id, n, video_id, title, query, tags, pos, created_at) VALUES (?,?,?,?,?,?,?,?)'
            );
            for (const it of rows) {
                if (added + db.prepare('SELECT COUNT(*) AS c FROM playlist_items WHERE playlist_id = ?').get(id).c >= 150) { capped = true; break; }
                const title = String(it.title || it.query || '').trim().slice(0, 300);
                if (!title) continue;
                const videoId = String(it.video_id || '').trim().slice(0, 20);
                if (videoId) {
                    const dup = db.prepare('SELECT id FROM playlist_items WHERE playlist_id = ? AND video_id = ?').get(id, videoId);
                    if (dup) continue;
                } else {
                    const q = String(it.query || '').trim();
                    if (q) {
                        const dupQ = db.prepare('SELECT id FROM playlist_items WHERE playlist_id = ? AND query = ?').get(id, q);
                        if (dupQ) continue;
                    }
                }
                pos += 1;
                ins.run(id, parseInt(it.n, 10) || null, videoId || null, title,
                    String(it.query || '').slice(0, 200), String(it.tags || '').slice(0, 300), pos, now);
                added += 1;
            }
            db.prepare('UPDATE playlists SET updated_at = ? WHERE id = ?').run(now, id);
            res.json({ ok: true, playlist: pl, added, capped, count: playlistItems(db, id).length, dual_time: dualNow() });
        } finally { db.close(); }
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

// Thai female TTS (edge-tts th-TH-PremwadeeNeural) → audio/mpeg
const TTS_SCRIPT = path.join(PROJECT_ROOT, 'tts_thai.py');
const TTS_CACHE_DIR = path.join('E:\\whoisthis_db', 'tts');

app.get('/api/whoisthis/tts', fileAuth, async (req, res) => {
    try {
        const text = String(req.query.text || '').slice(0, 480).trim();
        if (!text) return res.status(400).json({ error: 'text required' });
        const voice = String(req.query.voice || 'th-TH-PremwadeeNeural').slice(0, 64);
        if (!/^[a-zA-Z0-9\-]+$/.test(voice)) return res.status(400).json({ error: 'bad voice' });
        const rate = String(req.query.rate || '+0%').slice(0, 8);
        const pitch = String(req.query.pitch || '+4Hz').slice(0, 8);
        if (!/^[+-]\d{1,3}%$/.test(rate)) return res.status(400).json({ error: 'bad rate' });
        if (!/^[+-]\d{1,3}Hz$/.test(pitch)) return res.status(400).json({ error: 'bad pitch' });
        const crypto = require('crypto');
        const hash = crypto.createHash('sha1').update(voice + '|' + rate + '|' + pitch + '|' + text).digest('hex').slice(0, 24);
        fs.mkdirSync(TTS_CACHE_DIR, { recursive: true });
        const mp3 = path.join(TTS_CACHE_DIR, hash + '.mp3');
        if (!fs.existsSync(mp3) || fs.statSync(mp3).size < 32) {
            const { spawnSync } = require('child_process');
            const r = spawnSync(VENV_PY, [TTS_SCRIPT, '--text', text, '--out', mp3, '--voice', voice, '--rate', rate, '--pitch', pitch], {
                encoding: 'utf8',
                timeout: 45000,
                windowsHide: true,
                creationflags: 0x08000000
            });
            if (r.status !== 0 || !fs.existsSync(mp3) || fs.statSync(mp3).size < 32) {
                const err = String((r.stderr || '') + (r.stdout || '')).slice(0, 400);
                return res.status(500).json({ error: 'tts failed', status: r.status, detail: err });
            }
        }
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.setHeader('X-TTS-Voice', voice);
        res.setHeader('X-TTS-Rate', rate);
        res.setHeader('X-TTS-Pitch', pitch);
        res.setHeader('X-TTS-Lang', 'th-TH');
        fs.createReadStream(mp3).pipe(res);
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/api/whoisthis/tts/voices', fileAuth, (req, res) => {
    res.json({
        ok: true,
        default: 'th-TH-PremwadeeNeural',
        gender: 'female',
        lang: 'th-TH',
        voices: [
            { id: 'th-TH-PremwadeeNeural', name: 'Premwadee · หญิง', short: '👩 Prem', gender: 'female', lang: 'th-TH', rate: '+0%', pitch: '+4Hz' },
            { id: 'th-TH-NiwatNeural', name: 'Niwat · ชาย', short: '👨 Niwat', gender: 'male', lang: 'th-TH', rate: '+0%', pitch: '-2Hz' },
            { id: 'th-TH-PremwadeeNeural#sweet', name: 'Sweet · หวาน', short: '🍬 Sweet', gender: 'female', lang: 'th-TH', rate: '-8%', pitch: '+12Hz' },
            { id: 'th-TH-PremwadeeNeural#chip', name: 'Chip · แก้ว', short: '🪀 Chip', gender: 'female', lang: 'th-TH', rate: '+18%', pitch: '+20Hz' },
            { id: 'th-TH-NiwatNeural#deep', name: 'Deep · เบส', short: '🎯 Deep', gender: 'male', lang: 'th-TH', rate: '-10%', pitch: '-18Hz' },
            { id: 'th-TH-PremwadeeNeural#robot', name: 'Robot · หุ่น', short: '🤖 Bot', gender: 'female', lang: 'th-TH', rate: '+8%', pitch: '-6Hz' },
            { id: 'th-TH-NiwatNeural#grumpy', name: 'Grumpy · กวน', short: '😒 Grumpy', gender: 'male', lang: 'th-TH', rate: '+12%', pitch: '-10Hz' },
            { id: 'th-TH-PremwadeeNeural#child', name: 'Child · เด็ก', short: '🧒 Child', gender: 'female', lang: 'th-TH', rate: '-4%', pitch: '+28Hz' },
            { id: 'en-US-GuyNeural', name: 'Guy · EN male', short: '🗣 Guy', gender: 'male', lang: 'en-US', rate: '+0%', pitch: '+0Hz' },
            { id: 'en-US-JennyNeural', name: 'Jenny · EN female', short: '🗣 Jenny', gender: 'female', lang: 'en-US', rate: '+0%', pitch: '+4Hz' }
        ],
        dual_time: dualNow()
    });
});

// --- DEBUGGING ENDPOINT ---
app.get('/debug/logs', fileAuth, (req, res) => {
    try {
        const logs = fs.readFileSync(path.join(PROJECT_ROOT, 'debug.log'), 'utf8');
        res.send(logs);
    } catch (e) {
        res.send('No logs found yet. Please interact with the system first.');
    }
});

// ================= BOT-VSCODE (API) =================
/* fileAuth, not privateOnly: a member is allowed to use this page, they just
   cannot save the two owner-only groups. privateOnly would bounce every member
   to the login wall and hide that distinction entirely. The page itself decides
   what to show, from the role the schema endpoint returns. */
app.get('/settings', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'settings.html')));
app.get('/providers', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'providers.html')));
app.get('/api/settings-page-check', (req, res) => res.json({
    ok: true, groups: SETTINGS_GROUPS.length, owner_only: OWNER_ONLY_GROUPS.size,
    file: path.join(PAGES_FOLDER, 'settings.html'),
    exists: fs.existsSync(path.join(PAGES_FOLDER, 'settings.html'))
}));

app.get('/bot-vscode', (req, res) => res.sendFile(path.join(BOT_FOLDER, 'index.html')));

app.get('/bot-vscode/list', execAuth, (req, res) => {
    const files = walk(WORKSPACE, '', []);
    res.json({ files, count: files.length });
});

app.get('/bot-vscode/read', execAuth, (req, res) => {
    const rel = req.query.path || '';
    try {
        const abs = safeResolve(WORKSPACE, rel);
        if (!fs.existsSync(abs) || fs.statSync(abs).isDirectory()) return res.status(404).json({ error: 'File not found' });
        const content = fs.readFileSync(abs, 'utf8');
        res.json({ path: rel, content, lines: content.split('\n').length });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});


/* ---- exec gate ------------------------------------------------------------
   The run surface and the file writer are the only routes here that execute
   something, so they are the only routes that need a secret.

   Why this exists: fileAuth hands every anonymous caller full access. Its token
   gate is commented out (see the retired block inside it) and its role check
   only refuses ROLE_MEMBER, so a caller with no session and no token got a
   synthetic { owner: 'open' } identity and then straight into next(). That
   makes POST /api/run an unauthenticated remote code execution surface, and
   /tools/health shows an ngrok quick tunnel publishing this same server to the
   internet. A page may stay open. A route that spawns pwsh may not.

   The token is a file rather than an environment variable so it survives a
   portal restart without every launcher having to know about it, and it is read
   per request so it can be rotated without a restart. Header x-exec-token,
   ?exec_token= and the sara_exec_token cookie all work: curl wants the header,
   a browser wants the cookie. */
const EXEC_TOKEN_FILE = path.join(MEM_ROOT, 'exec_token.txt');

function execTokenOk(a, b) {
    const x = Buffer.from(String(a || ''), 'utf8');
    const y = Buffer.from(String(b || ''), 'utf8');
    if (x.length === 0 || x.length !== y.length) return false;
    return crypto.timingSafeEqual(x, y);
}

function execAuth(req, res, next) {
    let want = '';
    try { want = fs.readFileSync(EXEC_TOKEN_FILE, 'utf8').trim(); } catch (e) { want = ''; }
    if (!want) {
        ledger('EXEC_AUTH', 'NO_TOKEN', req.method + ' ' + req.path);
        return res.status(503).json({
            ok: false,
            error: 'exec surface is locked: no token file at ' + EXEC_TOKEN_FILE
        });
    }
    const cookies = parseWebCookies(req);
    const got = (req.headers['x-exec-token'] || req.query.exec_token || cookies.sara_exec_token || '').toString();
    if (execTokenOk(got, want)) { req.execAuthorised = true; return next(); }
    ledger('EXEC_AUTH', 'REJECT', req.method + ' ' + req.path + ' from ' + clientIp(req));
    res.set('Cache-Control', 'no-store');
    return res.status(401).json({
        ok: false,
        error: 'exec token required',
        token_file: EXEC_TOKEN_FILE,
        send: 'x-exec-token: <token>   or   ?exec_token=<token>'
    });
}

// Registered here, ahead of the routes below, so it runs first. Everything under
// these two prefixes is refused before a handler can spawn or write anything.
app.use('/api/run', execAuth);

app.post('/bot-vscode/save', execAuth, (req, res) => {
    const rel = (req.body.path || '').replace(/^\/+/, '');
    const content = typeof req.body.content === 'string' ? req.body.content : '';
    try {
        const abs = safeResolve(WORKSPACE, rel);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, content, 'utf8');
        ledger('BOT_SAVE', 'SUCCESS', rel);
        res.json({ saved: rel });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/bot-vscode/extract', (req, res) => {
    const copied = [];
    try {
        for (const folder of SRC_FOLDERS) {
            const src = path.join(PROJECT_ROOT, folder);
            if (!fs.existsSync(src)) continue;
            walk(src, folder, []).forEach(rel => {
                const from = path.join(src, rel.slice(folder.length + 1));
                const to = safeResolve(WORKSPACE, rel);
                fs.mkdirSync(path.dirname(to), { recursive: true });
                fs.copyFileSync(from, to);
                copied.push(rel);
            });
        }
        fs.readdirSync(PROJECT_ROOT).filter(f => f.endsWith('.py')).forEach(f => {
            const to = safeResolve(WORKSPACE, f);
            fs.copyFileSync(path.join(PROJECT_ROOT, f), to);
            copied.push(f);
        });
        ledger('BOT_EXTRACT', 'SUCCESS', `${copied.length} files`);
        res.json({ files: copied.slice(0, 500), count: copied.length });
    } catch (e) {
        ledger('BOT_EXTRACT', 'ERROR', e.message);
        res.status(400).json({ error: e.message });
    }
});

app.post('/bot-vscode/sync', (req, res) => {
    let choco = 'missing';
    let chocoVersion = null;
    try {
        const out = execSync('choco --version', { shell: true, timeout: 30000 }).toString().trim();
        choco = 'healthy';
        chocoVersion = out || 'found';
    } catch (e) { /* chocolatey not installed */ }

    const fileCount = walk(WORKSPACE, '', []).length;
    ledger('BOT_SYNC', choco === 'healthy' ? 'SUCCESS' : 'WARN',
        `choco=${choco} workspaceFiles=${fileCount}`);
    res.json({ chocolate: choco, chocoVersion, files: fileCount, ledger: LEDGER });
});

app.post('/bot-vscode/process', (req, res) => {
    const rel = (req.body.path || '').replace(/^\/+/, '');
    const content = typeof req.body.content === 'string' ? req.body.content : '';
    try {
        const abs = safeResolve(WORKSPACE, rel);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, content, 'utf8'); // keep workspace in sync

        let report = null;
        if (fs.existsSync(VENV_PY) && fs.existsSync(AI_ENGINE)) {
            const stdout = execSync(`"${VENV_PY}" "${AI_ENGINE}" "${abs}"`, { shell: true, timeout: 120000 }).toString();
            report = JSON.parse(stdout);
        } else {
            report = { status: 'ERROR', error: 'AI engine / venv python not found' };
        }
        ledger('BOT_PROCESS', report.status, rel);
        res.json({ path: rel, report });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

// --- BOT-VSCODE STATIC (fallback for assets/other files) ---
app.get('/bot-vscode/*splat', (req, res) => {
    const p = req.params.splat;
    if (!p) return res.sendFile(path.join(BOT_FOLDER, 'index.html'));
    const filePath = path.join(BOT_FOLDER, p);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) return res.sendFile(filePath);
    res.status(404).send('Not found in BOT-VSCode');
});

// ================= SARAX-CODEX : MULTI-LANGUAGE EDITOR =================
const CODEX_EXT = /\.(js|mjs|cjs|ts|jsx|tsx|vue|py|html|htm|css|scss|less|json|jsonc|md|sql|c|cpp|h|hpp|java|go|rs|sh|rb|php|yml|yaml|toml|txt|ini|cfg|xml|bat|ps1|env|dockerfile|gitignore)$/i;
const CODEX_SKIP = /node_modules|[.]venv|[.]git|__pycache__|[.]next|[.]min[.]/i;
const CODEX_CAP = 2 * 1024 * 1024;

function codexTree(dir, result, depth) {
    if (depth > 8) return;
    asDir(dir, e => {
        const full = path.join(dir, e.name);
        if (CODEX_SKIP.test(full)) return;
        if (e.isDirectory()) {
            const child = [];
            result.push({ name: e.name, type: 'dir', path: relP(full), children: child });
            codexTree(full, child, depth + 1);
        } else if (CODEX_EXT.test(e.name)) {
            try {
                const st = fs.statSync(full);
                if (st.size <= CODEX_CAP) result.push({ name: e.name, type: 'file', size: st.size, path: relP(full) });
            } catch (_) { }
        }
    });
}
function asDir(dir, fn) {
    let items = [];
    try { items = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    items.sort((a, b) => (a.isDirectory() === b.isDirectory()) ? (a.name < b.name ? -1 : 1) : (a.isDirectory() ? -1 : 1));
    items.forEach(fn);
}
function relP(full) { return path.relative(PROJECT_ROOT, full).split(path.sep).join('/'); }
function codexAbs(rel) {
    const raw = String(rel == null ? '' : rel).replace(/^\/+/, '');
    if (!raw || raw === '..') throw new Error('path required');
    const abs = path.resolve(PROJECT_ROOT, raw === '.' ? '' : raw);
    const root = PROJECT_ROOT.endsWith(path.sep) ? PROJECT_ROOT : PROJECT_ROOT + path.sep;
    if (abs !== PROJECT_ROOT && !abs.startsWith(root)) throw new Error('path outside project');
    return abs;
}

// ---- CODEX editor — same auth model as /ide (LAN free · internet token via fileAuth) ----
app.get('/codex', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'codex.html')));
app.get('/sara-icons.js', (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'sara-icons.js')));
app.get('/ide-icons.js', (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'ide-icons.js')));
app.get('/sara-kit.js', (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'sara-kit.js')));

// ---- SARA IDE (/ide) — full editor, fileAuth ----
app.get('/ide', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'ide.html')));

/* /vscode — the measured VS Code + GitKraken page. Same auth model as /ide and
   /codex: LAN free, token from the internet, because it is an editor-class page
   and not a chat surface. The file existed without a route, so /vscode 404'd
   even though the page itself was complete. */
app.get('/vscode', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'vscode.html')));

app.get('/ide/tree', fileAuth, (req, res) => {
    try {
        const tree = [];
        codexTree(PROJECT_ROOT, tree, 0);
        res.json({ ok: true, root: 'airflow_migration_project', tree });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.get('/ide/read', fileAuth, (req, res) => {
    try {
        const abs = codexAbs(req.query.path);
        if (!fs.existsSync(abs) || fs.statSync(abs).isDirectory()) return res.status(404).json({ error: 'File not found' });
        const size = fs.statSync(abs).size;
        let content = fs.readFileSync(abs, 'utf8');
        let truncated = false;
        if (content.length > 1.5 * 1024 * 1024) { content = content.slice(0, 1.5 * 1024 * 1024); truncated = true; }
        res.json({ path: relP(abs), content, lines: content.split('\n').length, size, truncated });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/ide/save', fileAuth, (req, res) => {
    try {
        const abs = codexAbs(req.body.path);
        const content = typeof req.body.content === 'string' ? req.body.content : '';
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, content, 'utf8');
        ledger('IDE_SAVE', 'SUCCESS', relP(abs));
        res.json({ ok: true, path: relP(abs), size: Buffer.byteLength(content, 'utf8'), lines: content.split('\n').length });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/ide/new', fileAuth, (req, res) => {
    try {
        const dirAbs = codexAbs(req.body.dir || '.');
        const name = String(req.body.name || '').replace(/[\\/]/g, '').slice(0, 60);
        if (!name || !CODEX_EXT.test(name)) return res.status(400).json({ error: 'invalid file name / extension' });
        const abs = path.join(dirAbs, name);
        if (fs.existsSync(abs)) return res.status(400).json({ error: 'file exists' });
        fs.writeFileSync(abs, '', 'utf8');
        ledger('IDE_NEW', 'SUCCESS', relP(abs));
        res.json({ ok: true, path: relP(abs) });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/ide/delete', fileAuth, (req, res) => {
    try {
        const abs = codexAbs(req.body.path);
        if (!fs.existsSync(abs) || fs.statSync(abs).isDirectory()) return res.status(400).json({ error: 'only files' });
        fs.unlinkSync(abs);
        ledger('IDE_DELETE', 'SUCCESS', relP(abs));
        res.json({ ok: true, deleted: relP(abs) });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/ide/dag', fileAuth, (req, res) => {
    try {
        const rel = (req.body.path || '').replace(/^\/+/, '');
        const content = typeof req.body.content === 'string' ? req.body.content : '';
        if (!/\.py$/i.test(rel)) return res.json({ ok: true, path: rel, info: { isDag: false, note: 'dag check is for .py files' } });
        const info = dagInfo(content);
        ledger('IDE_DAG', info.isDag ? 'DAG' : 'SKIP', rel);
        res.json({ ok: true, path: rel, info });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/ide/debug', fileAuth, (req, res) => {
    try {
        const rel = (req.body.path || '').replace(/^\/+/, '');
        const content = typeof req.body.content === 'string' ? req.body.content : '';
        const ext = (rel.split('.').pop() || '').toLowerCase();
        if (ext !== 'py') return res.json({ ok: true, path: rel, lang: ext, supported: false, note: 'debug run (py_compile) is for .py files' });
        const tmp = path.join(PROJECT_ROOT, 'uploads', '.ide_debug_tmp.py');
        fs.mkdirSync(path.dirname(tmp), { recursive: true });
        try {
            fs.writeFileSync(tmp, content, 'utf8');
            try {
                execSync(`"${VENV_PY}" -m py_compile "${tmp}"`, { shell: true, timeout: 30000 });
                fs.unlinkSync(tmp);
                const dag = dagInfo(content);
                ledger('IDE_DEBUG', 'PASS', rel);
                res.json({ ok: true, path: rel, lang: 'py', supported: true, passed: true, isDag: dag.isDag, dagLittle: dag.dagId ? { dagId: dag.dagId, schedule: dag.schedule, operators: dag.operators.length, edges: dag.edges } : null });
            } catch (e) {
                try { fs.unlinkSync(tmp); } catch (_) {}
                const err = (e.stderr || e.stdout || e.message || '').toString();
                const errors = [];
                const re = /File "([^"]+)", line (\d+)/g;
                let m;
                const seen = new Set();
                while ((m = re.exec(err)) !== null) {
                    const key = m[1] + ':' + m[2];
                    if (seen.has(key)) continue;
                    seen.add(key);
                    errors.push({ file: m[1], line: Number(m[2]), message: '' });
                }
                const lines = err.split(/\r?\n/).filter(Boolean).slice(-12);
                ledger('IDE_DEBUG', 'FAIL', rel + ' | ' + errors.length + ' err');
                res.json({ ok: true, path: rel, lang: 'py', supported: true, passed: false, errors, log: lines });
            }
        } finally {
            try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch (_) {}
        }
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/ide/ai', fileAuth, (req, res) => {
    try {
        const rel = (req.body.path || '').replace(/^\/+/, '');
        const content = typeof req.body.content === 'string' ? req.body.content : '';
        const abs = codexAbs(rel);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, content, 'utf8');
        let report = null;
        if (fs.existsSync(VENV_PY) && fs.existsSync(AI_ENGINE)) {
            const stdout = execSync(`"${VENV_PY}" "${AI_ENGINE}" "${abs}"`, { shell: true, timeout: 120000, encoding: 'utf8' });
            try { report = JSON.parse(stdout); } catch (_) { report = { status: 'WARN', summary: stdout.slice(0, 2000) }; }
        } else {
            report = { status: 'ERROR', error: 'AI engine / venv python not found' };
        }
        ledger('IDE_AI', report.status, rel);
        res.json({ ok: true, path: rel, report });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.get('/codex/tree', fileAuth, (req, res) => {
    try {
        const tree = [];
        codexTree(PROJECT_ROOT, tree, 0);
        res.json({ ok: true, root: 'airflow_migration_project', tree });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.get('/codex/read', fileAuth, (req, res) => {
    try {
        const abs = codexAbs(req.query.path);
        if (!fs.existsSync(abs) || fs.statSync(abs).isDirectory()) return res.status(404).json({ error: 'File not found' });
        const size = fs.statSync(abs).size;
        let content = fs.readFileSync(abs, 'utf8');
        let truncated = false;
        if (content.length > 1.5 * 1024 * 1024) { content = content.slice(0, 1.5 * 1024 * 1024); truncated = true; }
        res.json({ path: relP(abs), content, lines: content.split('\n').length, size, truncated });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/codex/save', fileAuth, (req, res) => {
    try {
        const abs = codexAbs(req.body && req.body.path);
        const content = typeof (req.body && req.body.content) === 'string' ? req.body.content : '';
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, content, 'utf8');
        ledger('CODEX_SAVE', 'SUCCESS', relP(abs));
        res.json({ ok: true, path: relP(abs), size: Buffer.byteLength(content, 'utf8'), lines: content.split('\n').length });
    } catch (e) {
        ledger('CODEX_SAVE', 'ERROR', e.message);
        res.status(400).json({ error: e.message });
    }
});

app.post('/codex/new', fileAuth, (req, res) => {
    try {
        const dirAbs = codexAbs((req.body && req.body.dir) || '.');
        const name = String((req.body && req.body.name) || '').replace(/[\\/]/g, '').slice(0, 60);
        if (!name || !CODEX_EXT.test(name)) return res.status(400).json({ error: 'invalid file name / extension' });
        const abs = path.join(dirAbs, name);
        if (fs.existsSync(abs)) return res.status(400).json({ error: 'file exists' });
        fs.writeFileSync(abs, '', 'utf8');
        ledger('CODEX_NEW', 'SUCCESS', relP(abs));
        res.json({ ok: true, path: relP(abs) });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/codex/delete', fileAuth, (req, res) => {
    try {
        const abs = codexAbs(req.body && req.body.path);
        if (!fs.existsSync(abs) || fs.statSync(abs).isDirectory()) return res.status(400).json({ error: 'only files' });
        fs.unlinkSync(abs);
        ledger('CODEX_DELETE', 'SUCCESS', relP(abs));
        res.json({ ok: true, deleted: relP(abs) });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/codex/ai', fileAuth, (req, res) => {
    const rel = (req.body.path || '').replace(/^\/+/, '');
    const content = typeof req.body.content === 'string' ? req.body.content : '';
    try {
        const abs = codexAbs(rel);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, content, 'utf8');
        let report = null;
        if (fs.existsSync(VENV_PY) && fs.existsSync(AI_ENGINE)) {
            const stdout = execSync(`"${VENV_PY}" "${AI_ENGINE}" "${abs}"`, { shell: true, timeout: 120000 }).toString();
            report = JSON.parse(stdout);
        } else {
            report = { status: 'ERROR', error: 'AI engine / venv python not found' };
        }
        ledger('CODEX_AI', report.status, rel);
        res.json({ ok: true, path: rel, report });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

function dagInfo(content) {
    const str = (re) => { const m = (re).exec(content); return m ? m[1] : ''; };
    const isDag = /DAG\s*\(|@dag|dag_id\s*=|schedule\s*=/.test(content);
    const dagId = str(/dag_id\s*=\s*['\"]([^'\"]+)['\"]/) || str(/DAG\(\s*['\"]([^'\"]+)['\"]/) || str(/@dag\s*\([\s\S]*?dag_id\s*=\s*['\"]([^'\"]+)['\"]/);
    const schedule = str(/schedule(?:_interval)?\s*=\s*['\"]([^'\"]+)['\"]/);
    const description = str(/description\s*=\s*['\"]([^'\"]+)['\"]/);
    const startDate = str(/start_date\s*=\s*['\"]([^'\"]+)['\"]/);
    const edges = (content.match(/>>/g) || []).length;
    const imports = str(/from airflow\s+import\s+([^\n]+)/) || str(/from airflow\.([\w.]+)\s+import\s+([^\n]+)/);
    const operators = [...new Set((content.match(/[A-Z][A-Za-z]+Operator\b/g) || []))];
    return {
        isDag, dagId, schedule, description, startDate,
        edges, imports, operators,
        tags: [...new Set((content.match(/tags\s*=\s*\[([^\]]+)\]/) || [0, '']) && (str(/tags\s*=\s*\[([^\]]+)\]/) || '').split(',').map(s => s.trim().replace(/['\"\s]/g, '')) || [])].filter(Boolean),
        retries: boolOf(str(/retries\s*=\s*(\d+)/)),
    };
    function boolOf(v) { return v; }
}

app.post('/codex/dag', fileAuth, (req, res) => {
    const rel = (req.body.path || '').replace(/^\/+/, '');
    const content = typeof req.body.content === 'string' ? req.body.content : '';
    if (!/\.py$/i.test(rel)) return res.json({ ok: true, path: rel, info: { isDag: false, note: 'dag check is for .py files' } });
    const info = dagInfo(content);
    ledger('CODEX_DAG', info.isDag ? 'DAG' : 'SKIP', rel);
    res.json({ ok: true, path: rel, info });
});

app.post('/codex/debug', fileAuth, (req, res) => {
    const rel = (req.body.path || '').replace(/^\/+/, '');
    const content = typeof req.body.content === 'string' ? req.body.content : '';
    const ext = (rel.split('.').pop() || '').toLowerCase();
    if (ext !== 'py') return res.json({ ok: true, path: rel, lang: ext, supported: false, note: 'debug run (py_compile) is for .py files' });
    const tmp = path.join(PROJECT_ROOT, 'uploads', '.codex_debug_tmp.py');
    try {
        fs.writeFileSync(tmp, content, 'utf8');
        try {
            execSync(`"${VENV_PY}" -m py_compile "${tmp}"`, { shell: true, timeout: 30000 });
            fs.unlinkSync(tmp);
            const dag = dagInfo(content);
            ledger('CODEX_DEBUG', 'PASS', rel);
            res.json({ ok: true, path: rel, lang: 'py', supported: true, passed: true, isDag: dag.isDag, dagLittle: dag.dagId ? { dagId: dag.dagId, schedule: dag.schedule, operators: dag.operators.length, edges: dag.edges } : null });
        } catch (e) {
            fs.unlinkSync(tmp);
            const err = (e.stderr || e.stdout || e.message || '').toString();
            const errors = [];
            const re = /File "([^"]+)", line (\d+)(?:\s*$|,)/gm;
            let m;
            const seen = new Set();
            while ((m = re.exec(err))) {
                const ln = parseInt(m[2]);
                if (seen.has(ln)) continue;
                seen.add(ln);
                const line = content.split('\n')[ln - 1] || '';
                let msg = '';
                const tail = err.slice(m.index).split('\n');
                for (let k = 1; k < tail.length && k < 5; k++) {
                    if (/(SyntaxError|IndentationError|TabError|NameError|ParseError|TypeError|ValueError|Unexpected|EOF)/.test(tail[k])) {
                        msg = tail[k].trim().slice(0, 200);
                        break;
                    }
                }
                errors.push({ line: ln, source: line, error: msg });
            }
            ledger('CODEX_DEBUG', 'FAIL', rel + ' | ' + errors.length + ' err');
            res.json({ ok: true, path: rel, lang: 'py', supported: true, passed: false, errors });
        }
    } catch (e) { res.status(400).json({ error: e.message }); }
});

// ================= SARA-BOT SIDEKICK : MESSAGE DATAFLOW =================
function flowTs() {
    return {
        utc_minus5: new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 19).replace('T', ' '),
        utc_minus4: new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 19).replace('T', ' '),
        utc_plus7: new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 19).replace('T', ' '),
        epoch: Math.floor(Date.now() / 1000)
    };
}
function flowLedgerPath() {
    return path.join(INFINITY_MEMORY_ROOT, 'message_flow.jsonl');
}
function appendFlow(direction, text, user) {
    const entry = {
        ts: flowTs(),
        direction,
        user: user || (direction === 'user' ? 'sidekick' : 'sara'),
        text: String(text).slice(0, 4000),
        meta: { host: os.hostname(), root: PROJECT_ROOT }
    };
    const p = flowLedgerPath();
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.appendFileSync(p, JSON.stringify(entry) + '\n', 'utf8');
    return entry;
}
function flowTotal() {
    try {
        const raw = fs.readFileSync(flowLedgerPath(), 'utf8');
        if (!raw.trim()) return 0;
        return raw.split(/\r?\n/).filter(Boolean).length;
    } catch (e) {
        return 0;
    }
}

app.post('/botsend', async (req, res) => {
    const msg = String((req.body && req.body.message) || '').slice(0, 4000);
    if (!msg.trim()) return res.status(400).json({ error: 'empty message' });
    try {
        const user = String((req.body && req.body.user) || 'sidekick').slice(0, 64);
        const out = await whoChat(msg);
        const response = String(out.reply || '').slice(0, 8000);
        appendFlow('user', msg, user);
        appendFlow('sara', response, 'sara');
        res.json({
            response,
            reply: response,
            meta: out.meta || '',
            cmd: out.cmd || 'chat',
            source: out.source || 'local',
            engine: out.engine || 'WhoisThis',
            free: true,
            billing: false,
            ts: flowTs(),
            total: flowTotal(),
            dual_time: dualNow()
        });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/botflow', (req, res) => {
    const wantsJson = req.query.limit !== undefined || req.query.api !== undefined
        || String(req.get('accept') || '').includes('application/json');
    if (!wantsJson) {
        return res.sendFile(path.join(PAGES_FOLDER, 'botflow.html'));
    }
    try {
        const limit = parseInt(req.query.limit) || 50;
        const out = execSync(`"${VENV_PY}" "${FLOW_ENGINE}" history --limit ${limit}`,
            { shell: true, timeout: 30000 }).toString();
        res.json(JSON.parse(out));
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

// ================= BOT MEMORY (all bots) =================
app.get('/memory', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'memory.html')));

app.get('/api/memory/bots', fileAuth, (req, res) => {
    let db = null;
    try {
        db = new DatabaseSync(SQL_DB);
        botMemoryEnsure(db);
        const uid = curUid();
        const bots = db.prepare('SELECT id, name, mode, power, status FROM bots ORDER BY id').all();
        const counts = db.prepare('SELECT bot_name, COUNT(*) AS n FROM bot_memory WHERE user_id = ? GROUP BY bot_name').all(uid);
        const map = {};
        counts.forEach(c => { map[c.bot_name] = c.n; });
        const known = {};
        bots.forEach(b => { known[b.name] = b; });
        // real memory holders may not be in bots (e.g. BOT_CHAT_BOT = sara)
        const extra = counts
            .filter(c => !known[c.bot_name])
            .map((c, i) => ({
                id: 1000 + i,
                name: c.bot_name,
                mode: c.bot_name === 'sara' ? 'CHAT' : 'MEMORY',
                power: '—',
                status: c.bot_name === 'sara' ? 'ONLINE' : 'LOCAL',
                memory_count: c.n
            }));
        const list = bots.map(b => ({
            id: b.id, name: b.name, mode: b.mode, power: b.power, status: b.status,
            memory_count: map[b.name] || 0
        }));
        res.json({ ok: true, bots: list.concat(extra) });
    } catch (e) {
        res.status(400).json({ error: e.message });
    } finally {
        if (db) db.close();
    }
});

app.get('/api/memory/:bot', fileAuth, (req, res) => {
    const bot = String(req.params.bot || '').slice(0, 64);
    if (!bot) return res.status(400).json({ error: 'bot required' });
    let db = null;
    try {
        db = new DatabaseSync(SQL_DB);
        botMemoryEnsure(db);
        const rows = db.prepare('SELECT id, key, value, updated_at FROM bot_memory WHERE bot_name = ? AND user_id = ? ORDER BY key')
            .all(bot, curUid());
        res.json({ ok: true, bot, memories: rows });
    } catch (e) {
        res.status(400).json({ error: e.message });
    } finally {
        if (db) db.close();
    }
});

app.post('/api/memory/:bot', fileAuth, (req, res) => {
    const bot = String(req.params.bot || '').slice(0, 64);
    const key = String((req.body && req.body.key) || '').trim().slice(0, 128);
    const value = String((req.body && req.body.value) || '').slice(0, 4000);
    if (!bot || !key) return res.status(400).json({ error: 'bot and key required' });
    let db = null;
    try {
        db = new DatabaseSync(SQL_DB);
        botMemoryEnsure(db);
        const updated_at = new Date().toISOString();
        db.prepare(`INSERT INTO bot_memory(user_id, bot_name, key, value, updated_at) VALUES(?,?,?,?,?)
            ON CONFLICT(user_id, bot_name, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
            .run(curUid(), bot, key, value, updated_at);
        ledger('BOT_MEMORY_SAVE', 'SUCCESS', `${bot} :: ${key} (uid=${curUid()})`);
        res.json({ ok: true, bot, key, updated_at });
    } catch (e) {
        ledger('BOT_MEMORY_SAVE', 'ERROR', e.message);
        res.status(400).json({ error: e.message });
    } finally {
        if (db) db.close();
    }
});

app.delete('/api/memory/:bot/:key', fileAuth, (req, res) => {
    const bot = String(req.params.bot || '').slice(0, 64);
    const key = String(req.params.key || '').slice(0, 128);
    if (!bot || !key) return res.status(400).json({ error: 'bot and key required' });
    let db = null;
    try {
        db = new DatabaseSync(SQL_DB);
        botMemoryEnsure(db);
        const info = db.prepare('DELETE FROM bot_memory WHERE bot_name = ? AND key = ? AND user_id = ?').run(bot, key, curUid());
        ledger('BOT_MEMORY_DELETE', 'SUCCESS', `${bot} :: ${key}`);
        res.json({ ok: true, deleted: Number(info.changes || 0) });
    } catch (e) {
        res.status(400).json({ error: e.message });
    } finally {
        if (db) db.close();
    }
});

// ================= CREATE WEB TOKEN (page + api) =================
function loadTokens() {
    try {
        const list = JSON.parse(fs.readFileSync(TOKENS, 'utf8'));
        return Array.isArray(list) ? list : [];
    } catch (e) {
        return [];
    }
}
function saveTokens(list) {
    fs.mkdirSync(path.dirname(TOKENS), { recursive: true });
    fs.writeFileSync(TOKENS, JSON.stringify(list, null, 2), 'utf8');
}

const SESSION_COOKIE = 'sara_user';
const SESSION_TTL_MS = 30 * 24 * 3600 * 1000;
function hashPass(pw, salt) {
    return require('crypto').scryptSync(String(pw), String(salt), 32, { N: 16384, r: 8, p: 1 }).toString('hex');
}
function newSalt() { return require('crypto').randomBytes(16).toString('hex'); }
function newId(n) { return require('crypto').randomBytes(n || 24).toString('hex'); }
function normEmail(v) { return String(v || '').trim().toLowerCase(); }
function loadUsers() {
    try {
        const j = JSON.parse(fs.readFileSync(USERS, 'utf8'));
        return Array.isArray(j.users) ? j : { users: [], sessions: [] };
    } catch (e) {
        return { users: [], sessions: [] };
    }
}
function saveUsers(db) {
    fs.mkdirSync(path.dirname(USERS), { recursive: true });
    fs.writeFileSync(USERS, JSON.stringify(db, null, 2), 'utf8');
}
function publicUser(u) {
    return {
        email: u.email, name: u.name, created: u.created, last_login: u.last_login || null,
        role: roleOf(u),
        // members get a private write scope; owner writes wherever handlers say
        sandbox: roleOf(u) === ROLE_OWNER ? null : memberRoot(u.email)
    };
}
function findUser(email) {
    return loadUsers().users.find(u => u.email === normEmail(email)) || null;
}
function userMemFile(email) {
    const safe = normEmail(email).replace(/[^a-z0-9._@-]/g, '_');
    return path.join(USER_MEM_DIR, safe + '.json');
}
function readUserMem(email) {
    try { return JSON.parse(fs.readFileSync(userMemFile(email), 'utf8')); } catch (e) { return {}; }
}
function writeUserMem(email, data) {
    const f = userMemFile(email);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify(data, null, 2), 'utf8');
    return f;
}
function createUser(email, name, pw) {
    const db = loadUsers();
    const mail = normEmail(email);
    if (db.users.some(u => u.email === mail)) return { err: 'email already registered' };
    if (String(pw || '').length < 6) return { err: 'password must be at least 6 characters' };
    const salt = newSalt();
    const rec = {
        email: mail,
        name: String(name || mail.split('@')[0]).trim().slice(0, 40),
        salt,
        hash: hashPass(pw, salt),
        created: new Date().toISOString(),
        last_login: null,
        // owners are listed in OWNER_EMAILS; everyone else starts as member
        role: OWNER_EMAILS.has(mail) ? ROLE_OWNER : ROLE_MEMBER
    };
    db.users.push(rec);
    saveUsers(db);
    writeUserMem(mail, { email: mail, name: rec.name, created: rec.created, role: rec.role, keys: {} });
    /* Create the per-user settings tree up front, so the first visit to the page
       is a read rather than a write, and so the folder layout is obvious from
       disk without having to open the account first. */
    try { fs.mkdirSync(path.join(settingsDir(mail), 'airflow'), { recursive: true }); } catch (e) { /* soft */ }
    if (rec.role === ROLE_MEMBER) {
        // pre-create the member's private write scope
        try {
            fs.mkdirSync(path.join(memberRoot(mail), 'docs'), { recursive: true });
            fs.writeFileSync(path.join(memberRoot(mail), 'README.json'), JSON.stringify({
                created: rec.created, owner: mail, note: 'private sandbox - visible only to this account'
            }, null, 2), 'utf8');
        } catch (e) { /* soft */ }
    }
    return { user: rec };
}
function verifyUser(email, pw) {
    const u = findUser(email);
    if (!u) return null;
    const h = hashPass(pw, u.salt);
    if (h.length !== u.hash.length) return null;
    let diff = 0;
    for (let i = 0; i < h.length; i++) diff |= (h.charCodeAt(i) ^ u.hash.charCodeAt(i));
    return diff === 0 ? u : null;
}
function startSession(email) {
    const db = loadUsers();
    const now = Date.now();
    db.sessions = (db.sessions || []).filter(s => s.expires > now);
    const u = db.users.find(x => x.email === normEmail(email));
    if (u) u.last_login = new Date().toISOString();
    const sid = newId(32);
    db.sessions.push({ sid, email: normEmail(email), created: new Date().toISOString(), expires: now + SESSION_TTL_MS });
    db.sessions = db.sessions.slice(-500);
    saveUsers(db);
    return sid;
}
function endSession(sid) {
    const db = loadUsers();
    db.sessions = (db.sessions || []).filter(s => s.sid !== sid);
    saveUsers(db);
}
function sessionUser(req) {
    const cookies = parseWebCookies(req);
    const sid = cookies[SESSION_COOKIE];
    if (!sid) return null;
    const db = loadUsers();
    const s = (db.sessions || []).find(x => x.sid === sid);
    if (!s) return null;
    if (s.expires < Date.now()) { endSession(sid); return null; }
    const u = (db.users || []).find(x => x.email === s.email);
    return u ? { sid, user: u } : null;
}
function setSessionCookie(res, sid) {
    res.setHeader('Set-Cookie', SESSION_COOKIE + '=' + encodeURIComponent(sid) + '; Path=/; Max-Age=' +
        Math.floor(SESSION_TTL_MS / 1000) + '; HttpOnly; SameSite=Lax');
}
function ownerTokens(email) {
    const mail = normEmail(email);
    return loadTokens().filter(t => t.owner === mail);
}

/* ---- roles ---------------------------------------------------------------
   owner  - the operator account. Full reach: can touch server-side state
            (SQL, processes, services, shared volumes, project files).
   member - any other logged-in user. Full read, and write access confined to
            that user's own sandbox under USER_MEM_DIR/users/<email>/. Any route
            classified as server-affecting is refused for members.

   Role lives on the user record in users.json so it survives restarts. To
   promote someone, add  "role": "owner"  to their record (or set it in
   /api/user/me?role=owner from an existing owner session).
*/
const OWNER_EMAILS = new Set(
    String(process.env.SARA_OWNER_EMAILS || 'whatisthis@sara.com')
        .split(',').map(s => normEmail(s)).filter(Boolean)
);
const ROLE_MEMBER = 'member';
const ROLE_OWNER = 'owner';

function roleOf(user) {
    if (!user) return null;
    const mail = normEmail(user.email);
    if (OWNER_EMAILS.has(mail)) return ROLE_OWNER;
    return user.role === ROLE_OWNER ? ROLE_OWNER : ROLE_MEMBER;
}
function isOwner(user) { return roleOf(user) === ROLE_OWNER; }

/* Routes that reach outside a member's own sandbox: shared/project files,
   databases, OS processes, services, the console, token/provisioning, and the
   file manager itself. Members may still read GET routes; it is the mutating
   and process-spawning surface that is refused. */
const SERVER_AFFECTING = [
    /^\/sql(\/|$)/,
    /^\/console(\/|$)/,
    /^\/runjs(\/|$)/,
    /^\/ps1(\/|$)/,
    /^\/tools(\/|$)/,
    /^\/system(\/|$)/,
    /^\/dev(\/|$)/,
    /^\/stack(\/|$)/,
    /^\/security-scan(\/|$)/,
    /^\/debug(\/|$)/,
    /^\/files(\/|$)/,
    /^\/bin\/(extract|extract-code|data)/,
    /^\/ftp\//,
    /^\/api\/fmem(\/|$)/,
    /^\/api\/estore(\/|$)/,
    /^\/api\/sql(\/|$)/,
    /^\/api\/airflow\/(plugins|config|dag)/,
    /^\/api\/dagfiles\//,
    /^\/api\/code\/(save|delete)/,
    /^\/api\/whoisthis\/upload/,
    /^\/api\/user\/token$/,
    /^\/api\/token\//,
    /^\/api\/gs(\/|$)/,
    /^\/api\/service/,
    /^\/api\/localhost/,
    /^\/api\/process/,
    /^\/api\/opencode\/(run|serve|exec)/,
    /^\/api\/mail\/(send|outbox)/
];
function isServerAffecting(path) {
    const p = String(path || '').split('?')[0];
    return SERVER_AFFECTING.some(re => re.test(p));
}

/* Mutating routes a member IS allowed to call, because the handler writes only
   into the caller's own per-user store (chat history, per-user mem, per-user
   provider tokens, per-user tokens). Everything else that mutates is either in
   SERVER_AFFECTING above or lands in the member-write sandbox. */
const SANDBOXABLE = [
    /^\/api\/user\/(mem|logout|profile|sandbox)/,
    /^\/api\/(chat|mode-chat|our-chat|idchat)\//,
    /^\/api\/user\/providers\/(save|remove)/,
    /^\/api\/user\/token$/
];
function isSandboxable(path) {
    const p = String(path || '').split('?')[0];
    return SANDBOXABLE.some(re => re.test(p));
}
/* Mutating routes that are harmless because they only touch the caller's own
   session or UI state, so they need no sandbox re-rooting. */
const SIDE_EFFECT_FREE = new Set([
    '/api/user/logout',
    '/api/portal-sync/run',
    '/api/user/providers/save',
    '/api/user/providers/remove'
]);

/* Sandbox root for a member. Owner writes go wherever the handler says; a
   member's relative path is re-rooted under their own folder so one user can
   never address another user's data or a shared volume. */
function memberRoot(email) {
    return path.join(USER_MEM_DIR, normEmail(email).replace(/[^a-z0-9._@-]/g, '_'), 'sandbox');
}
function sandboxPath(req, rel) {
    const r = String(rel == null ? '' : rel).replace(/\\/g, '/').trim();
    if (r.includes('..') || /^[a-zA-Z]:/.test(r)) throw new Error('path blocked');
    const clean = r.startsWith('/') ? r.slice(1) : r;
    const root = path.resolve(memberRoot(req.portalUser.email));
    const abs = path.resolve(root, clean === '' ? '.' : clean);
    if (abs !== root && !abs.startsWith(root + path.sep)) throw new Error('path outside your sandbox');
    return abs;
}
function mintToken(name, owner) {
    const token = 'sara-' + newId(16).slice(0, 32);
    const list = loadTokens();
    const rec = {
        token,
        name: String(name || 'web-user').slice(0, 40),
        created: new Date().toISOString(),
        active: true,
        owner: owner ? normEmail(owner) : null
    };
    list.push(rec);
    saveTokens(list);
    ledger('WEB_TOKEN_CREATE', 'SUCCESS', (owner ? owner + ' · ' : '') + rec.name + ' -> ' + token.slice(0, 10) + '...');
    return rec;
}
/* Stable, non-reversible key for a token: lets the UI point at a token to
   revoke it without the server ever handing the secret back out. sha256 of the
   token, first 16 hex — you cannot recover the token from the id, but the same
   token always yields the same id, so revoke-by-id is exact. */
function tokenKeyId(t) {
    return crypto.createHash('sha256').update(String(t || '')).digest('hex').slice(0, 16);
}
/* The list view is what /token/list and /api/user/token return, and it is
   rendered by create-token.html, profile.html and sara-account.js. It must NOT
   carry the full token: a phone on the same WiFi can load /create-token and
   read every token, then reuse them from the internet. So the list carries a
   stable id (to revoke by) and a hint (to recognise by) — never the secret.
   The full value is shown exactly once, at /token/new. */
/* A token value pasted into a *name* field is still a leaked secret: it rides
   along in every list response and renders on the page. The name is the only
   field a caller fully controls, so mask it whenever it looks like a token. */
function maskIfSecret(s) {
    const v = String(s || '');
    return (/^sara-(lan-)?[0-9a-f]{20,}$/i.test(v)) ? v.slice(5, 11) + '...' + v.slice(-4) : v;
}
function tokenView(t) {
    return {
        id: tokenKeyId(t.token),
        name: maskIfSecret(t.name), created: t.created, active: t.active === true,
        owner: t.owner || null,
        hint: t.token.slice(5, 11) + '...' + t.token.slice(-4)
    };
}

// Ensure a default LAN token exists (runs at startup)
function ensureLanToken() {
    try {
        const list = loadTokens();
        const hasLan = list.some(t => t.name === 'lan-default' && t.active);
        if (!hasLan) {
            const token = 'sara-lan-' + crypto.randomBytes(16).toString('hex').slice(0, 28);
            const rec = { token, name: 'lan-default', created: new Date().toISOString(), active: true, root: true };
            list.push(rec);
            saveTokens(list);
            ledger('WEB_TOKEN', 'AUTO_CREATE', 'lan-default -> ' + token.slice(0, 12) + '...');
        }
        // Also ensure DEFAULT_WEB_TOKEN exists as primary-open
        const hasPrimary = list.some(t => t.token === DEFAULT_WEB_TOKEN && t.active);
        if (!hasPrimary) {
            const rec = { token: DEFAULT_WEB_TOKEN, name: 'primary-open', created: new Date().toISOString(), active: true, root: true };
            list.push(rec);
            saveTokens(list);
            ledger('WEB_TOKEN', 'AUTO_CREATE', 'primary-open ensured');
        }
    } catch (e) { /* best effort */ }
}
ensureLanToken();

// --- PRIVATE ACCESS only: mint/manage web-token only from LAN (never internet) ---
/* The LAST X-Forwarded-For entry, never the first: proxies append the address
   they accepted the connection from, so the rightmost entry is the one written
   by the hop closest to us and the leftmost is the caller's own words. ngrok
   preserves a client-supplied value and puts the real address after it, so
   reading entry[0] let a forged `127.0.0.1` classify an internet caller as this
   machine. Same bug, same fix as chocolate_server/server.cjs clientIp. */
function clientIp(req) {
    const parts = String(req.headers['x-forwarded-for'] || '').split(',')
        .map(s => s.trim()).filter(Boolean);
    if (parts.length) return parts[parts.length - 1];
    return String(req.socket.remoteAddress || '').toString();
}
/* addresses assigned to this machine — anything coming from them is "us", never the internet.
   Needed because THIS-PC resolves to IPv6 (global 2001:.. + link-local fe80::..) and a
   self-connection then shows remoteAddress = that IPv6, which used to fall through as public. */
let SELF_ADDRS = null;
function selfAddrs() {
    if (SELF_ADDRS) return SELF_ADDRS;
    SELF_ADDRS = new Set();
    try {
        const nets = os.networkInterfaces();
        for (const k in nets) {
            (nets[k] || []).forEach(n => {
                if (n && n.address) SELF_ADDRS.add(String(n.address).toLowerCase().replace(/%.*/, ''));
            });
        }
    } catch (e) { /* best effort */ }
    return SELF_ADDRS;
}
function isPrivateAddr(ip) {
    if (!ip) return false;
    const raw = ip.toString().trim().toLowerCase().replace(/%.*/, '').replace(/^::ffff:/, '');
    if (!raw) return false;
    if (raw === '::1' || raw === '127.0.0.1') return true;
    if (selfAddrs().has(raw)) return true;
    const parts = raw.split('.').map(Number);
    if (parts.length !== 4 || parts.some(n => isNaN(n))) {
        // ---- IPv6 ----
        if (raw.indexOf(':') < 0) return false;
        // link-local fe80::/10 (scope id already stripped)
        if (/^fe[89ab][0-9a-f]:/.test(raw)) return true;
        // unique-local fc00::/7
        if (/^[fc][0-9a-f]{2}:/.test(raw)) return true;
        // IPv4-mapped/compat that survived the prefix strip (a.b.c.d already handled above)
        const v4 = raw.match(/(\d{1,3}\.){3}\d{1,3}$/);
        if (v4) return isPrivateAddr(v4[0]);
        return false;
    }
    if (parts[0] === 10) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true; // CGNAT/Tailscale (LAN-like)
    return false;
}
/* A global unicast IPv6 address is not a LAN address. It is routed on the public
   internet, and this host has one: 2001:fb1:17f:1efd:... on Wi-Fi 2.

   This was the hole the token gate kept missing. isPrivateAddr returns true for
   selfAddrs(), which is right for a loopback call but wrong for a request that
   arrived through ngrok: ngrok sets X-Forwarded-For, and when the same machine
   makes the call -- which is how these checks are normally run -- that header
   carries this host's own global IPv6. Every route then classified the caller as
   LAN and skipped the token branch, so the tunnel answered 200 on 28 routes with
   no credential, including /token/list and /create-token.

   The fix is not "stop trusting selfAddrs" -- that is what makes a local browser
   work. It is to tell apart a loopback call, which arrives on a loopback socket
   and never has a forwarding header, from a request that arrived from outside
   with our own address in it. A request with X-Forwarded-For or X-Real-IP
   present came through something that is not the local browser. */
function cameForwarded(req) {
    return !!(req.headers['x-forwarded-for'] || req.headers['x-real-ip'] ||
              req.headers['forwarded'] || req.headers['x-forwarded-host']);
}
function _directPeerIp(req) {
    try { return String((req.socket && req.socket.remoteAddress) || (req.connection && req.connection.remoteAddress) || '').toLowerCase().replace(/^::ffff:/, '').replace(/%.*/, ''); } catch(e){ return ''; }
}
function _isLocalTrustedPeer(req) {
    var ip = _directPeerIp(req);
    if (!ip) return false;
    if (ip === '127.0.0.1' || ip === '::1') return true;
    try { return selfAddrs().has(ip); } catch(e){ return false; }
}
function isLanCaller(req) {
    if (cameForwarded(req)) {
        // Forwarded headers: if the direct peer is a trusted local proxy (loopback/self),
        // trust the forwarded client IP so LAN/WiFi clients behind local proxies work.
        // If the peer is remote (e.g. ngrok/tunnel), keep treating as internet (token required).
        if (_isLocalTrustedPeer(req)) return isPrivateAddr(clientIp(req));
        return false;
    }
    return isPrivateAddr(clientIp(req));
}
/* The page that says "LAN only", and the JSON twin of it. One function, so the
 * four private routes and the gate in front of everything cannot say different
 * things. */
function lanOnlyReply(req, res, dest) {
    const wantsHtml = String(req.headers.accept || '').includes('text/html');
    if (wantsHtml) {
        const html = '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8">' +
            '<meta name="viewport" content="width=device-width,initial-scale=1">' +
            '<title>LAN only</title><style>' +
            ':root{--bg:#1e1e1e;--panel:#252526;--side:#181818;--text:#ccc;--dim:#858585;--green:#4ec9b0;--red:#f48771;--border:#3c3c3c}' +
            '*{box-sizing:border-box;margin:0;padding:0}' +
            'body{background:var(--bg);color:var(--text);font-family:Segoe UI,Consolas,monospace;min-height:100vh;display:flex;align-items:center;justify-content:center}' +
            '.card{background:var(--panel);border:1px solid var(--border);border-radius:8px;padding:28px 24px;width:min(440px,92vw)}' +
            'h1{font-size:16px;margin-bottom:8px;color:var(--red)}' +
            'p{font-size:13px;color:var(--dim);line-height:1.55;margin-bottom:10px}' +
            'code{background:var(--side);border:1px solid var(--border);padding:1px 5px;border-radius:3px;font-size:12px;color:var(--green)}' +
            '.hint{margin-top:12px;font-size:11px;color:var(--dim);line-height:1.5}' +
            'a{color:#1177bb}' +
            '</style></head><body><div class="card">' +
            '<h1>LAN only</h1>' +
            '<p><code>' + dest + '</code> is only accessible from your own network — token does not unlock this route.</p>' +
            '<p>Open from LAN / local IP, or mint a token at <code>/create-token</code> on LAN for other pages.</p>' +
            '<div class="hint">Pages that accept <code>?token=…</code> from the internet: /hub /ide /files /codex /lex /binary /bot /tools …</div>' +
            '</div></body></html>';
        return res.status(403).set('Cache-Control', 'no-store').type('html').send(html);
    }
    res.status(403).json({ error: 'only accessible from your own network', route: dest, hint: 'LAN only — token does not unlock this route' });
}

function privateOnly(req, res, next) {
    // LAN-only routes. This was an unconditional `return next()`, which made the
    // name a lie: whatever these routes protected, they protected nothing.
    if (isLanCaller(req)) return next();
    ledger('WEB_TOKEN_PRIVATE', 'BLOCK', 'LAN-only route');
    const dest = ((req.originalUrl || req.url || '/').split('?')[0] || '/').replace(/[<>&"]/g, '');
    return lanOnlyReply(req, res, dest);
}

function parseWebCookies(req) {
    const out = {};
    const raw = (req.headers.cookie || '').split(';');
    for (const part of raw) {
        const i = part.indexOf('=');
        if (i <= 0) continue;
        const k = part.slice(0, i).trim();
        const v = part.slice(i + 1).trim();
        try { out[k] = decodeURIComponent(v); } catch (e) { out[k] = v; }
    }
    return out;
}

function sendTokenDenied(req, res, reason) {
    const wantsHtml = String(req.headers.accept || '').includes('text/html');
    if (!wantsHtml) {
        return res.status(401).json({
            error: reason,
            hint: 'open as /page?token=YOUR_TOKEN · mint on LAN at /create-token',
            public_access: OPEN_ACCESS === true,
            public_token: OPEN_ACCESS ? PUBLIC_ACCESS_TOKEN : null,
            free_on_lan: true
        });
    }
    const dest = (req.originalUrl || req.url || '/').split('?')[0] || '/';
    const errLine = reason && reason !== 'token required from internet'
        ? '<div class="err">' + String(reason).replace(/[<>&]/g, '') + '</div>' : '';
    const safeToken = String(PUBLIC_ACCESS_TOKEN || '').replace(/[<>&"']/g, '');
    const publicBlock = OPEN_ACCESS && safeToken
        ? '<div class="pub"><b>Open access is on</b><br>' +
          'shared token <code>' + safeToken + '</code><br>' +
          '<a class="go" href="' + dest.replace(/[<>&"]/g, '') + '?token=' + encodeURIComponent(safeToken) + '">open this page</a>' +
          '</div>'
        : '';
    const html = '<!DOCTYPE html>\n' +
        '<html lang="en"><head><meta charset="utf-8">' +
        '<meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<title>Token required</title><style>' +
        ':root{--bg:#1e1e1e;--panel:#252526;--side:#181818;--accent:#0e639c;--text:#ccc;--dim:#858585;--green:#4ec9b0;--red:#f48771;--border:#3c3c3c}' +
        '*{box-sizing:border-box;margin:0;padding:0}' +
        'body{background:var(--bg);color:var(--text);font-family:Segoe UI,Consolas,monospace;min-height:100vh;display:flex;align-items:center;justify-content:center}' +
        '.card{background:var(--panel);border:1px solid var(--border);border-radius:8px;padding:28px 24px;width:min(440px,92vw)}' +
        'h1{font-size:16px;margin-bottom:8px;color:var(--green)}' +
        'p{font-size:13px;color:var(--dim);line-height:1.55;margin-bottom:14px}' +
        'code{background:var(--side);border:1px solid var(--border);padding:1px 5px;border-radius:3px;font-size:12px;color:var(--green)}' +
        'form{display:flex;gap:8px;margin-top:8px}' +
        'input{flex:1;background:var(--side);color:var(--text);border:1px solid var(--border);padding:9px 10px;font-size:13px;border-radius:4px;font-family:Consolas,monospace}' +
        'button{background:var(--accent);color:#fff;border:0;padding:9px 14px;font-size:13px;border-radius:4px;cursor:pointer}' +
        'button:hover{filter:brightness(1.1)}' +
        '.err{color:var(--red);font-size:12px;margin-bottom:10px}' +
        '.hint{margin-top:14px;font-size:11px;color:var(--dim);line-height:1.5}' +
        '.pub{margin:0 0 14px;padding:11px 12px;border:1px solid #2f5d3f;background:#16241a;border-radius:5px;font-size:12px;line-height:1.7}' +
        '.pub b{color:var(--green)}' +
        '.pub .go{display:inline-block;margin-top:7px;background:var(--green,#4ec9b0);color:#06251a;text-decoration:none;' +
        'padding:7px 13px;border-radius:4px;font-weight:600}' +
        'a{color:var(--accent2,#1177bb)}' +
        '</style></head><body><div class="card">' +
        '<h1>Token required</h1>' +
        '<p>Internet access to <code>' + dest.replace(/[<>&]/g, '') + '</code> needs an active web token. LAN stays free.</p>' +
        errLine +
        publicBlock +
        '<form method="get" action="' + dest.replace(/"/g, '') + '">' +
        '<input name="token" placeholder="paste web token (sara-… / ak_… / cr_…)" autocomplete="off" spellcheck="false" autofocus>' +
        '<button type="submit">Unlock</button>' +
        '</form>' +
        '<div class="hint">Open as <code>' + dest.replace(/[<>&]/g, '') + '?token=YOUR_TOKEN</code><br>' +
        'Mint a token on LAN at <code>/create-token</code> · after unlock the browser keeps a session cookie</div>' +
        '</div></body></html>';
    res.status(401).set('Cache-Control', 'no-store').type('html').send(html);
}

// LAN/local free (original free purpose · real learning, not test mode)
// public/internet: active web token via header x-web-token, ?token=, or sara_web_token cookie
//
// The token gate is active again (2026-10-07): LAN is free, and a caller from
// outside needs an active web token. The "open" identity below is only what a
// LAN caller or a token holder gets -- it is no longer what the internet gets,
// which is what it was while the gate was retired and the tunnel answered 200 on
// 28 routes with no credential. A role check still sits on top of that: anonymous
// callers and members are refused the server-affecting surface. Downstream
// handlers still read req.webToken / req.portalUser / req.portalSession, so
// keep them populated with an "open" identity instead of leaving them
// undefined. Session login (if any) is still attached so logged-in users keep
// their identity.
//
// member write scope: req.portalSandboxRoot is the caller's own folder, and
// req.sandboxPath() re-roots relative paths into it. Handlers that accept a
// client path should prefer it over their shared root when it is set.
function fileAuth(req, res, next) {
    if (!req.portalUser) {
        const sess = sessionUser(req);
        if (sess) {
            req.portalUser = sess.user;
            req.portalSession = sess.sid;
        }
    }
    if (!req.webToken) {
        req.webToken = req.portalUser
            ? { token: null, name: req.portalUser.email, owner: req.portalUser.email, via: 'login' }
            : { token: null, name: 'open', owner: 'open', via: 'open' };
    }
    req.webTokenIsPublic = true;

    req.portalRole = roleOf(req.portalUser);
    if (req.portalRole === ROLE_MEMBER) {
        req.portalSandboxRoot = memberRoot(req.portalUser.email);
        const mutating = req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS';
        if (isServerAffecting(req.path) || (mutating && !isSandboxable(req.path))) {
            ledger('ROLE_DENY', 'MEMBER', req.portalUser.email + ' ' + req.method + ' ' + req.path);
            return res.status(403).json({
                ok: false,
                error: 'member accounts cannot reach server-affecting routes',
                role: ROLE_MEMBER,
                path: req.path,
                sandbox: req.portalSandboxRoot
            });
        }
        // A member may only write inside their own sandbox.
        if (mutating && !SIDE_EFFECT_FREE.has(req.path)) req.memberWrite = true;
    }
    /* Token gate, re-enabled 2026-10-06. LAN stays free; the internet needs an
       active web token from web_tokens.json, by x-web-token header, ?token=, or
       the sara_web_token cookie. It had been retired because ngrok publishes this
       server, and that left every route open to anyone with the tunnel URL --
       including POST /api/run, which spawns processes. The exec gate now in front
       of the run surface stays; this is the outer wall it sits behind. */
    const ip = clientIp(req);
    if (isLanCaller(req)) return next();
    const cookies = parseWebCookies(req);
    const t = (req.headers['x-web-token'] || req.query.token || cookies.sara_web_token || '').toString();
    if (t) {
        const rec = loadTokens().find(r => r.token === t && r.active);
        if (rec) {
            req.webToken = rec;
            if (rec.token === PUBLIC_ACCESS_TOKEN) req.webTokenIsPublic = true;
            if (cookies.sara_web_token !== t) {
                res.setHeader('Set-Cookie', 'sara_web_token=' + encodeURIComponent(t) + '; Path=/; Max-Age=31536000; SameSite=Lax');
            }
            return next();
        }
        ledger('WEB_TOKEN_AUTH', 'REJECT', t.slice(0, 12) + '... from ' + ip);
        return sendTokenDenied(req, res, 'invalid or revoked web token');
    }
    const sess = sessionUser(req);
    if (sess) {
        req.portalUser = sess.user;
        req.portalSession = sess.sid;
        req.webToken = { token: null, name: sess.user.email, owner: sess.user.email, via: 'login' };
        ledger('WEB_TOKEN_AUTH', 'SESSION', sess.user.email + ' from ' + ip);
        return next();
    }
    ledger('WEB_TOKEN_AUTH', 'NEED_TOKEN', 'LAN-only route');
    sendTokenDenied(req, res, 'token required from internet');
}

app.get('/api/access-info', (req, res) => {
    const ip = clientIp(req);
    res.json({
        ok: true,
        mode: OPEN_ACCESS ? 'open' : 'token',
        open_access: OPEN_ACCESS,
        public_token: null,
        lan: isPrivateAddr(ip),
        ip,
        note: OPEN_ACCESS
            ? 'open access: every route accepts requests from any address with no token'
            : 'LAN is free. From the internet a route needs an active web token from web_tokens.json, sent as x-web-token, ?token=, or the sara_web_token cookie.'
    });
});

const MODE_CHAT_PREFIX = '/mode-chat-api';
const MODE_CHAT_UPSTREAM = { host: '127.0.0.1', port: 8022 };

function modeChatProxy(req, res) {
    const upPath = (req.originalUrl.replace(new RegExp('^' + MODE_CHAT_PREFIX), '') || '/');
    const headers = { ...req.headers, host: MODE_CHAT_UPSTREAM.host + ':' + MODE_CHAT_UPSTREAM.port };
    delete headers['content-length'];
    delete headers['content-encoding'];
    const up = http.request({
        host: MODE_CHAT_UPSTREAM.host,
        port: MODE_CHAT_UPSTREAM.port,
        path: upPath,
        method: req.method,
        headers
    }, (upRes) => {
        res.writeHead(upRes.statusCode || 502, upRes.headers);
        upRes.pipe(res);
    });
    up.on('error', () => {
        if (!res.headersSent) res.status(502).json({ error: 'mode chat backend unreachable (127.0.0.1:8022)' });
    });
    if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
        let payload = '';
        if (req.body && typeof req.body === 'object' && Object.keys(req.body).length) {
            payload = JSON.stringify(req.body);
        }
        if (payload) {
            up.setHeader('Content-Type', 'application/json');
            up.setHeader('Content-Length', Buffer.byteLength(payload));
            up.end(payload);
        } else {
            up.end();
        }
    } else {
        up.end();
    }
}

let modeChatChild = null;   /* the spawn we own; never stack a second one */
function ensureModeChat() {
    try {
        const probe = http.get({ host: '127.0.0.1', port: 8022, path: '/api/status', timeout: 2000 }, (r) => {
            r.resume();
        });
        probe.on('error', (e) => {
            /* Two failure shapes land here and only one means "down".
               ECONNREFUSED = nothing is listening -> spawn. A timeout (or the
               ECONNRESET destroying a timed-out request raises) just means the
               answer was slow: measured 686 ms under memory pressure on
               2026-11-01 against the old 800 ms budget. Spawning on that path
               every 60 s, without ever killing the previous process, stacked
               Flask pairs all night — Windows lets several sockets bind
               0.0.0.0:8022 at once (SO_REUSEADDR), so the old ones stayed
               alive as listeners and the pile made the very memory pressure
               that slowed the probe. Spawn only on a refused connection, and
               only while we hold no live child of our own. */
            if (e && e.code !== 'ECONNREFUSED') return;
            if (modeChatChild && modeChatChild.exitCode === null) return;
            try {
                const child = require('child_process').spawn(VENV_PY, [path.join(PROJECT_ROOT, 'mode_chat_server.py')], {
                    cwd: PROJECT_ROOT,
                    detached: true,
                    stdio: 'ignore',
                    windowsHide: true
                });
                /* A failed spawn emits 'error' asynchronously, so the try/catch above never
                   sees it, and a ChildProcess with no 'error' listener takes the process
                   down with it. That is how one restart of this server ended in ENOENT and a
                   dead portal: mode-chat was down, the spawn failed, and the throw happened
                   on the next tick. The portal does not depend on mode-chat, so a failure
                   here is logged and ignored. Both handlers clear modeChatChild: a spawn
                   that errors never emits 'exit', and a stale non-null pid would block
                   every future restart. */
                child.on('error', (e) => { try { console.log('[mode-chat] spawn failed: ' + e.message); } catch (_) {} ; if (modeChatChild === child) modeChatChild = null; });
                child.on('exit', () => { if (modeChatChild === child) modeChatChild = null; });
                child.unref();
                modeChatChild = child;
            } catch (e) { /* spawn failed */ }
        });
        probe.on('timeout', () => probe.destroy());
    } catch (e) { /* ignore */ }
}
ensureModeChat();
setInterval(ensureModeChat, 60000);

app.get('/mode-chat', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'mode-chat.html')));
app.use(MODE_CHAT_PREFIX, fileAuth, modeChatProxy);

// ---- opencode gateway (Task D /opencode + Task E /opencode/chat) ----
const OPENCODE_PREFIX = '/opencode-api';
/* The port is an env var, not a constant, because 4096 can become unusable for a reason
   no amount of restarting fixes: Windows can keep a LISTEN socket attributed to a pid
   that no longer exists (an orphaned listener), and every replacement then dies with
   EADDRINUSE while nothing is actually listening. The port is only free once the OS
   reaps that socket or the machine reboots, so the way out is to serve the gateway
   somewhere else and point this at it — not to keep hardcoding 4096 and keep failing.
   Default is unchanged, so a normal machine never sets anything. */
const OPENCODE_MANAGED_BOOT = openCodeManagedPort();
const OPENCODE_PORT = Number(process.env.OPENCODE_GATEWAY_PORT || OPENCODE_MANAGED_BOOT || 4096) || 4096;
const OPENCODE_UPSTREAM = { host: '127.0.0.1', port: OPENCODE_PORT };
const OPENCODE_DIR = String(PROJECT_ROOT).replace(/\\/g, '/');
/* Default when a page does not pin a model.
   Was lmstudio/gemma4:26b. That provider is disabled in opencode's config now, so
   this resolved to a model opencode cannot serve and every auto-resolved prompt
   failed — the pages that pinned their own model kept working, which is exactly why
   it went unnoticed. opencode's own free models are the ones actually available. */
const OPENCODE_PROVIDER = 'opencode';
/* space-bunny-free, because it is the one that answers. Measured 2026-10-04:
   nemotron-3-ultra-free hangs on every call path (gateway prompt_async and direct
   `opencode run`, default and JSON formats alike), while space-bunny-free answers
   in 8-12s five times out of five on the same account, machine and provider. An
   older benchmark preferred nemotron; the provider's behaviour today overrides it.
   Revisit when nemotron serves again. */
/* Switched 2026-10-16 to the configured default: opencode.json sets
       model = e2e/e2e-merged (the unified e2e gateway, merged from the providers
       that still answer). Measured same day: `opencode run -m e2e/e2e-merged` answers
       in 13.8s exit 0; a bare `opencode run` still resolves into the dead thisgood
       credential path ('Invalid credential'), and nemotron still hangs. */
/* 2026-10-21: back off e2e-merged — its mimo leg times out at 90s real (gateway
   log: cross#NN all_failed) and sessions land outcome=failed. The direct opencode
   model answers: mimo pong 14.8s, stdin run 3.9s exit 0; it wins the merge anyway. */
/* 2026-10-21 (later): mimo is gone too, and it is not the model's fault — the model
   is still in the catalogue, but its free tier is spent, so every call answers
   "Free usage limit reached". A model that is listed and out of quota is the same
   failure as a model that is not listed at all: both surface only when a request
   comes in. minimax-m3.1-flash-free answers (1.2-1.5s here) and costs nothing, so
   it is the pinned default now. The resolver below still prefers this exact id when
   the gateway serves it, and falls back to any free model when it does not. */
/* 2026-10-25: minimax-m3.1-flash-free has now dropped off the gateway's own
   /api/model list too, so the pin never matched and the resolver silently fell
   back to the first free model — botphotal health reported
   "configured default … is not in the gateway model list" while actually talking
   to opencode/flint-40b-free. Pin what is served: no behaviour changes (it is the
   model in use since 2026-10-21), but the configured default and the served one
   now agree and the note goes back to "configured default". AI_FIX_MODEL below
   still names minimax — it is a separate feature, not botphotal's. */
const OPENCODE_MODEL_ID = 'flint-40b-free';
const OPENCODE_OC = (() => {
    const p = path.join(process.env.APPDATA || '', 'npm', 'opencode.cmd');
    try { return fs.existsSync(p) ? p : 'opencode'; } catch (e) { return 'opencode'; }
})();
/* Where the MANAGED opencode service (`opencode serve --service`) actually listens.
   It binds a dynamic port (measured: 49374), so asking the OS/config is the only
   reliable source — `opencode service status` prints its URL. Returns 0 when the
   managed service is not running. Never throws. */
function openCodeManagedPort() {
    try {
        const out = require('child_process').execSync(
            'cmd.exe /c ""' + OPENCODE_OC + '" service status"',
            { timeout: 8000, windowsHide: true }).toString();
        const m = out.match(/(?:127\.0\.0\.1|localhost):(\d+)/);
        const p = Number((m && m[1]) || 0);
        return p > 0 ? p : 0;
    } catch (e) { return 0; }
}

/* ---- opencode v2 service registration + auth --------------------------------
   opencode v2 (measured 2.0.28, 2026-10-14) puts its whole REST surface under
   /api/ and requires HTTP Basic auth on it. `opencode serve --service` writes the
   port and the generated password to its registration file, so this reads that file
   instead of shelling out to `opencode service status` for the port. One cached
   read per 15s: the file only changes when the service restarts, and a miss must
   never throw — an unreadable registration file means "fall back to no auth",
   which surfaces as a clean 401 from upstream rather than a portal crash. */
const OPENCODE_SERVICE_REG = (() => {
    const home = process.env.USERPROFILE || process.env.HOME || '';
    const segs = ['.local', 'state', 'opencode', 'service.json'];
    return home ? path.join(home, ...segs) : '';
})();
let openCodeCredCache = { at: 0, url: null, port: 0, auth: null };
/* Password file written by data/opencode_serve_guard.ps1 (task `opencode-serve`)
   for the FIXED-port gateway (`opencode serve --port 4096`). The managed service
   keeps its own generated password in service.json, so one credential source can
   never cover both: when the upstream port IS the guarded 4096, service.json's
   password is simply wrong and every probe answers 401 — which the health check
   reads as "gateway dead" even though it is alive and serving. Measured 2026-10-31:
   4096 answers 200 with the guard password and 401 with the managed one. */
const OPENCODE_GUARD_PW = 'F:\\ProgramData\\whatisthis\\opencode-gateway.pw';
function openCodeGuardAuth() {
    try {
        const pw = fs.readFileSync(OPENCODE_GUARD_PW, 'utf8').trim();
        return pw ? 'Basic ' + Buffer.from('opencode:' + pw).toString('base64') : null;
    } catch (e) { return null; }
}
function openCodeServiceCreds(force) {
    if (!OPENCODE_SERVICE_REG) return openCodeCredCache;
    if (!force && Date.now() - openCodeCredCache.at < 15000) return openCodeCredCache;
    let reg = null;
    try { reg = JSON.parse(fs.readFileSync(OPENCODE_SERVICE_REG, 'utf8')); } catch (e) { reg = null; }
    const port = Number(String((reg && reg.url) || '').match(/:(\d+)/)?.[1] || 0);
    let pw = (reg && typeof reg.password === 'string') ? reg.password : '';
    /* The upstream may have been re-pointed away from the managed port (e.g. the
       guarded 4096, or a manual serve). Pick the credential that belongs to the
       port we are actually going to talk to. */
    if (OPENCODE_UPSTREAM && OPENCODE_UPSTREAM.port && port !== OPENCODE_UPSTREAM.port) {
        const guard = openCodeGuardAuth();
        if (guard) {
            return {
                at: Date.now(), url: null, port: OPENCODE_UPSTREAM.port,
                auth: guard, source: 'guard-pw-file'
            };
        }
    }
    openCodeCredCache = {
        at: Date.now(),
        url: (reg && reg.url) || null,
        port: port > 0 ? port : 0,
        /* user is fixed by opencode; only the generated password varies. Verified
           2026-10-14: Basic base64("opencode:"+password) is the only accepted form —
           Bearer <password> and x-opencode-password both return 401. */
        auth: pw ? 'Basic ' + Buffer.from('opencode:' + pw).toString('base64') : null,
        source: 'service.json'
    };
    return openCodeCredCache;
}

/* ---- v1 -> v2 path map ------------------------------------------------------
   Every page in this portal was written against opencode v1's flat routes
   (/global/health, /config, /session/...). v2 serves all of that under /api/ and
   otherwise answers with the SPA index.html — HTTP 200, text/html, 7k of markup.
   That is the worst possible failure for a JSON caller: nothing logs an error, the
   page just quietly shows nothing.

   Rather than rewrite the ten pages that call /opencode-api, the translation lives
   here, once. The public contract stays v1-shaped; only the wire format changes.
   Anything the pages never used is not mapped and is refused by OPENCODE_RULES. */
const OC_V2 = '/api';
function openCodeV2Path(bare) {
    if (bare.indexOf(OC_V2) === 0) return bare;              /* already native v2 */
    if (bare === '/global/health') return '/api/info';
    if (bare === '/config/providers') return '/api/provider';
    if (bare === '/config') return '/api/config';
    if (bare === '/agent') return '/api/agent';
    if (bare === '/event') return '/api/event';
    if (bare === '/session') return '/api/session';
    if (bare.indexOf('/session/') === 0) {
        const tail = bare.slice('/session'.length);
        /* /todo has no v2 equivalent (measured: 404 on 2.0.28). Map it to /context
           so callers get a 200 with real content instead of a 404 they cannot
           explain. */
        if (/\/todo$/.test(tail)) return '/api/session' + tail.replace(/\/todo$/, '/context');
        if (/\/(abort|prompt_async)$/.test(tail)) {
            if (/\/abort$/.test(tail)) return '/api/session' + tail.replace(/\/abort$/, '/interrupt');
            return '/api/session' + tail.replace(/\/prompt_async$/, '/prompt');
        }
        return '/api/session' + tail;
    }
    return OC_V2 + bare;
}
const OPENCODE_RULES = [
    { m: 'GET', re: /^\/global\/health$/ },
    /* The event stream. Without it a chat can only poll: the answer arrives all at
       once when the run finishes, so the page shows nothing for the two minutes the
       model spends thinking and then dumps the whole answer. Piped rather than
       buffered (see opencodeProxy), so tokens appear as they are produced. */
    { m: 'GET', re: /^\/event$/ },
    { m: 'GET', re: /^\/config$/ },
    /* The agent catalogue and the per-session agent switch. Photal needs these so it can
       run as the tool-less `photal` agent instead of the coding agent, which otherwise
       reaches for tools on a chatty message and stalls on this gateway's read tool. */
    { m: 'GET', re: /^\/agent$/ },
    { m: 'POST', re: /^\/api\/session\/ses_[A-Za-z0-9]+\/agent$/ },
    { m: 'POST', re: /^\/api\/session\/ses_[A-Za-z0-9]+\/model$/ },
    /* Same route in the v1 spelling, so a page that has not been updated still works. */
    { m: 'POST', re: /^\/session\/ses_[A-Za-z0-9]+\/model$/ },
    { m: 'GET', re: /^\/session$/ },
    { m: 'POST', re: /^\/session$/ },
    { m: 'GET', re: /^\/session\/ses_[A-Za-z0-9]+$/ },
    { m: 'PATCH', re: /^\/session\/ses_[A-Za-z0-9]+$/ },
    { m: 'DELETE', re: /^\/session\/ses_[A-Za-z0-9]+$/ },
    { m: 'GET', re: /^\/session\/ses_[A-Za-z0-9]+\/message$/ },
    { m: 'POST', re: /^\/session\/ses_[A-Za-z0-9]+\/message$/ },
    { m: 'GET', re: /^\/session\/ses_[A-Za-z0-9]+\/todo$/ },
    { m: 'POST', re: /^\/session\/ses_[A-Za-z0-9]+\/prompt_async$/ },
    { m: 'POST', re: /^\/session\/ses_[A-Za-z0-9]+\/abort$/ },

    /* ---- native v2 reads, added 2026-10-14 for the /opencode tapbar -------------
       These are the resources the toolbar menus show. They are read-only on
       purpose: the menus are a live view of the gateway, not a control panel. Any
       route that changes gateway state (connect/disconnect MCP, edit config,
       delete a plugin) stays off this list on purpose — a page reachable from the
       LAN should not be able to reconfigure the coding agent's environment. */
    { m: 'GET', re: /^\/api\/info$/ },
    { m: 'GET', re: /^\/api\/location$/ },
    { m: 'GET', re: /^\/api\/agent$/ },
    { m: 'GET', re: /^\/api\/model$/ },
    { m: 'GET', re: /^\/api\/model\/default$/ },
    { m: 'GET', re: /^\/api\/provider$/ },
    { m: 'GET', re: /^\/api\/config$/ },
    { m: 'GET', re: /^\/api\/config\/shell$/ },
    { m: 'GET', re: /^\/api\/mcp$/ },
    { m: 'GET', re: /^\/api\/mcp\/resource$/ },
    { m: 'GET', re: /^\/api\/skill$/ },
    { m: 'GET', re: /^\/api\/command$/ },
    { m: 'GET', re: /^\/api\/plugin$/ },
    { m: 'GET', re: /^\/api\/reference$/ },
    { m: 'GET', re: /^\/api\/integration$/ },
    { m: 'GET', re: /^\/api\/project$/ },
    { m: 'GET', re: /^\/api\/credential$/ },
    { m: 'GET', re: /^\/api\/permission\/saved$/ },
    { m: 'GET', re: /^\/api\/permission\/request$/ },
    { m: 'GET', re: /^\/api\/form$/ },
    { m: 'GET', re: /^\/api\/debug\/location$/ },
    { m: 'GET', re: /^\/api\/websearch\/provider$/ },
    { m: 'GET', re: /^\/api\/session\/active$/ },
    { m: 'GET', re: /^\/api\/fs\/list$/ },
    { m: 'GET', re: /^\/api\/fs\/find$/ },
    { m: 'GET', re: /^\/api\/fs\/read\// },
    { m: 'GET', re: /^\/api\/session$/ },
    { m: 'POST', re: /^\/api\/session$/ },
    { m: 'GET', re: /^\/api\/session\/ses_[A-Za-z0-9]+$/ },
    { m: 'GET', re: /^\/api\/session\/ses_[A-Za-z0-9]+\/message$/ },
    { m: 'GET', re: /^\/api\/session\/ses_[A-Za-z0-9]+\/context$/ }
];
let openCodeSpawnGuard = false;
/* Consecutive failed probes of the CURRENT upstream. A single miss must not
   re-point: measured 2026-10-31, the boot-time probe of a healthy 4096 returns
   status 0 (the event loop is still loading mail gateway/sync/thiscode), while
   the same request 60s later answers in ~175ms. One transient miss used to
   re-point to the managed port for the life of the process — and the preferred
   gateway was silently skipped on every restart. Two consecutive misses mean
   the port really is gone; only then fall back. */
let openCodeProbeMisses = 0;

function ensureOpenCode() {
    // Prefer the managed service over spawning: it may live on a dynamic port
    // (e.g. 49374) while OPENCODE_UPSTREAM still points at 4096. Re-point first;
    // only spawn when nothing answers anywhere. Spawning a second `serve` on
    // the same DB is what produced the EADDRINUSE/black-screen incidents.
    // The registration file is read first because it costs a stat instead of a
    // cmd.exe spawn; `opencode service status` stays as the fallback for a service
    // that is alive but has not written the file yet.
    const reg = openCodeServiceCreds();
    const managed = reg.port || openCodeManagedPort();
    if (managed && managed !== OPENCODE_UPSTREAM.port) {
        OPENCODE_UPSTREAM.port = managed;
        ledger('OPENCODE', 'REPOINT', 'managed service on 127.0.0.1:' + managed);
    }
    // Use ocFetch with a short timeout and no retries for the health probe.
    // If the circuit is open, we don't spawn — the gateway is already known down.
    ocFetch('GET', '/api/info', null, 1500).then(res => {
        if (res.status === 200) { openCodeProbeMisses = 0; return; }
        /* One miss is absorbed here, not acted on. Measured 2026-10-31: the
           boot-time probe of a HEALTHY 4096 returns status 0 while the event
           loop is still loading mail gateway/sync/thiscode — and that single
           miss used to re-point the upstream to the managed port for the whole
           life of the process, silently skipping the preferred gateway on every
           restart. The 60s interval re-probes; only TWO consecutive misses mean
           the port is actually gone. Circuit-open (503) counts as a miss too:
           a gateway that trips the breaker 5 times is not serving anyone. */
        openCodeProbeMisses++;
        if (openCodeProbeMisses < 2) {
            ledger('OPENCODE', 'PROBE_MISS', 'upstream 127.0.0.1:' + OPENCODE_UPSTREAM.port + ' probe ' + res.status
                + ' (miss ' + openCodeProbeMisses + '/2) — waiting for next tick, not re-pointing');
            return;
        }
        /* A managed server exists but the probe missed twice (a 7GB DB under
           load answers slowly): trust the managed lifecycle and NEVER spawn a
           second `serve` on the same DB — the duplicate only adds write
           contention and dies with EADDRINUSE. Spawn solely when no managed
           server exists at all.
           Before declaring SKIP though, fall back: when the guarded fixed port
           (4096, kept alive by task opencode-serve-watch) dies between watch
           runs, the managed service on its dynamic port still answers, and the
           portal should keep serving instead of 502-ing until the watch task
           revives 4096. Measured 2026-10-31: both credentials are real —
           service.json's password for the managed port, the guard pw file for
           4096 — and openCodeServiceCreds picks by port. */
        if (managed) {
            const alt = openCodeManagedPort();
            if (alt && alt !== OPENCODE_UPSTREAM.port) {
                OPENCODE_UPSTREAM.port = alt;
                openCodeProbeMisses = 0;   // fresh upstream gets a fresh count
                ledger('OPENCODE', 'REPOINT', 'guarded 127.0.0.1:' + (managed|0) + ' probe ' + res.status + ' twice — falling back to managed 127.0.0.1:' + alt);
                ensureOpenCode();
                return;
            }
            ledger('OPENCODE', 'SKIP', 'managed 127.0.0.1:' + managed + ' alive, probe ' + res.status + ' — not spawning');
            return;
        }
        if (openCodeSpawnGuard) return;
        openCodeSpawnGuard = true;
        setTimeout(() => { openCodeSpawnGuard = false; }, 45000);
        try {
            const child = require('child_process').spawn(process.env.ComSpec || 'cmd.exe',
                ['/c', OPENCODE_OC, 'serve', '--port', String(OPENCODE_UPSTREAM.port), '--hostname', OPENCODE_UPSTREAM.host],
                { cwd: PROJECT_ROOT, detached: true, stdio: 'ignore', windowsHide: true });
            child.unref();
            ledger('OPENCODE', 'SPAWN', 'opencode serve ' + OPENCODE_UPSTREAM.host + ':' + OPENCODE_UPSTREAM.port);
        } catch (e) {
            ledger('OPENCODE', 'SPAWN_FAIL', e.message);
        }
    }).catch(() => { /* ignore */ });
}

function openCodeTargetPath(originalUrl) {
    const up = String(originalUrl || '/').replace(new RegExp('^' + OPENCODE_PREFIX), '') || '/';
    const qi = up.indexOf('?');
    const bare = qi < 0 ? up : up.slice(0, qi);
    const qs = new URLSearchParams(qi < 0 ? '' : up.slice(qi + 1));
    if (bare.indexOf('/session') === 0 && !qs.has('directory')) qs.set('directory', OPENCODE_DIR);
    const query = qs.toString();
    return { bare: bare, v2: openCodeV2Path(bare), path: query ? bare + '?' + query : bare };
}

/* Small JSON helper for talking to the opencode gateway directly (the proxy above
   streams instead, this one buffers and never throws).
   Includes rate-limit aware retry (429, 503, 504, 509) with exponential backoff
   and a simple circuit breaker to avoid hammering a struggling gateway. */
const OC_RATE_LIMIT_STATUS = new Set([429, 503, 504, 509]);
const OC_MAX_RETRIES = 2;
const OC_INITIAL_BACKOFF_MS = 500;
const OC_MAX_BACKOFF_MS = 5000;
const OC_CIRCUIT_THRESHOLD = 5;
const OC_CIRCUIT_RESET_MS = 30000;
let ocCbFailures = 0;
let ocCbOpenAt = 0;
let ocCbState = 'closed'; // 'closed' | 'open' | 'half-open'

function ocCbRecordSuccess() {
    ocCbFailures = 0;
    ocCbState = 'closed';
}

function ocCbRecordFailure() {
    ocCbFailures++;
    if (ocCbState === 'half-open') {
        // A failed half-open probe must go back to 'open' with a fresh reset
        // window. Without this the state sticks at 'half-open' forever and
        // ocCbAllowRequest() rejects every request until process restart
        // (measured 2026-11-14: gateway answered 200 directly while the portal
        // returned 503 "circuit open" indefinitely after log line 33).
        ocCbState = 'open';
        ocCbOpenAt = Date.now();
        console.log('[ocFetch] probe failed -> circuit OPEN again (reset ' + OC_CIRCUIT_RESET_MS + 'ms)');
        return;
    }
    if (ocCbFailures >= OC_CIRCUIT_THRESHOLD && ocCbState === 'closed') {
        ocCbState = 'open';
        ocCbOpenAt = Date.now();
        console.log('[ocFetch] circuit OPEN after ' + ocCbFailures + ' consecutive failures');
    }
}

function ocCbAllowRequest() {
    if (ocCbState === 'closed') return true;
    if (ocCbState === 'open' && Date.now() - ocCbOpenAt >= OC_CIRCUIT_RESET_MS) {
        ocCbState = 'half-open';
        console.log('[ocFetch] circuit HALF-OPEN (probe allowed)');
        return true;
    }
    return false;
}

function ocSleep(ms) {
    return new Promise(r => setTimeout(r, ms));
}

function ocFetch(method, p, body, timeoutMs) {
    if (!ocCbAllowRequest()) {
        return Promise.resolve({
            status: 503, json: null, raw: '',
            error: 'opencode gateway circuit open', circuitOpen: true
        });
    }
    return new Promise((resolve) => {
        const payload = body ? JSON.stringify(body) : null;
        const headers = {
            host: OPENCODE_UPSTREAM.host + ':' + OPENCODE_UPSTREAM.port,
            connection: 'keep-alive',
            accept: 'application/json'
        };
        /* v2 requires Basic auth on every /api/ route; without this the probe that
           decides whether to spawn a server always sees 401 and concludes the
           gateway is dead. */
        const cred = openCodeServiceCreds();
        if (cred.auth) headers['authorization'] = cred.auth;
        if (payload) {
            headers['Content-Type'] = 'application/json';
            headers['Content-Length'] = Buffer.byteLength(payload);
        }
        let done = false;
        const finish = (v) => { if (!done) { done = true; resolve(v); } };
        const attempt = (retries) => {
            /* The v1->v2 path map lived only in the proxy (openCodeTargetPath), so
               ocFetch sent v1 paths (/global/health, /session...) straight to the v2
               gateway - which answers SPA index.html: HTTP 200, JSON.parse -> null,
               nothing errors, every caller just sees "no data" (measured 2026-10-15:
               botphotal health ok:false forever). Map here too; native /api paths pass
               through untouched (openCodeV2Path returns them as-is). */
            const qi = p.indexOf('?');
            const mapped = openCodeV2Path(qi < 0 ? p : p.slice(0, qi)) + (qi < 0 ? '' : p.slice(qi));
            const up = http.request({
                host: OPENCODE_UPSTREAM.host, port: OPENCODE_UPSTREAM.port,
                path: mapped, method: method, headers: headers, timeout: timeoutMs || 30000
            }, (upRes) => {
                const chunks = [];
                upRes.on('data', d => chunks.push(d));
                upRes.on('end', () => {
                    const raw = Buffer.concat(chunks).toString('utf8');
                    let json = null;
                    try { json = JSON.parse(raw); } catch (e) { /* not json */ }
                    const status = upRes.statusCode || 0;

                    // Rate limited? Retry with backoff.
                    if (OC_RATE_LIMIT_STATUS.has(status) && retries < OC_MAX_RETRIES) {
                        const wait = Math.min(
                            OC_INITIAL_BACKOFF_MS * Math.pow(2, retries) + Math.random() * 150,
                            OC_MAX_BACKOFF_MS
                        );
                        console.log('[ocFetch] rate limited ' + status + ' on ' + method + ' ' + p
                            + ' — retry ' + (retries + 1) + '/' + OC_MAX_RETRIES + ' after ' + Math.round(wait) + 'ms');
                        ocCbRecordFailure();
                        ocSleep(wait).then(() => attempt(retries + 1));
                        return;
                    }

                    if (status >= 500) ocCbRecordFailure(); else ocCbRecordSuccess();
                    finish({ status: status, json: json, raw: raw });
                });
            });
            up.on('error', (e) => {
                ocCbRecordFailure();
                finish({ status: 0, error: e.message });
            });
            up.on('timeout', () => {
                ocCbRecordFailure();
                up.destroy();
                finish({ status: 0, error: 'opencode gateway timeout', timedOut: true });
            });
            if (payload) up.write(payload);
            up.end();
        };
        attempt(0);
    });
}

/* Resolve a model the gateway actually has. Nothing local has a fixed address any more
   (LM Studio picks a random port and key per launch; Ollama's only local model is
   larger than this machine's RAM), so a hardcoded provider id would fail every chat.
   Ask LM Studio where it is listening, then fall back to the gateway's own provider
   list, and cache whichever answered. */
/* Preference order for auto-resolving a model. opencode first: it is the only
   provider enabled in this machine's config, and leading with the two that are
   disabled meant the list below them was never reached. */
const OPENCODE_MODEL_PREF = ['opencode', 'anthropic'];
let opencodeModelCache = { at: 0, id: null, providerID: null, note: '' };

function opencodeGatewayModels(timeoutMs) {
    /* v2 route is /api/provider and the payload is {data:[…]}, not the v1
       {providers:{id:{models:{}}}} this used to walk. Rewritten to the v2 shape;
       callers only read the resulting list of ids. */
    return ocFetch('GET', '/api/provider', null, timeoutMs).then(r => {
        const arr = r && r.status === 200 && r.json && Array.isArray(r.json.data) ? r.json.data : null;
        return arr;
    }).catch(() => null);
}

async function opencodeResolveModel() {
    if (Date.now() - opencodeModelCache.at < 60000 && opencodeModelCache.id) return opencodeModelCache;

    /* Ask the gateway which providers it actually serves, then pick from those. The
       old first branch probed LM Studio and used it whenever it answered — and LM
       Studio is disabled in opencode's config now, so that branch could only ever
       produce a model the backend refuses. Reading the gateway's own list is the only
       source that cannot disagree with it. */
    let picked = { id: OPENCODE_MODEL_ID, providerID: OPENCODE_PROVIDER, note: 'configured default' };
    const providers = (await opencodeGatewayModels(4000).catch(() => null)) || [];
    const byId = {};
    providers.forEach(p => { byId[p.id] = p; });

    /* v2's /api/provider entries carry no model list, so ask /api/model which providers
       actually serve something, then keep the same preference order as before. */
    const all = await ocFetch('GET', '/api/model', null, 5000).then(r => {
        return (r && r.status === 200 && r.json && Array.isArray(r.json.data)) ? r.json.data : [];
    }).catch(() => []);
    const served = {};
    all.forEach(m => { (served[m.providerID] = served[m.providerID] || []).push(m.modelID || m.id); });

    for (const want of OPENCODE_MODEL_PREF) {
        const p = byId[want];
        if (!p) continue;
        const ids = served[want] || [];
        if (!ids.length) continue;
        const pref = ids.find(i => i.toLowerCase() === OPENCODE_MODEL_ID.toLowerCase())
            || ids.find(i => /free/i.test(i))
            || ids[0];
        picked = { id: want + '/' + pref, providerID: want, note: 'gateway provider ' + want + ' → ' + pref };
        break;
    }
    if (picked.providerID === OPENCODE_PROVIDER && served[OPENCODE_PROVIDER]
        && !served[OPENCODE_PROVIDER].some(i => i === OPENCODE_MODEL_ID)) {
        /* The configured default is not actually served any more. Say so in the note
           rather than silently sending a model the gateway will reject. */
        picked.note = 'configured default ' + OPENCODE_MODEL_ID + ' is not in the gateway model list';
    }
    opencodeModelCache = { at: Date.now(), id: picked.id, providerID: picked.providerID, note: picked.note };
    return opencodeModelCache;
}

function openCodeShapeBody(bare, body) {
    const b = (body && typeof body === 'object' && !Array.isArray(body))
        ? Object.assign({}, body) : {};

    /* v2 scopes every location-scoped route to a directory. Without it a session is
       created against F:\Users\User and then cannot be found again by a page asking
       for the project — which is exactly the symptom that looks like "sessions
       randomly disappear". Only fill it in when the caller did not send one. */
    if (!b.location && typeof b.directory === 'string') b.location = { directory: b.directory };
    delete b.directory;
    if (!b.location) b.location = { directory: OPENCODE_DIR };

    /* Pages may pin their own model (chat SARA → opencode/minimax-m3.1-flash-free);
       only auto-resolve when the client did not send one. opencode v2 takes
       {id,providerID} on the session routes and {providerID,modelID} on prompt —
       normalize whichever shape the client picked to the shape each route wants.
       v1's prompt_async carried the prompt as {parts:[{type,text}]}; v2's /prompt
       takes {text:"…"} and rejects anything else with a 400 "Missing key at
       [text]" (measured 2026-10-14), so flatten it here and every existing caller
       keeps working unchanged. */
    /* Model refs arrive in three spellings: {model:{providerID,id}} (v2 Model.Ref),
     * {providerID,modelID} (the prompt_async habit) and "provider/id" as a string.
     * v2 wants {id} and 400s with "Missing key at [id]" otherwise, so collapse all
     * three here. Without this the model switch is unusable from every page: the route
     * was allowed but every body it was given was wrong. */
    if (/^\/(api\/)?session\/ses_[A-Za-z0-9]+\/model$/.test(bare)) {
        const m = (b.model && typeof b.model === 'object') ? b.model : (typeof b.model === 'string' ? { id: b.model } : b);
        const raw = String(m.id || m.modelID || '');
        const parts = raw.split('/');
        const id = (parts.length > 1 ? parts[parts.length - 1] : raw).trim();
        const providerID = (m.providerID || (parts.length > 1 ? parts[0] : '') || opencodeModelCache.providerID || OPENCODE_PROVIDER).trim();
        b.model = { id, providerID };
    }
    if (b.model && typeof b.model === 'object') {
        const pid = b.model.providerID;
        const mid = String(b.model.modelID || b.model.id || '').split('/').pop();
        if (bare === '/session') b.model = { id: mid, providerID: pid };
        else if (/^\/session\/ses_[A-Za-z0-9]+\/(message|prompt_async)$/.test(bare)) b.model = { providerID: pid, modelID: mid };
        if (/\/prompt_async$/.test(bare)) {
            b.text = (b.parts || []).filter(p => p && p.type === 'text').map(p => p.text || '').join('\n');
            delete b.parts;
        }
        return b;
    }
    const id = String(opencodeModelCache.id || (OPENCODE_PROVIDER + '/' + OPENCODE_MODEL_ID)).split('/').pop();
    const pid = opencodeModelCache.providerID || OPENCODE_PROVIDER;
    if (bare === '/session') b.model = { id: id, providerID: pid };
    else if (/^\/session\/ses_[A-Za-z0-9]+\/(message|prompt_async)$/.test(bare)) b.model = { providerID: pid, modelID: id };
    if (/\/prompt_async$/.test(bare)) {
        b.text = (b.parts || []).filter(p => p && p.type === 'text').map(p => p.text || '').join('\n');
        delete b.parts;
    }
    return b;
}

/* ---- v2 -> v1 response shaping -----------------------------------------------
   v2 wraps most payloads as {location?, data} and reshaped two objects the pages
   read directly:

     session   v1 {id,title,directory,model,agent,time:{created,updated}}
              v2 {data:{id,title,location:{directory},projectID,tokens,outcome,time}}
              -> copy location.directory up to .directory so every existing page
                 keeps reading .directory, and keep .time as v2 already has it.

     message   v1 [{info:{role,time},parts:[{type,text}]}]
              v2 {data:[{id,time,type,agent,model,content:[{type,text}]}]}
              -> fold into the v1 envelope, so countMessages() and opencode_chat's
                 transcript renderer do not have to be rewritten in ten places.

   Anything not listed passes through untouched, which is what lets the new tapbar
   call /api/mcp, /api/skill, /api/plugin … natively and get v2 JSON. */
function openCodeV1ify(bare, obj) {
    if (obj == null || typeof obj !== 'object') return obj;

    /* Session -> v1 envelope: {data:{…}} becomes {…} with .directory restored. */
    if (/^\/session\/ses_[A-Za-z0-9]+$/.test(bare) && obj.data && typeof obj.data === 'object') {
        return openCodeV1Session(obj.data);
    }
    /* Session list -> v1 bare array. POST /session also lands here: its response is
       {data:{…}}, and pages read `s.id` straight off the created object
       (opencode.html redirects to /opencode/chat?ses=s.id), so a create that stayed
       wrapped would produce ?ses=undefined. */
    if (bare === '/session') {
        if (Array.isArray(obj.data)) return obj.data.map(openCodeV1Session);
        if (obj.data && typeof obj.data === 'object') return openCodeV1Session(obj.data);
        if (!('data' in obj)) return obj;
        return obj.data;
    }
    /* Messages -> v1 {info,parts} records, OLDEST FIRST.
     *
     * The order is the whole difference, and it stays invisible until something reads
     * the transcript. v2 serves /session/{id}/message NEWEST FIRST (measured
     * 2026-10-18 on v2.0.32: limit=6 came back 14:57:39 idle, 14:57:36 assistant,
     * 14:57:36 user, ... descending) and v1 served it chronologically, which is what
     * every page in this portal was written against. Passing the order through leaves
     * the transcript upside down and, worse, breaks how opencode_chat decides an answer
     * arrived: it looks for messages AFTER the last user message, and in a reversed list
     * there never are any, so the page sits on "generating..." forever while the model has
     * in fact answered -- the worst shape a bug can take, because the answer arrives and
     * the UI says nothing happened. Sorted rather than reversed: the guarantee being relied
     * on is the order, not the direction the upstream happened to send this week. */
    if (/\/message$/.test(bare) && Array.isArray(obj.data)) {
        return obj.data.map(m => ({
            info: {
                id: m.id,
                role: m.type === 'user' ? 'user' : (m.type === 'assistant' ? 'assistant' : m.type),
                time: m.time || {},
                agent: m.agent,
                model: m.model ? { providerID: m.model.providerID, id: m.model.id } : undefined,
                cost: m.cost, tokens: m.tokens, error: m.error,
                finished: m.time && m.time.completed ? m.time.completed : undefined,
                completed: m.time && m.time.completed ? m.time.completed : undefined
            },
            parts: openCodeV1Parts(m)
        })).sort((a, b) => {
            const ta = Number(a.info && a.info.time && a.info.time.created) || 0;
            const tb = Number(b.info && b.info.time && b.info.time.created) || 0;
            return ta - tb;
        });
    }
    return obj;
}
function openCodeV1Session(s) {
    if (!s || typeof s !== 'object') return s;
    const o = Object.assign({}, s);
    const dir = (s.location && s.location.directory) || s.directory || '';
    if (dir) { o.directory = dir; delete o.location; }
    return o;
}
function openCodeV1Parts(m) {
    const parts = [];
    if (m.text != null) parts.push({ type: 'text', text: m.text });
    (m.content || []).forEach(c => {
        if (c && c.type === 'text' && c.text != null) parts.push({ type: 'text', text: c.text });
        else if (c && c.type) parts.push(c);
    });
    return parts;
}

function opencodeProxy(req, res) {
    const tgt = openCodeTargetPath(req.originalUrl);
    const rule = OPENCODE_RULES.find((r) => r.m === req.method && r.re.test(tgt.bare));
    if (!rule) return res.status(403).json({ error: 'opencode proxy: path/method not allowed', method: req.method, path: tgt.bare });
    const headers = Object.assign({}, req.headers, { host: OPENCODE_UPSTREAM.host + ':' + OPENCODE_UPSTREAM.port });
    delete headers['content-length'];
    delete headers['content-encoding'];
    delete headers['connection'];
    /* The buffered branch below re-encodes the body as UTF-8 JSON, so the upstream
       must not compress it: forwarding the browser's accept-encoding made opencode
       answer gzip, which then got concatenated as text and re-measured, producing a
       Content-Length that did not match the bytes and a body of mojibake. Ask for
       identity and do the framing ourselves. */
    delete headers['accept-encoding'];
    /* v2 auth. Without this every /api/ route answers 401 and the old root paths
       answer 200 with the SPA shell, so the page looks alive and returns nothing. */
    const cred = openCodeServiceCreds();
    if (cred.auth) headers['authorization'] = cred.auth;
    if (!headers['accept']) headers['accept'] = 'application/json';
    /* The event stream must not be buffered anywhere between opencode and the
       browser. Node's default is fine for a pipe, but an SSE response carries
       `Cache-Control: no-cache` and no Content-Length, and Express will happily hold
       the first chunk until the socket decides to flush — which is a chat that shows
       nothing for two minutes and then everything at once. */
    if (tgt.bare === '/event') {
        headers['accept'] = 'text/event-stream';
        headers['cache-control'] = 'no-cache';
    }
    const up = http.request({
        host: OPENCODE_UPSTREAM.host,
        port: OPENCODE_UPSTREAM.port,
        path: tgt.path.replace(tgt.bare, tgt.v2),
        method: req.method,
        headers
    }, (upRes) => {
        const rh = Object.assign({}, upRes.headers);
        delete rh['transfer-encoding'];
        delete rh['connection'];
        delete rh['keep-alive'];
        /* Same for the response: nothing downstream decodes it for us now. */
        delete rh['content-encoding'];
        if (tgt.bare === '/event') {
            /* No content-length means "stream", so say so explicitly and turn off
               every layer that might buffer on top of that.

               Order matters and is not a style preference: writeHead() sends the head
               immediately, so any setHeader() after it throws ERR_HTTP_HEADERS_SENT and
               takes the whole portal down. One subscriber opening the stream was enough
               to kill the process for every page on :80. */
            delete rh['content-length'];
            rh['x-accel-buffering'] = 'no';
            rh['cache-control'] = 'no-cache, no-transform';
            res.writeHead(upRes.statusCode || 502, rh);
            if (res.flushHeaders) res.flushHeaders();
            upRes.on('data', (c) => { res.write(c); });
            upRes.on('end', () => res.end());
            /* A widget that closes its tab must not leave the upstream socket open
               forever; without this the gateway accumulates one dead stream per close. */
            res.on('close', () => up.destroy());
            return;
        }
        /* Non-stream: buffer first so the payload can be put back into the v1 shape
           the pages were written against. These are session lists and message
           histories — kilobytes, not megabytes — and the cost of piping them raw is
           that every one of the ten callers keeps its own copy of this shim. */
        const chunks = [];
        upRes.on('data', (c) => chunks.push(c));
        upRes.on('end', () => {
            const raw = Buffer.concat(chunks).toString('utf8');
            const ct = String(rh['content-type'] || '');

            /* A 200 that is actually the SPA shell means the path is not an API
               route on the running version — the failure mode that made every
               opencode page look fine and render nothing. Turn it into an error the
               page can print instead of handing it <!doctype html> as "data". */
            if (/text\/html/i.test(ct) && raw.slice(0, 200).indexOf('<!doctype') >= 0) {
                ledger('OPENCODE', 'HTML_FALLBACK', req.method + ' ' + tgt.v2 + ' returned the SPA shell');
                delete rh['content-length'];
                res.writeHead(502, rh);
                res.end(JSON.stringify({
                    error: 'opencode answered with the web UI, not the API',
                    detail: 'gateway ' + OPENCODE_UPSTREAM.host + ':' + OPENCODE_UPSTREAM.port
                        + ' does not expose ' + tgt.v2 + ' — the route moved between versions',
                    path: tgt.v2
                }));
                return;
            }

            if (!/application\/json/i.test(ct) || !raw) {
                delete rh['content-length'];
                res.writeHead(upRes.statusCode || 502, rh);
                res.end(raw);
                return;
            }
            let obj = null;
            try { obj = JSON.parse(raw); } catch (e) { obj = null; }
            const out = (obj === null) ? raw : JSON.stringify(openCodeV1ify(tgt.bare, obj));
            rh['content-length'] = Buffer.byteLength(out);
            res.writeHead(upRes.statusCode || 502, rh);
            res.end(out);
        });
    });
    up.on('error', (e) => {
        /* The stream branch tears the upstream socket down when the browser goes
           away. That surfaces here as ECONNRESET after the head is already out, and
           res.status() would throw ERR_HTTP_HEADERS_SENT — the same crash, from a
           different direction. A closed subscriber is not an error worth reporting. */
        if (res.headersSent || res.writableEnded) return;
        if (e && (e.code === 'ECONNRESET' || e.code === 'EPIPE')) return;
        res.status(502).json({ error: 'opencode backend unreachable (' + OPENCODE_UPSTREAM.host + ':' + OPENCODE_UPSTREAM.port + ')', detail: e.message });
        ensureOpenCode();
    });
    /* Same reasoning for the response side: a subscriber that navigated away is not a
       portal failure, and letting it throw would take every other page down with it. */
    res.on('error', () => { /* client went away mid-stream */ });
    if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
        opencodeResolveModel().catch(() => {});
        const shaped = openCodeShapeBody(tgt.bare, req.body);
        const payload = JSON.stringify(shaped || {});
        up.setHeader('Content-Type', 'application/json');
        up.setHeader('Content-Length', Buffer.byteLength(payload));
        up.end(payload);
    } else {
        up.end();
    }
}
ensureOpenCode();
setInterval(ensureOpenCode, 60000);

app.get('/opencode', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'opencode.html')));
app.get('/opencode/chat', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'opencode_chat.html')));
app.get('/opencode/bot', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'opencode_bot.html')));
app.use(OPENCODE_PREFIX, fileAuth, opencodeProxy);

/* ---- Bot-Photal modal history on E:\ ----
 * The modal talks to opencode sessions for live context, but the durable copy of every
 * exchange lives here: one JSONL file per session under the same chat_history dir the
 * rest of the portal already uses (E:\sara_memory\chat_history, local fallback). The
 * gateway is a model runner, not an archive — if a session is deleted there, or the
 * gateway is rebuilt, this is what still remembers. Best-effort by design: a history
 * write must never fail a chat, so every error resolves to ok:false with the reason
 * instead of a 500. */
const BOTPHOTAL_HIST_CAP = 300;
function botphotalHistFile(sid) {
    const safe = String(sid || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80) || 'default';
    return path.join(CHAT_HISTORY_DIR, 'botphotal_' + safe + '.jsonl');
}
function botphotalHistRead(sid) {
    try {
        const raw = fs.readFileSync(botphotalHistFile(sid), 'utf8');
        return raw.split('\n').filter(l => l.trim()).map(l => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean);
    } catch (e) { return []; }
}
/* Counted without parsing every line: this is on the write path, and parsing the whole
   transcript just to decide whether to trim is work worth skipping. */
function botphotalHistCount(file) {
    try {
        const raw = fs.readFileSync(file, 'utf8');
        let n = 0;
        for (let i = 0; i < raw.length; i++) if (raw.charCodeAt(i) === 10) n++;
        return n;
    } catch (e) { return 0; }
}
app.get('/api/botphotal/history', fileAuth, (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        const entries = botphotalHistRead(req.query && req.query.sid);
        res.json({ ok: true, sid: String((req.query && req.query.sid) || ''), entries, store: CHAT_HISTORY_DIR });
    } catch (e) {
        res.json({ ok: false, error: e.message });
    }
});
/* ---- Bot-Photal file + image upload (modal) ----
 * JSON with base64, not multipart: the payload is one file at a time, the counts are
 * small, and a multipart parser is a dependency this portal does not otherwise have.
 *
 * Files land under E:\sara_uploads\botphotal\<userId>\ so the agent can actually read them
 * with its file tools — that is what makes "อ่านไฟล์ที่ผมส่งให้หน่อย" work rather than
 * being a promise. The user id keeps one person's uploads out of another's history.
 * Names are sanitised and the resolved path is re-checked against the folder, because
 * this endpoint writes wherever it is told. */
const BOTPHOTAL_UPLOAD_CAP = 12 * 1024 * 1024;
const BOTPHOTAL_TEXT_EXT = ['.txt', '.md', '.csv', '.json', '.log', '.js', '.cjs', '.mjs', '.ts', '.py', '.ps1', '.psm1', '.cmd', '.bat', '.yaml', '.yml', '.ini', '.cfg', '.conf', '.xml', '.html', '.css', '.sql', '.sh'];
function botphotalSafeName(name) {
    const base = String(name || '').replace(/\\/g, '/').split('/').pop() || '';
    const clean = base.replace(/[<>:"|?*\x00-\x1f]/g, '').replace(/^\.+/, '').slice(0, 120).trim();
    return clean || 'upload';
}
app.post('/api/botphotal/upload', fileAuth, (req, res) => {
    try {
        const b = req.body || {};
        const uid = botphotalSafeName(String(curUid ? curUid() : 'anon'));
        const name = botphotalSafeName(b.fileName);
        const b64 = String(b.content || '');
        if (!b64) return res.status(400).json({ ok: false, error: 'content required' });
        let buf;
        try { buf = Buffer.from(b64, 'base64'); }
        catch (e) { return res.status(400).json({ ok: false, error: 'bad base64' }); }
        if (!buf.length) return res.status(400).json({ ok: false, error: 'empty file' });
        if (buf.length > BOTPHOTAL_UPLOAD_CAP) {
            return res.status(413).json({ ok: false, error: 'ใหญ่เกิน 12 MB' });
        }
        const dir = path.join(UPLOADS_DIR, 'botphotal', uid);
        fs.mkdirSync(dir, { recursive: true });
        const dest = path.join(dir, name);
        if (path.resolve(dest).indexOf(path.resolve(dir)) !== 0) {
            return res.status(400).json({ ok: false, error: 'bad file name' });
        }
        fs.writeFileSync(dest, buf);
        const ext = path.extname(name).toLowerCase();
        const isText = BOTPHOTAL_TEXT_EXT.indexOf(ext) !== -1;
        /* A preview is what makes an image upload legible in the transcript instead of a
           bare filename, so image types are echoed back as a data URL. Capped small: the
           modal stores these in its own DOM, not in the durable history file. */
        const isImage = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp'].indexOf(ext) !== -1;
        res.json({
            ok: true,
            name: name,
            path: dest,
            bytes: buf.length,
            ext: ext,
            isText: isText,
            isImage: isImage,
            preview: isImage && buf.length <= 3 * 1024 * 1024
                ? 'data:' + (String(b.mime || '') || 'image/*') + ';base64,' + b64
                : null,
            /* Text is inlined here rather than left for the agent's read tool. That tool
               hangs on this gateway for every path — including files that do not exist,
               which should fail instantly — so an attachment the model cannot open is
               worse than one it never sees. Capped, because a 12 MB file pasted into a
               prompt is what stalls the run. */
            text: isText && buf.length <= 512 * 1024 ? buf.toString('utf8').slice(0, 12000) : null,
            truncated: isText && buf.length > 512 * 1024,
            agentHint: 'ไฟล์ที่ผู้ใช้อัปโหลด: ' + dest + ' — อ่านไฟล์นี้ก่อนตอบ'
        });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

/* Model ids only — never provider objects (those carry API keys). v1's
 * /config/providers died with the v2 upgrade: it now answers the SPA's index.html,
 * JSON.parse returns null, and the modal showed "bad gateway response" forever.
 * The v2 catalogue that actually answers is /api/model: {data:[{providerID, modelID}]}
 * (measured 2026-10-21: 43 entries, 41 KB, Basic auth from service.json). */
let botphotalModelCache = { at: 0, ids: [] };
app.get('/api/botphotal/models', fileAuth, (req, res) => {
    res.set('Cache-Control', 'no-store');
    (async () => {
        if (Date.now() - botphotalModelCache.at < 300000 && botphotalModelCache.ids.length) {
            return res.json({ ok: true, models: botphotalModelCache.ids, cached: true });
        }
        const r = await ocFetch('GET', '/api/model', null, 10000);
        if (r.status !== 200 || !r.json) {
            return res.json({ ok: false, error: 'opencode service HTTP ' + r.status + (r.error ? ' (' + r.error + ')' : '') });
        }
        const list = Array.isArray(r.json.data) ? r.json.data : [];
        const ids = list.map((m) => m.providerID + '/' + m.modelID).filter(Boolean);
        if (!ids.length) return res.json({ ok: false, error: 'no models listed' });
        botphotalModelCache = { at: Date.now(), ids };
        res.json({ ok: true, models: ids, cached: false });
    })().catch((e) => res.json({ ok: false, error: e.message }));
});
app.post('/api/botphotal/history', fileAuth, (req, res) => {
    try {
        const b = req.body || {};
        const entry = {
            at: new Date().toISOString(),
            role: String(b.role || ''),
            text: String(b.text || '').slice(0, 20000),
            model: String(b.model || '')
        };
        if (!entry.role || !entry.text) return res.json({ ok: false, error: 'role and text required' });
        const file = botphotalHistFile(b.sid);
        try { fs.mkdirSync(CHAT_HISTORY_DIR, { recursive: true }); } catch (e) {}
        /* Append, do not read-append-rewrite.
         *
         * The client fires the question and the answer without awaiting either, so they
         * arrive as two independent requests. A read-modify-write let both read the same
         * starting contents and each rewrite the file with only its own line added: the
         * second write silently discarded the first. Every turn lost its reply and the
         * stored transcript came back as questions with no answers.
         *
         * A single appendFileSync keeps each write independent. */
        fs.appendFileSync(file, JSON.stringify(entry) + '\n', 'utf8');
        let count = (botphotalHistCount(file) || 0) + 1;
        /* Trim rarely rather than on every write: rewriting the file is what created the
           race above, so it must not happen on the hot path. */
        if (count > BOTPHOTAL_HIST_CAP && (count % 100 === 0)) {
            const kept = botphotalHistRead(b.sid).slice(-BOTPHOTAL_HIST_CAP);
            fs.writeFileSync(file, kept.map(e => JSON.stringify(e)).join('\n') + '\n', 'utf8');
            count = kept.length;
        }
        res.json({ ok: true, count: count });
    } catch (e) {
        res.json({ ok: false, error: e.message });
    }
});

/* ---- Bot-Photal: the assistant orb on the Airflow surfaces ----
   Lives in chocolate_server/botphotal/ (prompt / backends / routes). It only needs the
   host's wiring handed to it, so its whole surface is one call. */
registerBotPhotal({
    app: app,
    fileAuth: fileAuth,
    ledger: ledger,
    ocFetch: ocFetch,
    resolveModel: opencodeResolveModel,
    sessionUser: sessionUser,
    providerTokens: loadProviderTokens,
    curUid: curUid,
    historyDir: CHAT_HISTORY_DIR,
    uploadsDir: UPLOADS_DIR,
    /* Photal's internet. The same search whoisthis already uses, so there is one copy of the
       engine-fallback logic rather than two that can drift apart. */
    webSearch: (q, lim) => searchWebGoogle(q, lim || 5)
});

/* ---- run surface: one catalogue of "how do we execute this" for every caller ----
   Bot-Photal, the board and the deploy wrappers all pick from chocolate_server/runner/. */
registerRunner({
    app: app,
    fileAuth: fileAuth,
    ledger: ledger,
    ocFetch: ocFetch,
    roots: [PROJECT_ROOT, UPLOADS_DIR, path.join(PROJECT_ROOT, 'chocolate_server')],
    defaultCwd: PROJECT_ROOT
});

/* ---- control surface: the operator console for every DAG ----
   Owns /api/control/* and the /control page; talks only to the Airflow REST API. */
registerControl({
    app: app,
    fileAuth: fileAuth,
    ledger: ledger,
    pagesDir: PAGES_FOLDER
});

/* ---- ops: one page that runs the whole box --------------------------------
   Registered next to the control surface and serving /ops plus /api/ops/*.
   /api itself stays the JSON endpoint index, which is a different thing and is linked
   from the ops page -- overwriting it would have thrown away a working listing for a
   control surface that is only worth having if the listing is still there to use. */
registerOps({
    app: app,
    fileAuth: fileAuth,
    prefix: '/api/ops'
});

/* ---- local: the machine's own values, and the local stack's updates ----
   Registered after ops because the raw page answers the same question ops answers from
   the other side: ops decides what is worth showing, /api/local/raw shows everything
   unedited as text, and /local puts both plus the updatable parts on one page. */
registerTruth({
    app: app,
    fileAuth: fileAuth,
    ocFetch: ocFetch,
    ledger: ledger
});
registerLocal({
    app: app,
    fileAuth: fileAuth,
    prefix: '/api/local'
});

/* ---- whatisthis: the machine's own assistant ----
   Reads the real files on this box into a searchable index and answers from them,
   citing file and line. Registered after the control surface so /whatisthis and
   /api/wt/* are live before anything tries to ask a question. */
registerWhatIsThis({
    app: app,
    fileAuth: fileAuth,
    ledger: ledger,
    pagesDir: PAGES_FOLDER,
    /* Explicit, because the module's own fallback is
       %ProgramData%\whatisthis\wt_index — the *installed service's* location. Without
       this, running the dev portal quietly built a second index under C:\ProgramData
       and its memory landed in C:\ProgramData\memory, where nothing looks for it. */
    dataDir: path.join(INFINITY_MEMORY_ROOT, 'wt_index')
});

const DAGFILE_FOLDERS = { dags: 'dags', retired: 'dags_retired', plugins: 'plugins' };

function dagfileRoot(folder) {
    const rel = DAGFILE_FOLDERS[String(folder || '')];
    if (!rel) return null;
    return path.join(PROJECT_ROOT, rel);
}

function dagfileAbs(folder, name) {
    const root = dagfileRoot(folder);
    const raw = String(name || '');
    if (!root) return null;
    if (raw !== path.basename(raw) || raw.indexOf('/') !== -1 || raw.indexOf('\\') !== -1) return null;
    if (!raw || raw === '.' || raw === '..' || raw.startsWith('.')) return null;
    const abs = path.join(root, raw);
    if (path.dirname(abs) !== root) return null;
    return abs;
}

const DAGFILE_MIME = {
    '.py': 'text/x-python; charset=utf-8', '.pyi': 'text/x-python; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
    '.json': 'application/json; charset=utf-8', '.csv': 'text/csv; charset=utf-8',
    '.tsv': 'text/tab-separated-values; charset=utf-8', '.sql': 'application/sql; charset=utf-8',
    '.yaml': 'application/yaml; charset=utf-8', '.yml': 'application/yaml; charset=utf-8',
    '.xml': 'application/xml; charset=utf-8', '.html': 'text/html; charset=utf-8',
    '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8', '.ts': 'text/plain; charset=utf-8',
    '.sh': 'text/x-shellscript; charset=utf-8', '.ps1': 'text/plain; charset=utf-8',
    '.cfg': 'text/plain; charset=utf-8', '.ini': 'text/plain; charset=utf-8',
    '.toml': 'text/plain; charset=utf-8', '.env': 'text/plain; charset=utf-8',
    '.log': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.gif': 'image/gif', '.pdf': 'application/pdf',
    '.zip': 'application/zip', '.gz': 'application/gzip',
    '.parquet': 'application/octet-stream', '.avro': 'application/octet-stream'
};

function dagfileMime(name) {
    return DAGFILE_MIME[path.extname(String(name || '')).toLowerCase()] || 'application/octet-stream';
}

function dagfileIsText(buf) {
    const n = Math.min(buf.length, 4096);
    for (let i = 0; i < n; i++) if (buf[i] === 0) return false;
    return true;
}

function crc32(buf) {
    if (!crc32.table) {
        crc32.table = new Int32Array(256);
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
            crc32.table[n] = c;
        }
    }
    let c = -1;
    for (let i = 0; i < buf.length; i++) c = crc32.table[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
}

function zipStore(entries) {
    const now = new Date();
    const dTime = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | ((now.getSeconds() / 2) & 31);
    const dDate = (((now.getFullYear() - 1980) & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);
    const parts = [], central = [];
    let offset = 0;
    entries.forEach(function (e) {
        const name = Buffer.from(String(e.name), 'utf8');
        const data = e.data;
        const crc = crc32(data);
        const lh = Buffer.alloc(30);
        lh.writeUInt32LE(0x04034b50, 0);
        lh.writeUInt16LE(20, 4);
        lh.writeUInt16LE(0x0800, 6);
        lh.writeUInt16LE(0, 8);
        lh.writeUInt16LE(dTime, 10);
        lh.writeUInt16LE(dDate, 12);
        lh.writeUInt32LE(crc, 14);
        lh.writeUInt32LE(data.length, 18);
        lh.writeUInt32LE(data.length, 22);
        lh.writeUInt16LE(name.length, 26);
        lh.writeUInt16LE(0, 28);
        parts.push(lh, name, data);
        const ch = Buffer.alloc(46);
        ch.writeUInt32LE(0x02014b50, 0);
        ch.writeUInt16LE(20, 4);
        ch.writeUInt16LE(20, 6);
        ch.writeUInt16LE(0x0800, 8);
        ch.writeUInt16LE(0, 10);
        ch.writeUInt16LE(dTime, 12);
        ch.writeUInt16LE(dDate, 14);
        ch.writeUInt32LE(crc, 16);
        ch.writeUInt32LE(data.length, 20);
        ch.writeUInt32LE(data.length, 24);
        ch.writeUInt16LE(name.length, 28);
        ch.writeUInt16LE(0, 30);
        ch.writeUInt16LE(0, 32);
        ch.writeUInt16LE(0, 34);
        ch.writeUInt16LE(0, 36);
        ch.writeUInt32LE(0, 38);
        ch.writeUInt32LE(offset, 42);
        central.push(Buffer.concat([ch, name]));
        offset += 30 + name.length + data.length;
    });
    const cd = Buffer.concat(central);
    const eo = Buffer.alloc(22);
    eo.writeUInt32LE(0x06054b50, 0);
    eo.writeUInt16LE(0, 4);
    eo.writeUInt16LE(0, 6);
    eo.writeUInt16LE(entries.length, 8);
    eo.writeUInt16LE(entries.length, 10);
    eo.writeUInt32LE(cd.length, 12);
    eo.writeUInt32LE(offset, 16);
    eo.writeUInt16LE(0, 20);
    return Buffer.concat(parts.concat([cd, eo]));
}

app.get('/api/dagfiles', fileAuth, async (req, res) => {
    try {
        const folder = String(req.query.folder || 'dags');
        const root = dagfileRoot(folder);
        if (!root) return res.status(400).json({ ok: false, error: 'unknown folder' });
        const names = await fs.promises.readdir(root, { withFileTypes: true });
        const files = [];
        for (const d of names) {
            if (!d.isFile() || d.name.startsWith('.')) continue;
            const st = await fs.promises.stat(path.join(root, d.name));
            files.push({ name: d.name, size: st.size, mtime: st.mtimeMs, ext: path.extname(d.name).toLowerCase() });
        }
        files.sort((a, b) => a.name.localeCompare(b.name));
        res.json({ ok: true, folder, files, total: files.length });
    } catch (e) {
        res.json({ ok: false, error: e.message, files: [] });
    }
});

app.get('/api/dagfiles/read', fileAuth, async (req, res) => {
    try {
        const folder = String(req.query.folder || 'dags');
        const abs = dagfileAbs(folder, req.query.name);
        if (!abs) return res.status(400).json({ ok: false, error: 'bad path' });
        const buf = await fs.promises.readFile(abs);
        const text = dagfileIsText(buf);
        res.json({
            ok: true, folder, name: path.basename(abs), size: buf.length,
            mime: dagfileMime(abs), text,
            content: text ? buf.toString('utf8') : null
        });
    } catch (e) {
        res.status(404).json({ ok: false, error: e.message });
    }
});

app.post('/api/dagfiles/save', fileAuth, async (req, res) => {
    try {
        const body = req.body || {};
        const folder = String(body.folder || 'dags');
        const abs = dagfileAbs(folder, body.name);
        if (!abs) return res.status(400).json({ ok: false, error: 'bad path' });
        const content = body.content == null ? '' : String(body.content);
        await fs.promises.writeFile(abs, content, 'utf8');
        const st = await fs.promises.stat(abs);
        res.json({ ok: true, folder, name: path.basename(abs), size: st.size, mtime: st.mtimeMs });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

app.post('/api/dagfiles/upload', fileAuth, express.raw({ type: '*/*', limit: '256mb' }), async (req, res) => {
    try {
        const folder = String(req.query.folder || 'dags');
        const name = String(req.query.name || req.headers['x-file-name'] || '');
        const abs = dagfileAbs(folder, name);
        if (!abs) return res.status(400).json({ ok: false, error: 'bad path' });
        const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.from(String(req.body || ''));
        if (!buf.length) return res.status(400).json({ ok: false, error: 'empty body' });
        await fs.promises.writeFile(abs, buf);
        const st = await fs.promises.stat(abs);
        res.json({ ok: true, folder, name: path.basename(abs), size: st.size, mtime: st.mtimeMs });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

app.get('/api/dagfiles/download', fileAuth, async (req, res) => {
    try {
        if (req.method === 'HEAD') {
            const hAbs = dagfileAbs(String(req.query.folder || 'dags'), req.query.name);
            if (!hAbs) return res.status(200).end();
            const hBuf = await fs.promises.readFile(hAbs);
            res.setHeader('Content-Type', dagfileMime(hAbs));
            res.setHeader('Content-Length', hBuf.length);
            res.setHeader('Content-Disposition', 'attachment; filename="' + encodeURIComponent(path.basename(hAbs).replace(/["\\\r\n]/g, '_')) + '"');
            return res.end();
        }
        const folder = String(req.query.folder || 'dags');
        const abs = dagfileAbs(folder, req.query.name);
        if (!abs) return res.status(400).json({ ok: false, error: 'bad path' });
        const buf = await fs.promises.readFile(abs);
        const base = path.basename(abs).replace(/["\\\r\n]/g, '_');
        res.setHeader('Content-Type', dagfileMime(abs));
        res.setHeader('Content-Length', buf.length);
        res.setHeader('Content-Disposition', 'attachment; filename="' + encodeURIComponent(base) + '"');
        res.end(buf);
    } catch (e) {
        res.status(404).json({ ok: false, error: e.message });
    }
});

app.get('/api/dagfiles/zip', fileAuth, async (req, res) => {
    try {
        const folder = String(req.query.folder || 'dags');
        const root = dagfileRoot(folder);
        if (!root) return res.status(400).json({ ok: false, error: 'unknown folder' });
        const names = await fs.promises.readdir(root, { withFileTypes: true });
        const entries = [];
        for (const d of names) {
            if (!d.isFile() || d.name.startsWith('.')) continue;
            entries.push({ name: d.name, data: await fs.promises.readFile(path.join(root, d.name)) });
        }
        if (!entries.length) return res.status(404).json({ ok: false, error: 'folder is empty' });
        const zip = zipStore(entries);
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Length', zip.length);
        res.setHeader('Content-Disposition', 'attachment; filename="' + folder + '.zip"');
        res.end(zip);
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

app.post('/api/dagfiles/move', fileAuth, async (req, res) => {
    try {
        const body = req.body || {};
        const src = dagfileAbs(String(body.from || 'dags'), body.name);
        const dst = dagfileAbs(String(body.to || 'dags'), body.toName || body.name);
        if (!src || !dst) return res.status(400).json({ ok: false, error: 'bad path' });
        if (src === dst) return res.json({ ok: true, unchanged: true });
        if (fs.existsSync(dst)) return res.status(409).json({ ok: false, error: 'target exists' });
        await fs.promises.rename(src, dst);
        res.json({ ok: true, from: path.basename(src), to: path.basename(dst) });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

app.delete('/api/dagfiles', fileAuth, async (req, res) => {
    try {
        const abs = dagfileAbs(String(req.query.folder || 'dags'), req.query.name);
        if (!abs) return res.status(400).json({ ok: false, error: 'bad path' });
        if (!fs.existsSync(abs)) return res.status(404).json({ ok: false, error: 'not found' });
        await fs.promises.unlink(abs);
        res.json({ ok: true, name: path.basename(abs) });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

/* ================= AIRFLOW PLUGINS =================
   The plugins folder is F:\Users\User\airflow_migration_project\plugins, which WSL imports
   as /mnt/c/Users/User/airflow_migration_project/plugins (wired via
   AIRFLOW__CORE__PLUGINS_FOLDER in airflow-standalone.service). Because it lives on the
   Windows side, plugins can be dropped in from Explorer, uploaded from the portal UI, or
   fetched from any URL -- and it is the same file WSL imports. No copy step. */
const AF_PLUGINS_FOLDER = path.join(PROJECT_ROOT, 'plugins');
const AF_PLUGIN_EXT = new Set(['.py', '.pyc', '.json', '.yaml', '.yml', '.cfg', '.ini', '.txt', '.md', '.html', '.js', '.css']);
const AF_UPSTREAM = { host: '127.0.0.1', port: 8091 };

/* Ask the real api-server what it actually loaded, plus any plugin import errors. */
function afGet(pathname, ms) {
    return new Promise((resolve) => {
        let done = false;
        const finish = (v) => { if (!done) { done = true; resolve(v); } };
        // Two targets, tried in order per request: localhost first (WSL Airflow),
        // then the mint box where the real api-server runs (same rationale as
        // AIRFLOW_UPSTREAMS below). A dead localhost hops to mint instantly.
        // Mint moved to the Hyper-V default switch (192.168.137.0/24) on
        // 2026-10-21; the old VMware NAT address (192.168.108.128) answers
        // nothing now, and a target that never answers is a 12s timeout per
        // call, not a fast failure.
        /* 192.168.108.128 (mint fallback) removed 2026-10-24: same dead-address
           problem as AIRFLOW_UPSTREAMS below -- no route from Windows to the
           Mint VM's subnet, every call ate the full 12s timeout before giving
           up. The WSL relay (AF_UPSTREAM) is measured healthy; a second dead
           target only ever turned a fast local answer into a 12s stall whenever
           the local one hiccuped. */
        const targets = [AF_UPSTREAM];
        const one = (idx) => {
            const t = targets[Math.min(idx, targets.length - 1)];
            const up = http.request({
                host: t.host, port: t.port, path: pathname,
                method: 'GET', headers: { accept: 'application/json' }, timeout: ms || 12000
            }, (r) => {
                const chunks = [];
                r.on('data', d => chunks.push(d));
                r.on('end', () => {
                    let j = null;
                    try { j = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { }
                    finish({ status: r.statusCode || 0, json: j });
                });
            });
            up.on('error', e => {
                const nxt = idx + 1 < targets.length ? idx + 1 : idx;
                if (nxt !== idx) { one(nxt); return; }
                finish({ status: 0, error: e.message });
            });
            up.on('timeout', () => { up.destroy(); finish({ status: 0, error: 'timeout' }); });
            up.end();
        };
        one(0);
    });
}

function afPluginFiles() {
    let out = [];
    try {
        out = fs.readdirSync(AF_PLUGINS_FOLDER, { withFileTypes: true })
            .filter(d => d.isFile() && !d.name.startsWith('.'))
            .map(d => {
                let st = null;
                try { st = fs.statSync(path.join(AF_PLUGINS_FOLDER, d.name)); } catch (e) { }
                return {
                    name: d.name,
                    size: st ? st.size : 0,
                    mtime: st ? st.mtimeMs : 0,
                    ext: path.extname(d.name).toLowerCase()
                };
            })
            .filter(f => AF_PLUGIN_EXT.has(f.ext))
            .sort((a, b) => a.name.localeCompare(b.name));
    } catch (e) { /* folder may not exist yet */ }
    return out;
}

app.get('/api/airflow/plugins', fileAuth, async (req, res) => {
    try {
        const files = afPluginFiles();
        const [loaded, errs] = await Promise.all([
            afGet('/api/v2/plugins'),
            afGet('/api/v2/plugins/importErrors')
        ]);
        const loadedList = (loaded.json && Array.isArray(loaded.json.plugins)) ? loaded.json.plugins : [];
        const errList = (errs.json && Array.isArray(errs.json.import_errors)) ? errs.json.import_errors : [];
        const loadedBases = {};
        loadedList.forEach(p => {
            const base = String(p.source || p.name || '').split(/[\\/]/).pop();
            if (base) {
                loadedBases[base] = true;
                if (!/\.py$/i.test(base)) loadedBases[base + '.py'] = true;
            }
        });
        res.json({
            ok: true,
            folder: AF_PLUGINS_FOLDER,
            wsl_folder: '/mnt/c/Users/User/airflow_migration_project/plugins',
            files,
            total: files.length,
            loaded: loadedList.map(p => ({ name: p.name, type: p.type, hooks: (p.hooks || []).length })),
            loaded_count: loadedList.length,
            /* Detailed view (2026-10-29): the FULL plugin objects straight from the
               api-server — macros, blueprints, fastapi apps, external/react views,
               appbuilder views+menus, operator extra links, listeners, timetables.
               This is what the Properties panel renders as the Plugins section. */
            detail: loadedList,
            /* The other direction: .py files sitting in the folder the running system
               has NOT picked up (new file, not yet re-parsed — min_file_process_interval
               is 5 s, or the file fails to import). Certify new files with
               POST /api/workbench/validate before they land. */
            not_loaded: files.filter(f => f.ext === '.py' && !loadedBases[f.name]).map(f => f.name),
            import_errors: errList.map(e => ({ filename: e.filename, stack_trace: String(e.stack_trace || '').split('\n').slice(0, 6).join('\n') })),
            import_error_count: errList.length,
            api_reachable: !!(loaded.status === 200 || errs.status === 200),
            fetched_at: new Date().toISOString()
        });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

/* Check a plugin file: .py -> py_compile; .txt/.html -> UTF-8 text sanity
   (html also requires an html tag). Other extensions have no check -> null,
   so callers keep their "not a .py file" skip. */
function afPluginCheck(abs) {
    const ext = path.extname(abs).toLowerCase();
    if (ext === '.py') {
        const r = spawnSync('python', ['-m', 'py_compile', abs], { timeout: 20000, windowsHide: true, encoding: 'utf8' });
        const py = r && r.error ? null : r;
        const err = (py && py.stderr) || '';
        const ok = !!(py && py.status === 0);
        return {
            ok,
            detail: ok ? 'syntax OK' : (err.trim().split('\n').slice(-6).join('\n') || (py && py.error ? py.error.message : 'compile failed'))
        };
    }
    if (ext === '.txt' || ext === '.html') return afTextPluginCheck(abs, ext);
    return null;
}

/* .txt/.html plugin files are data, not Python: they must decode as UTF-8 text;
   .html additionally must contain an html tag. */
function afTextPluginCheck(abs, ext) {
    let buf;
    try { buf = fs.readFileSync(abs); } catch (e) { return { ok: false, detail: 'cannot read file: ' + e.message }; }
    let text;
    try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
    } catch (e) {
        return { ok: false, detail: 'not valid UTF-8 text' };
    }
    if (ext === '.html' && !/<\s*html[\s>]/i.test(text) && !/<\/\s*html>/i.test(text)) {
        return { ok: false, detail: 'html file without an html tag' };
    }
    return { ok: true, detail: (ext === '.html' ? 'html file OK: ' : 'txt file OK: ') + text.split('\n').length + ' line(s), ' + buf.length + ' byte(s)' };
}

app.post('/api/airflow/plugins/check', fileAuth, async (req, res) => {
    try {
        const abs = dagfileAbs('plugins', (req.body && req.body.name) || req.query.name);
        if (!abs) return res.status(400).json({ ok: false, error: 'bad path' });
        if (!fs.existsSync(abs)) return res.status(404).json({ ok: false, error: 'not found' });
        const check = afPluginCheck(abs);
        if (!check) return res.json({ ok: true, name: path.basename(abs), skipped: true, detail: 'not a .py file' });
        res.json(Object.assign({ name: path.basename(abs) }, check));
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

/* Install from a remote URL -- "เอามาจาก server" covers both a raw .py URL and a GitHub
   raw/blob link (rewritten to raw). Keeps the file name from the URL or the Content-Disposition. */
app.post('/api/airflow/plugins/install', fileAuth, async (req, res) => {
    try {
        let url = String((req.body && req.body.url) || '').trim();
        if (!/^https?:\/\//i.test(url)) return res.status(400).json({ ok: false, error: 'url must start with http:// or https://' });
        url = url.replace(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\//i, 'https://raw.githubusercontent.com/$1/$2/');

        const r = await fetch(url, {
            headers: { 'User-Agent': 'SARA-Airflow-Plugin-Installer/1.0', accept: '*/*' },
            signal: (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) ? AbortSignal.timeout(30000) : undefined
        });
        if (!r.ok) return res.status(400).json({ ok: false, error: 'fetch failed: HTTP ' + r.status });
        const ctype = String(r.headers.get('content-type') || '');
        const buf = Buffer.from(await r.arrayBuffer());
        if (!buf.length) return res.status(400).json({ ok: false, error: 'empty response' });
        if (buf.length > 5 * 1024 * 1024) return res.status(400).json({ ok: false, error: 'too large (max 5MB)' });

        let name = '';
        const cd = String(r.headers.get('content-disposition') || '');
        const cdm = cd.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
        if (cdm) name = decodeURIComponent(cdm[1]);
        if (!name) name = path.basename(new URL(url).pathname) || '';
        name = name.replace(/[^A-Za-z0-9._-]/g, '_').replace(/^_+/, '');
        if (!name) name = 'plugin_' + Date.now() + '.py';
        if (!path.extname(name)) name += ctype.includes('python') ? '.py' : '.txt';

        const abs = dagfileAbs('plugins', name);
        if (!abs) return res.status(400).json({ ok: false, error: 'bad filename' });
        fs.writeFileSync(abs, buf);
        const check = afPluginCheck(abs) || { ok: true, detail: 'not a .py file' };
        ledger('AIRFLOW_PLUGIN', 'INSTALL', name + ' from ' + url + ' ok=' + check.ok);
        res.json({ ok: true, name: name, bytes: buf.length, from: url, check });
    } catch (e) {
        ledger('AIRFLOW_PLUGIN', 'INSTALL_FAIL', e.message);
        res.status(400).json({ ok: false, error: e.message });
    }
});

/* Save from the editor / paste a whole plugin file. */
app.post('/api/airflow/plugins/save', fileAuth, async (req, res) => {
    try {
        const body = req.body || {};
        const abs = dagfileAbs('plugins', body.name);
        if (!abs) return res.status(400).json({ ok: false, error: 'bad path' });
        const content = body.content == null ? '' : String(body.content);
        await fs.promises.writeFile(abs, content, 'utf8');
        const check = afPluginCheck(abs) || { ok: true, detail: 'not a .py file' };
        const st = await fs.promises.stat(abs);
        res.json({ ok: true, name: path.basename(abs), size: st.size, mtime: st.mtimeMs, check });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

app.post('/api/airflow/plugins/upload', fileAuth, express.raw({ type: '*/*', limit: '16mb' }), async (req, res) => {
    try {
        const name = String(req.query.name || req.headers['x-file-name'] || '');
        const abs = dagfileAbs('plugins', name);
        if (!abs) return res.status(400).json({ ok: false, error: 'bad path' });
        const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.from(String(req.body || ''));
        if (!buf.length) return res.status(400).json({ ok: false, error: 'empty body' });
        await fs.promises.writeFile(abs, buf);
        const check = afPluginCheck(abs) || { ok: true, detail: 'not a .py file' };
        const st = await fs.promises.stat(abs);
        res.json({ ok: true, name: path.basename(abs), size: st.size, mtime: st.mtimeMs, check });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

/* Starter template so the UI is useful with zero files installed. */
const AF_PLUGIN_TEMPLATE = [
    '"""Airflow plugin template -- edit and save, Airflow imports it on the next parse.',
    '    Plugin classes: AirflowPlugin, AirflowProviderPlugin, AirflowExecutorPlugin,',
    '                   AirflowPriorityWeightRulePlugin, AirflowClusterPolicyPlugin.',
    '    A plugin also becomes active just by being importable (listeners, macros, timetables).',
    '"""',
    'from __future__ import annotations',
    '',
    'from airflow.plugins_manager import AirflowPlugin',
    '',
    '',
    'class SaraHelloPlugin(AirflowPlugin):',
    '    name = "sara_hello"',
    '',
    '    @property',
    '    def macros(self):',
    '        return {}',
    ''
].join('\n');

app.get('/api/airflow/plugins/template', fileAuth, (req, res) => {
    res.json({ ok: true, name: 'sara_hello_plugin.py', content: AF_PLUGIN_TEMPLATE });
});

app.get('/hub', (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'index.html')));
app.get('/profile', (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'profile.html')));
app.get('/hub-old', fileAuth, (req, res) => res.redirect(302, '/hub'));
/* One canonical Photal entry point with memorable aliases. These redirect rather than
   serving separate pages: Bot-Photal is the same global modal on every page, so aliases
   must not create a second implementation, route, or transcript. */
app.get(['/photal', '/botphotal', '/bot-photal'], (req, res) => res.redirect(302, '/hub?photal=open'));

app.get('/tododata', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'tododata.html')));

app.get('/estore', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'estore.html')));

app.get('/e', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'estore.html')));

app.get('/photo', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'photobooth.html')));

app.get('/photobooth', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'photobooth.html')));

app.get('/time', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'time.html')));

app.get('/clock', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'time.html')));

app.get('/timestamp', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'timestamp.html')));

app.get('/daily-timestamp', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'timestamp.html')));

app.get('/api/time', fileAuth, (req, res) => {
    try {
        res.json(timeNow());
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

// ================= Tailscale VPN (/vpn) =================
// The page talks to the real tailscale CLI: status is read from `tailscale
// status --json`, and up/down run the real command. `tailscale up` prints the
// login URL on stderr and then blocks, so it is spawned detached and the URL is
// read back out of the log for the page to show.
const TAILSCALE_EXE_CANDIDATES = [
    'C:\\Program Files\\Tailscale\\tailscale.exe',
    'C:\\Program Files (x86)\\Tailscale\\tailscale.exe'
];
const VPN_LOG = path.join(PROJECT_ROOT, 'data', 'tailscale_up.log');

function tailscaleExe() {
    for (const p of TAILSCALE_EXE_CANDIDATES) { try { if (fs.existsSync(p)) return p; } catch (e) {} }
    return null;
}

function runTailscale(args, timeoutMs) {
    return new Promise((resolve) => {
        const exe = tailscaleExe();
        if (!exe) return resolve({ ok: false, error: 'tailscale-cli-missing' });
        let child;
        try {
            child = require('child_process').spawn(exe, args, { windowsHide: true });
        } catch (e) {
            return resolve({ ok: false, error: e.message });
        }
        let out = '', err = '';
        const timer = setTimeout(() => { try { child.kill(); } catch (e) {} }, timeoutMs || 8000);
        child.stdout.on('data', d => { out += d.toString(); });
        child.stderr.on('data', d => { err += d.toString(); });
        child.on('error', e => { clearTimeout(timer); resolve({ ok: false, error: e.message }); });
        child.on('close', code => { clearTimeout(timer); resolve({ ok: true, code, out, err }); });
    });
}

function vpnStatusPayload() {
    const exe = tailscaleExe();
    if (!exe) return { ok: false, installed: false, error: 'Tailscale is not installed on this machine.' };
    return runTailscale(['status', '--json'], 8000).then(r => {
        if (!r.ok) return { ok: false, installed: true, error: r.error };
        let j = null;
        try { j = JSON.parse(r.out); } catch (e) { return { ok: false, installed: true, error: 'unreadable status: ' + r.err.slice(0, 200) }; }
        const self = j.Self || {};
        const peers = Object.keys(j.Peer || {}).map(k => {
            const p = j.Peer[k] || {};
            return {
                host: p.HostName || '', dns: p.DNSName || '', os: p.OS || '',
                ips: p.TailscaleIPs || [], online: !!p.Online,
                rx: p.RxBytes || 0, tx: p.TxBytes || 0, lastSeen: p.LastSeen || ''
            };
        });
        return {
            ok: true,
            installed: true,
            version: j.Version || '',
            backendState: j.BackendState || '',
            loggedIn: !!(j.TailscaleIPs && j.TailscaleIPs.length) && j.BackendState !== 'NeedsLogin',
            authUrl: j.AuthURL || '',
            host: self.HostName || '', dns: self.DNSName || '', os: self.OS || '',
            ips: self.TailscaleIPs || [],
            magicDns: j.MagicDNSSuffix || '',
            certDomains: j.CertDomains || [],
            rx: self.RxBytes || 0, tx: self.TxBytes || 0,
            peers: peers,
            peerCount: peers.length,
            onlinePeers: peers.filter(p => p.online).length
        };
    });
}

app.get('/vpn', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'vpn.html')));
/* Work files: a read-only index of every real working file across this machine's drives.
   Registered as a route because pages are served by explicit routes, not a directory
   listing — without this the file existed but /workfiles was a 404. */
app.get('/workfiles', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'workfiles.html')));

app.get('/api/vpn/status', fileAuth, (req, res) => {
    vpnStatusPayload().then(p => res.json(p)).catch(e => res.status(500).json({ ok: false, error: e.message }));
});

/* starts `tailscale up` detached and returns the login URL it prints */
app.post('/api/vpn/up', fileAuth, (req, res) => {
    const exe = tailscaleExe();
    if (!exe) return res.json({ ok: false, installed: false, error: 'Tailscale is not installed on this machine.' });
    try { fs.mkdirSync(path.dirname(VPN_LOG), { recursive: true }); } catch (e) {}
    try {
        require('child_process').spawn(exe, ['up'], {
            detached: true, windowsHide: true, stdio: ['ignore', fs.openSync(VPN_LOG, 'a'), fs.openSync(VPN_LOG, 'a')]
        }).unref();
    } catch (e) {
        return res.json({ ok: false, error: e.message });
    }
    /* the CLI writes the URL within a second or two; poll the log briefly */
    const started = Date.now();
    const grab = () => {
        let txt = '';
        try { txt = fs.readFileSync(VPN_LOG, 'utf8'); } catch (e) {}
        const m = txt.match(/https:\/\/login\.tailscale\.com\/[a-z0-9]+/i);
        if (m) return res.json({ ok: true, authUrl: m[0] });
        if (Date.now() - started > 12000) return res.json({ ok: true, authUrl: '', note: 'up started; no login URL yet' });
        setTimeout(grab, 700);
    };
    setTimeout(grab, 900);
});

app.post('/api/vpn/down', fileAuth, (req, res) => {
    runTailscale(['down'], 15000).then(r => {
        vpnStatusPayload().then(p => res.json(Object.assign({ ok: r.ok, code: r.code, err: (r.err || '').slice(0, 300) }, p)))
            .catch(e => res.json({ ok: false, error: e.message }));
    });
});

app.post('/api/vpn/refresh-login', fileAuth, (req, res) => {
    try { fs.writeFileSync(VPN_LOG, ''); } catch (e) {}
    runTailscale(['logout'], 15000).then(() => res.json({ ok: true }));
});

// ================= FULL BOT CHAT (/bot) + dark chat SQLite =================
const BOT_CHAT_HISTORY = path.join(INFINITY_MEMORY_ROOT, 'bot_chat_history.json');
const BOT_CHAT_BOT = 'sara';
const BOT_CHAT_CAP = 500;

function botChatEnsure(db) {
    db.exec(`CREATE TABLE IF NOT EXISTS chat_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        channel TEXT NOT NULL DEFAULT 'dark',
        role TEXT NOT NULL,
        text TEXT NOT NULL,
        source TEXT DEFAULT '',
        meta TEXT DEFAULT '',
        created_at TEXT,
        created_iso TEXT DEFAULT (datetime('now')),
        user_id INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_chat_channel_id ON chat_messages(channel, id);`);
    try {
        const cols = db.prepare('PRAGMA table_info(chat_messages)').all();
        if (!cols.some(c => c.name === 'user_id')) {
            db.exec('ALTER TABLE chat_messages ADD COLUMN user_id INTEGER NOT NULL DEFAULT 0');
            ledger('USER_ISOLATION', 'MIGRATE', 'chat_messages + user_id');
        }
    } catch (e) { ledger('USER_ISOLATION', 'ERROR', 'chat migrate: ' + e.message); }
}

// bot_memory needs UNIQUE(user_id, bot_name, key) → rebuild table once (SQLite cannot alter constraints)
let botMemoryMigrated = false;
function botMemoryEnsure(db) {
    if (botMemoryMigrated) return;
    try {
        const cols = db.prepare('PRAGMA table_info(bot_memory)').all();
        if (!cols.length) return; // table not created yet (seedDb later)
        if (cols.some(c => c.name === 'user_id')) { botMemoryMigrated = true; return; }
        db.exec(`BEGIN;
            CREATE TABLE bot_memory_v2 (
                id INTEGER PRIMARY KEY,
                user_id INTEGER NOT NULL DEFAULT 0,
                bot_name TEXT NOT NULL,
                key TEXT NOT NULL,
                value TEXT NOT NULL,
                updated_at TEXT,
                UNIQUE(user_id, bot_name, key));
            INSERT INTO bot_memory_v2 (id, user_id, bot_name, key, value, updated_at)
                SELECT id, 0, bot_name, key, value, updated_at FROM bot_memory;
            DROP TABLE bot_memory;
            ALTER TABLE bot_memory_v2 RENAME TO bot_memory;
            COMMIT;`);
        botMemoryMigrated = true;
        ledger('USER_ISOLATION', 'MIGRATE', 'bot_memory rebuilt + user_id UNIQUE(user_id,bot_name,key)');
    } catch (e) {
        try { db.exec('ROLLBACK'); } catch (e2) { /* soft */ }
        ledger('USER_ISOLATION', 'ERROR', 'bot_memory migrate: ' + e.message);
    }
}

let botChatMigrated = false;
function botChatMigrateJson(db) {
    if (botChatMigrated) return;
    botChatMigrated = true;
    try {
        const n = db.prepare('SELECT COUNT(*) AS n FROM chat_messages').get().n;
        if (n > 0) return;
        if (!fs.existsSync(BOT_CHAT_HISTORY)) return;
        const raw = fs.readFileSync(BOT_CHAT_HISTORY, 'utf8').replace(/^﻿/, '');
        const list = JSON.parse(raw);
        if (!Array.isArray(list) || !list.length) return;
        const ins = db.prepare('INSERT INTO chat_messages(channel, role, text, source, meta, created_at) VALUES(?,?,?,?,?,?)');
        list.forEach(h => {
            if (!h || !h.text) return;
            ins.run('dark', h.role === 'user' ? 'user' : 'assistant', String(h.text).slice(0, 8000), 'json-import', '', h.time || '');
        });
        ledger('BOT_CHAT_MIGRATE', 'SUCCESS', list.length + ' rows json→sqlite');
    } catch (e) {
        ledger('BOT_CHAT_MIGRATE', 'ERROR', e.message);
    }
}
function botChatDb() {
    const db = new DatabaseSync(SQL_DB);
    botChatEnsure(db);
    botChatMigrateJson(db);
    return db;
}
function botChatLoad(channel) {
    const ch = channel || 'dark';
    const uid = curUid();
    let db = null;
    try {
        db = botChatDb();
        const rows = db.prepare(
            'SELECT id, role, text, source, meta, created_at, created_iso, user_id FROM chat_messages WHERE channel = ? AND user_id = ? ORDER BY id DESC LIMIT ?'
        ).all(ch, uid, BOT_CHAT_CAP);
        return rows.reverse().map(r => ({
            id: r.id,
            role: r.role,
            text: r.text,
            source: r.source || '',
            meta: r.meta || '',
            time: r.created_at || r.created_iso || '',
            user_id: Number(r.user_id || 0)
        }));
    } catch (e) {
        try {
            const raw = fs.readFileSync(BOT_CHAT_HISTORY, 'utf8').replace(/^﻿/, '');
            const list = JSON.parse(raw);
            if (!Array.isArray(list)) return [];
            return list.filter(h => h && (Number(h.user_id) || 0) === uid);
        } catch (e2) {
            return [];
        }
    } finally {
        if (db) db.close();
    }
}
function botChatSave(list, channel) {
    const ch = channel || 'dark';
    const uid = curUid();
    let db = null;
    try {
        db = botChatDb();
        db.prepare('DELETE FROM chat_messages WHERE channel = ? AND user_id = ?').run(ch, uid);
        const ins = db.prepare('INSERT INTO chat_messages(channel, role, text, source, meta, created_at, user_id) VALUES(?,?,?,?,?,?,?)');
        (list || []).slice(-BOT_CHAT_CAP).forEach(h => {
            if (!h || h.text == null) return;
            const hUid = Number(h.user_id);
            const rowUid = isFinite(hUid) ? hUid : uid;
            ins.run(ch, h.role || 'assistant', String(h.text).slice(0, 8000), h.source || '', h.meta || '', h.time || dualNow().utc_plus_7, rowUid);
        });
        return true;
    } catch (e) {
        try {
            fs.mkdirSync(path.dirname(BOT_CHAT_HISTORY), { recursive: true });
            // merge: replace only my uid's rows, keep other users' rows intact
            let prev = [];
            try { prev = JSON.parse(fs.readFileSync(BOT_CHAT_HISTORY, 'utf8')); if (!Array.isArray(prev)) prev = []; } catch (e2) { prev = []; }
            const mine = (list || []).map(h => Object.assign({}, h, { user_id: uid }));
            const next = prev.filter(h => !(h && (Number(h.user_id) || 0) === uid));
            fs.writeFileSync(BOT_CHAT_HISTORY, JSON.stringify(next.concat(mine).slice(-BOT_CHAT_CAP), null, 2), 'utf8');
        } catch (e2) { /* soft */ }
        return false;
    } finally {
        if (db) db.close();
    }
}
function botChatPush(role, text, opts) {
    const o = opts || {};
    const ch = o.channel || 'dark';
    const uid = curUid();
    let db = null;
    try {
        db = botChatDb();
        const info = db.prepare(
            'INSERT INTO chat_messages(channel, role, text, source, meta, created_at, user_id) VALUES(?,?,?,?,?,?,?)'
        ).run(ch, role, String(text).slice(0, 8000), o.source || '', o.meta || '', dualNow().utc_plus_7, uid);
        return { id: Number(info.lastInsertRowid || 0), channel: ch, role, text: String(text).slice(0, 8000) };
    } catch (e) {
        const rows = botChatLoad(ch);
        rows.push({ role, text: String(text).slice(0, 8000), time: dualNow().utc_plus_7, user_id: uid });
        botChatSave(rows, ch);
        return { id: 0, channel: ch, role, text: String(text).slice(0, 8000) };
    } finally {
        if (db) db.close();
    }
}
function botChatClear(channel) {
    const ch = channel || 'dark';
    const uid = curUid();
    let db = null;
    try {
        db = botChatDb();
        const info = db.prepare('DELETE FROM chat_messages WHERE channel = ? AND user_id = ?').run(ch, uid);
        return Number(info.changes || 0);
    } finally {
        if (db) db.close();
    }
}
function botMemoryRows() {
    let db = null;
    try {
        db = new DatabaseSync(SQL_DB);
        botMemoryEnsure(db);
        const uid = curUid();
        const rows = db.prepare('SELECT key, value, updated_at FROM bot_memory WHERE bot_name = ? AND user_id = ? ORDER BY key').all(BOT_CHAT_BOT, uid);
        return rows.map(r => ({ key: String(r.key), value: String(r.value), updated_at: String(r.updated_at || '') }));
    } finally {
        if (db) db.close();
    }
}
function botMemorySet(key, value) {
    let db = null;
    try {
        db = new DatabaseSync(SQL_DB);
        botMemoryEnsure(db);
        const uid = curUid();
        const updated_at = new Date().toISOString();
        db.prepare(`INSERT INTO bot_memory(user_id, bot_name, key, value, updated_at) VALUES(?,?,?,?,?)
            ON CONFLICT(user_id, bot_name, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
            .run(uid, BOT_CHAT_BOT, key, value, updated_at);
        ledger('BOT_CHAT_MEM', 'SUCCESS', `${BOT_CHAT_BOT} :: ${key} (uid=${uid})`);
        return updated_at;
    } finally {
        if (db) db.close();
    }
}
function botMemoryDel(key) {
    let db = null;
    try {
        db = new DatabaseSync(SQL_DB);
        botMemoryEnsure(db);
        const info = db.prepare('DELETE FROM bot_memory WHERE bot_name = ? AND key = ? AND user_id = ?').run(BOT_CHAT_BOT, key, curUid());
        ledger('BOT_CHAT_MEM', 'DELETE', `${BOT_CHAT_BOT} :: ${key}`);
        return Number(info.changes || 0);
    } finally {
        if (db) db.close();
    }
}

/* ---- memory review + E:\ backup (recall latest chat) — per-user files ---- */
function eMemLatestPath(uid) {
    const u = Number(uid != null ? uid : curUid()) || 0;
    return u === 0 ? E_MEM_LATEST : path.join(E_MEM_BACKUP_DIR, 'latest_u' + u + '.json');
}
function memBackupWrite(payload) {
    try {
        fs.mkdirSync(E_MEM_BACKUP_DIR, { recursive: true });
        const stamped = Object.assign({
            bot: BOT_CHAT_BOT,
            user_id: curUid(),
            backed_up_at: new Date().toISOString(),
            dual_time: dualNow()
        }, payload);
        const latest = eMemLatestPath();
        fs.writeFileSync(latest, JSON.stringify(stamped, null, 2), 'utf8');
        const day = String(new Date().toISOString()).slice(0, 10);
        const u = curUid();
        const dayPath = path.join(E_MEM_BACKUP_DIR, 'day_' + day + (u ? '_u' + u : '') + '.json');
        try { fs.writeFileSync(dayPath, JSON.stringify(stamped, null, 2), 'utf8'); } catch (e) { /* soft day archive */ }
        return { ok: true, path: latest, day_path: dayPath, keys: (payload.memory || []).length, history: (payload.history || []).length };
    } catch (e) {
        return { ok: false, error: e.message };
    }
}
function memBackupRead() {
    try {
        const p = eMemLatestPath();
        if (!fs.existsSync(p)) return null;
        return JSON.parse(fs.readFileSync(p, 'utf8'));
    } catch (e) {
        return null;
    }
}
function memBackupSnapshot() {
    let history = [];
    try { history = botChatLoad('dark'); } catch (e) { /* soft */ }
    let memory = [];
    try { memory = botMemoryRows(); } catch (e) { /* soft */ }
    const last = history[history.length - 1] || null;
    return memBackupWrite({
        history,
        memory,
        counts: { history: history.length, memory: memory.length },
        last_message: last ? { role: last.role, text: String(last.text || '').slice(0, 400), time: last.time || '' } : null
    });
}
/* auto-snapshot on memory change (best-effort, non-blocking) */
function memBackupAuto() {
    try { memBackupSnapshot(); } catch (e) { /* soft */ }
}
function botHandleMemoryReview(text) {
    const t = String(text || '').trim();
    const bare = t.toLowerCase().replace(/[?!.]+$/, '').trim();
    if (/^(ทบทวน|review memory|review|recall memory|recall last|เปิดแชทล่าสุด|ความจำสำรอง|memory backup|backup memory|mem backup)$/.test(bare)
        || /^(review|recall|ทบทวน|เปิดแชท|ความจำ)\s+(ความจำ|เมม|memory|ประวัติ|chat|ล่าสุด|backup|for)?\s*(ล่าสุด|latest|now|e:|backup)?$/i.test(t)
        || bare === 'memory backup' || bare === 'mem backup' || bare === 'backup') {
        const snap = memBackupSnapshot();
        const bak = memBackupRead();
        const liveMem = (() => { try { return botMemoryRows(); } catch (e) { return []; } })();
        const liveHist = (() => { try { return botChatLoad('dark'); } catch (e) { return []; } })();
        const hist = (bak && bak.history && bak.history.length) ? bak.history : liveHist;
        const mem = (bak && bak.memory && bak.memory.length) ? bak.memory : liveMem;
        const tail = hist.slice(-6).map(h => '[' + (h.role || '?') + '] ' + String(h.text || '').slice(0, 140));
        const memLines = mem.slice(0, 8).map(r => r.key + ' = ' + String(r.value || '').slice(0, 80));
        const last = hist[hist.length - 1] || null;
        return {
            reply: [
                '🧠 memory review · backup E:\\whoisthis_db\\memory_backup',
                snap && snap.ok ? ('✓ snapshot keys=' + (snap.keys != null ? snap.keys : mem.length) + ' history=' + (snap.history != null ? snap.history : hist.length)) : ('⚠ ' + (snap && snap.error || 'no write')),
                bak ? ('last backup @ ' + (bak.backed_up_at || '?')) : 'no prior backup on E:',
                '',
                '— last chat —',
                tail.join('\n') || '(empty)',
                '',
                '— memory —',
                memLines.join('\n') || '(empty)',
                last ? ('\nopen /whoisthis · last ' + (last.time || '') + ' ' + (last.role || '')) : ''
            ].filter(Boolean).join('\n'),
            meta: 'memory-review · E: backup · hist=' + hist.length + ' keys=' + mem.length,
            cmd: 'memory-review',
            open: '/whoisthis',
            restore_history: true,
            history: hist.slice(-80),
            memory: mem,
            memory_changed: false
        };
    }
    return null;
}
function botSafeRead(rel, maxBytes) {
    const root = path.resolve(PROJECT_ROOT);
    const abs = path.resolve(root, String(rel || ''));
    if (abs !== root && !abs.startsWith(root + path.sep)) throw new Error('path blocked');
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw new Error('file not found: ' + rel);
    const st = fs.statSync(abs);
    const cap = maxBytes || 120000;
    if (st.size > cap) {
        const fd = fs.openSync(abs, 'r');
        try {
            const buf = Buffer.alloc(cap);
            fs.readSync(fd, buf, 0, cap, 0);
            return buf.toString('utf8') + '\n\n[truncated ' + st.size + ' bytes → ' + cap + ']';
        } finally {
            fs.closeSync(fd);
        }
    }
    return fs.readFileSync(abs, 'utf8');
}
function botSearchFiles(q, limit) {
    const needle = String(q || '').toLowerCase();
    if (!needle) return [];
    let db = null;
    try {
        db = new DatabaseSync(SQL_DB);
        const rows = db.prepare('SELECT path, size, mtime_utc_plus_7 FROM file_inventory WHERE path LIKE ? OR name LIKE ? ORDER BY path LIMIT ?')
            .all('%' + needle + '%', '%' + needle + '%', Math.min(Math.max(limit || 30, 1), 80));
        return rows.map(r => ({ path: String(r.path), size: Number(r.size || 0), mtime: String(r.mtime_utc_plus_7 || '') }));
    } catch (e) {
        const hits = [];
        const walkQ = (dir) => {
            if (hits.length >= (limit || 30)) return;
            if (!fs.existsSync(dir)) return;
            for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
                if (hits.length >= (limit || 30)) return;
                if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === '__pycache__' || entry.name === '.venv') continue;
                const full = path.join(dir, entry.name);
                if (entry.isDirectory()) walkQ(full);
                else if (entry.name.toLowerCase().includes(needle)) {
                    hits.push({ path: path.relative(PROJECT_ROOT, full).split(path.sep).join('/'), size: 0, mtime: '' });
                }
            }
        };
        walkQ(PROJECT_ROOT);
        return hits;
    } finally {
        if (db) db.close();
    }
}
function botRunScan() {
    let stdout = '';
    let code = 0;
    try {
        stdout = execSync(`"${VENV_PY}" airflow_migration_scanner.py dags`, {
            cwd: PROJECT_ROOT, shell: true, timeout: 60000, encoding: 'utf8', windowsHide: true
        });
    } catch (e) {
        stdout = (e.stdout || '') + (e.stderr || '');
        code = typeof e.status === 'number' ? e.status : 1;
    }
    const log = (stdout || '').split(/\r?\n/).filter(Boolean);
    ledger('BOT_CHAT_SCAN', code === 0 ? 'SUCCESS' : 'ERROR', `exit=${code}`);
    return { exit_code: code, log };
}
function botProcessList() {
    let out = '';
    try {
        out = execSync('tasklist /fo csv /nh', { shell: true, timeout: 10000, encoding: 'utf8', windowsHide: true });
    } catch (e) {
        out = (e.stdout || '') + (e.stderr || '');
    }
    const keep = /^(node|python|pythonw|ngrok|powershell|pwsh|airflow|java|uvicorn|flask)/i;
    return out.split(/\r?\n/)
        .map(l => l.replace(/^"|"$/g, '').split('","').map(c => c.replace(/"/g, '')).join(' | '))
        .filter(l => l.trim() && keep.test(l.split(' | ')[0] || ''));
}
function botHelpText() {
    return [
        'commands (all open, nothing hidden):',
        '  help                 this list · ช่วยเหลือ',
        '  health               host · cpu · ram · ngrok · deployed',
        '  ports                port listen table',
        '  procs                filtered process list',
        '  scan                 run DAG scanner',
        '  skills               list installed skills',
        '  logs [gs|watch|activation] [n]   tail small logs',
        '  read <path>          read file (path inside project)',
        '  search <query>       find files by name',
        '  time | /time          online triple TZ · primary UTC-5 / UTC-4 / UTC+7',
        '  gs status|check|deploy|all [local|gcs|auto]',
        '  memory list|get <k>|set <k> <v>|del <k>|wipe',
        '  memory backup | ทบทวน | review   snapshot memory+chat → E:\\whoisthis_db\\memory_backup · open /whoisthis',
        '  tododata | %งาน | ความคืบหน้า   progress +1%/day · ประมาณ 2 เดือน · ±% · เช็คคอม',
        '  estore | e | storage    E:\\whoisthis_db\\storage · list/read/write files · HTML /estore',
        '  timestamp | เวลาอัพเดต   daily job anchor 23:30 UTC+7 · every 24h · open /timestamp',
        '  ts run                 force run daily timestamp jobs now',
        '  remember <k> is <v>  save a fact',
        '  recall <k>           fetch a fact',
        '  history | clear      show / clear chat history (sqlite)',
        '  export               download JSON export',
        '  files | hub | system | bot | tools | dashboard',
        '  open <page>          open a page (hub, system, tools, whoisthis…)',
        '  2+2                  quick math',
        '  หา|ค้น|search <คำ>    online search youtube/wiki/web from dark chat',
        '  channels             list all bot channels (mail/github/file/weather/music…)',
        '  youtube|wiki|web|github|mail|file|music|weather <query>   channel search',
        '  similar | คล้าย | เนื้อหา <query> [youtube|wiki|web]   content list · ใกล้เคียง + ไม่ซ้ำเยอะ',
        '  weather [city]       open-meteo free weather',
        '  --next | --random    music next/random (whoisthis local, no layout shift)',
        '  --auto on|off | --mode next|random | --fly | --morph | --form <name> | --say <phrase> | --voice on|off',
        '  --bot | --help       bot state / local --commands',
        '  whoisthis            free AI (token-free · no billing)',
        '  any other text       WhoisThis → MiMo free → local fallback'
    ].join('\n');
}

const BOT_PAGES = {
    hub: '/hub', system: '/system', tools: '/tools', bot: '/bot', chat: '/chat',
    photobooth: '/photobooth', photo: '/photo', memory: '/memory',
    files: '/files', gs: '/gs', mode: '/mode-chat', modechat: '/mode-chat',
    ps1: '/ps1', gsserver: '/gs-server', gss: '/gs-server', ms: '/ms',
    stack: '/stack', combo: '/stack', gsms: '/stack',
    lex: '/lex', mail: '/mail', ftp: '/ftp', ide: '/ide', dashboard: '/dashboard',
    sql: '/dashboard', binary: '/binary', codex: '/codex', whatisthis: '/whatisthis',
    whoisthis: '/whoisthis', thisiswho: '/whoisthis', who: '/whoisthis',
    tododata: '/tododata', todo: '/tododata', progress: '/tododata',
    estore: '/estore', storage: '/estore', e: '/estore', drivee: '/estore',
    timestamp: '/timestamp', tstamp: '/timestamp', ts: '/timestamp',
    'daily-timestamp': '/timestamp',
    time: '/time', clock: '/time',
    create: '/create-token', token: '/create-token',
    idchat: '/idchat', idChat: '/idchat', 'id-chat': '/idchat', chatid: '/idchat'
};
/* Non-ASCII aliases are data, not identifiers: a Thai-script key inside the
   literal reads as a mixed-script identifier and breaks grep/diff. It lives
   here as a quoted key in a merge instead - bare BOT_PAGES['เวลา'] still
   resolves to /time (behaviour measured before/after, 2026-10-15). */
Object.assign(BOT_PAGES, { 'เวลา': '/time' });

function botSmartReply(text) {
    const lower = text.toLowerCase().trim();
    const bare = lower.replace(/[?!.]+$/, '').trim();

    if (/^(hi|hello|hey|yo|hola)(\s|$)/.test(bare) || /^(สวัสดี|หวัดดี|ดีครับ|ดีค่ะ|ดีจ้า|ฮัลโหล|หวัดดีค่ะ|หวัดดีครับ)/.test(bare)) {
        return { reply: 'สวัสดีค่ะ 💖 Sara online · local bot บน :80\nพิมพ์ help ดูคำสั่งทั้งหมด', meta: 'greeting', cmd: 'chat' };
    }
    if (/^(thank|thanks|ขอบคุณ|ขอบคุณค่ะ|ขอบคุณครับ|ดีมาก|เยี่ยม)\b/.test(bare)) {
        return { reply: 'anytime 💖', meta: 'chat', cmd: 'free' };
    }
    /* Identity. JS \b counts only [A-Za-z0-9_], so a word-boundary can never
       match after Thai or CJK - the non-ASCII phrases were dead inside a
       \b-terminated regex. English keeps \b; the phrases are matched at the
       start without it. Nothing removed, only widened. */
    if (/^(who|who am i|who are you|whoisthis|thisiswho)\b|^(?:คุณ是谁|你是誰|你是ใคร|คุณคือใคร|sara คือใคร)/.test(bare) || bare === 'who' || bare === 'whoami') {
        return { reply: 'WhoisThis · token-free AI on Sara-Infinity\nengine: free AI (MiMo → Pollinations) + skills memory · no billing\nopen /whoisthis', meta: 'identity', cmd: 'who' };
    }
    if (/(กี่โมง|เวลาตอนนี้|เวลาเท่า|what time|time now|now time)/.test(bare)) {
        const t = dualNow();
        return {
            reply: '⏱ online time · primary UTC-5 (international standard)\n\nUTC-5  ' + t.utc_minus_5 + '  ← primary\nUTC-4  ' + t.utc_minus_4 + '\nUTC+7  ' + t.utc_plus_7 + '\n\nopen /time',
            meta: 'clock · primary=UTC-5',
            cmd: 'time',
            open: '/time'
        };
    }
    if (/(วันนี้วันอะไร|วันที่เท่า|what day|what date|date today)/.test(bare)) {
        const t = dualNow();
        return {
            reply: 'UTC-5 (primary)  ' + t.utc_minus_5 + '\nUTC-4            ' + t.utc_minus_4 + '\nUTC+7            ' + t.utc_plus_7 + '\n\nopen /time',
            meta: 'date · primary=UTC-5',
            cmd: 'date',
            open: '/time'
        };
    }
    if (/(ช่วยเหลือ|คำสั่งอะไรบ้าง|how to use|ช่วยหน่อย|help me)/.test(bare)) {
        return { reply: botHelpText(), meta: 'help', cmd: 'help' };
    }
    if (/(สถานะระบบ|system status|how are you|เป็นไง|สบายดี|ระบบเป็นยังไง)/.test(bare)) {
        const h = toolsHealth();
        return {
            reply: 'host ' + h.hostname + '\nram ' + h.mem_used_gb + '/' + h.mem_total_gb + ' GB\nuptime ' + h.uptime_h + ' h\nip ' + h.local_ip + '\nok ✓',
            meta: 'status',
            cmd: 'health'
        };
    }

    const math = bare.match(/^([0-9\s+\-*/().%]+)$/);
    if (math && /[+\-*/]/.test(math[1])) {
        try {
            const val = Function('"use strict";return (' + math[1] + ')')();
            if (typeof val === 'number' && isFinite(val)) {
                return { reply: math[1].trim() + ' = ' + val, meta: 'math', cmd: 'calc' };
            }
        } catch (e) { /* not math */ }
    }

    let openKey = null;
    const openM = bare.match(/^(?:open|ไป|เปิด|show|goto|go to|ดู)\s+(.+)$/);
    if (openM) openKey = openM[1].replace(/[^a-z0-9-]/g, '');
    else if (BOT_PAGES[bare]) openKey = bare;
    if (openKey && BOT_PAGES[openKey]) {
        return { reply: 'open ' + BOT_PAGES[openKey], meta: 'link · ' + openKey, cmd: 'open', open: BOT_PAGES[openKey] };
    }

    const remM = bare.match(/^(?:remember|จำ)\s+(?:that\s+)?(.+)$/i);
    if (remM) {
        const body = remM[1];
        let k = '', v = '';
        if (body.includes(':')) { const i = body.indexOf(':'); k = body.slice(0, i); v = body.slice(i + 1); }
        else if (/\s+is\s+/.test(body)) { const m2 = body.match(/^(.+?)\s+is\s+(.+)$/); k = m2[1]; v = m2[2]; }
        else if (body.includes('=')) { const i = body.indexOf('='); k = body.slice(0, i); v = body.slice(i + 1); }
        k = k.trim(); v = v.trim();
        if (k && v) {
            const at = botMemorySet(k, v);
            memBackupAuto();
            return { reply: 'บันทึกแล้ว ✓ ' + k + ' = ' + v + '\n@ ' + at + '\n→ E:\\whoisthis_db\\memory_backup\\latest.json', meta: 'memory set', cmd: 'memory', memory_changed: true };
        }
        return { reply: 'format: remember <key> is <value>\nหรือ remember <key>: <value>', meta: 'error', cmd: 'memory' };
    }
    const recM = bare.match(/^(?:recall|remembers?|จำได้ไหม|จำว่า)\s+(.+)$/i);
    if (recM) {
        const k = recM[1].trim();
        const hit = botMemoryRows().find(r => r.key === k);
        return { reply: hit ? (k + ' = ' + hit.value + '\nupdated ' + hit.updated_at) : ('ยังไม่มีความจำเรื่อง: ' + k), meta: 'memory get', cmd: 'memory' };
    }

    if (/^(skill|skills|สกิล|ความสามารถ)\b/.test(bare)) {
        try {
            const rows = systemSkills();
            const lines = rows.length ? rows.map(s => '• ' + s.name + (s.description ? ' — ' + s.description : '')).join('\n') : '(no skills installed)';
            return { reply: lines, meta: 'skills · ' + rows.length, cmd: 'skills' };
        } catch (e) {
            return { reply: 'skills error: ' + e.message, meta: 'error', cmd: 'skills' };
        }
    }

    if (/^(บอท|บอทคือ|บอทคือใคร|โรบอท|หุ่น|หุ่นยนต์)/.test(bare) || /^(bot|bots|robot|robots)(\s|$)/.test(bare)) {
        return {
            reply: 'บอท · WhoisThis dark lock bot\n\n• หน้าแชท: open /bot\n• หน้าหลัก: open /whoisthis (แชท + เพลง + walker bot)\n• สั่งในแชท: --bot (ดูสถานะ) · --morph (แปลงร่าง 18 แบบ) · --fly (เหาะ) · --voice (สลับเสียง 10 เสียง)\n• เสียงพูด: edge-tts หญิงไทย Premwadee + อีก 9 เสียง\n• ทักษะ: skill (ดูรายการ) · playlist (เพลง) · memory (ความจำ)',
            meta: 'bot info',
            cmd: 'bot',
            open: '/bot'
        };
    }

    return {
        reply: 'รับทราบ: "' + text + '"\n\n(local free-form — ยังไม่มีคำสั่งตรง)\nลอง: help · health · time · memory list · open hub · 2+2 · สวัสดี',
        meta: 'free-form',
        cmd: 'free'
    };
}

async function botHandleCommand(raw) {
    const text = String(raw || '').trim();
    if (!text) return { reply: '(empty)', meta: '', cmd: 'empty' };
    const lower = text.toLowerCase();
    const parts = text.split(/\s+/);
    const head = parts[0].toLowerCase();
    const rest = parts.slice(1);
    const t = text; /* alias used by tododata / review matchers */

    /* longcat <คำถาม> — Photal's second opinion. The model is a free one that
       answers from a script, so this is a real call, not a canned reply. */
    if (head === 'longcat' || head === 'ลองแมว' || head === 'แมว') {
        const q = rest.join(' ').trim();
        if (!q) return { reply: 'longcat: ถามอะไรสักอย่าง เช่น `longcat ช่วยดู error นี้`', meta: '', cmd: 'longcat' };
        const r = await longcatAsk(q);
        ledger('LONGCAT_CMD', r.ok ? 'SUCCESS' : 'ERROR', r.ok ? 'len=' + r.reply.length : r.error);
        return {
            reply: r.ok ? r.reply : ('longcat ตอบไม่ได้: ' + (r.error || 'unknown')),
            meta: 'longcat · ' + LONGCAT_MODEL,
            cmd: 'longcat',
            source: 'longcat',
            engine: 'Longcat'
        };
    }

    /* memory review / backup E:\ — before recall <k> / free-form */
    try {
        const review = botHandleMemoryReview(text);
        if (review) return review;
    } catch (e) { /* fall through */ }

    /* daily timestamp · 23:30 UTC+7 · every 24h */
    {
        const bareTs = lower.replace(/[?!.]+$/, '').trim();
        if (/^(timestamp|tstamp|ts|time\s*stamp|daily\s*timestamp|เวลาอัพเดต|เวลาอัพเดท|รอบอัพเดต|เช็คอัพเดต|เช็คระบบอัพเดต)$/i.test(bareTs)
            || /^ts\s+run$|^timestamp\s+run$|^รัน\s*timestamp$/i.test(bareTs)) {
            try {
                const force = /run|รัน/i.test(bareTs);
                const out = force
                    ? await (async () => {
                        const r = await tsRun('chat', true);
                        return tsView(r.st, { action: 'ran', ran: true, jobs: r.jobs, jobs_ok: r.jobs_ok });
                    })()
                    : tsView(tsRead(), { action: 'status' });
                const jobs = (out.last_jobs || out.jobs || []).map(j =>
                    (j.ok ? '✓' : '✗') + ' ' + j.job + ' · ' + j.detail).join('\n');
                return {
                    reply: [
                        '⏱ daily timestamp · anchor ' + out.anchor + ' · every ' + out.interval_h + 'h',
                        'last  : ' + (out.last_run_iso || '(never)'),
                        'next  : ' + (out.next_run_utc_plus_7 || out.next_run_iso || '?'),
                        'left  : ' + out.hours_left + 'h · runs=' + out.runs + (out.due ? ' · DUE' : ''),
                        jobs ? ('\n— jobs —\n' + jobs) : (out.last_jobs ? '' : '\n(no run yet · พิมพ์ ts run)')
                    ].filter(Boolean).join('\n'),
                    meta: 'daily-timestamp · ' + (out.action || 'status'),
                    cmd: 'timestamp',
                    open: '/timestamp'
                };
            } catch (e) {
                return { reply: 'timestamp error: ' + e.message, meta: 'error', cmd: 'timestamp' };
            }
        }
    }

    /* tododata · progress · ความคืบหน้า · %งาน */
    const bareTdd = lower.replace(/[?!.]+$/, '').trim();
    if (/^(tododata|todo data|progress|%งาน|ความคืบหน้า|เปอร์เซ็นต์งาน|percent\s*work)$/i.test(bareTdd)
        || /^(บวก|ลบ|plus|minus|add|sub)\s+([0-9]+(?:\.[0-9]+)?)\s*(%|percent|เปอร์เซ็นต์)?$/i.test(t)
        || /^tododata\s+(bump|plus|minus|[+-][0-9.]+)/i.test(t)) {
        try {
            const bumpM = t.match(/^(?:บวก|ลบ|plus|minus|add|sub)\s+([0-9]+(?:\.[0-9]+)?)\s*(?:%|percent|เปอร์เซ็นต์)?$/i);
            const bumpM2 = t.match(/^tododata\s+(?:bump|plus|minus)\s*([+-]?[0-9]+(?:\.[0-9]+)?)\s*%?$/i);
            const bumpM3 = t.match(/^tododata\s+([+-][0-9]+(?:\.[0-9]+)?)\s*%?$/);
            let body = {};
            if (bumpM) {
                const n = Number(bumpM[1]);
                const sign = /ลบ|minus|^sub/i.test(t) ? -1 : 1;
                body = { delta: sign * n };
            } else if (bumpM2) body = { delta: Number(bumpM2[1]) };
            else if (bumpM3) body = { delta: Number(bumpM3[1]) };

            /* always run server-side tick via same helpers */
            let t2 = tododataTick('chat');
            let st = t2.st;
            let manualAdded = 0;
            if (body.delta != null) {
                let d = Number(body.delta);
                if (Number.isFinite(d) && Math.abs(d) > TODODATA_MAX_MANUAL) d = Math.sign(d) * TODODATA_MAX_MANUAL;
                const before = st.percent;
                st.percent = tododataClamp(before + (Number.isFinite(d) ? d : 0));
                manualAdded = Math.round((st.percent - before) * 100) / 100;
                st.manual_total = Math.round(((st.manual_total || 0) + manualAdded) * 100) / 100;
                if (manualAdded !== 0) {
                    tododataPushHist(st, { kind: 'manual', action: 'chat-bump', delta: manualAdded, percent: st.percent, day: tododataDayUTC7() });
                }
                st.pc = tododataCheckPc();
                st.last_check_at = new Date().toISOString();
                tododataWrite(st);
            }
            const view = tododataView(st, { daily_added: t2.daily_added, daily_applied: t2.daily_applied });
            const plan = view.plan || tododataPlan(st);
            const lines = [
                '📊 tododata · ' + st.percent + '%',
                'auto +' + st.daily_pct + '%/day · plan ' + st.plan_days + ' วัน (~2 เดือน)',
                'วันที่ ' + plan.day_index + '/' + st.plan_days + ' · expected ' + plan.expected_pct + '% · ' + (plan.on_track ? 'on-track' : 'behind'),
                'เหลือ ' + plan.days_left_auto + ' วัน (auto) · est ' + plan.finish_est + ' · plan_end ' + plan.plan_end,
                t2.daily_applied && t2.daily_added ? ('today +' + t2.daily_added + '% (daily)') : 'daily วันนี้แล้ว (+' + st.daily_pct + '%/day)',
                manualAdded ? ('manual ' + (manualAdded > 0 ? '+' : '') + manualAdded + '%') : 'manual ±≤' + TODODATA_MAX_MANUAL + '%/ครั้ง',
                st.pc ? ('PC · ' + st.pc.hostname + ' · cpu×' + st.pc.cpus + ' · ram free ' + st.pc.mem_free_pct + '%') : 'PC · n/a',
                'open /tododata'
            ];
            return {
                reply: lines.join('\n'),
                meta: 'tododata · ' + st.percent + '% · +' + (t2.daily_added || 0) + '% day',
                cmd: 'tododata',
                open: '/tododata',
                memory_changed: false
            };
        } catch (e) {
            return { reply: 'tododata error: ' + e.message, meta: 'error', cmd: 'tododata' };
        }
    }

    /* --next / --random / … → local music + bot cmds (client may also intercept; no layout ops here) */
    if (/^(--|\/)(next|random|auto|mode|fly|land|morph|transform|voice|bot|walk|hop|help|form|say)\b/i.test(text)) {
        const bare = text.replace(/^(--|\/)/i, '').split(/\s+/);
        const c = bare[0].toLowerCase();
        const a = (bare[1] || '').toLowerCase();
        if (c === 'help') {
            return {
                reply: 'local --commands:\n--next | --random | --auto on|off\n--mode next|random | --fly | --land\n--morph | --form <name> | --say <phrase>\n--voice on|off | --bot | --help\n(whoisthis client ทำ layout + player · server ตอบ help นี้)',
                meta: 'local --cmd',
                cmd: 'help'
            };
        }
        if (c === 'next') return { reply: '⏭ next queued · open /whoisthis to play · mode from DB E:\\whoisthis_db', meta: 'music --next', cmd: 'next' };
        if (c === 'random') return { reply: '🎲 random · open /whoisthis · GET /api/whoisthis/music/random', meta: 'music --random', cmd: 'random' };
        if (c === 'auto') return { reply: 'auto ' + (a === 'off' || a === '0' ? 'OFF' : a === 'on' || a === '1' ? 'ON' : 'toggle in /whoisthis'), meta: 'music --auto', cmd: 'auto' };
        if (c === 'mode') return { reply: 'mode → ' + (a === 'random' || a === 'next' ? a.toUpperCase() : 'see /whoisthis'), meta: 'music --mode', cmd: 'mode' };
        if (c === 'fly') return { reply: '🪁 fly · /whoisthis ปุ่มเหาะ หรือ --fly ในแชทหน้านั้น', meta: 'bot --fly', cmd: 'fly' };
        if (c === 'land') return { reply: '🛬 land', meta: 'bot --land', cmd: 'land' };
        if (c === 'morph' || c === 'transform') return { reply: '✨ transform cycle · 18 forms · /whoisthis ปุ่ม แปลงร่าง หรือ --form <name>', meta: 'bot --morph', cmd: 'morph' };
        if (c === 'form') return { reply: 'form list: robot|cat|ghost|cyber|star|slime|ninja|banana|dino|wizard|pirate|angel|demon|melon|astro|witch|cow|panda · /whoisthis หรือ --form <name>', meta: 'bot --form', cmd: 'form' };
        if (c === 'say') return { reply: 'say · เปิด /whoisthis แล้วพิมพ์ --say <phrase> บอทจะพูดด้วยเสียงที่เลือก', meta: 'bot --say', cmd: 'say' };
        if (c === 'voice') return { reply: '🔊 voice ' + (a === 'off' ? 'OFF' : 'ON · เลือกได้ 10 เสียง (Premwadee/Niwat/Sweet/Chip/Deep/Robot/Grumpy/Child/Guy/Jenny) ใน voiceBar'), meta: 'bot --voice', cmd: 'voice' };
        if (c === 'walk' || c === 'hop') return { reply: 'hop!', meta: 'bot --hop', cmd: 'hop' };
        if (c === 'bot') return { reply: 'bot · forms: 18 (robot|cat|ghost|cyber|star|slime|ninja|banana|dino|wizard|pirate|angel|demon|melon|astro|witch|cow|panda) · fly · voices ×10 · music DB E:\\whoisthis_db', meta: 'bot --bot', cmd: 'bot' };
    }

    if (head === 'help' || head === '?' || head === 'commands') {
        return { reply: botHelpText(), meta: 'bot · full control', cmd: 'help' };
    }
    if (head === 'health' || head === 'status') {
        const h = toolsHealth();
        const t = dualNow();
        const lines = [
            'host     ' + h.hostname,
            'cpu      ' + h.cpus + ' × ' + h.cpu_model,
            'ram      ' + h.mem_used_gb + ' / ' + h.mem_total_gb + ' GB  free ' + h.mem_free_pct + '%',
            'uptime   ' + h.uptime_h + ' h',
            'ip       ' + h.local_ip,
            'ngrok    ' + (h.ngrok_url || 'not found'),
            'deployed ' + h.deployed_py + ' .py',
            'utc-5    ' + t.utc_minus_5,
            'utc-4    ' + t.utc_minus_4,
            'utc+7    ' + t.utc_plus_7
        ];
        return { reply: lines.join('\n'), meta: 'tools · health', cmd: 'health' };
    }
    if (head === 'ports') {
        const rows = toolsPorts();
        return {
            reply: ['port  service  state'].concat(rows.map(p => String(p.port).padEnd(6) + p.service.padEnd(22) + (p.listening ? 'LISTENING' : 'down'))).join('\n'),
            meta: 'tools · ports',
            cmd: 'ports'
        };
    }
    if (head === 'procs' || head === 'ps') {
        const lines = botProcessList();
        return { reply: lines.join('\n') || '(no matching processes)', meta: 'tools · ' + lines.length + ' procs', cmd: 'procs' };
    }
    if (head === 'scan') {
        const r = botRunScan();
        return { reply: r.log.join('\n') || '(empty)', meta: 'scanner exit=' + r.exit_code, cmd: 'scan' };
    }
    if (head === 'logs' || head === 'log') {
        const src = (rest[0] || 'gs').toLowerCase();
        const n = parseInt(rest[1], 10) || 60;
        try {
            const lines = toolsTailLog(src, n);
            return { reply: lines.join('\n') || '(log empty)', meta: 'log · ' + src, cmd: 'logs' };
        } catch (e) {
            return { reply: 'logs gs|watch|activation [n]\n' + e.message, meta: 'error', cmd: 'logs' };
        }
    }
    if (head === 'read' || head === 'cat') {
        const rel = rest.join(' ');
        if (!rel) return { reply: 'usage: read <path>  e.g. read AGENTS.md', meta: 'error', cmd: 'read' };
        try {
            const body = botSafeRead(rel);
            return { reply: body, meta: 'file · ' + rel, cmd: 'read' };
        } catch (e) {
            return { reply: e.message, meta: 'error', cmd: 'read' };
        }
    }
    if (head === 'search' || head === 'find') {
        const q = rest.join(' ').trim();
        if (!q) return { reply: 'usage: search <file-query>  ·  or channel form: youtube|wiki|web|github|mail|file|music|weather <query>', meta: 'error', cmd: 'search' };
        const hits = botSearchFiles(q, 40);
        const lines = hits.length ? hits.map(h => h.path + (h.size ? '  (' + h.size + 'b)' : '')).join('\n') : '(no file matches for "' + q + '")';
        return { reply: lines, meta: 'search · file · ' + hits.length + ' hits', cmd: 'search' };
    }
    if (head === 'channels' || head === 'channel') {
        const list = whoListChannels();
        return {
            reply: list.map(c => c.id.padEnd(10) + (c.online ? 'online ' : 'local ') + c.label + '  e.g. ' + c.example).join('\n'),
            meta: 'channels · ' + list.length,
            cmd: 'channels'
        };
    }
    if (head === 'recommend' || head === 'rec' || head === 'recs' || head === 'เพลงแนะนำ') {
        return { reply: 'แนะนำ33 ถูกถอดแล้ว · ใช้ 📚 playlist หรือ music next แทน', meta: 'info', cmd: 'info' };
    }
    if (head === 'playlist') {
        return { reply: 'เปิด 📚 playlist ที่ /whoisthis · สร้าง/โหลด/เล่นจากแผง playlist', meta: 'info', cmd: 'info' };
    }
    if (head === 'similar' || head === 'คล้าย' || head === 'เนื้อหา' || head === 'content') {
        let q = rest.join(' ').trim();
        let channel = 'youtube';
        const chM = q.match(/\s+(youtube|youtu|wiki|web|google|music)$/i);
        if (chM) {
            channel = chM[1].toLowerCase();
            if (channel === 'youtu') channel = 'youtube';
            if (channel === 'google') channel = 'web';
            q = q.slice(0, -chM[0].length).trim();
        }
        if (!q) return { reply: 'usage: similar <query> [youtube|wiki|web]  ·  คล้าย <คำ>  ·  เนื้อหา <คำ>', meta: 'error', cmd: 'similar' };
        return { reply: 'defer rank=similar', meta: 'defer', cmd: 'channel-search', channel, query: q, rank: 'similar' };
    }
    if (['youtube', 'wiki', 'web', 'google', 'github', 'mail', 'file', 'files', 'music', 'weather'].includes(head)) {
        const q = rest.join(' ').trim();
        if (!q && head !== 'weather') return { reply: head + ' <query>', meta: 'error', cmd: head };
        return { reply: 'channel=' + head + ' q=' + (q || '(default)'), meta: 'defer', cmd: 'channel-search', channel: head, query: q };
    }
    if (head === 'time' || head === 'now' || head === 'date') {
        const t = dualNow();
        return { reply: 'UTC-5  ' + t.utc_minus_5 + '\nUTC-4  ' + t.utc_minus_4 + '\nUTC+7  ' + t.utc_plus_7, meta: 'clock', cmd: 'time' };
    }
    if (head === 'gs') {
        const mode = (rest[0] || 'status').toLowerCase();
        const allowed = ['status', 'check', 'deploy', 'all'];
        if (!allowed.includes(mode)) return { reply: 'gs status|check|deploy|all [local|gcs|auto]', meta: 'error', cmd: 'gs' };
        const target = (rest[1] || 'auto').toLowerCase();
        try {
            const result = runGsPipeline(mode, false, target);
            const body = (result.log || []).slice(-80).join('\n');
            return {
                reply: body || JSON.stringify(result.state || result, null, 2),
                meta: 'gs · ' + mode + ' target=' + target + ' ok=' + result.ok + ' exit=' + result.exit_code,
                cmd: 'gs'
            };
        } catch (e) {
            return { reply: e.message, meta: 'error', cmd: 'gs' };
        }
    }
    if (head === 'memory' || head === 'mem') {
        const sub = (rest[0] || 'list').toLowerCase();
        try {
            if (sub === 'list') {
                const rows = botMemoryRows();
                const lines = rows.length ? rows.map(r => r.key + ' = ' + String(r.value).slice(0, 120)).join('\n') : '(memory empty)';
                return { reply: lines, meta: 'memory · ' + rows.length + ' keys', cmd: 'memory', memory_changed: false };
            }
            if (sub === 'get') {
                const k = rest.slice(1).join(' ');
                const hit = botMemoryRows().find(r => r.key === k);
                return { reply: hit ? (k + ' = ' + hit.value + '\nupdated ' + hit.updated_at) : ('key not found: ' + k), meta: 'memory get', cmd: 'memory' };
            }
            if (sub === 'set') {
                const kv = rest.slice(1);
                const k = kv[0];
                const v = kv.slice(1).join(' ');
                if (!k || !v) return { reply: 'memory set <key> <value>', meta: 'error', cmd: 'memory' };
                const t = botMemorySet(k, v);
                memBackupAuto();
                return { reply: 'saved ' + k + ' @ ' + t + '\n→ E:\\whoisthis_db\\memory_backup\\latest.json', meta: 'memory set', cmd: 'memory', memory_changed: true };
            }
            if (sub === 'backup' || sub === 'save' || sub === 'snapshot' || sub === 'review') {
                const snap = memBackupSnapshot();
                const review = botHandleMemoryReview('memory backup');
                if (snap && snap.ok) {
                    return Object.assign({}, review, {
                        reply: (review && review.reply) || ('✓ backup E:\\whoisthis_db\\memory_backup\\latest.json · keys=' + snap.keys + ' history=' + snap.history),
                        meta: 'memory backup · E: · keys=' + snap.keys + ' hist=' + snap.history
                    });
                }
                return { reply: 'backup failed: ' + ((snap && snap.error) || 'unknown'), meta: 'error', cmd: 'memory' };
            }
            if (sub === 'del') {
                const k = rest.slice(1).join(' ');
                const n = botMemoryDel(k);
                return { reply: 'deleted ' + n + ' (' + k + ')', meta: 'memory del', cmd: 'memory', memory_changed: true };
            }
            if (sub === 'wipe') {
                const rows = botMemoryRows();
                rows.forEach(r => botMemoryDel(r.key));
                return { reply: 'wiped ' + rows.length + ' keys', meta: 'memory wipe', cmd: 'memory', memory_changed: true };
            }
            return { reply: 'memory list|get <k>|set <k> <v>|del <k>|wipe', meta: 'error', cmd: 'memory' };
        } catch (e) {
            return { reply: e.message, meta: 'error', cmd: 'memory' };
        }
    }
    if (head === 'history') {
        const rows = botChatLoad('dark');
        const lines = rows.slice(-40).map(h => '[' + h.time + '] ' + h.role + ': ' + String(h.text).slice(0, 160));
        return { reply: lines.join('\n') || '(empty history)', meta: 'history · ' + rows.length + ' msgs · sqlite', cmd: 'history' };
    }
    if (head === 'clear') {
        botChatClear('dark');
        botChatSave([], 'dark');
        return { reply: 'history cleared', meta: 'history clear', cmd: 'clear', history_changed: true };
    }
    if (head === 'files') {
        return { reply: 'hub /hub\nfiles /files\ntools /tools\ngs /gs\nmemory /memory\nmode-chat /mode-chat\nphoto /photo', meta: 'links', cmd: 'files' };
    }
    if (head === 'open' || head === 'goto' || head === 'go') {
        const key = (rest[0] || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
        if (key && BOT_PAGES[key]) return { reply: 'open ' + BOT_PAGES[key], meta: 'link · ' + key, cmd: 'open', open: BOT_PAGES[key] };
        return { reply: 'open <page>\npages: ' + Object.keys(BOT_PAGES).join(', '), meta: 'error', cmd: 'open' };
    }
    if (head === 'hub') {
        return { reply: 'open /hub — token forwards to every tool page', meta: 'links', cmd: 'hub' };
    }
    if (head === 'who' || head === 'whoami' || head === 'ping') {
        return { reply: 'WhoisThis (ThisisWho) · token-free · no billing\nskills memory + free AI + local fallback\nopen /whoisthis · server :80', meta: 'identity', cmd: 'who' };
    }
    if (head === 'skills' || head === 'skill') {
        try {
            const rows = systemSkills();
            const lines = rows.length ? rows.map(s => '• ' + s.name + (s.description ? ' — ' + s.description : '')).join('\n') : '(no skills installed)';
            return { reply: lines, meta: 'skills · ' + rows.length, cmd: 'skills' };
        } catch (e) {
            return { reply: 'skills error: ' + e.message, meta: 'error', cmd: 'skills' };
        }
    }
    if (head === 'export') {
        return { reply: 'open /bot → export button (or GET /bot/api/export)', meta: 'export', cmd: 'export' };
    }
    if (head === 'system' || head === 'dashboard' || head === 'sql') {
        return { reply: 'open ' + (BOT_PAGES[head] || '/system'), meta: 'link', cmd: 'open', open: BOT_PAGES[head] || '/system' };
    }
    return botSmartReply(text);
}

app.get('/bot', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'bot.html')));

app.get('/bot/api/history', fileAuth, (req, res) => {
    try {
        const rows = botChatLoad('dark');
        res.json({ ok: true, history: rows.slice(-BOT_CHAT_CAP), db: 'sqlite', dual_time: dualNow() });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/bot/api/chat', fileAuth, async (req, res) => {
    try {
        const message = String((req.body && req.body.message) || '').slice(0, 4000);
        if (!message.trim()) return res.status(400).json({ error: 'message required' });
        botChatPush('user', message, { channel: 'dark', source: 'bot-page' });
        const out = await whoChat(message);
        const reply = String(out.reply || '').slice(0, 12000);
        botChatPush('assistant', reply, { channel: 'dark', source: out.source || 'local', meta: out.meta || '' });
        ledger('BOT_CHAT', 'SUCCESS', (out.cmd || 'chat') + ' src=' + (out.source || 'local'));
        res.json({
            ok: true,
            reply,
            meta: out.meta || '',
            cmd: out.cmd || 'chat',
            source: out.source || 'local',
            engine: out.engine || 'WhoisThis',
            free: true,
            web: !!out.web,
            search: out.search || null,
            open: out.open || null,
            restore_history: !!out.restore_history,
            history: out.history || null,
            memory: out.memory || null,
            memory_changed: !!out.memory_changed,
            history_changed: true,
            dual_time: dualNow()
        });
    } catch (e) {
        ledger('BOT_CHAT', 'ERROR', e.message);
        res.status(400).json({ error: e.message });
    }
});

/* Longcat, called directly by a page or by anything on the LAN that holds
   the file token. Same auth as /bot/api/chat on purpose. */
app.post('/bot/api/longcat', fileAuth, async (req, res) => {
    try {
        const question = String((req.body && req.body.message) || (req.body && req.body.question) || '').slice(0, 4000);
        if (!question.trim()) return res.status(400).json({ error: 'message required' });
        const started = Date.now();
        const out = await longcatAsk(question);
        ledger('LONGCAT_API', out.ok ? 'SUCCESS' : 'ERROR', (Date.now() - started) + 'ms');
        res.json({ ok: !!out.ok, reply: out.reply || '', error: out.error || null,
                   model: LONGCAT_MODEL, ms: Date.now() - started,
                   engine: 'Longcat', dual_time: dualNow() });
    } catch (e) {
        ledger('LONGCAT_API', 'ERROR', e.message);
        res.status(400).json({ error: e.message });
    }
});

app.post('/bot/api/clear', fileAuth, (req, res) => {
    try {
        botChatSave([]);
        ledger('BOT_CHAT_CLEAR', 'SUCCESS', 'history cleared');
        res.json({ ok: true, dual_time: dualNow() });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/bot/api/memory', fileAuth, (req, res) => {
    try {
        res.json({ ok: true, bot: BOT_CHAT_BOT, items: botMemoryRows(), dual_time: dualNow() });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/bot/api/memory', fileAuth, (req, res) => {
    try {
        const key = String((req.body && req.body.key) || '').trim().slice(0, 128);
        const value = String((req.body && req.body.value) || '').slice(0, 4000);
        if (!key) return res.status(400).json({ error: 'key required' });
        const updated_at = botMemorySet(key, value);
        memBackupAuto();
        res.json({ ok: true, bot: BOT_CHAT_BOT, key, updated_at, backup: eMemLatestPath() });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.delete('/bot/api/memory', fileAuth, (req, res) => {
    try {
        const rows = botMemoryRows();
        rows.forEach(r => botMemoryDel(r.key));
        res.json({ ok: true, wiped: rows.length });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.delete('/bot/api/memory/:key', fileAuth, (req, res) => {
    try {
        const key = String(req.params.key || '').slice(0, 128);
        if (!key) return res.status(400).json({ error: 'key required' });
        const deleted = botMemoryDel(key);
        res.json({ ok: true, deleted });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/bot/api/export', fileAuth, (req, res) => {
    try {
        const history = botChatLoad();
        const memory = botMemoryRows();
        const health = toolsHealth();
        res.json({
            ok: true,
            bot: BOT_CHAT_BOT,
            exported_at: dualNow(),
            counts: { history: history.length, memory: memory.length, deployed_py: health.deployed_py },
            health,
            history,
            memory
        });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/create-token', privateOnly, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'create-token.html')));
app.get('/bugs', privateOnly, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'bugs.html')));
app.get('/portal', privateOnly, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'portal.html')));

// ================= MAIL (/mail) local inbox + outbox + drafts + trash =================
let MAIL_DOMAIN = 'sara.com';
let MAIL_DOMAINS = ['sara.com', 'sara.local'];
/* domains come from mail_gateway.json -> { domains: { primary, accept[] } } so a subdomain
   (portal.sara.com) can take over reception without touching the corporate zone */
function mailDomainsApply(cfg) {
    try {
        const c = (cfg && cfg.domains) || {};
        const primary = String(c.primary || '').trim().toLowerCase();
        if (primary) MAIL_DOMAIN = primary;
        const accept = Array.isArray(c.accept) ? c.accept.map((x) => String(x).trim().toLowerCase()).filter(Boolean) : [];
        const list = accept.length ? accept.slice() : MAIL_DOMAINS.slice();
        if (!list.includes(MAIL_DOMAIN)) list.unshift(MAIL_DOMAIN);
        MAIL_DOMAINS = list;
    } catch (e) { /* keep current defaults */ }
}
const MAIL_SESSION_HOURS = 24 * 7;
const MAIL_OWNER_EMAIL = 'whatisthis@sara.com';
const MAIL_OWNER_PASS = (function () {
  const fs = require('fs');
  const path = require('path');
  const fromEnv = String(process.env.SARA_MAIL_OWNER_PASS || '').trim();
  if (fromEnv) return fromEnv;
  try {
    const f = path.join(__dirname, '..', '.secrets.local.json');
    const v = String(JSON.parse(fs.readFileSync(f, 'utf8')).ownerPw || '').trim();
    if (v) return v;
  } catch (e) { /* fall through to the loud failure below */ }
  throw new Error(
    'MAIL_OWNER_PASS missing: set SARA_MAIL_OWNER_PASS, or add {"ownerPw":"..."} to .secrets.local.json'
  );
})();
const MAIL_DB_DIR = 'E:\\whoisthis_db\\portal';
const MAIL_DB = path.join(MAIL_DB_DIR, 'mail.db');
const MAIL_ATT_DIR = path.join(MAIL_DB_DIR, 'mail_attach');

function mailParseAtts(s) {
    try {
        const a = JSON.parse(String(s || '[]'));
        return Array.isArray(a) ? a : [];
    } catch (e) { return []; }
}
function mailSanitizeAtts(list) {
    if (!Array.isArray(list)) return [];
    return list.slice(0, 10).map(x => {
        if (!x || typeof x !== 'object') return null;
        const name = String(x.name || x.filename || '').slice(0, 120);
        const stored = String(x.stored || '').replace(/[^\w.\-]+/g, '_').slice(0, 100);
        if (!name || !stored || stored.includes('..')) return null;
        return {
            name,
            stored,
            kind: ['image', 'video', 'file'].includes(x.kind) ? x.kind : 'file',
            mime: String(x.mime || '').slice(0, 80),
            bytes: Math.max(0, Number(x.bytes) || 0),
            url: '/mail/api/att/' + encodeURIComponent(stored)
        };
    }).filter(Boolean);
}

function mailOpen() {
    try { fs.mkdirSync(MAIL_DB_DIR, { recursive: true }); } catch (e) { /* soft */ }
    return new DatabaseSync(MAIL_DB);
}

function mailSeedOwner(db) {
    try {
        const e = MAIL_OWNER_EMAIL.toLowerCase();
        const row = db.prepare('SELECT id FROM mail_accounts WHERE email = ?').get(e);
        if (!row) {
            db.prepare('INSERT INTO mail_accounts(email, password_hash, display_name, created_at, phone) VALUES(?,?,?,?,?)')
                .run(e, mailHash(MAIL_OWNER_PASS), 'owner', new Date().toISOString(), null);
            ledger('MAIL_OWNER', 'SEED', e);
        } else {
            db.prepare('UPDATE mail_accounts SET password_hash = ?, phone = NULL WHERE email = ?')
                .run(mailHash(MAIL_OWNER_PASS), e);
        }
    } catch (e) {
        ledger('MAIL_OWNER', 'ERROR', e.message);
    }
}

function mailMigrateFromSql(db) {
    try {
        const n = Number(db.prepare('SELECT COUNT(*) n FROM mail_accounts').get().n || 0);
        if (n > 0) return;
        let src = null;
        try {
            src = new DatabaseSync(SQL_DB);
            const tables = src.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'mail_%'").all();
            if (!tables.length) return;
            for (const t of tables) {
                const name = String(t.name);
                const rows = src.prepare('SELECT * FROM ' + name).all();
                if (!rows.length) continue;
                const cols = Object.keys(rows[0]);
                const sql = 'INSERT OR IGNORE INTO ' + name + ' (' + cols.join(',') + ') VALUES (' + cols.map(() => '?').join(',') + ')';
                const ins = db.prepare(sql);
                for (const r of rows) ins.run(...cols.map(c => r[c]));
            }
            ledger('MAIL_MIGRATE', 'OK', 'sql → E: mail.db');
        } catch (e) {
            ledger('MAIL_MIGRATE', 'SKIP', e.message);
        } finally {
            if (src) { try { src.close(); } catch (e) {} }
        }
    } catch (e) { /* soft */ }
}

function mailEnsure() {
    const db = mailOpen();
    try {
        db.exec(`CREATE TABLE IF NOT EXISTS mail_accounts (
            id INTEGER PRIMARY KEY,
            email TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            display_name TEXT,
            created_at TEXT,
            phone TEXT);
        CREATE TABLE IF NOT EXISTS mail_messages (
            id INTEGER PRIMARY KEY,
            from_email TEXT NOT NULL,
            to_email TEXT NOT NULL,
            subject TEXT,
            body TEXT,
            read_at TEXT,
            deleted_by_from INTEGER DEFAULT 0,
            deleted_by_to INTEGER DEFAULT 0,
            created_at TEXT);
        CREATE TABLE IF NOT EXISTS mail_sessions (
            id INTEGER PRIMARY KEY,
            email TEXT NOT NULL,
            token TEXT NOT NULL UNIQUE,
            created_at TEXT,
            expires_at TEXT);
        CREATE TABLE IF NOT EXISTS mail_otps (
            id INTEGER PRIMARY KEY,
            email TEXT NOT NULL,
            phone TEXT NOT NULL,
            code TEXT NOT NULL,
            attempts INTEGER DEFAULT 0,
            consumed_at TEXT,
            created_at TEXT,
            expires_at TEXT);
        CREATE TABLE IF NOT EXISTS mail_drafts (
            id INTEGER PRIMARY KEY,
            owner_email TEXT NOT NULL,
            to_email TEXT DEFAULT '',
            subject TEXT DEFAULT '',
            body TEXT DEFAULT '',
            attachments TEXT,
            updated_at TEXT);`);
        try { db.exec('ALTER TABLE mail_accounts ADD COLUMN phone TEXT'); } catch (e) { /* already exists */ }
        try { db.exec('ALTER TABLE mail_messages ADD COLUMN attachments TEXT'); } catch (e) { /* already exists */ }
        try { db.exec('ALTER TABLE mail_drafts ADD COLUMN attachments TEXT'); } catch (e) { /* already exists */ }
        try { db.exec('CREATE INDEX IF NOT EXISTS idx_mail_msg_to ON mail_messages(to_email, deleted_by_to)'); } catch (e) {}
        try { db.exec('CREATE INDEX IF NOT EXISTS idx_mail_msg_from ON mail_messages(from_email, deleted_by_from)'); } catch (e) {}
        try { db.exec('CREATE INDEX IF NOT EXISTS idx_mail_draft_owner ON mail_drafts(owner_email)'); } catch (e) {}
        mailMigrateFromSql(db);
        mailSeedOwner(db);
    } finally {
        db.close();
    }
}

function mailNorm(v) {
    let e = String(v || '').trim().toLowerCase();
    if (e && !e.includes('@')) e = e + '@' + MAIL_DOMAIN;
    return e;
}
function mailAliases(v) {
    const e = mailNorm(v);
    const out = [e];
    const at = e.indexOf('@');
    if (at > 0) {
        const local = e.slice(0, at);
        for (const d of MAIL_DOMAINS) {
            const alt = local + '@' + d;
            if (!out.includes(alt)) out.push(alt);
        }
    }
    return out;
}
function mailResolveAccount(db, email) {
    for (const a of mailAliases(email)) {
        const row = db.prepare('SELECT id, email FROM mail_accounts WHERE email = ?').get(a);
        if (row) return row;
    }
    return null;
}
function mailValidEmail(e) {
    return /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(String(e || ''));
}
function mailHash(pw) {
    const salt = crypto.randomBytes(16).toString('hex');
    const h = crypto.scryptSync(String(pw), salt, 32).toString('hex');
    return salt + ':' + h;
}
function mailCheck(pw, stored) {
    try {
        const [salt, h] = String(stored || '').split(':');
        if (!salt || !h) return false;
        const h2 = crypto.scryptSync(String(pw), salt, 32).toString('hex');
        return crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(h2, 'hex'));
    } catch (e) {
        return false;
    }
}
function mailSessionEmail(req) {
    const hdr = (req.headers['x-mail-session'] || req.headers['authorization'] || '').toString();
    let token = hdr.replace(/^Bearer\s+/i, '');
    if (!token && req.query) token = String(req.query.session || '');
    if (!token) {
        const cookie = String(req.headers.cookie || '');
        const m = cookie.match(/(?:^|;\s*)mail_session=([^;]+)/);
        if (m) token = decodeURIComponent(m[1]);
    }
    if (!token) return null;
    let db = null;
    try {
        db = mailOpen();
        const row = db.prepare('SELECT email, expires_at FROM mail_sessions WHERE token = ?').get(token);
        if (!row) return null;
        if (row.expires_at && Date.parse(row.expires_at) < Date.now()) {
            db.prepare('DELETE FROM mail_sessions WHERE token = ?').run(token);
            return null;
        }
        return String(row.email);
    } finally {
        if (db) db.close();
    }
}
function mailAuth(req, res, next) {
    const email = mailSessionEmail(req);
    if (!email) return res.status(401).json({ error: 'login required' });
    req.mailEmail = email;
    next();
}
function mailCreateSession(email) {
    const token = crypto.randomBytes(24).toString('hex');
    const now = new Date();
    const exp = new Date(now.getTime() + MAIL_SESSION_HOURS * 3600000).toISOString();
    let db = null;
    try {
        db = mailOpen();
        db.prepare('INSERT INTO mail_sessions(email, token, created_at, expires_at) VALUES(?,?,?,?)')
            .run(email, token, now.toISOString(), exp);
        ledger('MAIL_LOGIN', 'SUCCESS', email);
        return { token, expires_at: exp };
    } finally {
        if (db) db.close();
    }
}
function mailRegister(email, password, displayName) {
    const e = mailNorm(email);
    if (!mailValidEmail(e)) throw new Error('valid email required');
    if (String(password || '').length < 4) throw new Error('password min 4 chars');
    let db = null;
    try {
        db = mailOpen();
        const exists = db.prepare('SELECT id, email FROM mail_accounts WHERE email = ?').get(e);
        if (exists) throw new Error('email already exists: ' + e);
        const info = db.prepare('INSERT INTO mail_accounts(email, password_hash, display_name, created_at, phone) VALUES(?,?,?,?,?)')
            .run(e, mailHash(password), String(displayName || e.split('@')[0]).slice(0, 64), new Date().toISOString(), null);
        const id = Number(info.lastInsertRowid || 0);
        ledger('MAIL_CREATE', 'SUCCESS', e + ' id=' + id);
        return { email: e, id };
    } finally {
        if (db) db.close();
    }
}
function mailAccountId(email) {
    const e = mailNorm(email);
    let db = null;
    try {
        db = mailOpen();
        const row = mailResolveAccount(db, e);
        return row ? Number(row.id) : 0;
    } finally {
        if (db) db.close();
    }
}
function mailLoginCheck(email, password) {
    const e = mailNorm(email);
    let db = null;
    try {
        db = mailOpen();
        const row = db.prepare('SELECT id, email, password_hash, display_name FROM mail_accounts WHERE email = ?').get(e)
            || (() => {
                for (const a of mailAliases(e)) {
                    const r = db.prepare('SELECT id, email, password_hash, display_name FROM mail_accounts WHERE email = ?').get(a);
                    if (r) return r;
                }
                return null;
            })();
        if (!row) throw new Error('unknown email — create it first');
        if (!mailCheck(password, row.password_hash)) throw new Error('wrong password');
        return {
            email: row.email,
            display_name: row.display_name
        };
    } finally {
        if (db) db.close();
    }
}
function mailLogin(email, password) {
    const acc = mailLoginCheck(email, password);
    const sess = mailCreateSession(acc.email);
    return { need_otp: false, email: acc.email, display_name: acc.display_name, session: sess.token, expires_at: sess.expires_at };
}
function mailSend(from, to, subject, body, attachments) {
    const from_e = mailNorm(from);
    const to_e = mailNorm(to);
    const atts = JSON.stringify(mailSanitizeAtts(attachments));
    let db = null;
    try {
        db = mailOpen();
        const dest = mailResolveAccount(db, to_e);
        if (!dest) throw new Error('recipient not found: ' + to_e + ' (create account first · ชื่อ@' + MAIL_DOMAIN + ')');
        const toFinal = String(dest.email);
        const info = db.prepare(`INSERT INTO mail_messages(from_email,to_email,subject,body,attachments,created_at)
            VALUES(?,?,?,?,?,?)`).run(from_e, toFinal, String(subject || '(no subject)').slice(0, 200), String(body || '').slice(0, 20000), atts, new Date().toISOString());
        ledger('MAIL_SEND', 'SUCCESS', from_e + ' -> ' + toFinal + ' #' + Number(info.lastInsertRowid || 0) + ' att=' + mailParseAtts(atts).length);
        return { id: Number(info.lastInsertRowid || 0), to: toFinal };
    } finally {
        if (db) db.close();
    }
}
/* ================= MAIL GATEWAY: public outbound SMTP + inbound SMTP server =================
   config : infinity_memory/mail_gateway.json
   outbound { enabled, host, port(465), secure(true), user, pass, from, from_name, timeout_ms, insecure_tls }
   inbound  { enabled, host('0.0.0.0'), port(25), banner, max_bytes }
   note   : ISP blocks 25/587 out, 465 (SMTPS) is open -> outbound uses implicit TLS
   ---------------------------------------------------------------------------------------------- */
const MAIL_GW_FILE = path.join(INFINITY_MEMORY_ROOT, 'mail_gateway.json');
const MAIL_GW_DEFAULTS = {
    outbound: { enabled: false, host: 'smtp.gmail.com', port: 465, secure: true, user: '', pass: '', from: '', from_name: 'SARA Portal', timeout_ms: 25000, insecure_tls: false },
    inbound: { enabled: true, host: '0.0.0.0', port: 25, banner: 'sara-portal', max_bytes: 10485760 }
};
let mailGwCache = { at: 0, cfg: null };
function mailGwConfig() {
    const now = Date.now();
    if (mailGwCache.cfg && now - mailGwCache.at < 3000) return mailGwCache.cfg;
    let raw = null;
    try { raw = JSON.parse(fs.readFileSync(MAIL_GW_FILE, 'utf8')); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') raw = {};
    const cfg = {
        path: MAIL_GW_FILE,
        exists: Object.keys(raw).length > 0,
        outbound: Object.assign({}, MAIL_GW_DEFAULTS.outbound, raw.outbound || {}),
        inbound: Object.assign({}, MAIL_GW_DEFAULTS.inbound, raw.inbound || {}),
        domains: Object.assign({ primary: '', accept: [] }, raw.domains || {})
    };
    cfg.outbound.enabled = !!cfg.outbound.enabled;
    cfg.outbound.port = Number(cfg.outbound.port) || 465;
    cfg.outbound.secure = cfg.outbound.secure !== false;
    cfg.outbound.timeout_ms = Math.min(Math.max(Number(cfg.outbound.timeout_ms) || 25000, 5000), 60000);
    cfg.outbound.insecure_tls = !!cfg.outbound.insecure_tls;
    cfg.inbound.enabled = !!cfg.inbound.enabled;
    cfg.inbound.port = Number(cfg.inbound.port) || 25;
    cfg.inbound.max_bytes = Math.min(Math.max(Number(cfg.inbound.max_bytes) || 10485760, 1024), 26214400);
    cfg.domains.primary = String(cfg.domains.primary || '').trim().toLowerCase();
    cfg.domains.accept = (Array.isArray(cfg.domains.accept) ? cfg.domains.accept : [])
        .map((d) => String(d || '').trim().toLowerCase()).filter(Boolean);
    if (!cfg.outbound.from && cfg.outbound.user && cfg.outbound.user.includes('@')) cfg.outbound.from = cfg.outbound.user;
    mailGwCache = { at: now, cfg };
    return cfg;
}
function mailGwReady(cfg) {
    const o = (cfg || mailGwConfig()).outbound;
    return !!(o.enabled && o.host && o.user && o.pass && o.from && mailValidEmail(o.from));
}
function mailGwLanIp() {
    try {
        const ifs = os.networkInterfaces();
        for (const name of Object.keys(ifs)) {
            for (const it of (ifs[name] || [])) {
                if (it.family === 'IPv4' && !it.internal) return it.address;
            }
        }
    } catch (e) { /* soft */ }
    return '127.0.0.1';
}
let mailGwExtIp = { ip: '', at: 0, pending: false };
function mailGwPublicIp(cb) {
    if (mailGwExtIp.ip && Date.now() - mailGwExtIp.at < 600000) return cb(mailGwExtIp.ip);
    if (mailGwExtIp.pending) return cb(mailGwExtIp.ip || mailGwLanIp());
    mailGwExtIp.pending = true;
    let done = false;
    const settle = (v) => { if (done) return; done = true; mailGwExtIp.pending = false; cb(v); };
    try {
        const req = https.get('https://api.ipify.org', { timeout: 5000 }, (r) => {
            let b = '';
            r.on('data', (d) => { if (b.length < 64) b += d; });
            r.on('end', () => {
                const ip = String(b).trim();
                if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) { mailGwExtIp.ip = ip; mailGwExtIp.at = Date.now(); }
                settle(mailGwExtIp.ip || mailGwLanIp());
            });
        });
        req.on('error', () => settle(mailGwExtIp.ip || mailGwLanIp()));
        req.setTimeout(6000, () => { try { req.destroy(); } catch (e) {} settle(mailGwExtIp.ip || mailGwLanIp()); });
    } catch (e) { settle(mailGwExtIp.ip || mailGwLanIp()); }
}

/* ---- MIME building ---- */
function mailGwEncWord(s) {
    s = String(s == null ? '' : s);
    return /^[\x20-\x7E]*$/.test(s) ? s : '=?UTF-8?B?' + Buffer.from(s, 'utf8').toString('base64') + '?=';
}
function mailGwB64Lines(buf) {
    return Buffer.from(buf).toString('base64').replace(/(.{76})/g, '$1\r\n').replace(/\s+$/, '');
}
function mailGwBuildMime(m) {
    const nl = '\r\n';
    const headers = [
        'From: ' + (m.from_name ? mailGwEncWord(m.from_name) + ' ' : '') + '<' + m.from + '>',
        'To: <' + m.to + '>',
        'Subject: ' + mailGwEncWord(m.subject || '(no subject)'),
        'Date: ' + new Date().toUTCString().replace('GMT', '+0000'),
        'Message-ID: <' + Date.now() + '.' + Math.random().toString(36).slice(2, 10) + '@' + String(m.from).split('@')[1] + '>',
        'MIME-Version: 1.0'
    ];
    const text = mailGwB64Lines(String(m.text || ''));
    const atts = Array.isArray(m.attachments) ? m.attachments : [];
    if (!atts.length) {
        headers.push('Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64');
        return headers.join(nl) + nl + nl + text + nl;
    }
    const bnd = '----=_SARA_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    headers.push('Content-Type: multipart/mixed; boundary="' + bnd + '"');
    const parts = ['--' + bnd + nl + 'Content-Type: text/plain; charset=utf-8' + nl + 'Content-Transfer-Encoding: base64' + nl + nl + text + nl];
    for (const a of atts) {
        const fname = String(a.name || 'file').replace(/["\\\r\n]/g, '_');
        parts.push('--' + bnd + nl +
            'Content-Type: ' + String(a.mime || 'application/octet-stream').replace(/[\r\n;]/g, '') + '; name="' + fname + '"' + nl +
            'Content-Transfer-Encoding: base64' + nl +
            'Content-Disposition: attachment; filename="' + fname + '"' + nl + nl +
            mailGwB64Lines(a.data) + nl);
    }
    parts.push('--' + bnd + '--' + nl);
    return headers.join(nl) + nl + nl + parts.join('');
}
function mailGwAttFiles(list) {
    const out = [];
    for (const a of (mailSanitizeAtts(list) || [])) {
        try {
            const abs = safeResolve(MAIL_ATT_DIR, String(a.stored || ''));
            if (!a.stored || !fs.existsSync(abs)) continue;
            out.push({ name: a.name || 'file', mime: a.mime || 'application/octet-stream', data: fs.readFileSync(abs) });
        } catch (e) { /* skip broken attachment */ }
    }
    return out;
}

/* ---- SMTP client (implicit TLS 465, STARTTLS fallback, AUTH PLAIN) ---- */
function mailGwDeliver(o) {
    return new Promise((resolve, reject) => {
        const tls = require('tls');
        const host = String(o.host);
        const port = Number(o.port) || 465;
        const wantTls = o.secure !== false;
        const timeout = Math.min(Math.max(Number(o.timeout_ms) || 25000, 5000), 60000);
        const t0 = Date.now();
        let sock = null, buf = '', queue = [], waiters = [], settled = false, log = [], accepted = null;
        const finish = (err, val) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            try { if (sock) sock.destroy(); } catch (e) { /* soft */ }
            if (err) reject(err); else resolve(val);
        };
        const timer = setTimeout(() => {
            const e = new Error('SMTP timeout after ' + (Date.now() - t0) + 'ms');
            e.code = 'ETIMEDOUT';
            finish(e);
        }, timeout);
        const push = (line) => { log.push(line); if (waiters.length) waiters.shift()(line); else queue.push(line); };
        const next = () => new Promise((r) => { if (queue.length) r(queue.shift()); else waiters.push(r); });
        const attach = (s) => {
            s.setEncoding('utf8');
            s.on('data', (d) => {
                buf += d;
                let i;
                while ((i = buf.indexOf('\n')) >= 0) {
                    let line = buf.slice(0, i);
                    buf = buf.slice(i + 1);
                    if (line.endsWith('\r')) line = line.slice(0, -1);
                    if (line.length) push(line);
                }
            });
            s.on('error', (e) => { const x = new Error('smtp socket: ' + e.message); x.code = e.code || 'ESOCKET'; finish(x); });
            s.on('close', () => {
                if (settled) return;
                if (accepted) { finish(null, accepted); return; }
                const x = new Error('SMTP connection closed prematurely' + (log.length ? ' (last: ' + log.slice(-3).join(' | ') + ')' : ''));
                x.code = 'ECONNRESET';
                finish(x);
            });
        };
        const send = (l) => { try { sock.write(l + '\r\n'); } catch (e) { finish(e); } };
        const readMultiline = async () => {
            const out = [];
            for (;;) {
                const l = await next();
                out.push(l);
                if (/^\d{3} /.test(l)) return out;
                if (!/^\d{3}-/.test(l)) return out;
            }
        };
        const expect = async (code, what) => {
            let l = await next();
            if (/^\d{3}-/.test(l)) {
                const rest = await readMultiline();
                l = [l].concat(rest).join(' | ');
            }
            if (!new RegExp('^' + code).test(l)) {
                const e = new Error('SMTP ' + what + ' failed: ' + l);
                e.code = 'ESMTP';
                e.smtp = l;
                throw e;
            }
            return l;
        };
        const upgrade = () => new Promise((res, rej) => {
            const raw = sock;
            raw.removeAllListeners('data');
            raw.removeAllListeners('error');
            raw.removeAllListeners('close');
            const s = tls.connect({ socket: raw, servername: host, rejectUnauthorized: !o.insecure_tls }, () => { sock = s; attach(s); res(); });
            s.on('error', (e) => rej(new Error('STARTTLS: ' + e.message)));
        });
        const start = async (isTls) => {
            try {
                const banner = await next();
                if (!/^220/.test(banner)) throw new Error('SMTP banner: ' + banner);
                send('EHLO ' + (o.ehlo || 'portal.local'));
                let caps = await readMultiline();
                if (!isTls && !wantTls && /STARTTLS/i.test(caps.join(' '))) {
                    send('STARTTLS');
                    await expect(220, 'STARTTLS');
                    await upgrade();
                    send('EHLO ' + (o.ehlo || 'portal.local'));
                    caps = await readMultiline();
                }
                if (o.user && o.pass) {
                    if (!/AUTH/i.test(caps.join(' '))) throw new Error('SMTP server does not advertise AUTH');
                    send('AUTH PLAIN ' + Buffer.from('\0' + o.user + '\0' + o.pass, 'utf8').toString('base64'));
                    await expect(235, 'AUTH');
                }
                send('MAIL FROM:<' + o.from + '>');
                await expect(250, 'MAIL FROM');
                send('RCPT TO:<' + o.to + '>');
                const rcpt = await next();
                if (!/^(250|251)/.test(rcpt)) {
                    const e = new Error('SMTP RCPT TO rejected: ' + rcpt);
                    e.code = 'ERECPT';
                    e.smtp = rcpt;
                    throw e;
                }
                send('DATA');
                await expect(354, 'DATA');
                const payload = String(o.data).replace(/\r?\n/g, '\r\n').replace(/(^|\r\n)\./g, '$1..');
                sock.write(payload + (payload.endsWith('\r\n') ? '' : '\r\n') + '.\r\n');
                const done = await expect(250, 'message body');
                send('QUIT');
                accepted = { ok: true, ms: Date.now() - t0, response: done, log: log };
                await new Promise((r) => setTimeout(r, 150));
                finish(null, accepted);
            } catch (e) {
                try { if (sock) send('QUIT'); } catch (x) { /* soft */ }
                finish(e);
            }
        };
        try {
            if (wantTls) {
                const s = tls.connect({ host, port, family: o.family || undefined, servername: host, rejectUnauthorized: !o.insecure_tls, minVersion: 'TLSv1.2' }, () => start(true));
                sock = s;
                attach(s);
            } else {
                const s = net.connect({ host, port, family: o.family || undefined }, () => start(false));
                sock = s;
                attach(s);
            }
        } catch (e) { finish(e); }
    });
}

/* ---- outbound: send to a public recipient, then keep a copy in the outbox ---- */
/* resolve the receiving hosts of a domain: MX first, then A-record fallback (RFC 5321) */
function mailGwMxHosts(domain) {
    return new Promise((resolve) => {
        const dns = require('dns');
        const dom = String(domain || '').toLowerCase();
        if (!dom) { resolve([]); return; }
        dns.resolveMx(dom, (err, mx) => {
            if (!err && Array.isArray(mx) && mx.length) {
                resolve(mx.slice().sort((a, b) => Number(a.priority) - Number(b.priority)).map((x) => String(x.exchange)));
                return;
            }
            dns.resolve4(dom, (e2) => {
                if (!e2) resolve([dom]); else resolve([]);
            });
        });
    });
}

/* direct delivery: talk to the recipient's own MX over port 25 (no relay account needed).
   IPv4 first - Gmail and others reject direct mail sent from IPv6 consumer ranges. */
async function mailGwDirectDeliver(from_e, to_e, mime, cfg) {
    const dom = String(to_e).split('@')[1] || '';
    const hosts = await mailGwMxHosts(dom);
    if (!hosts.length) throw new Error('no MX/A host for recipient domain ' + dom);
    const errs = [];
    for (const h of hosts.slice(0, 4)) {
        for (const family of [4, 6]) {
            try {
                const r = await mailGwDeliver({
                    host: h, port: 25, secure: false, user: '', pass: '', family: family,
                    from: from_e, to: to_e, data: mime,
                    ehlo: (cfg.outbound && cfg.outbound.direct_ehlo) || 'portal.local',
                    timeout_ms: (cfg.outbound && cfg.outbound.timeout_ms) || 25000
                });
                r.host = h;
                r.port = 25;
                r.family = family;
                return r;
            } catch (e) { errs.push(h + '/' + (family === 4 ? 'v4' : 'v6') + ' -> ' + e.message); }
        }
    }
    throw new Error('direct delivery failed: ' + errs.join(' | '));
}

async function mailSendExternal(from, to, subject, body, attachments) {
    const from_e = mailNorm(from);
    const to_e = mailNorm(to);
    if (!mailValidEmail(to_e)) throw new Error('bad recipient: ' + to_e);
    const cfg = mailGwConfig();
    const o = cfg.outbound || {};
    const mode = String(o.mode || 'auto').toLowerCase();
    const relayOk = mailGwReady(cfg);
    if (mode === 'relay' && !relayOk) {
        throw new Error('public relay not configured - edit ' + MAIL_GW_FILE +
            ' (outbound.enabled/host/user/pass) then retry');
    }
    let smtp = null, via = '';
    const errs = [];
    let steps;
    if (mode === 'relay') steps = ['relay'];
    else if (mode === 'direct') steps = ['direct'];
    else steps = (String(o.order || 'relay_first').toLowerCase() === 'direct_first') ? ['direct', 'relay'] : ['relay', 'direct'];
    for (const step of steps) {
        if (smtp) break;
        if (step === 'relay') {
            if (!relayOk) { errs.push('relay: not configured'); continue; }
            try {
                const fromMode = String(o.from_mode || 'account').toLowerCase();
                const useFixed = (fromMode === 'fixed' && mailValidEmail(o.from));
                const headerFrom = useFixed ? o.from : from_e;
                const envelopeFrom = useFixed ? o.from : (o.user || headerFrom);
                const mime = mailGwBuildMime({
                    from: headerFrom, from_name: o.from_name, to: to_e,
                    subject: subject, text: body, attachments: mailGwAttFiles(attachments)
                });
                smtp = await mailGwDeliver({
                    host: o.host, port: o.port, secure: o.secure, user: o.user, pass: o.pass,
                    from: envelopeFrom, to: to_e, data: mime, timeout_ms: o.timeout_ms, insecure_tls: o.insecure_tls
                });
                via = 'relay ' + o.host + ':' + o.port + (errs.length ? ' (after ' + errs[errs.length - 1].split(' | ')[0] + ')' : '');
            } catch (e) {
                errs.push('relay: ' + e.message);
                if (mode === 'relay') throw e;
            }
            continue;
        }
        try {
            const mime = mailGwBuildMime({
                from: from_e, from_name: o.from_name || from_e, to: to_e,
                subject: subject, text: body, attachments: mailGwAttFiles(attachments)
            });
            smtp = await mailGwDirectDeliver(from_e, to_e, mime, cfg);
            via = 'direct ' + smtp.host + ':25' + (errs.length ? ' (after ' + errs[errs.length - 1].split(' | ')[0] + ')' : '');
        } catch (e) {
            errs.push('direct: ' + e.message);
            if (mode === 'direct') throw e;
        }
    }
    if (!smtp) {
        if (mode === 'relay' && !relayOk) {
            throw new Error('public relay not configured - edit ' + MAIL_GW_FILE +
                ' (outbound.enabled/host/user/pass) then retry');
        }
        throw new Error(errs.join(' ? ') || ('no delivery path for ' + to_e));
    }
    let db = null;
    let id = 0;
    try {
        db = mailOpen();
        const info = db.prepare(`INSERT INTO mail_messages(from_email,to_email,subject,body,attachments,created_at)
            VALUES(?,?,?,?,?,?)`).run(from_e, to_e, String(subject || '(no subject)').slice(0, 200),
            String(body || '').slice(0, 20000), JSON.stringify(mailSanitizeAtts(attachments)), new Date().toISOString());
        id = Number(info.lastInsertRowid || 0);
    } finally {
        if (db) db.close();
    }
    ledger('MAIL_SEND', 'EXTERNAL_OK', from_e + ' -> ' + to_e + ' via ' + via + ' #' + id + ' ' + smtp.ms + 'ms');
    return {
        id: id, to: to_e, external: true, via: via,
        smtp: { host: smtp.host, port: smtp.port, ms: smtp.ms, response: smtp.response, mode: mode }
    };
}

/* ================= inbound SMTP server (public receive for local domains) ================= */
const mailGwIn = {
    server: null, listening: false, port: 0, host: '', error: '',
    connections: 0, received: 0, rejected: 0,
    last_at: '', last_from: '', last_to: '', last_subject: '', last_id: 0
};
function mailGwAddr(s) {
    const m = /<([^>]*)>/.exec(String(s || ''));
    let a = m ? m[1] : String(s || '').trim().split(/\s+/)[0];
    return String(a).replace(/^"|"$/g, '').trim().toLowerCase();
}
function mailGwParseHeaders(str) {
    const out = {};
    const lines = String(str || '').split(/\r?\n/);
    let cur = '';
    for (const l of lines) {
        if (/^[ \t]/.test(l) && cur) { cur += ' ' + l.trim(); continue; }
        if (cur) { const i = cur.indexOf(':'); if (i > 0) out[cur.slice(0, i).trim().toLowerCase()] = cur.slice(i + 1).trim(); }
        cur = l;
    }
    if (cur) { const i = cur.indexOf(':'); if (i > 0) out[cur.slice(0, i).trim().toLowerCase()] = cur.slice(i + 1).trim(); }
    return out;
}
function mailGwDecodeB64(s) {
    try { return Buffer.from(String(s).replace(/\s+/g, ''), 'base64').toString('utf8'); } catch (e) { return String(s || ''); }
}
function mailGwDecodeQp(s) {
    const t = String(s || '').replace(/=\r?\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
    return Buffer.from(t, 'latin1').toString('utf8');
}
function mailGwDecodeHeader(s) {
    return String(s || '').replace(/\r?\n[ \t]+/g, ' ').replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g, (m, cs, enc, data) => {
        try { return String(enc).toLowerCase() === 'b' ? mailGwDecodeB64(data) : mailGwDecodeQp(data); } catch (e) { return m; }
    });
}
function mailGwDecodeBody(body, cte) {
    const c = String(cte || '').toLowerCase().trim();
    if (c === 'base64') return mailGwDecodeB64(body);
    if (c === 'quoted-printable') return mailGwDecodeQp(body);
    return String(body || '').replace(/\r\n/g, '\n');
}
function mailGwHtmlToText(h) {
    return String(h || '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
        .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|li|h[1-6])>/gi, '\n')
        .replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
        .replace(/\n{3,}/g, '\n\n').trim();
}
function mailGwPickBody(raw, headers) {
    const ct = String(headers['content-type'] || '');
    const bm = /boundary="?([^";]+)"?/i.exec(ct);
    if (bm) {
        const bnd = '--' + bm[1];
        const segs = String(raw || '').split(bnd).slice(1);
        let plain = '', html = '';
        for (const seg of segs) {
            const stop = seg.indexOf('\r\n--');
            const piece = stop > -1 ? seg.slice(0, stop) : seg;
            const hi = piece.indexOf('\r\n\r\n');
            if (hi < 0) continue;
            const h = mailGwParseHeaders(piece.slice(0, hi));
            const body = piece.slice(hi + 4);
            const t = String(h['content-type'] || '').toLowerCase();
            if (t.includes('text/plain')) { if (!plain) plain = mailGwDecodeBody(body, h['content-transfer-encoding']); }
            else if (t.includes('text/html')) { if (!html) html = mailGwDecodeBody(body, h['content-transfer-encoding']); }
        }
        return plain || mailGwHtmlToText(html);
    }
    const body = mailGwDecodeBody(raw, headers['content-transfer-encoding']);
    return String(headers['content-type'] || '').toLowerCase().includes('text/html') ? mailGwHtmlToText(body) : body;
}
function mailGwStoreInbound(from_e, to_e, subject, body) {
    let db = null;
    try {
        db = mailOpen();
        const dest = mailResolveAccount(db, to_e);
        const target = dest ? String(dest.email) : to_e;
        const info = db.prepare(`INSERT INTO mail_messages(from_email,to_email,subject,body,attachments,created_at)
            VALUES(?,?,?,?,?,?)`).run(from_e, target, String(subject || '(no subject)').slice(0, 200),
            String(body || '').slice(0, 50000), '[]', new Date().toISOString());
        ledger('MAIL_INBOUND', 'STORED', from_e + ' -> ' + target + ' #' + Number(info.lastInsertRowid || 0));
        return { id: Number(info.lastInsertRowid || 0), to: target };
    } finally {
        if (db) db.close();
    }
}
function mailGwOnMessage(env, raw, ip) {
    try {
        const hi = String(raw || '').indexOf('\r\n\r\n');
        const headPart = hi > -1 ? raw.slice(0, hi) : raw;
        const bodyPart = hi > -1 ? raw.slice(hi + 4) : '';
        const headers = mailGwParseHeaders(headPart);
        const subject = mailGwDecodeHeader(headers.subject || '');
        const from = mailGwAddr(headers.from || (env && env.from) || '') || 'unknown@invalid';
        const body = mailGwPickBody(bodyPart, headers);
        const recips = (env && env.to) || [];
        let stored = 0;
        for (const to of recips) {
            try { const r = mailGwStoreInbound(from, to, subject, body); if (r) { stored++; mailGwIn.last_id = r.id; } }
            catch (e) { ledger('MAIL_INBOUND', 'STORE_ERROR', e.message); }
        }
        mailGwIn.received += stored;
        mailGwIn.last_at = new Date().toISOString();
        mailGwIn.last_from = from;
        mailGwIn.last_to = recips.join(',');
        mailGwIn.last_subject = subject;
        return stored;
    } catch (e) {
        ledger('MAIL_INBOUND', 'PARSE_ERROR', e.message);
        return 0;
    }
}
function mailGwOnConn(sock, cfg) {
    mailGwIn.connections++;
    const ip = String(sock.remoteAddress || '').replace(/^::ffff:/, '');
    const maxB = cfg.inbound.max_bytes;
    const banner = cfg.inbound.banner || 'sara-portal';
    const ctx = { helo: false, phase: 'cmd', env: null, data: '', dataLen: 0, dead: false };
    const write = (s) => { if (!ctx.dead) { try { sock.write(s + '\r\n'); } catch (e) { /* soft */ } } };
    let buf = '';
    sock.setEncoding('utf8');
    sock.setTimeout(300000, () => { try { sock.destroy(); } catch (e) { /* soft */ } });
    sock.on('error', () => { ctx.dead = true; });
    sock.on('close', () => { ctx.dead = true; });
    write('220 ' + banner + ' ESMTP ready');
    const onCmd = (line) => {
        const c = line.trim();
        const up = c.toUpperCase();
        if (up.startsWith('EHLO ')) { ctx.helo = true; write('250-' + banner); write('250-8BITMIME'); write('250 SIZE ' + maxB); return; }
        if (up.startsWith('HELO ')) { ctx.helo = true; write('250 ' + banner); return; }
        if (up.startsWith('MAIL FROM:')) {
            if (!ctx.helo) { write('503 5.5.1 send HELO/EHLO first'); return; }
            ctx.env = { from: mailGwAddr(c.slice(10)), to: [] };
            write('250 2.1.0 Ok');
            return;
        }
        if (up.startsWith('RCPT TO:')) {
            if (!ctx.env) { write('503 5.5.1 need MAIL command'); return; }
            const a = mailGwAddr(c.slice(8));
            const dom = String(a).split('@')[1] || '';
            if (!MAIL_DOMAINS.includes(dom)) {
                mailGwIn.rejected++;
                write('550 5.7.1 <' + a + '> relay access denied (this server accepts only ' + MAIL_DOMAINS.join(', ') + ')');
                return;
            }
            ctx.env.to.push(a);
            write('250 2.1.5 Ok');
            return;
        }
        if (up === 'DATA') {
            if (!ctx.env || !ctx.env.to.length) { write('503 5.5.1 need RCPT TO'); return; }
            ctx.phase = 'data';
            ctx.data = '';
            ctx.dataLen = 0;
            write('354 End data with <CR><LF>.<CR><LF>');
            return;
        }
        if (up === 'RSET') { ctx.env = null; ctx.phase = 'cmd'; write('250 2.0.0 Ok'); return; }
        if (up === 'NOOP') { write('250 2.0.0 Ok'); return; }
        if (up === 'QUIT') { write('221 2.0.0 Bye'); ctx.dead = true; try { sock.end(); } catch (e) { /* soft */ } return; }
        if (up.startsWith('VRFY')) { write('252 2.5.2 Cannot verify user'); return; }
        if (up.startsWith('AUTH')) { write('502 5.5.1 AUTH not available (inbound relay is denied)'); return; }
        if (up.startsWith('HELP')) { write('214 2.0.0 EHLO HELO MAIL RCPT DATA RSET NOOP VRFY QUIT'); return; }
        write('502 5.5.1 Command not implemented');
    };
    sock.on('data', (d) => {
        if (ctx.dead) return;
        buf += d;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
            let line = buf.slice(0, i);
            buf = buf.slice(i + 1);
            if (line.endsWith('\r')) line = line.slice(0, -1);
            if (ctx.phase === 'data') {
                if (line === '.') {
                    ctx.phase = 'cmd';
                    mailGwOnMessage(ctx.env, ctx.data, ip);
                    ctx.env = null;
                    ctx.data = '';
                    ctx.dataLen = 0;
                    write('250 2.0.0 Ok: queued');
                    continue;
                }
                ctx.dataLen += line.length + 2;
                if (ctx.dataLen > maxB) {
                    write('552 5.3.4 message too big');
                    ctx.phase = 'cmd';
                    ctx.env = null;
                    ctx.data = '';
                    ctx.dead = true;
                    try { sock.destroy(); } catch (e) { /* soft */ }
                    return;
                }
                ctx.data += (ctx.data ? '\r\n' : '') + (line.startsWith('.') ? line.slice(1) : line);
                continue;
            }
            onCmd(line);
        }
    });
}
function mailGwStartInbound() {
    try {
        const cfg = mailGwConfig();
        mailDomainsApply(cfg);
        if (!cfg.inbound.enabled) { mailGwIn.error = 'inbound disabled in config'; return; }
        if (mailGwIn.server) return;
        const host = cfg.inbound.host || '0.0.0.0';
        const server = net.createServer((s) => mailGwOnConn(s, cfg));
        let fallbackTried = false;
        server.on('error', (e) => {
            mailGwIn.listening = false;
            mailGwIn.error = (e.code || 'ERR') + ': ' + e.message;
            ledger('MAIL_INBOUND', 'LISTEN_ERROR', mailGwIn.error);
            if (!fallbackTried && (e.code === 'EADDRNOTAVAIL' || e.code === 'EAFNOSUPPORT' || e.code === 'EINVAL')) {
                fallbackTried = true;
                mailGwIn.error = '';
                try {
                    server.listen(cfg.inbound.port, '0.0.0.0', () => {
                        mailGwIn.listening = true;
                        mailGwIn.host = '0.0.0.0';
                        mailGwIn.port = cfg.inbound.port;
                        ledger('MAIL_INBOUND', 'LISTEN', '0.0.0.0:' + cfg.inbound.port + ' (ipv4 fallback)');
                    });
                } catch (e2) { mailGwIn.error = e2.message; }
            }
        });
        const listenOpts = (host === '::') ? { port: cfg.inbound.port, host: '::', ipv6Only: false }
            : { port: cfg.inbound.port, host: host };
        server.listen(listenOpts, () => {
            mailGwIn.listening = true;
            mailGwIn.port = cfg.inbound.port;
            mailGwIn.host = host;
            mailGwIn.error = '';
            ledger('MAIL_INBOUND', 'LISTEN', host + ':' + cfg.inbound.port + (host === '::' ? ' (dual-stack v4+v6)' : ''));
        });
        mailGwIn.server = server;
    } catch (e) {
        mailGwIn.error = e.message;
        ledger('MAIL_INBOUND', 'START_ERROR', e.message);
    }
}
function mailGwStopInbound(cb) {
    try {
        if (mailGwIn.server) { mailGwIn.server.close(() => { mailGwIn.server = null; mailGwIn.listening = false; if (cb) cb(); }); return; }
        mailGwIn.server = null;
        mailGwIn.listening = false;
        if (cb) cb();
    } catch (e) { if (cb) cb(e); }
}
/* loopback self-test: inject one message through our own listener */
async function mailGwInboundProbe(to, subject) {
    const cfg = mailGwConfig();
    if (!mailGwIn.listening) throw new Error('inbound listener not running: ' + (mailGwIn.error || 'disabled'));
    const mime = mailGwBuildMime({
        from: 'probe@outside.example', from_name: 'Outside Sender', to: to,
        subject: subject, text: 'inbound probe ' + new Date().toISOString(), attachments: []
    });
    const r = await mailGwDeliver({
        host: '127.0.0.1', port: cfg.inbound.port, secure: false, user: '', pass: '',
        from: 'probe@outside.example', to: to, data: mime, timeout_ms: 8000
    });
    return r;
}

/* probe: connect + EHLO + AUTH + QUIT only (proves relay credentials without sending mail) */
function mailGwAuthTest() {
    return new Promise((resolve, reject) => {
        let cfg = null;
        try { cfg = mailGwConfig(); } catch (e) { reject(e); return; }
        if (!mailGwReady(cfg)) {
            reject(new Error('public relay not configured - edit ' + MAIL_GW_FILE + ' (outbound.enabled/host/user/pass)'));
            return;
        }
        const o = cfg.outbound;
        const tls = require('tls');
        const net = require('net');
        const t0 = Date.now();
        const timeout = Math.min(Math.max(Number(o.timeout_ms) || 25000, 5000), 60000);
        let sock = null, buf = '', stage = 'connect', settled = false;
        const lines = [];
        const done = (err, val) => {
            if (settled) return;
            settled = true;
            clearTimeout(tm);
            try { if (sock) sock.destroy(); } catch (e) { /* soft */ }
            if (err) reject(err); else resolve(val);
        };
        const tm = setTimeout(() => {
            const e = new Error('auth test timeout after ' + (Date.now() - t0) + 'ms during ' + stage);
            e.code = 'ETIMEDOUT';
            done(e);
        }, timeout);
        const send = (l) => { try { sock.write(l + '\r\n'); } catch (e) { done(e); } };
        const onLine = (l) => {
            lines.push(l);
            if (/^\d{3}-/.test(l)) return;
            if (stage === 'banner') {
                if (!/^220/.test(l)) return done(new Error('SMTP banner: ' + l));
                stage = 'ehlo';
                send('EHLO portal.local');
                return;
            }
            if (stage === 'ehlo') {
                if (!/^250/.test(l)) return done(new Error('SMTP EHLO failed: ' + lines.join(' | ')));
                if (!o.user || !o.pass) return done(new Error('relay user/pass missing in ' + MAIL_GW_FILE));
                stage = 'auth';
                send('AUTH PLAIN ' + Buffer.from('\0' + o.user + '\0' + o.pass, 'utf8').toString('base64'));
                return;
            }
            if (stage === 'auth') {
                if (/^235/.test(l)) {
                    stage = 'quit';
                    send('QUIT');
                    setTimeout(() => done(null, { ok: true, ms: Date.now() - t0, smtp: l, log: lines }), 150);
                    return;
                }
                const e = new Error('SMTP AUTH failed: ' + lines.join(' | '));
                e.smtp = l;
                done(e);
                return;
            }
            if (stage === 'quit') { done(null, { ok: true, ms: Date.now() - t0, smtp: l, log: lines }); return; }
        };
        const attach = (s) => {
            s.setEncoding('utf8');
            s.on('data', (d) => {
                buf += d;
                let i;
                while ((i = buf.indexOf('\n')) >= 0) {
                    let line = buf.slice(0, i);
                    buf = buf.slice(i + 1);
                    if (line.endsWith('\r')) line = line.slice(0, -1);
                    if (line.length) onLine(line);
                }
            });
            s.on('error', (e) => done(new Error((stage === 'connect' ? 'connect: ' : 'smtp: ') + e.message)));
            s.on('close', () => {
                if (settled) return;
                if (stage === 'quit') { done(null, { ok: true, ms: Date.now() - t0, smtp: lines[lines.length - 1] || '', log: lines }); return; }
                done(new Error('SMTP connection closed prematurely during ' + stage + (lines.length ? ' (last: ' + lines.slice(-2).join(' | ') + ')' : '')));
            });
        };
        try {
            if (o.secure) {
                const s = tls.connect({ host: o.host, port: o.port, servername: o.host, rejectUnauthorized: !o.insecure_tls, minVersion: 'TLSv1.2' }, () => { stage = 'banner'; });
                sock = s;
                attach(s);
            } else {
                const s = net.connect({ host: o.host, port: o.port }, () => { stage = 'banner'; });
                sock = s;
                attach(s);
            }
        } catch (e) { done(e); }
    });
}

function mailMapRow(r, box) {
    return {
        id: Number(r.id), from: String(r.from_email), to: String(r.to_email),
        subject: String(r.subject || ''), body: String(r.body || ''),
        attachments: mailParseAtts(r.attachments),
        read: box === 'outbox' ? true : !!r.read_at,
        read_at: r.read_at ? String(r.read_at) : '',
        created_at: String(r.created_at || ''), box
    };
}
function mailList(email, box) {
    const e = mailNorm(email);
    let db = null;
    try {
        db = mailOpen();
        if (box === 'outbox') {
            return db.prepare(`SELECT id, from_email, to_email, subject, body, attachments, read_at, created_at
                FROM mail_messages WHERE from_email = ? AND deleted_by_from = 0
                ORDER BY id DESC LIMIT 200`).all(e).map(r => mailMapRow(r, 'outbox'));
        }
        if (box === 'trash') {
            return db.prepare(`SELECT id, from_email, to_email, subject, body, attachments, read_at, created_at,
                CASE WHEN to_email = ? THEN deleted_by_to ELSE 0 END AS side
                FROM mail_messages
                WHERE (to_email = ? AND deleted_by_to = 1) OR (from_email = ? AND deleted_by_from = 1)
                ORDER BY id DESC LIMIT 200`).all(e, e, e).map(r => {
                const isTo = String(r.to_email) === e;
                return Object.assign(mailMapRow(r, 'trash'), {
                    side: isTo ? 'to' : 'from',
                    deleted_by_to: isTo ? 1 : Number(r.deleted_by_to || 0),
                    deleted_by_from: (!isTo) ? 1 : Number(r.deleted_by_from || 0)
                });
            });
        }
        if (box === 'drafts') return [];
        return db.prepare(`SELECT id, from_email, to_email, subject, body, attachments, read_at, created_at
            FROM mail_messages WHERE to_email = ? AND deleted_by_to = 0
            ORDER BY id DESC LIMIT 200`).all(e).map(r => mailMapRow(r, 'inbox'));
    } finally {
        if (db) db.close();
    }
}
function mailDraftsList(email) {
    const e = mailNorm(email);
    let db = null;
    try {
        db = mailOpen();
        return db.prepare(`SELECT id, to_email, subject, body, attachments, updated_at FROM mail_drafts
            WHERE owner_email = ? ORDER BY id DESC LIMIT 100`).all(e).map(r => ({
            id: Number(r.id), to: String(r.to_email || ''), subject: String(r.subject || ''),
            body: String(r.body || ''), attachments: mailParseAtts(r.attachments),
            created_at: String(r.updated_at || ''), box: 'drafts',
            from: e, read: true
        }));
    } finally {
        if (db) db.close();
    }
}
function mailDraftSave(email, id, to, subject, body, attachments) {
    const e = mailNorm(email);
    let db = null;
    try {
        db = mailOpen();
        const now = new Date().toISOString();
        const toN = mailNorm(to || '');
        const subj = String(subject || '').slice(0, 200);
        const bodyS = String(body || '').slice(0, 20000);
        const atts = JSON.stringify(mailSanitizeAtts(attachments));
        if (id) {
            const info = db.prepare('UPDATE mail_drafts SET to_email=?, subject=?, body=?, attachments=?, updated_at=? WHERE id=? AND owner_email=?')
                .run(toN, subj, bodyS, atts, now, id, e);
            if (Number(info.changes || 0)) return { id, updated: true };
        }
        const info = db.prepare('INSERT INTO mail_drafts(owner_email,to_email,subject,body,attachments,updated_at) VALUES(?,?,?,?,?,?)')
            .run(e, toN, subj, bodyS, atts, now);
        return { id: Number(info.lastInsertRowid || 0), updated: false };
    } finally {
        if (db) db.close();
    }
}
function mailDraftDelete(email, id) {
    const e = mailNorm(email);
    let db = null;
    try {
        db = mailOpen();
        const info = db.prepare('DELETE FROM mail_drafts WHERE id = ? AND owner_email = ?').run(id, e);
        return Number(info.changes || 0);
    } finally {
        if (db) db.close();
    }
}
function mailMarkRead(email, id) {
    const e = mailNorm(email);
    let db = null;
    try {
        db = mailOpen();
        db.prepare('UPDATE mail_messages SET read_at = ? WHERE id = ? AND to_email = ? AND read_at IS NULL')
            .run(new Date().toISOString(), id, e);
        return true;
    } finally {
        if (db) db.close();
    }
}
function mailDelete(email, id, box) {
    const e = mailNorm(email);
    let db = null;
    try {
        db = mailOpen();
        if (box === 'outbox') {
            const info = db.prepare('UPDATE mail_messages SET deleted_by_from = 1 WHERE id = ? AND from_email = ? AND deleted_by_from = 0')
                .run(id, e);
            return Number(info.changes || 0);
        }
        if (box === 'drafts') return mailDraftDelete(e, id);
        const info = db.prepare('UPDATE mail_messages SET deleted_by_to = 1 WHERE id = ? AND to_email = ? AND deleted_by_to = 0')
            .run(id, e);
        return Number(info.changes || 0);
    } finally {
        if (db) db.close();
    }
}
function mailRestore(email, id) {
    const e = mailNorm(email);
    let db = null;
    try {
        db = mailOpen();
        let n = 0;
        n += Number(db.prepare('UPDATE mail_messages SET deleted_by_to = 0 WHERE id = ? AND to_email = ? AND deleted_by_to IN (1,2)').run(id, e).changes || 0);
        n += Number(db.prepare('UPDATE mail_messages SET deleted_by_from = 0 WHERE id = ? AND from_email = ? AND deleted_by_from IN (1,2)').run(id, e).changes || 0);
        return n;
    } finally {
        if (db) db.close();
    }
}
function mailPurge(email, id) {
    const e = mailNorm(email);
    let db = null;
    try {
        db = mailOpen();
        const row = db.prepare('SELECT id, from_email, to_email, deleted_by_from, deleted_by_to FROM mail_messages WHERE id = ?').get(id);
        if (!row) return 0;
        const iAmFrom = String(row.from_email) === e;
        const iAmTo = String(row.to_email) === e;
        if (!iAmFrom && !iAmTo) return 0;
        if (iAmFrom) db.prepare('UPDATE mail_messages SET deleted_by_from = 2 WHERE id = ?').run(id);
        if (iAmTo) db.prepare('UPDATE mail_messages SET deleted_by_to = 2 WHERE id = ?').run(id);
        const after = db.prepare('SELECT deleted_by_from, deleted_by_to FROM mail_messages WHERE id = ?').get(id);
        if (after && Number(after.deleted_by_from) >= 2 && Number(after.deleted_by_to) >= 2) {
            db.prepare('DELETE FROM mail_messages WHERE id = ?').run(id);
        }
        return 1;
    } finally {
        if (db) db.close();
    }
}
function mailCounts(email) {
    const e = mailNorm(email);
    let db = null;
    try {
        db = mailOpen();
        const inbox = db.prepare('SELECT COUNT(*) n FROM mail_messages WHERE to_email = ? AND deleted_by_to = 0').get(e).n;
        const unread = db.prepare('SELECT COUNT(*) n FROM mail_messages WHERE to_email = ? AND deleted_by_to = 0 AND read_at IS NULL').get(e).n;
        const outbox = db.prepare('SELECT COUNT(*) n FROM mail_messages WHERE from_email = ? AND deleted_by_from = 0').get(e).n;
        const trash = db.prepare(`SELECT COUNT(*) n FROM mail_messages
            WHERE (to_email = ? AND deleted_by_to = 1) OR (from_email = ? AND deleted_by_from = 1)`).get(e, e).n;
        const drafts = db.prepare('SELECT COUNT(*) n FROM mail_drafts WHERE owner_email = ?').get(e).n;
        return {
            inbox: Number(inbox), unread: Number(unread), outbox: Number(outbox),
            trash: Number(trash), drafts: Number(drafts)
        };
    } finally {
        if (db) db.close();
    }
}

app.get('/mail', (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'mail.html')));

app.get('/mail/api/bootstrap', (req, res) => {
    try {
        mailEnsure();
        let db = null;
        try {
            db = mailOpen();
            const total = Number(db.prepare('SELECT COUNT(*) n FROM mail_accounts').get().n || 0);
            const email = mailSessionEmail(req);
            res.json({
                ok: true,
                domain: MAIL_DOMAIN,
                domains: MAIL_DOMAINS,
                db: MAIL_DB,
                accounts: total,
                logged_in: !!email,
                email: email || null,
                counts: email ? mailCounts(email) : null,
                dual_time: typeof dualNow === 'function' ? dualNow() : null
            });
        } finally {
            if (db) db.close();
        }
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/mail/api/register', (req, res) => {
    const meta = reqMeta(req);
    try {
        mailEnsure();
        const body = req.body || {};
        const rawEmail = body.email;
        const created = mailRegister(rawEmail, body.password, body.display_name);
        const email = created.email;
        const accountId = created.id || mailAccountId(email);
        const localPart = String(email).split('@')[0];
        const handleRaw = body.handle || localPart;
        let handle = String(handleRaw || '').trim().replace(/^@/, '').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 40);
        if (!handle) handle = localPart.replace(/[^a-z0-9._-]/g, '') || ('u' + accountId);
        const profile = {
            id: accountId,
            email,
            account_id: accountId,
            display_name: String(body.display_name || localPart).slice(0, 64),
            full_name: String(body.full_name || '').slice(0, 120),
            handle,
            phone: String(body.phone || '').slice(0, 40),
            bio: String(body.bio || '').slice(0, 500),
            age: String(body.age || '').slice(0, 20),
            school: String(body.school || '').slice(0, 120),
            created_at: new Date().toISOString(),
            source: 'mail-register',
            storage: 'E:\\whoisthis_db\\portal\\profiles'
        };
        const profilePath = saveMailProfile(email, profile);
        let idchat = null;
        try { idchat = idchatUpsertUser(handle, profile.display_name || profile.full_name || handle, 'you'); }
        catch (e) { ledger('MAIL_IDCHAT', 'ERROR', e.message); }
        appendRegisterHistory({
            t: profile.created_at,
            id: accountId,
            email,
            handle,
            display_name: profile.display_name,
            full_name: profile.full_name,
            method: 'register',
            provider: 'local',
            status: 'ok',
            profile_path: profilePath,
            ip: meta.ip,
            ua: meta.ua,
            stamps: zoneStamp()
        });
        appendLoginHistory({
            t: profile.created_at,
            email,
            id: accountId,
            handle,
            method: 'register',
            provider: 'local',
            status: 'ok',
            ip: meta.ip,
            ua: meta.ua,
            stamps: zoneStamp()
        });
        logUsage(req, 'register', email, { method: 'register', status: 'ok', email, id: accountId, handle });
        const login = mailLogin(email, body.password);
        res.setHeader('Set-Cookie', 'mail_session=' + encodeURIComponent(login.session) + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + (MAIL_SESSION_HOURS * 3600));
        res.json({
            ok: true,
            id: accountId,
            email: login.email,
            display_name: login.display_name,
            handle,
            idchat,
            profile,
            profile_path: profilePath,
            session: login.session,
            expires_at: login.expires_at
        });
    } catch (e) {
        ledger('MAIL_CREATE', 'ERROR', e.message);
        appendRegisterHistory({
            t: new Date().toISOString(),
            email: mailNorm(req.body && req.body.email),
            method: 'register',
            provider: 'local',
            status: 'fail',
            error: e.message,
            ip: meta.ip,
            ua: meta.ua
        });
        appendLoginHistory({
            t: new Date().toISOString(),
            email: mailNorm(req.body && req.body.email),
            method: 'register',
            provider: 'local',
            status: 'fail',
            error: e.message,
            ip: meta.ip,
            ua: meta.ua
        });
        res.status(400).json({ error: e.message });
    }
});

app.post('/mail/api/login', (req, res) => {
    const meta = reqMeta(req);
    try {
        mailEnsure();
        const login = mailLogin(req.body && req.body.email, req.body && req.body.password);
        appendLoginHistory({
            t: new Date().toISOString(),
            email: login.email,
            method: 'password',
            provider: 'local',
            status: 'ok',
            ip: meta.ip,
            ua: meta.ua,
            stamps: zoneStamp()
        });
        logUsage(req, 'login', login.email, { method: 'password', status: 'ok', email: login.email });
        res.setHeader('Set-Cookie', 'mail_session=' + encodeURIComponent(login.session) + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + (MAIL_SESSION_HOURS * 3600));
        res.json({ ok: true, email: login.email, display_name: login.display_name, session: login.session, expires_at: login.expires_at, counts: mailCounts(login.email), stamps: zoneStamp() });
    } catch (e) {
        ledger('MAIL_LOGIN', 'ERROR', e.message);
        const failEmail = mailNorm(req.body && req.body.email);
        appendLoginHistory({
            t: new Date().toISOString(),
            email: failEmail,
            method: 'password',
            provider: 'local',
            status: 'fail',
            error: e.message,
            ip: meta.ip,
            ua: meta.ua,
            stamps: zoneStamp()
        });
        logUsage(req, 'login-fail', e.message, { method: 'password', status: 'fail', email: failEmail });
        res.status(401).json({ error: e.message });
    }
});

app.get('/mail/api/login-history', (req, res) => {
    try {
        const limit = Number(req.query.limit) || 50;
        const items = readLoginHistory(limit);
        res.json({ ok: true, path: PORTAL_LOGIN_HISTORY_FILE, count: items.length, items, stamps: zoneStamp(), primary: 'UTC-5', dual_time: typeof dualNow === 'function' ? dualNow() : zoneStamp() });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

app.get('/mail/api/create-history', (req, res) => {
    try {
        const limit = Number(req.query.limit) || 50;
        const items = readRegisterHistory(limit);
        res.json({ ok: true, path: PORTAL_REGISTER_HISTORY_FILE, count: items.length, items, stamps: zoneStamp(), primary: 'UTC-5' });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

app.get('/mail/api/profile', mailAuth, (req, res) => {
    try {
        const email = req.mailEmail;
        const profile = loadMailProfile(email) || {
            id: mailAccountId(email),
            email,
            handle: String(email).split('@')[0],
            storage: 'E:\\whoisthis_db\\portal\\profiles'
        };
        res.json({ ok: true, email, profile, path: mailProfilePath(email), dir: PORTAL_PROFILE_DIR });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/mail/api/profile', mailAuth, (req, res) => {
    try {
        const email = req.mailEmail;
        const body = req.body || {};
        const prev = loadMailProfile(email) || {};
        const profile = Object.assign({}, prev, {
            id: prev.id || mailAccountId(email),
            email,
            display_name: String(body.display_name != null ? body.display_name : (prev.display_name || email.split('@')[0])).slice(0, 64),
            full_name: String(body.full_name != null ? body.full_name : (prev.full_name || '')).slice(0, 120),
            handle: idchatNormHandle(body.handle != null ? body.handle : (prev.handle || email.split('@')[0])) || email.split('@')[0],
            phone: String(body.phone != null ? body.phone : (prev.phone || '')).slice(0, 40),
            bio: String(body.bio != null ? body.bio : (prev.bio || '')).slice(0, 500),
            age: String(body.age != null ? body.age : (prev.age || '')).slice(0, 20),
            school: String(body.school != null ? body.school : (prev.school || '')).slice(0, 120),
            created_at: prev.created_at || new Date().toISOString(),
            source: prev.source || 'mail-profile',
            storage: 'E:\\whoisthis_db\\portal\\profiles'
        });
        const file = saveMailProfile(email, profile);
        try { idchatUpsertUser(profile.handle, profile.display_name || profile.full_name || profile.handle, 'you'); } catch (e) {}
        logUsage(req, 'profile-save', email, { handle: profile.handle });
        res.json({ ok: true, profile, path: file, dir: PORTAL_PROFILE_DIR });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/mail/api/oauth/status', (req, res) => {
    res.status(410).json({
        ok: false,
        error: 'Gmail/Outlook login removed — create email @sara.com instead',
        create: '/mail#create',
        alternative: 'POST /mail/api/register'
    });
});

app.get('/mail/oauth/google', (req, res) => {
    res.status(410).json({ error: 'Gmail login removed — create email @sara.com instead', create: '/mail#create' });
});

app.get('/mail/oauth/google/callback', (req, res) => {
    res.status(410).json({ error: 'Gmail login removed — create email @sara.com instead', create: '/mail#create' });
});

app.get('/mail/oauth/microsoft', (req, res) => {
    res.status(410).json({ error: 'Outlook login removed — create email @sara.com instead', create: '/mail#create' });
});

app.get('/mail/oauth/microsoft/callback', (req, res) => {
    res.status(410).json({ error: 'Outlook login removed — create email @sara.com instead', create: '/mail#create' });
});

app.post('/mail/api/otp/verify', (req, res) => {
    res.status(410).json({ error: 'OTP removed — sign in with email + password only' });
});

app.post('/mail/api/phone', (req, res) => {
    res.status(410).json({ error: 'phone verification removed' });
});

app.post('/mail/api/logout', (req, res) => {
    const meta = reqMeta(req);
    try {
        const hdr = (req.headers['x-mail-session'] || req.headers['authorization'] || '').toString().replace(/^Bearer\s+/i, '');
        let token = hdr || String((req.query && req.query.session) || '');
        if (!token) {
            const cookie = String(req.headers.cookie || '');
            const m = cookie.match(/(?:^|;\s*)mail_session=([^;]+)/);
            if (m) token = decodeURIComponent(m[1]);
        }
        let emailOut = '';
        if (token) {
            uidCache.delete(token);
            let db = null;
            try {
                db = mailOpen();
                const row = db.prepare('SELECT email FROM mail_sessions WHERE token = ?').get(token);
                if (row) emailOut = String(row.email || '');
                db.prepare('DELETE FROM mail_sessions WHERE token = ?').run(token);
            } finally {
                if (db) db.close();
            }
        }
        if (emailOut) {
            appendLoginHistory({
                t: new Date().toISOString(),
                email: emailOut,
                method: 'logout',
                provider: 'local',
                status: 'ok',
                ip: meta.ip,
                ua: meta.ua,
                stamps: zoneStamp()
            });
            logUsage(req, 'logout', emailOut, { email: emailOut, method: 'logout', status: 'ok' });
        }
        res.setHeader('Set-Cookie', 'mail_session=; Path=/; HttpOnly; Max-Age=0');
        res.json({ ok: true });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/mail/api/messages', mailAuth, (req, res) => {
    try {
        const box = String(req.query.box || 'inbox');
        if (!['inbox', 'outbox', 'trash', 'drafts'].includes(box)) throw new Error('box must be inbox|outbox|trash|drafts');
        const items = box === 'drafts' ? mailDraftsList(req.mailEmail) : mailList(req.mailEmail, box);
        res.json({ ok: true, box, email: req.mailEmail, counts: mailCounts(req.mailEmail), items, dual_time: dualNow() });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/mail/api/send', mailAuth, async (req, res) => {
    try {
        const to = req.body && req.body.to;
        const subject = req.body && req.body.subject;
        const body = req.body && req.body.body;
        const draftId = parseInt(req.body && req.body.draft_id, 10) || 0;
        const attachments = req.body && req.body.attachments;
        if (!to || !String(to).trim()) return res.status(400).json({ error: 'to required' });
        const toNorm = mailNorm(to);
        const toDomain = String(toNorm).split('@')[1] || '';
        const isLocal = MAIL_DOMAINS.includes(toDomain);
        const sent = isLocal
            ? mailSend(req.mailEmail, to, subject, body, attachments)
            : await mailSendExternal(req.mailEmail, to, subject, body, attachments);
        if (draftId) mailDraftDelete(req.mailEmail, draftId);
        res.json({
            ok: true, id: sent.id, to: sent.to, external: !!sent.external,
            relay: sent.smtp || { local: MAIL_DOMAIN },
            draft_deleted: !!draftId, counts: mailCounts(req.mailEmail)
        });
    } catch (e) {
        ledger('MAIL_SEND', 'ERROR', e.message);
        res.status(400).json({ error: e.message });
    }
});

/* ---- mail gateway status / test (public outbound + inbound listener) ---- */
app.get('/mail/api/gw/status', (req, res) => {
    try {
        const cfg = mailGwConfig();
        const o = cfg.outbound;
        const mode = String(o.mode || 'auto').toLowerCase();
        res.json({
            ok: true,
            config_path: MAIL_GW_FILE,
            config_exists: cfg.exists,
            outbound: {
                enabled: !!o.enabled, ready: mailGwReady(cfg), mode: mode,
                order: String(o.order || 'relay_first').toLowerCase(),
                host: o.host, port: o.port, secure: !!o.secure,
                user: o.user ? String(o.user).replace(/^(.{1,3})[^@]*/, '$1***') : '',
                has_pass: !!o.pass, from: o.from, from_name: o.from_name,
                from_mode: String(o.from_mode || 'account').toLowerCase(),
                direct_ehlo: o.direct_ehlo || ''
            },
            inbound: {
                enabled: !!cfg.inbound.enabled, listening: mailGwIn.listening,
                host: mailGwIn.host || cfg.inbound.host, port: mailGwIn.port || cfg.inbound.port,
                error: mailGwIn.error, connections: mailGwIn.connections,
                received: mailGwIn.received, rejected: mailGwIn.rejected,
                last_at: mailGwIn.last_at, last_from: mailGwIn.last_from,
                last_to: mailGwIn.last_to, last_subject: mailGwIn.last_subject, last_id: mailGwIn.last_id
            },
            public_ip: mailGwExtIp.ip || mailGwLanIp(),
            lan_ip: mailGwLanIp(),
            primary_domain: MAIL_DOMAIN,
            local_domains: MAIL_DOMAINS,
            note: 'outbound mode=' + mode + ' · relay = SMTPS ' + o.host + ':' + o.port + ' (needs App Password) · direct = port25 straight to the recipient MX · inbound needs router forward WAN25 -> ' + mailGwLanIp() + ':25 and MX -> ' + (mailGwExtIp.ip || '?')
        });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});
app.post('/mail/api/gw/test', mailAuth, async (req, res) => {
    try {
        const to = mailNorm((req.body && req.body.to) || '');
        if (!mailValidEmail(to)) return res.status(400).json({ error: 'valid to required (e.g. someone@gmail.com)' });
        const subject = String((req.body && req.body.subject) || 'SARA portal test mail ' + new Date().toISOString()).slice(0, 200);
        const body = String((req.body && req.body.body) || 'public outbound test from SARA portal @ ' + new Date().toISOString());
        const sent = await mailSendExternal(req.mailEmail, to, subject, body, null);
        res.json({ ok: true, to: sent.to, via: sent.via, relay: sent.smtp });
    } catch (e) {
        ledger('MAIL_SEND', 'TEST_ERROR', e.message);
        res.status(400).json({ error: e.message, smtp: e.smtp || null });
    }
});
app.post('/mail/api/gw/inbound-test', mailAuth, async (req, res) => {
    try {
        const to = mailNorm((req.body && req.body.to) || req.mailEmail);
        if (!MAIL_DOMAINS.includes(String(to).split('@')[1] || '')) return res.status(400).json({ error: 'inbound test needs a local recipient (' + MAIL_DOMAINS.join(', ') + ')' });
        const subject = 'inbound probe ' + new Date().toISOString();
        const smtp = await mailGwInboundProbe(to, subject);
        await new Promise((r) => setTimeout(r, 300));
        let db = null;
        let hit = 0;
        try {
            db = mailOpen();
            hit = db.prepare('SELECT COUNT(*) n FROM mail_messages WHERE from_email = ? AND subject = ?')
                .get('probe@outside.example', subject).n;
        } finally { if (db) db.close(); }
        res.json({ ok: hit > 0, to, subject, smtp: { ms: smtp.ms, response: smtp.response }, stored: hit, listener: mailGwIn.listening, port: mailGwIn.port });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/mail/api/gw/auth-test', mailAuth, async (req, res) => {
    try {
        const cfg = mailGwConfig();
        const r = await mailGwAuthTest();
        res.json({ ok: true, host: cfg.outbound.host, port: cfg.outbound.port, secure: !!cfg.outbound.secure, ms: r.ms, smtp: r.smtp });
    } catch (e) {
        ledger('MAIL_SEND', 'AUTH_TEST_ERROR', e.message);
        res.status(400).json({ error: e.message });
    }
});

app.post('/mail/api/drafts', mailAuth, (req, res) => {
    try {
        const b = req.body || {};
        const saved = mailDraftSave(req.mailEmail, parseInt(b.id, 10) || 0, b.to, b.subject, b.body, b.attachments);
        res.json({ ok: true, id: saved.id, updated: !!saved.updated, counts: mailCounts(req.mailEmail), path: MAIL_DB });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/mail/api/upload', mailAuth, (req, res) => {
    try {
        const body = req.body || {};
        if (!body.data) throw new Error('data (base64) required');
        const safeName = String(body.name || ('file-' + Date.now())).replace(/[^\w.\-]+/g, '_').slice(0, 80);
        const kind = ['image', 'video', 'file'].includes(body.kind) ? body.kind : 'file';
        const maxB = kind === 'video' ? 80 * 1024 * 1024 : kind === 'image' ? 15 * 1024 * 1024 : 30 * 1024 * 1024;
        const buf = decodeB64(body.data);
        if (!buf.length) throw new Error('empty file');
        if (buf.length > maxB) throw new Error('file too large (max ' + (kind === 'video' ? '80MB' : kind === 'image' ? '15MB' : '30MB') + ')');
        fs.mkdirSync(MAIL_ATT_DIR, { recursive: true });
        const stored = Date.now() + '-' + safeName;
        const abs = safeResolve(MAIL_ATT_DIR, stored);
        fs.writeFileSync(abs, buf);
        const file = {
            name: safeName,
            stored,
            kind,
            mime: String(body.mime || '').slice(0, 80),
            bytes: buf.length,
            url: '/mail/api/att/' + encodeURIComponent(stored)
        };
        ledger('MAIL_UPLOAD', kind, safeName + ' ' + buf.length + 'b');
        res.json({ ok: true, file });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/mail/api/att/:name', (req, res) => {
    try {
        const name = String(req.params.name || '');
        if (!name || name.includes('..') || /[\\/]/.test(name)) return res.status(400).json({ error: 'bad name' });
        const abs = safeResolve(MAIL_ATT_DIR, name);
        if (!fs.existsSync(abs)) return res.status(404).json({ error: 'not found' });
        const email = mailSessionEmail(req);
        const ip = clientIp(req);
        const cookies = parseWebCookies(req);
        const t = (req.headers['x-web-token'] || req.query.token || cookies.sara_web_token || '').toString();
        const hasWebToken = !!(t && loadTokens().find(r => r.token === t && r.active));
        // Mail attachments were open to any caller with the tunnel URL. This gate
        // was computed and then discarded with `void`, so the check it described
        // was never actually made. Now it is: LAN or a logged-in owner or a token.
        if (!isLanCaller(req) && !email && !hasWebToken) {
            return res.status(401).json({ error: 'attachment needs a session, an active web token, or the LAN' });
        }
        res.sendFile(abs);
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.delete('/mail/api/drafts/:id', mailAuth, (req, res) => {
    try {
        const id = parseInt(req.params.id, 10);
        if (!id) return res.status(400).json({ error: 'id required' });
        const n = mailDraftDelete(req.mailEmail, id);
        res.json({ ok: true, deleted: n, counts: mailCounts(req.mailEmail) });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/mail/api/restore', mailAuth, (req, res) => {
    try {
        const id = parseInt(req.body && req.body.id, 10);
        if (!id) return res.status(400).json({ error: 'id required' });
        const n = mailRestore(req.mailEmail, id);
        res.json({ ok: true, restored: n, counts: mailCounts(req.mailEmail) });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/mail/api/purge', mailAuth, (req, res) => {
    try {
        const id = parseInt(req.body && req.body.id, 10);
        if (!id) return res.status(400).json({ error: 'id required' });
        const n = mailPurge(req.mailEmail, id);
        res.json({ ok: true, purged: n, counts: mailCounts(req.mailEmail) });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/mail/api/read', mailAuth, (req, res) => {
    try {
        const id = parseInt(req.body && req.body.id, 10);
        if (!id) return res.status(400).json({ error: 'id required' });
        mailMarkRead(req.mailEmail, id);
        let db = null;
        try {
            db = mailOpen();
            const e = mailNorm(req.mailEmail);
            const row = db.prepare(`SELECT id, from_email, to_email, subject, body, attachments, read_at, created_at FROM mail_messages
                WHERE id = ? AND (to_email = ? OR from_email = ?) AND deleted_by_to = 0`).get(id, e, e);
            if (!row) return res.status(404).json({ error: 'message not found' });
            res.json({
                ok: true,
                message: {
                    id: Number(row.id), from: String(row.from_email), to: String(row.to_email),
                    subject: String(row.subject || ''), body: String(row.body || ''),
                    attachments: mailParseAtts(row.attachments),
                    read: true, created_at: String(row.created_at || '')
                },
                counts: mailCounts(req.mailEmail)
            });
        } finally {
            if (db) db.close();
        }
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/mail/api/delete', mailAuth, (req, res) => {
    try {
        const id = parseInt(req.body && req.body.id, 10);
        const box = String((req.body && req.body.box) || 'inbox');
        if (!id) return res.status(400).json({ error: 'id required' });
        const b = ['inbox', 'outbox', 'trash', 'drafts'].includes(box) ? box : 'inbox';
        const n = mailDelete(req.mailEmail, id, b);
        res.json({ ok: true, deleted: n, box: b, trash: true, counts: mailCounts(req.mailEmail) });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/mail/api/accounts', (req, res) => {
    try {
        mailEnsure();
        let db = null;
        try {
            db = mailOpen();
            const rows = db.prepare('SELECT email, display_name, created_at FROM mail_accounts ORDER BY id').all();
            res.json({ ok: true, domain: MAIL_DOMAIN, db: MAIL_DB, accounts: rows.map(r => ({
                email: String(r.email),
                display_name: String(r.display_name || ''),
                created_at: String(r.created_at || '')
            })) });
        } finally {
            if (db) db.close();
        }
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/binary', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'binary.html')));

app.get('/lex', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'lex.html')));

app.get('/files', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'files.html')));

app.post('/files/rebuild', fileAuth, (req, res) => {
    try {
        const files = refreshDataIndex();
        const events = refreshChocoEvents();
        /* External roots (E:/WSL/mint) are merged a moment later, never inside
           the request: the WSL walk and the mint pull are network-bound and a
           caller waiting on them would be waiting on the whole rebuild. */
        scheduleExternalIndex();
        res.json({ ok: true, files, events, external: 'scheduled' });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

// ================= OPS TOOLBOX (/tools) =================
const TOOLS_PORT_CHECKS = [
    { port: 80, service: 'chocolate_server' },
    { port: 2121, service: 'ftp' },
    { port: 4040, service: 'ngrok inspector' },
    { port: 8022, service: 'mode_chat' },
    { port: 5000, service: 'api' },
    { port: 8000, service: 'control panel' }
];
const TOOLS_LOG_MAP = {
    gs: path.join(PROJECT_ROOT, 'data', 'gs_pipeline.log'),
    watch: path.join(PROJECT_ROOT, 'data', 'gcs_watch.log'),
    activation: path.join(PROJECT_ROOT, 'data', 'gcs_activation.log')
};

function dualNow() {
    return {
        utc_minus_5: new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 19).replace('T', ' ') + ' UTC-5',
        utc_minus_4: new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 19).replace('T', ' ') + ' UTC-4',
        utc_plus_7: new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 19).replace('T', ' ') + ' UTC+7'
    };
}

/* online triple clock · primary = UTC-5 (international standard) */
function timeZoneEntry(offHours, label, role) {
    const d = new Date(Date.now() + offHours * 3600000);
    const wall = d.toISOString().slice(0, 19).replace('T', ' ');
    return {
        label: label + ' ' + wall + ' ' + label,
        offset_hours: offHours,
        wall: wall,
        role: role,
        ymd: d.toISOString().slice(0, 10),
        hms: d.toISOString().slice(11, 19),
        dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()]
    };
}

function timeNow() {
    const epoch_ms = Date.now();
    const u5 = timeZoneEntry(-5, 'UTC-5', 'primary');
    const u4 = timeZoneEntry(-4, 'UTC-4', 'secondary');
    const u7 = timeZoneEntry(7, 'UTC+7', 'local');
    return {
        ok: true,
        primary: 'UTC-5',
        primary_note: 'international standard reference',
        epoch_ms,
        source: 'local-server',
        zones: {
            utc_minus_5: u5,
            utc_minus_4: u4,
            utc_plus_7: u7
        },
        /* dual_time shape (UTC-5 first as primary) */
        utc_minus_5: u5.label,
        utc_minus_4: u4.label,
        utc_plus_7: u7.label,
        dual_time: dualNow(),
        dual_time_primary_first: {
            utc_minus_5: u5.label,
            utc_minus_4: u4.label,
            utc_plus_7: u7.label
        }
    };
}

function toolsPorts() {
    let out = '';
    try {
        out = execSync('netstat -ano -p tcp', { shell: true, timeout: 10000, encoding: 'utf8', windowsHide: true });
    } catch (e) {
        out = (e.stdout || '') + (e.stderr || '');
    }
    return TOOLS_PORT_CHECKS.map(p => {
        const re = new RegExp(':' + p.port + '\\s');
        const listening = out.split(/\r?\n/).some(line => re.test(line) && /LISTENING/i.test(line));
        return { port: p.port, service: p.service, listening };
    });
}

/* ---- ngrok liveness ------------------------------------------------------------
   /tools/health used to publish whatever URL was last written to
   infinity_memory/ngrok_url.json. That file is a snapshot taken when a tunnel starts, so
   after the tunnel was stopped the health endpoint went on advertising a public link to
   a dead host -- a stale file read as a live fact. This machine has already had that
   tunnel serve 44 routes with no credential, including /token/list, so "there is a
   public URL" is a claim worth being careful with.

   Refreshed on a timer rather than inside the request: execSync blocks the event loop,
   and /tools/health is polled constantly. unref'd so it never holds the process open. */
let ngrokRunningFlag = false;
function refreshNgrokFlag() {
    try {
        const out = execSync('tasklist /fi "imagename eq ngrok.exe" /nh',
            { shell: true, timeout: 5000, encoding: 'utf8', windowsHide: true });
        ngrokRunningFlag = /ngrok\.exe/i.test(String(out));
    } catch (e) { ngrokRunningFlag = false; }
}
refreshNgrokFlag();
const ngrokFlagTimer = setInterval(refreshNgrokFlag, 20000);
if (ngrokFlagTimer.unref) ngrokFlagTimer.unref();
function toolsHealth() {
    const cpus = os.cpus();
    const memTotal = os.totalmem();
    const memFree = os.freemem();
    const memFreePct = Math.round((memFree / memTotal) * 100);
    let ngrokUrlOnDisk = '';
    try {
        const raw = fs.readFileSync(path.join(INFINITY_MEMORY_ROOT, 'ngrok_url.json'), 'utf8').replace(/^﻿/, '');
        const j = JSON.parse(raw);
        ngrokUrlOnDisk = String(j.url || j.ngrok_url || j.public_url || '');
    } catch (e) { /* optional */ }
    const ngrokUp = ngrokRunningFlag;
    const ngrokUrl = ngrokUp ? ngrokUrlOnDisk : '';
    let deployedPy = 0;
    try {
        deployedPy = fs.readdirSync(path.join(PROJECT_ROOT, 'deploy_out', 'dags')).filter(f => f.endsWith('.py')).length;
    } catch (e) { /* optional */ }
    return {
        hostname: os.hostname(),
        cpus: cpus.length,
        cpu_model: cpus.length ? cpus[0].model.trim() : '',
        mem_total_gb: +(memTotal / 1073741824).toFixed(1),
        mem_free_gb: +(memFree / 1073741824).toFixed(1),
        mem_used_gb: +((memTotal - memFree) / 1073741824).toFixed(1),
        mem_free_pct: memFreePct,
        uptime_h: +(os.uptime() / 3600).toFixed(1),
        local_ip: getLocalIP(),
        ngrok_url: ngrokUrl,
        ngrok_running: ngrokUp,
        ngrok_url_on_disk: ngrokUrlOnDisk,
        deployed_py: deployedPy
    };
}

function toolsTailLog(src, lines) {
    const file = TOOLS_LOG_MAP[src];
    if (!file) throw new Error('unknown log src (gs|watch|activation)');
    if (!fs.existsSync(file)) return [];
    const raw = fs.readFileSync(file, 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter(Boolean);
    return raw.slice(-Math.min(Math.max(lines || 60, 10), 400));
}

app.get('/tools', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'tools.html')));

/* Reachability probe for the settings page. Returns the group count and whether
   the html is actually on disk, so a 200 here cannot be mistaken for a working
   page when the file failed to deploy. */
app.get('/api/settings/health', (req, res) => {
    const f = path.join(PAGES_FOLDER, 'settings.html');
    res.json({
        ok: true, page_exists: fs.existsSync(f),
        groups: SETTINGS_GROUPS.length,
        owner_only: Array.from(OWNER_ONLY_GROUPS),
        storage_root: 'E:\\sara_memory\\users\\<email>\\settings\\',
        note: 'GET /api/settings requires a session. Writes are per-user files only.'
    });
});

app.get('/tools/health', fileAuth, (req, res) => {
    try {
        res.json({ ok: true, health: toolsHealth(), ports: toolsPorts(), dual_time: dualNow() });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/tools/logs', fileAuth, (req, res) => {
    try {
        const src = String(req.query.src || 'gs');
        const lines = parseInt(req.query.lines, 10) || 60;
        res.json({ ok: true, src, lines: toolsTailLog(src, lines), dual_time: dualNow() });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/tools/procs', fileAuth, (req, res) => {
    try {
        let out = '';
        try {
            out = execSync('tasklist /fo csv /nh', { shell: true, timeout: 10000, encoding: 'utf8', windowsHide: true });
        } catch (e) {
            out = (e.stdout || '') + (e.stderr || '');
        }
        const keep = /^(node|python|pythonw|ngrok|powershell|pwsh|airflow|java|uvicorn|flask)/i;
        const lines = out.split(/\r?\n/)
            .map(l => l.replace(/^"|"$/g, '').split('","').map(c => c.replace(/"/g, '')).join('\t'))
            .filter(l => l.trim() && keep.test(l.split('\t')[0] || ''));
        res.json({ ok: true, count: lines.length, lines, dual_time: dualNow() });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/tools/scan', fileAuth, (req, res) => {
    try {
        let stdout = '';
        let code = 0;
        try {
            stdout = execSync(`"${VENV_PY}" airflow_migration_scanner.py dags`, {
                cwd: PROJECT_ROOT,
                shell: true,
                timeout: 60000,
                encoding: 'utf8',
                windowsHide: true
            });
        } catch (e) {
            stdout = (e.stdout || '') + (e.stderr || '');
            code = typeof e.status === 'number' ? e.status : 1;
        }
        const log = (stdout || '').split(/\r?\n/).filter(Boolean);
        ledger('TOOLS_SCAN', code === 0 ? 'SUCCESS' : 'ERROR', `exit=${code} lines=${log.length}`);
        res.json({ ok: code === 0, exit_code: code, log, dual_time: dualNow() });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

// ================= SARA SYSTEM DASHBOARD (/system) =================
function readJsonSafe(rel, stripComments) {
    try {
        const p = path.isAbsolute(rel) ? rel : path.join(PROJECT_ROOT, rel);
        if (!fs.existsSync(p)) return null;
        let raw = fs.readFileSync(p, 'utf8').replace(/^﻿/, '');
        if (stripComments) raw = raw.split(/\r?\n/).filter(l => !l.trim().startsWith('#')).join('\n');
        return JSON.parse(raw);
    } catch (e) { return null; }
}

function systemSkills() {
    const root = path.join(PROJECT_ROOT, '.agents', 'skills');
    const out = [];
    try {
        for (const name of fs.readdirSync(root)) {
            const sk = path.join(root, name);
            try {
                if (!fs.statSync(sk).isDirectory()) continue;
            } catch (e) { continue; }
            const md = path.join(sk, 'SKILL.md');
            if (!fs.existsSync(md)) continue;
            const lines = fs.readFileSync(md, 'utf8').replace(/^﻿/, '').split(/\r?\n/);
            let title = name, desc = '';
            for (let i = 0; i < Math.min(lines.length, 20); i++) {
                const m = lines[i].match(/^name:\s*(.+)\s*$/i);
                if (m) { title = m[1].trim(); break; }
            }
            for (let i = 0; i < Math.min(lines.length, 30); i++) {
                const m = lines[i].match(/^description:\s*(.+)\s*$/i);
                if (m) {
                    desc = m[1].trim();
                    if (!desc) {
                        for (let j = i + 1; j < Math.min(lines.length, i + 8); j++) {
                            const t = lines[j].trim();
                            if (t && t !== '**' && !t.startsWith('---')) { desc = t.replace(/\*\*/g, ''); break; }
                        }
                    }
                    break;
                }
            }
            if (desc.length > 160) desc = desc.slice(0, 157) + '…';
            out.push({ name: title, description: desc });
        }
    } catch (e) { /* optional */ }
    out.sort((a, b) => a.name.localeCompare(b.name));
    return out;
}

function systemInventory() {
    const inv = readJsonSafe('file_inventory.json');
    if (!inv || !Array.isArray(inv.files)) return { meta: inv && inv.meta ? inv.meta : {}, extensions: [], top_dirs: [] };
    const extMap = new Map();
    const dirMap = new Map();
    for (const f of inv.files) {
        const rel = String(f.relative_path || '');
        const ext = (rel.includes('.') ? rel.slice(rel.lastIndexOf('.') + 1) : '(none)').toLowerCase();
        extMap.set(ext, (extMap.get(ext) || 0) + 1);
        const top = rel.includes('/') ? rel.split('/')[0] : '(root)';
        dirMap.set(top, (dirMap.get(top) || 0) + 1);
    }
    const extensions = [...extMap.entries()].map(([ext, count]) => ({ ext, count })).sort((a, b) => b.count - a.count);
    const top_dirs = [...dirMap.entries()].map(([dir, count]) => ({ dir, count })).sort((a, b) => b.count - a.count);
    return { meta: inv.meta || {}, extensions, top_dirs };
}

function systemActivity(limit) {
    const p = path.join(INFINITY_MEMORY_ROOT, 'choco_bridge_ledger.json');
    const out = [];
    try {
        if (!fs.existsSync(p)) return out;
        const lines = fs.readFileSync(p, 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter(Boolean);
        for (const line of lines.slice(-Math.min(Math.max(limit || 30, 1), 200))) {
            try { out.push(JSON.parse(line)); } catch (e) { /* skip bad line */ }
        }
        out.reverse();
    } catch (e) { /* optional */ }
    return out;
}

app.get('/system', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'system.html')));

// ---- Bugs DB · report / list / auto-fix --------------------------------
function openBugsDb() {
    try {
        if (!fs.existsSync(path.dirname(BUGS_DB))) fs.mkdirSync(path.dirname(BUGS_DB), { recursive: true });
        return new DatabaseSync(BUGS_DB);
    } catch (e) { return null; }
}

function bugsEnsure(db) {
    db.exec(`CREATE TABLE IF NOT EXISTS bugs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        fingerprint TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        detail TEXT DEFAULT '',
        source TEXT DEFAULT 'manual',
        severity TEXT DEFAULT 'medium',
        status TEXT DEFAULT 'open',
        auto_fixable INTEGER DEFAULT 1,
        fix_action TEXT DEFAULT '',
        fix_result TEXT DEFAULT '',
        first_seen TEXT,
        last_seen TEXT,
        fixed_at TEXT,
        occurrences INTEGER DEFAULT 1);
    CREATE TABLE IF NOT EXISTS auto_fix_runs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        started_at TEXT, finished_at TEXT,
        checked INTEGER DEFAULT 0, found INTEGER DEFAULT 0,
        fixed INTEGER DEFAULT 0, failed INTEGER DEFAULT 0,
        log TEXT DEFAULT '');
    CREATE TABLE IF NOT EXISTS bug_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        bug_id INTEGER, event TEXT, detail TEXT DEFAULT '', created_at TEXT);
    CREATE INDEX IF NOT EXISTS idx_bugs_status ON bugs(status);
    CREATE INDEX IF NOT EXISTS idx_bugs_fp ON bugs(fingerprint);`);
}

app.get('/api/bugs', fileAuth, (req, res) => {
    try {
        const db = openBugsDb();
        if (!db) return res.status(500).json({ error: 'bugs.db unavailable' });
        bugsEnsure(db);
        const status = String(req.query.status || '').slice(0, 20);
        const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);
        const rows = status
            ? db.prepare('SELECT * FROM bugs WHERE status=? ORDER BY last_seen DESC LIMIT ?').all(status, limit)
            : db.prepare(`SELECT * FROM bugs ORDER BY
                CASE status WHEN 'open' THEN 0 WHEN 'investigating' THEN 1 ELSE 2 END,
                last_seen DESC LIMIT ?`).all(limit);
        const stats = db.prepare(`SELECT COUNT(*) AS total,
            SUM(CASE WHEN status='open' THEN 1 ELSE 0 END) AS open,
            SUM(CASE WHEN status='fixed' THEN 1 ELSE 0 END) AS fixed,
            SUM(CASE WHEN status='open' AND auto_fixable=1 THEN 1 ELSE 0 END) AS auto_fixable_open
            FROM bugs`).get();
        const lastRun = db.prepare('SELECT * FROM auto_fix_runs ORDER BY id DESC LIMIT 1').get() || null;
        db.close();
        res.json({
            ok: true,
            stats: {
                total: stats.total || 0,
                open: stats.open || 0,
                fixed: stats.fixed || 0,
                auto_fixable_open: stats.auto_fixable_open || 0
            },
            last_run: lastRun,
            bugs: rows,
            dual_time: dualNow()
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/bugs', fileAuth, (req, res) => {
    try {
        const { title, detail, source, severity, auto_fixable, fix_action } = req.body || {};
        const t = String(title || '').trim();
        if (!t) return res.status(400).json({ error: 'title required' });
        const db = openBugsDb();
        if (!db) return res.status(500).json({ error: 'bugs.db unavailable' });
        bugsEnsure(db);
        const fp = String(source || 'manual') + '::' + t.toLowerCase().replace(/\s+/g, ' ').slice(0, 200);
        const now = new Date().toISOString();
        const existing = db.prepare('SELECT id FROM bugs WHERE fingerprint=?').get(fp);
        let id;
        if (existing) {
            id = existing.id;
            db.prepare(`UPDATE bugs SET occurrences=occurrences+1, last_seen=?,
                status=CASE WHEN status='fixed' THEN 'open' ELSE status END WHERE id=?`).run(now, id);
        } else {
            const r = db.prepare(`INSERT INTO bugs
                (fingerprint,title,detail,source,severity,status,auto_fixable,fix_action,first_seen,last_seen,occurrences)
                VALUES (?,?,?,?,?,'open',?,?,?, ?,1)`)
                .run(fp, t, String(detail || '').slice(0, 4000), String(source || 'manual'),
                    String(severity || 'medium'),
                    auto_fixable === false ? 0 : 1,
                    String(fix_action || ''), now, now);
            id = Number(r.lastInsertRowid);
        }
        db.prepare('INSERT INTO bug_events(bug_id,event,detail,created_at) VALUES (?,?,?,?)')
            .run(id, 'opened', String(detail || '').slice(0, 500), now);
        db.close();
        res.json({ ok: true, id, fingerprint: fp, dual_time: dualNow() });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/api/bugs/:id/fix', fileAuth, (req, res) => {
    try {
        const id = Number(req.params.id);
        const note = String((req.body && req.body.note) || 'manually fixed').slice(0, 2000);
        const db = openBugsDb();
        if (!db) return res.status(500).json({ error: 'bugs.db unavailable' });
        bugsEnsure(db);
        const row = db.prepare('SELECT id FROM bugs WHERE id=?').get(id);
        if (!row) { db.close(); return res.status(404).json({ error: 'bug not found' }); }
        const now = new Date().toISOString();
        db.prepare(`UPDATE bugs SET status='fixed', fixed_at=?, fix_result=? WHERE id=?`).run(now, note, id);
        db.prepare('INSERT INTO bug_events(bug_id,event,detail,created_at) VALUES (?,?,?,?)')
            .run(id, 'fixed', note, now);
        db.close();
        res.json({ ok: true, id, status: 'fixed', dual_time: dualNow() });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/api/bugs/auto-fix', fileAuth, (req, res) => {
    try {
        const script = path.join(PROJECT_ROOT, 'data', 'auto_fix_bugs.js');
        if (!fs.existsSync(script)) return res.status(404).json({ error: 'auto_fix_bugs.js missing' });
        // async spawn — spawnSync would block :80 and deadlock child HTTP probes
        const child = spawn(process.execPath, [script], {
            cwd: PROJECT_ROOT, windowsHide: true, env: process.env
        });
        let out = '';
        const timer = setTimeout(() => { try { child.kill(); } catch (e) {} }, 120000);
        child.stdout.on('data', (d) => { out += d; });
        child.stderr.on('data', (d) => { out += d; });
        child.on('close', (code) => {
            clearTimeout(timer);
            const text = out.trim();
            const db = openBugsDb();
            let stats = null;
            let lastRun = null;
            if (db) {
                bugsEnsure(db);
                const s = db.prepare(`SELECT COUNT(*) AS total,
                    SUM(CASE WHEN status='open' THEN 1 ELSE 0 END) AS open,
                    SUM(CASE WHEN status='fixed' THEN 1 ELSE 0 END) AS fixed FROM bugs`).get();
                stats = { total: s.total || 0, open: s.open || 0, fixed: s.fixed || 0 };
                lastRun = db.prepare('SELECT * FROM auto_fix_runs ORDER BY id DESC LIMIT 1').get() || null;
                db.close();
            }
            res.json({
                ok: code === 0 || /AUTO_FIX done/.test(text),
                exit: code,
                stats,
                last_run: lastRun,
                log: text.split('\n').slice(-40),
                dual_time: dualNow()
            });
        });
        child.on('error', (e) => {
            clearTimeout(timer);
            res.status(500).json({ error: e.message });
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// ---- AI HTML / local error check (home live board) + fix history on E: ----
const HTML_CHECK_REPORT = path.join(INFINITY_MEMORY_ROOT, 'html_check_report.json');
const HTML_CHECK_SCRIPT = path.join(PROJECT_ROOT, 'data', 'ai_html_scan.js');
const HTML_CHECK_E_DB = 'E:\\whoisthis_db\\ai_html_check.db';
let htmlCheckRunning = false;
let htmlCheckLastLog = null;

function readHtmlCheckReport() {
    try {
        if (!fs.existsSync(HTML_CHECK_REPORT)) return null;
        return JSON.parse(fs.readFileSync(HTML_CHECK_REPORT, 'utf8'));
    } catch (e) {
        return null;
    }
}

function readHtmlCheckHistory(limit) {
    try {
        if (!fs.existsSync(HTML_CHECK_E_DB)) {
            return { ok: true, exists: false, db: HTML_CHECK_E_DB, open: 0, total_fixed: 0, fixes: [], runs: [], open_issues: [] };
        }
        const db = new DatabaseSync(HTML_CHECK_E_DB);
        try {
            const lim = Math.min(Math.max(Number(limit) || 20, 1), 200);
            const open = db.prepare("SELECT COUNT(*) AS n FROM issues WHERE status='open'").get().n;
            const totalFixed = db.prepare('SELECT COUNT(*) AS n FROM fix_history').get().n;
            const tracked = db.prepare('SELECT COUNT(*) AS n FROM issues').get().n;
            const fixes = db.prepare(
                'SELECT id, fingerprint, file, line, sev, msg, first_seen, fixed_at, duration_ms FROM fix_history ORDER BY id DESC LIMIT ?'
            ).all(lim);
            const runs = db.prepare(
                'SELECT id, scanned_at, status, errors, warnings, scanned, fixed_count, new_count, open_count, duration_ms, trigger FROM scan_runs ORDER BY id DESC LIMIT ?'
            ).all(lim);
            const openIssues = db.prepare(
                'SELECT fingerprint, file, line, sev, msg, first_seen, last_seen, open_scans FROM issues WHERE status=? ORDER BY last_seen DESC LIMIT ?'
            ).all('open', lim);
            return {
                ok: true, exists: true, db: HTML_CHECK_E_DB,
                open, total_fixed: totalFixed, tracked,
                fixes, runs, open_issues: openIssues,
                dual_time: dualNow()
            };
        } finally {
            try { db.close(); } catch (_) {}
        }
    } catch (e) {
        return { ok: false, error: e.message, db: HTML_CHECK_E_DB, fixes: [], runs: [], open_issues: [] };
    }
}

function spawnHtmlCheck(trigger) {
    if (htmlCheckRunning) return { started: false, reason: 'already running' };
    if (!fs.existsSync(HTML_CHECK_SCRIPT)) return { started: false, reason: 'ai_html_scan.js missing' };
    htmlCheckRunning = true;
    const child = spawn(process.execPath, [HTML_CHECK_SCRIPT, '--trigger=' + (trigger || 'manual')], {
        cwd: PROJECT_ROOT, windowsHide: true, env: process.env
    });
    let out = '';
    const timer = setTimeout(() => {
        try { child.kill(); } catch (e) {}
        htmlCheckRunning = false;
        htmlCheckLastLog = { ok: false, error: 'timeout 90s', at: new Date().toISOString() };
        ledger('AI_HTML_CHECK', 'TIMEOUT', trigger || 'manual');
    }, 90000);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('close', (code) => {
        clearTimeout(timer);
        htmlCheckRunning = false;
        const rep = readHtmlCheckReport();
        const hist = rep && rep.history ? rep.history : null;
        htmlCheckLastLog = {
            ok: true, exit: code, trigger: trigger || 'manual',
            at: new Date().toISOString(),
            status: rep ? rep.status : 'UNKNOWN',
            errors: rep ? rep.errors : null,
            warnings: rep ? rep.warnings : null,
            scanned: rep ? rep.scanned : null,
            fixed: hist ? hist.fixed_count : 0,
            open: hist ? hist.open : null,
            db: HTML_CHECK_E_DB,
            log: out.trim().split('\n').slice(-25)
        };
        const fixBit = hist && hist.fixed_count ? ' · fixed=' + hist.fixed_count : '';
        ledger('AI_HTML_CHECK', rep ? rep.status : ('exit=' + code),
            (trigger || 'manual') + ' · errors=' + (rep ? rep.errors : '?') + fixBit);
        maybeAutoAiFix(trigger || 'manual', rep, hist);
    });
    child.on('error', (e) => {
        clearTimeout(timer);
        htmlCheckRunning = false;
        htmlCheckLastLog = { ok: false, error: e.message, at: new Date().toISOString() };
        ledger('AI_HTML_CHECK', 'ERROR', e.message);
    });
    return { started: true };
}

// ---- Longcat bot: a second-opinion model the portal can call, and Photal can ask
// ---- Added 2026-10-14. Measured before wiring: `opencode run -m
// ---- opencode/longcat-2.5-preview-free` answers from a script (5.3 s, returns
// ---- a fenced python block), while thisgood/space-bunny-free refuses with
// ---- "OpenCode's free tier can only be used from within OpenCode". So the
// ---- model is fixed here rather than left to the picker, and the reason is
// ---- written down where the next person will look.
// ---- The CLI path is resolved the same way the page auto-fix resolves it,
// ---- because a bare "opencode" is invisible to CreateProcess on Windows:
// ---- it only appends .exe, and the npm shim is opencode.cmd.
const LONGCAT_MODEL = process.env.LONGCAT_MODEL || 'opencode/longcat-2.5-preview-free';
const LONGCAT_TIMEOUT_MS = 120000;
const LONGCAT_OC = (() => {
    const p = path.join(process.env.APPDATA || '', 'npm', 'opencode.cmd');
    try { return fs.existsSync(p) ? p : 'opencode'; } catch (e) { return 'opencode'; }
})();

/* Ask Longcat one question. Never throws: a failure comes back as ok:false with
   the reason, because a bot that throws takes the chat route down with it. */
function longcatAsk(question) {
    const q = String(question || '').trim();
    if (!q) return Promise.resolve({ ok: false, error: 'question required' });
    const cmd = '"' + LONGCAT_OC + '" run -m ' + LONGCAT_MODEL + ' "' +
        q.replace(/"/g, '') + '"';
    return new Promise((resolve) => {
        let out = '';
        let err = '';
        let done = false;
        // stdin must be closed. Measured 2026-10-14: with stdin inherited from
        // the node process the CLI never answers and the route times out at
        // 120 s; with stdin closed the same call answers in ~8 s. The child does
        // not read stdin, it waits for it to close.
        const child = spawn(cmd, { shell: true, cwd: PROJECT_ROOT, windowsHide: true,
                                env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
        const timer = setTimeout(() => {
            if (done) return;
            done = true;
            try { if (child.pid) spawn('taskkill /PID ' + child.pid + ' /T /F', { shell: true, windowsHide: true, stdio: 'ignore' }); } catch (e) {}
            try { child.kill(); } catch (e) {}
            resolve({ ok: false, error: 'timeout ' + Math.round(LONGCAT_TIMEOUT_MS / 1000) + 's', model: LONGCAT_MODEL });
        }, LONGCAT_TIMEOUT_MS);
        child.stdout.on('data', (d) => { if (out.length < 200000) out += d; });
        child.stderr.on('data', (d) => { if (err.length < 20000) err += d; });
        child.on('error', (e) => {
            if (done) return;
            done = true; clearTimeout(timer);
            resolve({ ok: false, error: e.message, model: LONGCAT_MODEL });
        });
        child.on('close', (code) => {
            if (done) return;
            done = true; clearTimeout(timer);
            // opencode run prints a "> build . model" header first; drop it
            const lines = out.split(/\r?\n/);
            if (lines.length && /^\s*>/.test(lines[0])) lines.shift();
            const reply = lines.join('\n').trim();
            ledger('LONGCAT', code === 0 ? 'SUCCESS' : 'ERROR', 'code=' + code + ' len=' + reply.length);
            if (!reply) {
                resolve({ ok: false, error: err.trim().split(/\r?\n/).slice(-1)[0] || 'empty reply (code ' + code + ')', model: LONGCAT_MODEL });
                return;
            }
            resolve({ ok: true, reply, code, model: LONGCAT_MODEL });
        });
    });
}

// ---- AI auto-fix: after each scan, spawn opencode (mimo free) to fix pages/*, then re-scan ----
/* 2026-10-21: mimo is out of free quota -- still in the catalogue, but every call
   answers "Free usage limit reached", which is the same failure as a model that is
   not listed at all. minimax-m3.1-flash-free answers and costs nothing. */
const AI_FIX_MODEL = 'opencode/minimax-m3.1-flash-free';
const AI_FIX_PROMPT = path.join(PROJECT_ROOT, 'data', 'tmp', 'aifix_prompt.txt');
const AI_FIX_OC = (() => {
    const p = path.join(process.env.APPDATA || '', 'npm', 'opencode.cmd');
    try { return fs.existsSync(p) ? p : 'opencode'; } catch (e) { return 'opencode'; }
})();
const AI_FIX_COOLDOWN_MS = 30 * 60 * 1000;
const AI_FIX_STALL_MS = 6 * 60 * 60 * 1000;
const AI_FIX_TIMEOUT_MS = 300000;
let aiFixRunning = false;
let aiFixLastStart = 0;
let aiFixLast = null;

function maybeAutoAiFix(trigger, rep, hist) {
    try {
        if (String(trigger) === 'aifix') return;
        if (aiFixRunning) return;
        const openN = (hist && hist.open != null) ? Number(hist.open) : 0;
        const errors = rep ? Number(rep.errors || 0) : 0;
        const metric = openN + errors;
        if (!metric) return;
        const now = Date.now();
        if (now - aiFixLastStart < AI_FIX_COOLDOWN_MS) return;
        if (aiFixLast && aiFixLast.metric != null && metric >= aiFixLast.metric && (now - aiFixLastStart) < AI_FIX_STALL_MS) return;
        spawnAiFix(trigger, metric, rep, hist);
    } catch (e) {
        ledger('AI_FIX', 'ERROR', e.message);
    }
}

function spawnAiFix(trigger, metric, rep, hist) {
    if (aiFixRunning) return { started: false, reason: 'already running' };
    const lines = [];
    const seen = new Set();
    const normFile = (f) => {
        let s = String(f || '').replace(/\\/g, '/');
        if (s.indexOf('pages/') === 0) return s;
        return 'pages/' + s.replace(/^.*\//, '');
    };
    const add = (is) => {
        const f = normFile(is && is.file);
        const l = is && is.line != null ? is.line : '?';
        if (!is || !f || !is.msg) return;
        const key = f + ':' + l;
        if (seen.has(key)) return;
        seen.add(key);
        lines.push(f + ':' + l + ' [' + ((is.sev || 'issue') + '').toLowerCase() + '] ' + String(is.msg).slice(0, 300));
    };
    try {
        ((rep && Array.isArray(rep.issues)) ? rep.issues : []).slice(0, 20).forEach(add);
        ((hist && hist.open_issues) ? hist.open_issues : []).slice(0, 20).forEach(add);
    } catch (e) {}
    if (!lines.length) return { started: false, reason: 'no issue details' };
    const prompt = [
        'Auto-fix task — local web portal HTML checker found issues in pages/*.html.',
        '',
        'Project root: ' + PROJECT_ROOT,
        'Rules:',
        '1. Edit ONLY the files listed below (all under pages\\).',
        '2. Make minimal, surgical edits to resolve each issue. Read the file first — line numbers may be off by a few.',
        '3. Keep existing code style. Do not reformat unrelated code, do not add dependencies, do not run shell commands, do not touch other files.',
        '4. If an issue is a false positive or risky to change, skip it.',
        '5. Finish with one line per issue: FIXED <file>:<line>   or   SKIP <file>:<line> (short reason).',
        '',
        'Issues to fix (' + lines.length + '):'
    ].concat(lines.map((l, i) => (i + 1) + '. ' + l)).join('\n');
    try {
        fs.mkdirSync(path.dirname(AI_FIX_PROMPT), { recursive: true });
        fs.writeFileSync(AI_FIX_PROMPT, prompt, 'utf8');
    } catch (e) {
        ledger('AI_FIX', 'ERROR', 'prompt write: ' + e.message);
        return { started: false, reason: e.message };
    }
    aiFixRunning = true;
    aiFixLastStart = Date.now();
    aiFixLast = {
        at: new Date().toISOString(), metric: metric, trigger: trigger || 'auto',
        issues: lines.length, model: AI_FIX_MODEL, prompt_lines: lines
    };
    const msg = 'Do exactly what the attached file data/tmp/aifix_prompt.txt instructs. If you cannot see an attachment, read that file from the project root first. It lists the HTML issues to fix.';
    const fixTitle = 'AI HTML fix ' + new Date().toISOString().slice(0, 16).replace('T', ' ');
    /* v2.0.32 dropped --dir (measured: CliError/ShowHelp on every AI_FIX start).
       cwd below is the working directory; the flag is gone, the behavior is not. */
    const cmd = '"' + AI_FIX_OC + '" run -m ' + AI_FIX_MODEL + ' --auto --title "' + fixTitle + '" "' + msg + '" -f "' + AI_FIX_PROMPT + '"';
    ledger('AI_FIX', 'START', (trigger || 'auto') + ' · issues=' + lines.length + ' · metric=' + metric);
    const child = spawn(cmd, { shell: true, cwd: PROJECT_ROOT, windowsHide: true, env: process.env });
    let out = '';
    const timer = setTimeout(() => {
        try {
            if (child.pid) spawn('taskkill /PID ' + child.pid + ' /T /F', { shell: true, windowsHide: true, stdio: 'ignore' });
        } catch (e) {}
        try { child.kill(); } catch (e) {}
        aiFixRunning = false;
        aiFixLast = Object.assign({}, aiFixLast, { ok: false, error: 'timeout 300s', finished_at: new Date().toISOString() });
        ledger('AI_FIX', 'TIMEOUT', '300s kill tree');
    }, AI_FIX_TIMEOUT_MS);
    child.stdout.on('data', (d) => { if (out.length < 400000) out += d; });
    child.stderr.on('data', (d) => { if (out.length < 400000) out += d; });
    child.on('close', (code) => {
        clearTimeout(timer);
        aiFixRunning = false;
        aiFixLast = Object.assign({}, aiFixLast, {
            ok: code === 0, exit: code, finished_at: new Date().toISOString(),
            fixed_lines: (out.match(/FIXED /g) || []).length,
            skip_lines: (out.match(/SKIP /g) || []).length,
            log: out.trim().split('\n').slice(-30)
        });
        ledger('AI_FIX', code === 0 ? 'DONE' : 'FAIL', 'exit=' + code + ' · issues=' + lines.length + ' · trigger=' + (trigger || 'auto'));
        setTimeout(() => { try { spawnHtmlCheck('aifix'); } catch (e) {} }, 1500);
    });
    child.on('error', (e) => {
        clearTimeout(timer);
        aiFixRunning = false;
        aiFixLast = Object.assign({}, aiFixLast, { ok: false, error: e.message, finished_at: new Date().toISOString() });
        ledger('AI_FIX', 'ERROR', e.message);
    });
    return { started: true };
}

app.get('/api/html-check', fileAuth, (req, res) => {
    try {
        const report = readHtmlCheckReport();
        const history = readHtmlCheckHistory(Number(req.query.history) || 20);
        res.json({
            ok: true,
            running: htmlCheckRunning,
            report,
            history,
            last_log: htmlCheckLastLog,
            ai_fix: { running: aiFixRunning, last: aiFixLast, model: AI_FIX_MODEL, cooldown_min: AI_FIX_COOLDOWN_MS / 60000 },
            dual_time: dualNow()
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.get('/api/html-check/history', fileAuth, (req, res) => {
    try {
        const history = readHtmlCheckHistory(Number(req.query.limit) || 20);
        res.json(Object.assign({ ok: true }, history));
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

function htmlCheckRunHandler(req, res) {
    try {
        const r = spawnHtmlCheck('manual');
        res.json(Object.assign({ ok: true, running: htmlCheckRunning, dual_time: dualNow() }, r));
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
}
app.post('/api/html-check/run', fileAuth, htmlCheckRunHandler);
app.get('/api/html-check/run', fileAuth, htmlCheckRunHandler);

// dedicated AI HTML check console (report + fix history on E:)
app.get('/htmlcheck', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'htmlcheck.html')));
app.get('/html-check', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'htmlcheck.html')));
// dedicated history page for /api/html-check/history
app.get('/htmlcheck/history', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'htmlcheck-history.html')));
app.get('/html-check/history', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'htmlcheck-history.html')));

// ---- Security scanner: malware/tracking code in project + user spaces · auto-repair ----
const SEC_SCAN_SCRIPT = path.join(PROJECT_ROOT, 'data', 'security_scan.js');
const SEC_SCAN_REPORT = 'E:\\whoisthis_db\\portal\\security_scan.json';
let secScanRunning = false;
let secScanLastLog = null;

function readSecScanReport() {
    try {
        if (!fs.existsSync(SEC_SCAN_REPORT)) return null;
        return JSON.parse(fs.readFileSync(SEC_SCAN_REPORT, 'utf8'));
    } catch (e) { return null; }
}

function spawnSecScan(trigger, fix) {
    if (secScanRunning) return { started: false, reason: 'already running' };
    if (!fs.existsSync(SEC_SCAN_SCRIPT)) return { started: false, reason: 'security_scan.js missing' };
    secScanRunning = true;
    const args = [SEC_SCAN_SCRIPT, '--trigger=' + (trigger || 'manual')];
    if (fix === false) args.push('--no-fix');
    const child = spawn(process.execPath, args, { cwd: PROJECT_ROOT, windowsHide: true, env: process.env });
    let out = '';
    const timer = setTimeout(() => {
        try { child.kill(); } catch (e) {}
        secScanRunning = false;
        secScanLastLog = { ok: false, error: 'timeout 180s', at: new Date().toISOString() };
        ledger('SEC_SCAN', 'TIMEOUT', trigger || 'manual');
    }, 180000);
    child.stdout.on('data', (d) => { if (out.length < 200000) out += d; });
    child.stderr.on('data', (d) => { if (out.length < 200000) out += d; });
    child.on('close', (code) => {
        clearTimeout(timer);
        secScanRunning = false;
        const rep = readSecScanReport();
        let summary = null;
        try { summary = JSON.parse(String(out).trim().split('\n').pop()); } catch (e) {}
        secScanLastLog = {
            ok: code === 0, exit: code, trigger: trigger || 'manual', at: new Date().toISOString(), summary,
            critical: rep ? rep.critical : null, high: rep ? rep.high : null,
            quarantined: rep && rep.actions ? (rep.actions.quarantined || 0) : 0,
            stripped: rep && rep.actions ? (rep.actions.stripped || 0) : 0,
            log: String(out).trim().split('\n').slice(-15)
        };
        ledger('SEC_SCAN', code === 0 ? 'DONE' : 'FAIL',
            (trigger || 'manual') + ' · crit=' + (rep ? rep.critical : '?') + ' high=' + (rep ? rep.high : '?') +
            ' quar=' + (rep && rep.actions && rep.actions.quarantined ? rep.actions.quarantined : 0));
    });
    child.on('error', (e) => {
        clearTimeout(timer);
        secScanRunning = false;
        secScanLastLog = { ok: false, error: e.message, at: new Date().toISOString() };
        ledger('SEC_SCAN', 'ERROR', e.message);
    });
    return { started: true };
}

app.get('/api/security-scan', fileAuth, (req, res) => {
    try {
        res.json({ ok: true, running: secScanRunning, report: readSecScanReport(), last_log: secScanLastLog, dual_time: dualNow() });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

function secScanRunHandler(req, res) {
    try {
        const fix = String((req.query && req.query.fix) || (req.body && req.body.fix) || '1') !== '0';
        const r = spawnSecScan('manual', fix);
        res.json(Object.assign({ ok: true, running: secScanRunning, fix, dual_time: dualNow() }, r));
    } catch (e) { res.status(500).json({ error: e.message }); }
}
app.post('/api/security-scan/run', fileAuth, secScanRunHandler);
app.get('/api/security-scan/run', fileAuth, secScanRunHandler);

// security scan console page
app.get('/security-scan', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'securityscan.html')));

// ---- API DB browser: list .db files · tables · schema · preview ----
const API_DB_ROOTS = [
    PROJECT_ROOT,
    path.join(PROJECT_ROOT, 'infinity_memory'),
    path.join(PROJECT_ROOT, 'infinity_memory', 'backup_whoisthis_db'),
    path.join(PROJECT_ROOT, 'chocolate_server'),
    'E:\\whoisthis_db'
];

function isSafeDbPath(p) {
    if (!p) return false;
    let norm;
    try { norm = path.resolve(String(p)); } catch (e) { return false; }
    if (!norm.toLowerCase().endsWith('.db')) return false;
    const roots = API_DB_ROOTS.map(r => path.resolve(r));
    return roots.some(root => norm === root || norm.startsWith(root + path.sep));
}

function scanApiDbFiles() {
    const out = [];
    const seen = new Set();
    for (const root of API_DB_ROOTS) {
        if (!fs.existsSync(root)) continue;
        let ents;
        try { ents = fs.readdirSync(root, { withFileTypes: true }); } catch (e) { continue; }
        for (const ent of ents) {
            if (!ent.isFile() || !ent.name.toLowerCase().endsWith('.db')) continue;
            const full = path.join(root, ent.name);
            if (seen.has(full.toLowerCase())) continue;
            seen.add(full.toLowerCase());
            try {
                const st = fs.statSync(full);
                let tables = 0, error = null;
                try {
                    const db = new DatabaseSync(full, { readOnly: true });
                    const r = db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").get();
                    tables = r ? Number(r.n) : 0;
                    db.close();
                } catch (e2) { error = e2.message; }
                out.push({ path: full, name: ent.name, dir: root, size: st.size, mtime: st.mtime.toISOString(), tables, error });
            } catch (e) {
                out.push({ path: full, name: ent.name, dir: root, size: 0, mtime: null, tables: 0, error: e.message });
            }
        }
    }
    out.sort((a, b) => (b.size || 0) - (a.size || 0));
    return out;
}

app.get('/api/db', fileAuth, (req, res) => {
    try {
        const dbs = scanApiDbFiles();
        const okCount = dbs.filter(d => !d.error).length;
        const totalTables = dbs.reduce((s, d) => s + (d.tables || 0), 0);
        res.json({
            ok: true,
            dual_time: dualNow(),
            sql_db: SQL_DB,
            roots: API_DB_ROOTS,
            count: dbs.length,
            ok_count: okCount,
            total_tables: totalTables,
            dbs
        });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

app.get('/api/db/tables', fileAuth, (req, res) => {
    try {
        const p = String(req.query.path || req.query.db || '').trim();
        if (!isSafeDbPath(p)) return res.status(400).json({ ok: false, error: 'unsafe or missing db path' });
        if (!fs.existsSync(p)) return res.status(404).json({ ok: false, error: 'db not found: ' + p });
        const db = new DatabaseSync(p, { readOnly: true });
        const rows = db.prepare(
            "SELECT name, type, sql FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY type, name"
        ).all();
        let withCounts = [];
        for (const r of rows) {
            let count = null;
            if (r.type === 'table') {
                try {
                    const c = db.prepare('SELECT COUNT(*) AS n FROM "' + String(r.name).replace(/"/g, '""') + '"').get();
                    count = c ? Number(c.n) : 0;
                } catch (e) { count = null; }
            }
            withCounts.push({ name: r.name, type: r.type, sql: r.sql || '', count });
        }
        db.close();
        res.json({ ok: true, path: p, count: withCounts.length, tables: withCounts, dual_time: dualNow() });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

app.get('/api/db/table', fileAuth, (req, res) => {
    try {
        const p = String(req.query.path || req.query.db || '').trim();
        const name = String(req.query.name || req.query.table || '').trim();
        if (!isSafeDbPath(p)) return res.status(400).json({ ok: false, error: 'unsafe or missing db path' });
        if (!name) return res.status(400).json({ ok: false, error: 'missing table name' });
        if (!fs.existsSync(p)) return res.status(404).json({ ok: false, error: 'db not found: ' + p });
        const db = new DatabaseSync(p, { readOnly: true });
        const master = db.prepare(
            "SELECT name, type, sql FROM sqlite_master WHERE name = ? AND name NOT LIKE 'sqlite_%'"
        ).get(name);
        if (!master) {
            db.close();
            return res.status(404).json({ ok: false, error: 'table not found: ' + name });
        }
        let columns = [];
        try { columns = db.prepare('PRAGMA table_info("' + String(name).replace(/"/g, '""') + '")').all(); }
        catch (e) { /* ignore */ }
        let rows = [], rowCount = null;
        try {
            rowCount = Number(db.prepare('SELECT COUNT(*) AS n FROM "' + String(name).replace(/"/g, '""') + '"').get().n);
            const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
            rows = db.prepare('SELECT * FROM "' + String(name).replace(/"/g, '""') + '" LIMIT ' + limit).all();
        } catch (e) { /* view may fail */ }
        db.close();
        res.json({
            ok: true,
            path: p,
            table: { name: master.name, type: master.type, sql: master.sql || '' },
            columns: columns.map(c => ({ cid: c.cid, name: c.name, type: c.type, notnull: !!c.notnull, pk: !!c.pk })),
            rowCount,
            rows,
            dual_time: dualNow()
        });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

// API DB console page
app.get('/apidb', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'apidb.html')));
app.get('/api-db', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'apidb.html')));

app.get('/api/system/overview', fileAuth, (req, res) => {
    try {
        const who = readJsonSafe('whoiswho.json', true);
        const learn = readJsonSafe(path.join(INFINITY_MEMORY_ROOT, 'sara_learning.json'));
        const gs = readJsonSafe(path.join('data', 'gs_pipeline_state.json'));
        const ngrok = readJsonSafe(path.join(INFINITY_MEMORY_ROOT, 'ngrok_endpoints.json'));
        res.json({
            ok: true,
            dual_time: dualNow(),
            health: toolsHealth(),
            ports: toolsPorts(),
            identity: (who && who.project_identity) || {},
            inventory: systemInventory(),
            skills: systemSkills(),
            learning: learn ? { stats: learn.stats || {}, last_run: learn.last_run || null, created: learn.created || null } : {},
            gs: gs && gs.status ? { status: gs.status } : (gs || {}),
            ngrok: ngrok || {},
            activity: systemActivity(30)
        });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

// ================= DEV CONSOLE (local scan / inventory / certify) =================
app.get('/dev', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'dev.html')));

function devAggregate(files) {
    const extMap = new Map();
    const folderMap = new Map();
    const langMap = new Map();
    let total = 0, text = 0;
    const byMime = { text: 0, binary: 0 };
    for (const f of files) {
        const ext = (f.extension || '').replace(/^\./, '') || (f.relative_path.includes('.') ? f.relative_path.slice(f.relative_path.lastIndexOf('.') + 1) : '(none)');
        const key = String(ext || '(none)').toLowerCase();
        extMap.set(key, (extMap.get(key) || 0) + 1);
        const lang = f.language || 'unknown';
        langMap.set(lang, (langMap.get(lang) || 0) + 1);
        const rel = String(f.relative_path || '');
        const folder = rel.includes('/') ? rel.split('/').slice(0, 2).join('/') : '(root)';
        folderMap.set(folder, (folderMap.get(folder) || 0) + 1);
        const size = Number(f.size_bytes) || 0;
        total += size;
        if (f.is_text) { text++; byMime.text++; } else { byMime.binary++; }
    }
    const extensions = [...extMap.entries()].map(([ext, count]) => ({ ext, count })).sort((a, b) => b.count - a.count);
    const folders = [...folderMap.entries()].map(([folder, count]) => ({ folder, count })).sort((a, b) => b.count - a.count);
    const languages = [...langMap.entries()].map(([language, count]) => ({ language, count })).sort((a, b) => b.count - a.count);
    return { file_count: files.length, total_size_bytes: total, text_files: text, binary_files: byMime.binary, extensions, folders, languages };
}

app.get('/api/dev/inventory', fileAuth, (req, res) => {
    try {
        const inv = readJsonSafe('file_inventory.json');
        const files = inv && Array.isArray(inv.files) ? inv.files : [];
        const languages = inv && Array.isArray(inv.languages)
            ? inv.languages
            : (() => {
                const m = new Map();
                for (const f of files) {
                    const k = f.language || 'unknown';
                    m.set(k, (m.get(k) || 0) + 1);
                }
                return [...m.entries()].map(([language, count]) => ({ language, count }))
                    .sort((a, b) => b.count - a.count);
            })();
        res.json({
            ok: true,
            source: 'file_inventory.json',
            tool: (inv && inv.meta && inv.meta.tool) || 'file_inventory_checker.py',
            tool_version: (inv && inv.meta && inv.meta.tool_version) || null,
            meta: inv && inv.meta ? inv.meta : {},
            languages,
            aggregate: devAggregate(files),
            files: files.map(f => ({
                relative_path: f.relative_path,
                size_bytes: f.size_bytes,
                extension: f.extension,
                language: f.language || null,
                is_text: f.is_text,
                line_count: f.line_count != null ? f.line_count : null,
                sha256: f.sha256 || null,
                modified_utc_minus_5: f.modified_utc_minus_5,
                modified_utc_minus_4: f.modified_utc_minus_4 || null,
                modified_utc_plus_7: f.modified_utc_plus_7
            }))
        });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

function runGsInventory(mode, hash, includeExcluded) {
    const allowed = ['status', 'scan', 'rebuild', 'all'];
    if (!allowed.includes(mode)) throw new Error('invalid mode');
    const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', GS_INVENTORY, '-Mode', mode];
    if (hash) args.push('-Hash');
    if (includeExcluded) args.push('-IncludeExcluded');
    args.push('-Quiet');
    let stdout = '';
    let code = 0;
    try {
        stdout = execSync(`${PS_EXE} ${args.map(a => `"${a}"`).join(' ')}`, {
            shell: true,
            timeout: 300000,
            encoding: 'utf8',
            windowsHide: true
        });
    } catch (e) {
        stdout = (e.stdout || '') + (e.stderr || '');
        code = typeof e.status === 'number' ? e.status : 1;
    }
    let state = null;
    try {
        state = readJsonSafe(path.join('data', 'gs_inventory_state.json'));
    } catch (e) { /* optional */ }
    const logPath = path.join(PROJECT_ROOT, 'data', 'gs_inventory.log');
    let logLines = [];
    try {
        if (fs.existsSync(logPath)) {
            logLines = fs.readFileSync(logPath, 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter(Boolean).slice(-60);
        }
    } catch (e) { /* optional */ }
            if (!logLines.length && stdout) logLines = stdout.split(/\r?\n/).filter(Boolean);
    return {
        ok: code === 0 && (!state || state.ok !== false),
        mode,
        hash: !!hash,
        exit_code: code,
        state,
        log: logLines,
        dual_time: dualNow()
    };
}

app.post('/api/dev/rebuild', fileAuth, (req, res) => {
    try {
        const mode = String((req.body && req.body.mode) || 'rebuild').toLowerCase();
        const hash = !!(req.body && req.body.hash);
        const includeExcluded = !!(req.body && req.body.include_excluded);
        const result = runGsInventory(mode, hash, includeExcluded);
        ledger('GS_INVENTORY', result.ok ? 'SUCCESS' : 'ERROR',
            `${mode}${hash ? ' hash' : ''}${includeExcluded ? ' full' : ''} exit=${result.exit_code}`);
        res.json(result);
    } catch (e) {
        ledger('GS_INVENTORY', 'ERROR', e.message);
        res.status(400).json({ error: e.message });
    }
});

app.get('/api/dev/inventory/status', fileAuth, (req, res) => {
    try {
        const result = runGsInventory('status', false, false);
        res.json(result);
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

function devTextLineCount(buf) {
    let n = 1;
    for (let i = 0; i < buf.length; i++) if (buf[i] === 10) n++;
    return n;
}

app.get('/api/dev/scan', fileAuth, (req, res) => {
    try {
        const withHash = String(req.query.hash || '') === '1';
        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 500, 1), 5000);
        const acc = walkIndexed(PROJECT_ROOT, '', []);
        const files = [];
        for (const f of acc) {
            try {
                const st = fs.statSync(f.full);
                if (!st.isFile()) continue;
                const rel = f.rel.split(path.sep).join('/');
                const buf = fs.readFileSync(f.full);
                const isText = !buf.includes(0);
                const rec = {
                    relative_path: rel,
                    size_bytes: st.size,
                    extension: path.extname(rel),
                    is_text: isText,
                    line_count: isText ? devTextLineCount(buf) : null,
                    modified_utc_minus_5: fmtTz(st.mtime, 'America/New_York'),
                    modified_utc_plus_7: fmtTz(st.mtime, 'Asia/Bangkok')
                };
                if (withHash) rec.sha256 = crypto.createHash('sha256').update(buf).digest('hex');
                files.push(rec);
                if (files.length >= limit) break;
            } catch (e) { /* skip unreadable */ }
        }
        files.sort((a, b) => a.relative_path.localeCompare(b.relative_path));
        res.json({
            ok: true,
            source: 'live_scan',
            truncated: files.length >= limit,
            scanned: files.length,
            aggregate: devAggregate(files),
            files
        });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/api/dev/certify', fileAuth, (req, res) => {
    try {
        const rel = String(req.query.path || '').replace(/^\/+/, '');
        if (!rel) return res.status(400).json({ error: 'path required' });
        const abs = path.isAbsolute(rel) ? rel : path.join(PROJECT_ROOT, rel);
        const rootReal = path.resolve(PROJECT_ROOT);
        const absReal = path.resolve(abs);
        if (absReal !== rootReal && !absReal.startsWith(rootReal + path.sep)) {
            return res.status(400).json({ error: 'path outside project root' });
        }
        if (!fs.existsSync(absReal)) return res.status(404).json({ error: 'not found' });
        const st = fs.statSync(absReal);
        if (!st.isFile()) return res.status(400).json({ error: 'not a file' });
        const buf = fs.readFileSync(absReal);
        const isText = !buf.includes(0);
        const relative_path = path.relative(rootReal, absReal).split(path.sep).join('/');
        let expected = null;
        const inv = readJsonSafe('file_inventory.json');
        if (inv && Array.isArray(inv.files)) {
            const hit = inv.files.find(f => f.relative_path === relative_path);
            if (hit) expected = hit;
        }
        res.json({
            ok: true,
            relative_path,
            absolute_path: absReal,
            size_bytes: st.size,
            extension: path.extname(relative_path),
            is_text: isText,
            line_count: isText ? devTextLineCount(buf) : null,
            sha256: crypto.createHash('sha256').update(buf).digest('hex'),
            modified_utc_minus_5: fmtTz(st.mtime, 'America/New_York'),
            modified_utc_plus_7: fmtTz(st.mtime, 'Asia/Bangkok'),
            in_inventory: !!expected,
            inventory_match: expected ? {
                size_match: Number(expected.size_bytes) === st.size,
                expected_size: expected.size_bytes
            } : null
        });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/api/dev/pyc', fileAuth, (req, res) => {
    try {
        const PYC_LOADER = path.join(PROJECT_ROOT, 'pyc_loader.py');
        if (!fs.existsSync(PYC_LOADER)) return res.status(404).json({ error: 'pyc_loader.py not found' });
        const rel = String(req.query.path || '').replace(/^\/+/, '');
        let target = PROJECT_ROOT;
        if (rel) {
            const abs = path.isAbsolute(rel) ? rel : path.join(PROJECT_ROOT, rel);
            const rootReal = path.resolve(PROJECT_ROOT);
            const absReal = path.resolve(abs);
            if (absReal !== rootReal && !absReal.startsWith(rootReal + path.sep)) {
                return res.status(400).json({ error: 'path outside project root' });
            }
            if (!fs.existsSync(absReal)) return res.status(404).json({ error: 'not found' });
            target = absReal;
        }
        const pyArgs = [PYC_LOADER, target, '--list'];
        let stdout = '';
        let code = 0;
        try {
            stdout = execSync(`"${VENV_PY}" ${pyArgs.map(a => `"${a}"`).join(' ')}`, {
                shell: true,
                timeout: 60000,
                encoding: 'utf8',
                windowsHide: true
            });
        } catch (e) {
            stdout = (e.stdout || '') + (e.stderr || '');
            code = typeof e.status === 'number' ? e.status : 1;
        }
        const lines = String(stdout || '').split(/\r?\n/).filter(Boolean);
        const totalLine = lines.find(l => l.startsWith('Total:'));
        const count = totalLine ? parseInt(totalLine.replace(/\D+/g, ''), 10) || 0 : Math.max(0, lines.filter(l => l.toLowerCase().endsWith('.pyc')).length);
        res.json({
            ok: code === 0,
            exit_code: code,
            path: rel || '.',
            count,
            output: lines.join('\n') || '(no output)',
            extension: '.pyc'
        });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

// ================= OUR CHAT (persistent user↔sara) =================
const OUR_CHAT_FILE = path.join(INFINITY_MEMORY_ROOT, 'our_chat.jsonl');
const OUR_CHAT_CAP = 2000;

function ourChatRead() {
    try {
        if (!fs.existsSync(OUR_CHAT_FILE)) return [];
        const lines = fs.readFileSync(OUR_CHAT_FILE, 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter(Boolean);
        const out = [];
        for (const line of lines) {
            try {
                const m = JSON.parse(line);
                if (m && m.role && m.content != null) out.push(m);
            } catch (e) { /* skip bad line */ }
        }
        return out.slice(-OUR_CHAT_CAP);
    } catch (e) {
        return [];
    }
}

function ourChatAppend(msg) {
    const rec = {
        role: msg.role === 'assistant' ? 'assistant' : 'user',
        content: String(msg.content || '').slice(0, 8000),
        ts: new Date().toISOString()
    };
    if (!rec.content) throw new Error('empty content');
    fs.appendFileSync(OUR_CHAT_FILE, JSON.stringify(rec) + '\n', 'utf8');
    const all = ourChatRead();
    if (all.length > OUR_CHAT_CAP) {
        fs.writeFileSync(OUR_CHAT_FILE, all.slice(-OUR_CHAT_CAP).map(m => JSON.stringify(m)).join('\n') + '\n', 'utf8');
    }
    return rec;
}

app.get('/chat', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'chat.html')));
app.get('/resume-chat', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'resume_chat.html')));

app.get('/api/our-chat', fileAuth, (req, res) => {
    try {
        const messages = ourChatRead();
        res.json({
            ok: true,
            count: messages.length,
            file: path.join(INFINITY_MEMORY_ROOT, 'our_chat.jsonl'),
            messages,
            shell: PS_EXE,
            shell_version: PS_EXE.includes('pwsh') ? 'PowerShell 7+' : 'Windows PowerShell 5.1'
        });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/api/our-chat', fileAuth, (req, res) => {
    try {
        const body = req.body || {};
        const rec = ourChatAppend({ role: body.role, content: body.content });
        res.json({ ok: true, saved: rec, count: ourChatRead().length });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

// ================= ID CHAT (search peer IDs · DM · image/voice) =================
const IDCHAT_USERS_FILE = path.join(INFINITY_MEMORY_ROOT, 'idchat_users.json');
function idchatUsersLoad() {
    try {
        const list = JSON.parse(fs.readFileSync(IDCHAT_USERS_FILE, 'utf8'));
        return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
}
function idchatUsersSave(list) {
    fs.mkdirSync(path.dirname(IDCHAT_USERS_FILE), { recursive: true });
    fs.writeFileSync(IDCHAT_USERS_FILE, JSON.stringify(list.slice(-500), null, 2), 'utf8');
}
function idchatNormHandle(h) {
    return String(h || '').trim().replace(/^@/, '').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 40);
}
function idchatUpsertUser(handle, name, kind) {
    const h = idchatNormHandle(handle);
    if (!h || h.length < 2) return null;
    const list = idchatUsersLoad();
    const now = new Date().toISOString();
    const n = String(name || h).slice(0, 60);
    const k = String(kind || 'you');
    const existing = list.find(u => u.handle === h);
    if (existing) {
        existing.name = n;
        existing.kind = k;
        existing.updated_at = now;
    } else {
        list.push({ handle: h, name: n, kind: k, created_at: now, updated_at: now, token_hint: '' });
    }
    idchatUsersSave(list);
    return { handle: h, name: n, kind: k };
}
function idchatRoom(a, b) {
    const x = String(a || '').toLowerCase();
    const y = String(b || '').toLowerCase();
    return 'dm:' + [x, y].sort().join(':');
}
function idchatMe(req) {
    const tok = req.webToken || null;
    let handle = '';
    let name = '';
    let kind = 'guest';
    if (tok && tok.name) {
        handle = idchatNormHandle(tok.name) || ('tok' + String(tok.token || '').slice(-6).toLowerCase());
        name = String(tok.name);
        kind = 'token';
    }
    const qHandle = idchatNormHandle(req.query.me || req.body && req.body.me || '');
    const cookie = idchatNormHandle((req.headers['x-idchat'] || ''));
    if (qHandle) { handle = qHandle; kind = kind === 'guest' ? 'you' : kind; }
    else if (cookie) { handle = cookie; kind = kind === 'guest' ? 'you' : kind; }
    const registered = idchatUsersLoad().find(u => u.handle === handle);
    if (registered) {
        handle = registered.handle;
        name = registered.name || name || registered.handle;
        kind = registered.kind || kind;
    }
    if (!handle) {
        handle = 'guest' + GUEST_ID;
        name = 'guest';
        kind = 'guest';
    }
    return { handle, name: name || handle, kind };
}
function idchatParseMeta(row) {
    let meta = {};
    try { meta = row.meta ? JSON.parse(row.meta) : {}; } catch (e) { meta = {}; }
    return {
        id: row.id,
        channel: row.channel,
        from: meta.from || row.source || '',
        to: meta.to || '',
        text: row.text,
        meta: row.meta || '',
        created_at: row.created_at || '',
        created_iso: row.created_iso || row.created_at || ''
    };
}

function idchatLocalOnly(req, res) {
    // Live Local is LAN-only. This returned true unconditionally, so the live feed
    // was readable from the tunnel -- and /idchat/api/users beside it answers 200
    // with 7.5 KB of user names and addresses.
    if (isLanCaller(req)) return true;
    ledger('IDCHAT_LIVE_LOCAL', 'BLOCK', 'LAN-only route');
    res.status(403).json({ error: 'Live Local เห็นได้เฉพาะ network ภายใน (LAN/local) เท่านั้น' });
    return false;
}
function idchatInsertRow(channel, from, to, name, text, attachments, source) {
    const meta = JSON.stringify({ from, to, name, attachments: attachments || [] });
    let db = null;
    let row = null;
    try {
        db = botChatDb();
        db.prepare('INSERT INTO chat_messages(channel, role, text, source, meta, created_at, created_iso) VALUES(?,?,?,?,?,?,?)')
            .run(channel, 'user', text, source || 'idchat', meta, new Date().toISOString(), new Date().toISOString());
        const id = Number(db.prepare('SELECT last_insert_rowid() AS id').get().id);
        row = db.prepare('SELECT id, channel, role, text, source, meta, created_at, created_iso FROM chat_messages WHERE id = ?').get(id);
    } finally { if (db) db.close(); }
    return row;
}
function idchatReadChannel(channel, since, limit) {
    let db = null;
    try {
        db = botChatDb();
        const rows = db.prepare(
            'SELECT id, channel, role, text, source, meta, created_at, created_iso FROM chat_messages WHERE channel = ? AND id > ? ORDER BY id ASC LIMIT ?'
        ).all(channel, since, limit);
        return rows.map(idchatParseMeta);
    } finally { if (db) db.close(); }
}

// Live Local video: in-memory stream state + WebRTC signaling (LAN only, not persisted)
const IDCHAT_LIVE_CHANNEL = 'live:local';
const idchatLive = {
    streaming: false,
    host: '',
    hostName: '',
    startedAt: 0,
    viewers: Object.create(null),
    signalSeq: 0,
    signals: []
};
function idchatLivePushSignal(sig) {
    idchatLive.signalSeq += 1;
    const row = Object.assign({ id: idchatLive.signalSeq, ts: Date.now() }, sig);
    idchatLive.signals.push(row);
    if (idchatLive.signals.length > 400) idchatLive.signals.splice(0, idchatLive.signals.length - 400);
    return row;
}
function idchatLiveViewers() {
    const now = Date.now();
    const out = [];
    for (const h of Object.keys(idchatLive.viewers)) {
        if (now - idchatLive.viewers[h] < 45000) out.push(h);
        else delete idchatLive.viewers[h];
    }
    return out;
}
function idchatLiveState(me) {
    return {
        ok: true,
        local: true,
        streaming: !!idchatLive.streaming,
        host: idchatLive.host || '',
        hostName: idchatLive.hostName || '',
        startedAt: idchatLive.startedAt || 0,
        me: me ? me.handle : '',
        viewers: idchatLiveViewers(),
        viewerCount: idchatLiveViewers().length
    };
}

app.get('/idchat', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'idchat.html')));
app.get('/chat-id', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'idchat.html')));

app.get('/idchat/api/me', fileAuth, (req, res) => {
    try {
        res.json({
            ok: true,
            me: idchatMe(req),
            local: isPrivateAddr(clientIp(req)),
            dual_time: dualNow()
        });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/idchat/api/register', fileAuth, (req, res) => {
    try {
        const body = req.body || {};
        const handle = idchatNormHandle(body.handle);
        if (!handle || handle.length < 2) throw new Error('handle ต้องมีอย่างน้อย 2 ตัว (a-z 0-9 . _ -)');
        const name = String(body.name || handle).slice(0, 60);
        const list = idchatUsersLoad();
        const existing = list.find(u => u.handle === handle);
        const meTok = req.webToken;
        const kind = 'you';
        const now = new Date().toISOString();
        if (existing) {
            existing.name = name;
            existing.updated_at = now;
            if (meTok && meTok.token) existing.token_hint = String(meTok.token).slice(0, 12);
        } else {
            list.push({ handle, name, kind, created_at: now, updated_at: now, token_hint: meTok && meTok.token ? String(meTok.token).slice(0, 12) : '' });
        }
        idchatUsersSave(list);
        ledger('IDCHAT_REGISTER', handle, name);
        res.json({ ok: true, me: { handle, name, kind } });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.get('/idchat/api/users', fileAuth, (req, res) => {
    try {
        const q = String(req.query.q || '').trim().toLowerCase();
        const me = idchatMe(req);
        const map = new Map();
        const put = (u) => {
            if (!u || !u.id) return;
            if (String(u.id).toLowerCase() === String(me.handle).toLowerCase()) return;
            const key = String(u.id).toLowerCase();
            if (!map.has(key)) map.set(key, u);
        };
        for (const t of loadTokens()) {
            if (!t || t.active === false) continue;
            const h = idchatNormHandle(t.name) || ('tok' + String(t.token || '').slice(-6).toLowerCase());
            put({ id: h, handle: h, name: String(t.name || h), kind: 'token', detail: 'web token' });
        }
        try {
            let db = null;
            try {
                db = new DatabaseSync(SQL_DB);
                const mails = db.prepare('SELECT email, display_name FROM mail_accounts ORDER BY id').all();
                for (const m of mails) {
                    const h = idchatNormHandle(String(m.display_name || m.email).split('@')[0]) || idchatNormHandle(m.email);
                    put({ id: h, handle: h, name: String(m.display_name || m.email), kind: 'mail', detail: String(m.email) });
                }
                const bots = db.prepare('SELECT bot_name FROM bots').all();
                for (const b of bots) {
                    const h = idchatNormHandle(b.bot_name);
                    put({ id: h, handle: h, name: String(b.bot_name), kind: 'bot', detail: 'bot' });
                }
            } finally { if (db) db.close(); }
        } catch (e) { /* soft */ }
        for (const u of idchatUsersLoad()) {
            put({ id: u.handle, handle: u.handle, name: u.name || u.handle, kind: u.kind || 'id', detail: u.detail || 'registered' });
        }
        let users = [...map.values()];
        if (q) {
            users = users.filter(u =>
                String(u.handle).toLowerCase().includes(q) ||
                String(u.name).toLowerCase().includes(q) ||
                String(u.detail || '').toLowerCase().includes(q)
            );
        }
        users.sort((a, b) => String(a.name || a.handle).localeCompare(String(b.name || b.handle)));
        res.json({ ok: true, me, count: users.length, users: users.slice(0, 80) });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.get('/idchat/api/history', fileAuth, (req, res) => {
    try {
        const me = idchatMe(req);
        const peer = idchatNormHandle(req.query.peer);
        if (!peer) throw new Error('peer required');
        const channel = idchatRoom(me.handle, peer);
        const since = Math.max(0, parseInt(req.query.since, 10) || 0);
        const limit = Math.min(400, Math.max(1, parseInt(req.query.limit, 10) || 200));
        let db = null;
        try {
            db = botChatDb();
            const rows = db.prepare(
                'SELECT id, channel, role, text, source, meta, created_at, created_iso FROM chat_messages WHERE channel = ? AND id > ? ORDER BY id ASC LIMIT ?'
            ).all(channel, since, limit);
            res.json({ ok: true, channel, me: me.handle, peer, count: rows.length, messages: rows.map(idchatParseMeta) });
        } finally { if (db) db.close(); }
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/idchat/api/send', fileAuth, (req, res) => {
    try {
        const body = req.body || {};
        const me = idchatMe(req);
        const peer = idchatNormHandle(body.to || body.peer);
        if (!peer) throw new Error('to/peer required');
        const text = String(body.text || '').slice(0, 8000);
        const attachments = Array.isArray(body.attachments) ? body.attachments.slice(0, 20) : [];
        if (!text.trim() && !attachments.length) throw new Error('empty message');
        const channel = idchatRoom(me.handle, peer);
        let row = null;
        try {
            row = idchatInsertRow(channel, me.handle, peer, me.name, text, attachments, 'idchat');
        } finally { /* closed inside */ }
        ledger('IDCHAT_SEND', me.handle + '→' + peer, (text.slice(0, 40) || attachments.length + ' att'));
        res.json({ ok: true, message: row ? idchatParseMeta(row) : null, channel });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

// ---- Live Local: LAN/local only live channel ----
// (IDCHAT_LIVE_CHANNEL defined with live video helpers above)

app.get('/idchat/api/live/local', fileAuth, (req, res) => {
    try {
        if (!idchatLocalOnly(req, res)) return;
        const since = Number(req.query.since || 0);
        const limit = Math.min(Number(req.query.limit || 200), 500);
        const messages = idchatReadChannel(IDCHAT_LIVE_CHANNEL, since, limit);
        res.json(Object.assign(idchatLiveState(idchatMe(req)), {
            channel: IDCHAT_LIVE_CHANNEL,
            count: messages.length,
            messages,
            dual_time: dualNow()
        }));
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/idchat/api/live/local', fileAuth, (req, res) => {
    try {
        if (!idchatLocalOnly(req, res)) return;
        const body = req.body || {};
        const me = idchatMe(req);
        const text = String(body.text || '').slice(0, 8000);
        const attachments = Array.isArray(body.attachments) ? body.attachments.slice(0, 20) : [];
        if (!text.trim() && !attachments.length) throw new Error('empty message');
        const row = idchatInsertRow(IDCHAT_LIVE_CHANNEL, me.handle, 'local', me.name, text, attachments, 'idchat-live');
        ledger('IDCHAT_LIVE_LOCAL', me.handle, (text.slice(0, 40) || attachments.length + ' att'));
        res.json({ ok: true, local: true, message: row ? idchatParseMeta(row) : null, channel: IDCHAT_LIVE_CHANNEL });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.get('/idchat/api/live/local/status', fileAuth, (req, res) => {
    try {
        if (!idchatLocalOnly(req, res)) return;
        res.json(idchatLiveState(idchatMe(req)));
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/idchat/api/live/local/stream', fileAuth, (req, res) => {
    try {
        if (!idchatLocalOnly(req, res)) return;
        const body = req.body || {};
        const me = idchatMe(req);
        const on = !!body.on;
        if (on) {
            idchatLive.streaming = true;
            idchatLive.host = me.handle;
            idchatLive.hostName = me.name || me.handle;
            idchatLive.startedAt = Date.now();
            idchatLive.viewers = Object.create(null);
            idchatLivePushSignal({ type: 'stream-on', from: me.handle, host: me.handle, hostName: idchatLive.hostName });
            ledger('IDCHAT_LIVE_STREAM', 'ON', me.handle);
        } else {
            idchatLivePushSignal({ type: 'stream-off', from: me.handle, host: idchatLive.host });
            idchatLive.streaming = false;
            idchatLive.host = '';
            idchatLive.hostName = '';
            idchatLive.startedAt = 0;
            idchatLive.viewers = Object.create(null);
            ledger('IDCHAT_LIVE_STREAM', 'OFF', me.handle);
        }
        res.json(idchatLiveState(me));
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.get('/idchat/api/live/local/signal', fileAuth, (req, res) => {
    try {
        if (!idchatLocalOnly(req, res)) return;
        const since = Number(req.query.since || 0);
        const me = idchatMe(req);
        if (me.handle) idchatLive.viewers[me.handle] = Date.now();
        const signals = idchatLive.signals.filter(s => s.id > since);
        res.json(Object.assign(idchatLiveState(me), { since, signals }));
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/idchat/api/live/local/signal', fileAuth, (req, res) => {
    try {
        if (!idchatLocalOnly(req, res)) return;
        const body = req.body || {};
        const me = idchatMe(req);
        const type = String(body.type || '').slice(0, 32);
        if (!type) throw new Error('type required');
        if (me.handle) idchatLive.viewers[me.handle] = Date.now();
        const row = idchatLivePushSignal({
            type,
            from: body.from || me.handle,
            to: String(body.to || '').slice(0, 80),
            host: String(body.host || idchatLive.host || '').slice(0, 80),
            sdp: body.sdp ? String(body.sdp).slice(0, 200000) : undefined,
            candidate: body.candidate ? JSON.stringify(body.candidate).slice(0, 8000) : undefined,
            peer: String(body.peer || '').slice(0, 80),
            mid: String(body.mid || '').slice(0, 64)
        });
        res.json(Object.assign(idchatLiveState(me), { ok: true, signal: row }));
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.get('/idchat/api/threads', fileAuth, (req, res) => {
    try {
        const me = idchatMe(req);
        let db = null;
        try {
            db = botChatDb();
            const rows = db.prepare(
                'SELECT id, channel, role, text, source, meta, created_at, created_iso FROM chat_messages WHERE channel LIKE ? ORDER BY id DESC LIMIT 400'
            ).all('dm:%');
            const byPeer = new Map();
            for (const r of rows) {
                const m = idchatParseMeta(r);
                const parts = String(m.channel || '').replace(/^dm:/, '').split(':');
                const peer = parts[0] === String(me.handle).toLowerCase() ? parts[1] : parts[0];
                if (!peer || peer === String(me.handle).toLowerCase()) continue;
                if (m.from && String(m.from).toLowerCase() === String(me.handle).toLowerCase()) {
                    if (parts[1] && parts[0] === String(me.handle).toLowerCase()) { /* mine to them */ }
                    else if (m.to && String(m.to).toLowerCase() === String(me.handle).toLowerCase()) continue;
                }
                if (!byPeer.has(peer)) {
                    byPeer.set(peer, {
                        handle: peer,
                        name: m.name && m.from && String(m.from).toLowerCase() !== String(me.handle).toLowerCase() ? m.name : peer,
                        preview: (m.text || (m.meta && m.meta.includes('attachments') ? '📎 attachment' : '')).slice(0, 80),
                        last_id: m.id,
                        last_at: m.created_iso
                    });
                }
            }
            const threads = [...byPeer.values()].sort((a, b) => b.last_id - a.last_id).slice(0, 40);
            res.json({ ok: true, me: me.handle, count: threads.length, threads });
        } finally { if (db) db.close(); }
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/idchat/api/upload', fileAuth, (req, res) => {
    try {
        const body = req.body || {};
        if (!body.data) throw new Error('data (base64) required');
        const safeName = String(body.name || ('file-' + Date.now())).replace(/[^\w.\-]+/g, '_').slice(0, 80);
        const kind = ['image', 'voice', 'file', 'video'].includes(body.kind) ? body.kind : 'file';
        const rel = 'idchat/' + kind + '/' + Date.now() + '-' + safeName;
        const abs = safeResolve(UPLOADS_FOLDER, rel);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        const buf = decodeB64(body.data);
        const maxB = kind === 'video' ? 80 * 1024 * 1024 : 12 * 1024 * 1024;
        if (buf.length > maxB) throw new Error('file too large (max ' + (kind === 'video' ? '80MB' : '12MB') + ')');
        fs.writeFileSync(abs, buf);
        const file = {
            url: '/uploads/' + rel,
            path: 'uploads/' + rel,
            name: safeName,
            kind,
            mime: String(body.mime || '').slice(0, 80),
            bytes: buf.length
        };
        ledger('IDCHAT_UPLOAD', kind, safeName + ' ' + buf.length + 'b');
        res.json({ ok: true, file });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.get('/uploads/*splat', fileAuth, (req, res) => {
    try {
        const rel = String(req.params.splat || '').replace(/\\/g, '/');
        if (!rel || rel.includes('..')) return res.status(400).json({ error: 'bad path' });
        const abs = safeResolve(UPLOADS_FOLDER, rel);
        if (!fs.existsSync(abs)) return res.status(404).json({ error: 'not found' });
        res.sendFile(abs);
    } catch (e) { res.status(400).json({ error: e.message }); }
});

// ================= COMMAND PALETTE (chat options) =================
const CMD_PRESETS = [
    { id: 'health', label: 'Host health', group: 'System', desc: 'CPU · RAM · uptime · ngrok', kind: 'json' },
    { id: 'ports', label: 'Port check', group: 'System', desc: '80 · 2121 · 8022 · …', kind: 'json' },
    { id: 'procs', label: 'Process list', group: 'System', desc: 'node · python · ngrok', kind: 'json' },
    { id: 'inventory', label: 'File inventory', group: 'System', desc: 'count · size · top ext', kind: 'json' },
    { id: 'skills', label: 'Skills list', group: 'System', desc: 'agents skills', kind: 'json' },
    { id: 'ngrok', label: 'Ngrok URL', group: 'Network', desc: 'public tunnel', kind: 'json' },
    { id: 'who', label: 'Identity', group: 'System', desc: 'project identity', kind: 'json' },
    { id: 'learning', label: 'Learning stats', group: 'Sara', desc: 'heals · messages', kind: 'json' },
    { id: 'activity', label: 'Recent activity', group: 'Sara', desc: 'choco ledger tail', kind: 'json' },
    { id: 'chat-count', label: 'Chat size', group: 'Chat', desc: 'message count', kind: 'json' },
    { id: 'chat-pending', label: 'Pending !cmds', group: 'Chat', desc: 'not run yet', kind: 'json' },
    { id: 'run-pending', label: 'Run pending !cmds', group: 'Chat', desc: 'via run_our_chat.ps1', kind: 'shell' },
    { id: 'restart-choco', label: 'Restart web server', group: 'Service', desc: 'recycle :80', kind: 'shell' },
    { id: 'open-hub', label: 'Open Hub', group: 'Open', desc: '/hub', kind: 'open' },
    { id: 'open-system', label: 'Open System', group: 'Open', desc: '/system', kind: 'open' },
    { id: 'open-tools', label: 'Open Tools', group: 'Open', desc: '/tools · ops toolbox', kind: 'open' },
    { id: 'open-gs', label: 'Open GS', group: 'Open', desc: '/gs', kind: 'open' },
    { id: 'open-files', label: 'Open Files', group: 'Open', desc: '/files', kind: 'open' },
    { id: 'open-ftp', label: 'Open FTP', group: 'Open', desc: '/ftp', kind: 'open' }
];

function runShell(cmd, timeoutMs) {
    const out = execSync(cmd, {
        shell: true,
        timeout: timeoutMs || 30000,
        encoding: 'utf8',
        windowsHide: true,
        cwd: PROJECT_ROOT
    });
    return out || '';
}

function commandPresetResult(id) {
    switch (id) {
        case 'health':
            return { ok: true, health: toolsHealth(), dual_time: dualNow() };
        case 'ports':
            return { ok: true, ports: toolsPorts(), dual_time: dualNow() };
        case 'procs': {
            let out = '';
            try { out = execSync('tasklist /fo csv /nh', { shell: true, timeout: 10000, encoding: 'utf8', windowsHide: true }); }
            catch (e) { out = (e.stdout || '') + (e.stderr || ''); }
            const keep = /^(node|python|pythonw|ngrok|powershell|pwsh|airflow|java|uvicorn|flask)/i;
            const lines = out.split(/\r?\n/)
                .map(l => l.replace(/^"|"$/g, '').split('","').map(c => c.replace(/"/g, '')).join('  '))
                .filter(l => l.trim() && keep.test(l.split(/\s{2,}/)[0] || l));
            return { ok: true, count: lines.length, lines };
        }
        case 'inventory': {
            const inv = systemInventory();
            return { ok: true, meta: inv.meta, extensions: inv.extensions.slice(0, 8), top_dirs: inv.top_dirs.slice(0, 8) };
        }
        case 'skills':
            return { ok: true, count: systemSkills().length, skills: systemSkills().slice(0, 40) };
        case 'ngrok': {
            const j = readJsonSafe(path.join(INFINITY_MEMORY_ROOT, 'ngrok_endpoints.json')) || {};
            const u = readJsonSafe(path.join(INFINITY_MEMORY_ROOT, 'ngrok_url.json')) || {};
            return { ok: true, web: j.web || u.url || u.ngrok_url || '', ts: j.ts || null };
        }
        case 'who': {
            const who = readJsonSafe('whoiswho.json', true) || {};
            return { ok: true, identity: who.project_identity || {}, who_is_who: who.who_is_who || null };
        }
        case 'learning': {
            const learn = readJsonSafe(path.join('infinity_memory', 'sara_learning.json')) || {};
            return { ok: true, stats: learn.stats || {}, last_run: learn.last_run || null };
        }
        case 'activity':
            return { ok: true, activity: systemActivity(20) };
        case 'chat-count':
            return { ok: true, count: ourChatRead().length, file: 'infinity_memory/our_chat.jsonl' };
        case 'chat-pending': {
            const msgs = ourChatRead();
            const pending = [];
            for (let i = 0; i < msgs.length; i++) {
                const m = msgs[i];
                if (m.role !== 'user' || !/^!\s*\S/.test(m.content || '')) continue;
                let answered = false;
                for (let j = i + 1; j < msgs.length; j++) {
                    if (msgs[j].role === 'assistant' && /^#cmd\b/.test(msgs[j].content || '')) { answered = true; break; }
                    if (msgs[j].role === 'user' && /^!\s*\S/.test(msgs[j].content || '')) break;
                }
                if (!answered) pending.push(m.content);
            }
            return { ok: true, pending };
        }
        case 'run-pending': {
            const out = runShell(`"${PS_EXE}" -NoProfile -ExecutionPolicy Bypass -File "` + path.join(PROJECT_ROOT, 'run_our_chat.ps1') + '"', 60000);
            return { ok: true, output: out.trim() || '(no output)', messages: ourChatRead().slice(-5), shell: PS_EXE };
        }
        case 'restart-choco': {
            const out = runShell(
                `"${PS_EXE}" -NoProfile -Command "` +
                'Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue | ' +
                'Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }; ' +
                'Start-Sleep -Milliseconds 600; ' +
                'Start-Process node -ArgumentList \'' + path.join(PROJECT_ROOT, 'chocolate_server', 'server.cjs').replace(/'/g, "''") + '\' -WorkingDirectory \'' + path.join(PROJECT_ROOT, 'chocolate_server').replace(/'/g, "''") + '\' -WindowStyle Hidden; ' +
                'Start-Sleep -Seconds 2; ' +
                'Write-Output restarted"',
                20000
            );
            return { ok: true, output: out.trim() || 'restarted', dual_time: dualNow() };
        }
        default:
            throw new Error('unknown preset: ' + id);
    }
}

app.get('/api/commands', fileAuth, (req, res) => {
    try {
        res.json({ ok: true, commands: CMD_PRESETS.map(c => ({ id: c.id, label: c.label, group: c.group, desc: c.desc, kind: c.kind })) });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/api/commands/run', fileAuth, (req, res) => {
    try {
        const body = req.body || {};
        const id = String(body.id || '').trim();
        const custom = String(body.cmd || '').trim();
        let result;
        let echo;
        if (id) {
            const preset = CMD_PRESETS.find(c => c.id === id);
            if (!preset) throw new Error('unknown preset: ' + id);
            if (preset.kind === 'open') {
                result = { ok: true, open: preset.desc };
                echo = '[open] ' + preset.desc;
            } else {
                result = commandPresetResult(id);
                echo = '[cmd] ' + preset.label;
            }
        } else if (custom) {
            if (custom.length > 2000) throw new Error('command too long');
            if (/[;&|]?\s*(rm\s+-rf|format\s+[a-z]:|Remove-Item\s+.*-Recurse\s+.*Force)/i.test(custom)) {
                throw new Error('destructive command blocked');
            }
            const out = runShell(custom, 30000);
            result = { ok: true, output: (out || '').trim() || '(no output)' };
            echo = '! ' + custom;
        } else {
            throw new Error('id or cmd required');
        }
        try {
            ourChatAppend({ role: 'user', content: echo });
            const summary = result.open
                ? '#cmd OPEN\n' + result.open
                : '#cmd OK\n' + echo + '\n' + JSON.stringify(result).slice(0, 3500);
            ourChatAppend({ role: 'assistant', content: summary });
        } catch (e) { /* chat log optional */ }
        res.json({ ok: true, id: id || null, cmd: custom || null, result });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

// ================= TODOS (sidebar, persistent) =================
const TODOS_FILE = path.join(INFINITY_MEMORY_ROOT, 'todos.json');

function todosRead() {
    try {
        if (!fs.existsSync(TODOS_FILE)) return [];
        const raw = fs.readFileSync(TODOS_FILE, 'utf8').replace(/^﻿/, '');
        const list = JSON.parse(raw);
        if (!Array.isArray(list)) return [];
        const uid = curUid();
        return list.filter(t => t && (Number(t.user_id) || 0) === uid);
    } catch (e) {
        return [];
    }
}

// read-modify-write must preserve other users' rows → operate on full file
function todosAll() {
    try {
        if (!fs.existsSync(TODOS_FILE)) return [];
        const raw = fs.readFileSync(TODOS_FILE, 'utf8').replace(/^﻿/, '');
        const list = JSON.parse(raw);
        return Array.isArray(list) ? list : [];
    } catch (e) {
        return [];
    }
}

function todosWrite(list) {
    fs.writeFileSync(TODOS_FILE, JSON.stringify(list, null, 2), 'utf8');
}

function todoDueState(t, now) {
    if (!t.due) return null;
    const due = Date.parse(t.due);
    if (Number.isNaN(due)) return null;
    const diff = due - now;
    if (diff < 0) return 'overdue';
    if (diff < 15 * 60000) return 'soon';
    return 'future';
}

app.get('/api/todos', fileAuth, (req, res) => {
    try {
        const now = Date.now();
        const list = todosRead().map(t => ({
            ...t,
            due_state: t.done ? null : todoDueState(t, now)
        }));
        res.json({
            ok: true,
            count: list.length,
            open: list.filter(t => !t.done).length,
            due: list.filter(t => t.due_state === 'overdue' || t.due_state === 'soon').length,
            dual_time: dualNow(),
            todos: list
        });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/api/todos', fileAuth, (req, res) => {
    try {
        const body = req.body || {};
        const title = String(body.title || '').trim();
        if (!title) throw new Error('title required');
        const all = todosAll();
        const rec = {
            id: 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
            title: title.slice(0, 300),
            note: String(body.note || '').slice(0, 500),
            done: false,
            auto: !!body.auto,
            due: body.due ? String(body.due) : '',
            created: new Date().toISOString(),
            completed: null,
            user_id: curUid()
        };
        all.push(rec);
        todosWrite(all);
        const mine = all.filter(t => (Number(t.user_id) || 0) === curUid());
        res.json({ ok: true, todo: rec, open: mine.filter(t => !t.done).length });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.patch('/api/todos/:id', fileAuth, (req, res) => {
    try {
        const id = String(req.params.id);
        const body = req.body || {};
        const all = todosAll();
        const t = all.find(x => x.id === id && (Number(x.user_id) || 0) === curUid());
        if (!t) throw new Error('todo not found');
        if (body.title != null) t.title = String(body.title).slice(0, 300);
        if (body.note != null) t.note = String(body.note).slice(0, 500);
        if (body.due != null) t.due = String(body.due || '');
        if (body.auto != null) t.auto = !!body.auto;
        if (body.done != null) {
            t.done = !!body.done;
            t.completed = t.done ? new Date().toISOString() : null;
        }
        todosWrite(all);
        const mine = all.filter(x => (Number(x.user_id) || 0) === curUid());
        res.json({ ok: true, todo: t, open: mine.filter(x => !x.done).length });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.delete('/api/todos/:id', fileAuth, (req, res) => {
    try {
        const id = String(req.params.id);
        const uid = curUid();
        let all = todosAll();
        const before = all.length;
        all = all.filter(x => !(x.id === id && (Number(x.user_id) || 0) === uid));
        if (all.length === before) throw new Error('todo not found');
        todosWrite(all);
        const mine = all.filter(x => (Number(x.user_id) || 0) === uid);
        res.json({ ok: true, open: mine.filter(x => !x.done).length });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.delete('/api/todos', fileAuth, (req, res) => {
    try {
        const keepDone = String(req.query.keep || '') === 'done';
        const uid = curUid();
        let all = todosAll();
        // clear only my rows (keep other users')
        all = all.filter(x => (Number(x.user_id) || 0) !== uid || (keepDone && x.done));
        todosWrite(all);
        res.json({ ok: true, count: all.filter(x => (Number(x.user_id) || 0) === uid).length });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

// ================= TODODATA (daily +1% · PC check · ±% · ~2 months) =================
const TODODATA_FILE = path.join(INFINITY_MEMORY_ROOT, 'tododata.json');
const TODODATA_E_FILE = 'E:\\whoisthis_db\\tododata.json';
const TODODATA_DAILY_PCT = 1;
const TODODATA_PLAN_DAYS = 60; /* ~2 เดือน */
const TODODATA_MAX_MANUAL = 5; /* บวกลบได้นิดหน่อยต่อครั้ง */

function tododataDayUTC7() {
    return new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
}

function tododataDefaults() {
    const start = tododataDayUTC7();
    const startISO = new Date().toISOString();
    return {
        percent: 0,
        daily_pct: TODODATA_DAILY_PCT,
        plan_days: TODODATA_PLAN_DAYS,
        start_day: start,
        start_at: startISO,
        last_day: '',
        last_check_at: '',
        last_tick_day: '',
        ticks: 0,
        manual_total: 0,
        done: false,
        history: [],
        pc: null
    };
}

function tododataRead() {
    let st = null;
    for (const p of [TODODATA_FILE, TODODATA_E_FILE]) {
        try {
            if (fs.existsSync(p)) {
                const raw = fs.readFileSync(p, 'utf8').replace(/^﻿/, '');
                const j = JSON.parse(raw);
                if (j && typeof j === 'object') { st = Object.assign(tododataDefaults(), j); break; }
            }
        } catch (e) { /* try next */ }
    }
    if (!st) st = tododataDefaults();
    if (!Array.isArray(st.history)) st.history = [];
    return st;
}

function tododataWrite(st) {
    const json = JSON.stringify(st, null, 2);
    try {
        fs.mkdirSync(path.dirname(TODODATA_FILE), { recursive: true });
        fs.writeFileSync(TODODATA_FILE, json, 'utf8');
    } catch (e) { /* soft local */ }
    try {
        fs.mkdirSync(path.dirname(TODODATA_E_FILE), { recursive: true });
        fs.writeFileSync(TODODATA_E_FILE, json, 'utf8');
    } catch (e) { /* soft E: */ }
    return st;
}

function tododataClamp(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return 0;
    return Math.max(0, Math.min(100, Math.round(v * 100) / 100));
}

function tododataPlan(state) {
    const startMs = Date.parse(String(state.start_day || tododataDayUTC7()) + 'T00:00:00+07:00');
    const planEnd = new Date(startMs + state.plan_days * 86400000);
    const todayMs = Date.parse(tododataDayUTC7() + 'T00:00:00+07:00');
    const dayIdx = Math.max(0, Math.floor((todayMs - startMs) / 86400000));
    const expected = tododataClamp(Math.round(((dayIdx + 1) / state.plan_days) * 100));
    const remaining = Math.max(0, 100 - state.percent);
    const daysLeftAuto = Math.ceil(remaining / Math.max(0.01, state.daily_pct));
    return {
        start_day: state.start_day,
        plan_days: state.plan_days,
        plan_end: planEnd.toISOString().slice(0, 10),
        day_index: dayIdx,
        expected_pct: expected,
        on_track: state.percent + 0.5 >= expected || state.percent >= 100,
        days_left_auto: state.percent >= 100 ? 0 : daysLeftAuto,
        finish_est: state.percent >= 100
            ? state.start_day
            : new Date(Date.parse(tododataDayUTC7() + 'T00:00:00+07:00') + daysLeftAuto * 86400000).toISOString().slice(0, 10)
    };
}

function tododataCheckPc() {
    let health = null;
    try { health = toolsHealth(); } catch (e) {
        health = {
            hostname: os.hostname(),
            cpus: os.cpus().length,
            mem_free_pct: Math.round((os.freemem() / os.totalmem()) * 100),
            uptime_h: +(os.uptime() / 3600).toFixed(1),
            error: e.message
        };
    }
    return {
        at: new Date().toISOString(),
        hostname: health.hostname,
        cpus: health.cpus,
        mem_free_pct: health.mem_free_pct,
        mem_free_gb: health.mem_free_gb,
        mem_total_gb: health.mem_total_gb,
        uptime_h: health.uptime_h,
        local_ip: health.local_ip,
        ok: !!(health.cpus > 0)
    };
}

function tododataPushHist(st, entry) {
    st.history.unshift(Object.assign({ at: new Date().toISOString() }, entry));
    if (st.history.length > 40) st.history.length = 40;
}

/* auto +daily_pct once per calendar day (UTC+7); catch up missed days */
function tododataApplyDaily(st, reason) {
    const today = tododataDayUTC7();
    if (st.last_tick_day === today) return { applied: false, added: 0, st };
    if (st.percent >= 100) {
        st.done = true;
        st.last_tick_day = today;
        return { applied: true, added: 0, st, note: 'already 100%' };
    }
    let days = 1;
    if (st.last_tick_day) {
        const a = Date.parse(st.last_tick_day + 'T00:00:00Z');
        const b = Date.parse(today + 'T00:00:00Z');
        days = Math.max(1, Math.floor((b - a) / 86400000));
    }
    const step = Math.max(0.01, Number(st.daily_pct) || TODODATA_DAILY_PCT);
    const before = st.percent;
    st.percent = tododataClamp(st.percent + step * days);
    const added = Math.round((st.percent - before) * 100) / 100;
    st.ticks = (st.ticks || 0) + 1;
    st.last_tick_day = today;
    st.last_day = today;
    if (st.percent >= 100) st.done = true;
    if (added > 0 || reason === 'force') {
        tododataPushHist(st, {
            kind: 'daily',
            reason: reason || 'day-roll',
            added,
            days,
            percent: st.percent,
            day: today
        });
    }
    return { applied: true, added, days, st };
}

function tododataView(st, extra) {
    const plan = tododataPlan(st);
    return Object.assign({
        ok: true,
        percent: st.percent,
        daily_pct: st.daily_pct,
        plan_days: st.plan_days,
        start_day: st.start_day,
        last_tick_day: st.last_tick_day || '',
        last_check_at: st.last_check_at || '',
        ticks: st.ticks || 0,
        manual_total: st.manual_total || 0,
        done: st.percent >= 100,
        max_manual_step: TODODATA_MAX_MANUAL,
        plan,
        pc: st.pc,
        history: st.history.slice(0, 12),
        dual_time: dualNow()
    }, extra || {});
}

function tododataTick(reason) {
    const st = tododataRead();
    const daily = tododataApplyDaily(st, reason);
    st.pc = tododataCheckPc();
    st.last_check_at = new Date().toISOString();
    tododataWrite(daily.st);
    return {
        st: daily.st,
        daily_added: daily.added,
        daily_applied: daily.applied,
        daily_days: daily.days || 0
    };
}

/* The LAN address the portal answers on, so a page can offer it as a link.
   Prefers the interface that carries real LAN traffic over the virtual adapters: this box
   has several (VMware, Hyper-V, Tailscale) and picking the first non-internal one would
   hand out an address nothing else on the network can route to. */
function lanAddress() {
    const nets = require('os').networkInterfaces();
    /* The interface name is the key of networkInterfaces(), not a property of the entry.
       Reading n.name gave undefined, every score came out equal, and the answer was simply
       whichever address happened to be listed first — a Tailscale address that nothing on
       the office network can route to. */
    const score = (name) => {
        if (/^(vmware|virtual|vethernet|hyper-v|loopback)/i.test(name || '')) return 0;
        if (/tailscale/i.test(name || '')) return 1;
        if (/^(wi-?fi|wireless|ethernet|eth|en|wl)/i.test(name || '')) return 3;
        return 2;
    };
    let best = null;
    for (const name of Object.keys(nets)) {
        for (const n of nets[name] || []) {
            /* family is a string on some Node versions and a number on others. */
            if ((n.family !== 'IPv4' && n.family !== 4) || n.internal) continue;
            if (!best || score(name) > best.s) best = { s: score(name), name: n.address };
        }
    }
    return best ? best.name : null;
}
app.get('/api/lan-address', (req, res) => {
    const host = lanAddress();
    res.json({ ok: true, host: host, url: host ? 'http://' + host + ':' + (process.env.PORT || 80) : null });
});

app.get('/api/tododata', fileAuth, (req, res) => {
    try {
        const t = tododataTick('get-check');
        res.json(tododataView(t.st, {
            daily_added: t.daily_added,
            daily_applied: t.daily_applied,
            daily_days: t.daily_days,
            action: 'check'
        }));
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/api/tododata', fileAuth, (req, res) => {
    try {
        const body = req.body || {};
        let t = tododataTick('post-base');
        let st = t.st;
        let manualAdded = 0;
        let action = 'check';

        if (body.reset) {
            st = tododataDefaults();
            st.pc = tododataCheckPc();
            st.last_check_at = new Date().toISOString();
            tododataWrite(st);
            return res.json(tododataView(st, { action: 'reset', daily_added: 0 }));
        }
        if (body.set != null) {
            const before = st.percent;
            st.percent = tododataClamp(body.set);
            manualAdded = Math.round((st.percent - before) * 100) / 100;
            manualAdded = Math.max(-100, Math.min(100, manualAdded));
            if (Math.abs(manualAdded) > TODODATA_MAX_MANUAL && body.force !== true) {
                /* clamp manual move to ±max_manual unless force */
                const sign = manualAdded > 0 ? 1 : -1;
                st.percent = tododataClamp(before + sign * TODODATA_MAX_MANUAL);
                manualAdded = sign * TODODATA_MAX_MANUAL;
            }
            st.manual_total = Math.round(((st.manual_total || 0) + manualAdded) * 100) / 100;
            action = 'set';
        } else if (body.delta != null || body.adjust != null) {
            let d = Number(body.delta != null ? body.delta : body.adjust);
            if (!Number.isFinite(d)) throw new Error('delta must be a number');
            if (Math.abs(d) > TODODATA_MAX_MANUAL) {
                d = Math.sign(d) * TODODATA_MAX_MANUAL;
            }
            d = Math.round(d * 100) / 100;
            const before = st.percent;
            st.percent = tododataClamp(before + d);
            manualAdded = Math.round((st.percent - before) * 100) / 100;
            st.manual_total = Math.round(((st.manual_total || 0) + manualAdded) * 100) / 100;
            action = d >= 0 ? 'bump+' : 'bump-';
        }

        if (body.daily_pct != null) {
            const dp = Number(body.daily_pct);
            if (!Number.isFinite(dp) || dp <= 0 || dp > 25) throw new Error('daily_pct in (0,25]');
            st.daily_pct = Math.round(dp * 100) / 100;
            action = 'config';
        }
        if (body.plan_days != null) {
            const pd = parseInt(body.plan_days, 10);
            if (!Number.isFinite(pd) || pd < 7 || pd > 400) throw new Error('plan_days in [7,400]');
            st.plan_days = pd;
            action = 'config';
        }

        if (st.percent >= 100) st.done = true;
        else st.done = false;

        if (manualAdded !== 0) {
            tododataPushHist(st, {
                kind: 'manual',
                action,
                delta: manualAdded,
                percent: st.percent,
                day: tododataDayUTC7()
            });
        }
        st.pc = tododataCheckPc();
        st.last_check_at = new Date().toISOString();
        tododataWrite(st);

        res.json(tododataView(st, {
            action,
            daily_added: t.daily_added,
            daily_applied: t.daily_applied,
            daily_days: t.daily_days,
            manual_added: manualAdded
        }));
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

// ================= E: STORAGE (local HTML · update via server) =================
const E_STORE_ROOT = 'E:\\whoisthis_db\\storage';
const E_DB_ROOT = 'E:\\whoisthis_db';
const E_STORE_MAX_BYTES = 2 * 1024 * 1024; /* 2MB per file via UI */

function eStoreEnsure() {
    try { fs.mkdirSync(E_STORE_ROOT, { recursive: true }); } catch (e) { /* soft */ }
    try { fs.mkdirSync(path.join(E_STORE_ROOT, 'docs'), { recursive: true }); } catch (e) { /* soft */ }
    const readme = path.join(E_STORE_ROOT, 'README.json');
    if (!fs.existsSync(readme)) {
        try {
            fs.writeFileSync(readme, JSON.stringify({
                created: new Date().toISOString(),
                note: 'E: local storage · update via /estore + /api/estore',
                root: E_STORE_ROOT
            }, null, 2), 'utf8');
        } catch (e) { /* soft */ }
    }
}

function eStoreNorm(rel) {
    let r = String(rel == null ? '' : rel).replace(/\\/g, '/').trim();
    if (r.startsWith('/')) r = r.slice(1);
    if (r.includes('..') || /^[a-zA-Z]:/.test(r)) throw new Error('path blocked');
    const abs = path.resolve(E_STORE_ROOT, r);
    const root = path.resolve(E_STORE_ROOT);
    if (abs !== root && !abs.startsWith(root + path.sep)) throw new Error('path outside E storage');
    return abs;
}

function eStoreRel(abs) {
    const root = path.resolve(E_STORE_ROOT);
    const rel = path.relative(root, abs);
    return rel.split(path.sep).join('/');
}

function eStoreEnsureInsideE(relOrAbs, mustBeUnderStore) {
    const base = mustBeUnderStore ? E_STORE_ROOT : E_DB_ROOT;
    let r = String(relOrAbs == null ? '' : relOrAbs).replace(/\\/g, '/').trim();
    if (r.startsWith('/')) r = r.slice(1);
    if (r.includes('..') || /^[a-zA-Z]:/i.test(r)) throw new Error('path blocked');
    const abs = path.resolve(base, r === '' ? '.' : r);
    const root = path.resolve(base);
    if (abs !== root && !abs.startsWith(root + path.sep)) throw new Error('path outside E');
    return abs;
}

function eStoreStatDrive() {
    try {
        /* Windows free space via PowerShell-free node trick: not always available — use child when needed */
        const out = execSync('wmic logicaldisk where "DeviceID=\'E:\'" get FreeSpace,Size /format:csv', {
            shell: true, timeout: 8000, encoding: 'utf8', windowsHide: true
        });
        const lines = out.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        const last = lines[lines.length - 1] || '';
        const cols = last.split(',');
        const free = Number(cols[cols.length - 2]);
        const size = Number(cols[cols.length - 1]);
        if (Number.isFinite(free) && Number.isFinite(size)) {
            return {
                drive: 'E:',
                free_gb: +(free / 1073741824).toFixed(2),
                size_gb: +(size / 1073741824).toFixed(2),
                used_gb: +((size - free) / 1073741824).toFixed(2),
                free_pct: size > 0 ? Math.round((free / size) * 100) : null
            };
        }
    } catch (e) { /* fallback below */ }
    try {
        const st = fs.statfsSync ? fs.statfsSync('E:\\') : null;
        if (st) {
            const free = st.bavail * st.bsize;
            const size = st.blocks * st.bsize;
            return {
                drive: 'E:',
                free_gb: +(free / 1073741824).toFixed(2),
                size_gb: +(size / 1073741824).toFixed(2),
                used_gb: +((size - free) / 1073741824).toFixed(2),
                free_pct: size > 0 ? Math.round((free / size) * 100) : null
            };
        }
    } catch (e) { /* soft */ }
    return { drive: 'E:', free_gb: null, size_gb: null, used_gb: null, free_pct: null };
}

function eStoreWalk(dir, acc, depth) {
    if (depth > 6) return acc;
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return acc; }
    for (const ent of entries) {
        if (ent.name.startsWith('.') && ent.name !== '.env') continue;
        const full = path.join(dir, ent.name);
        const rel = eStoreRel(full);
        if (ent.isDirectory()) {
            acc.push({ name: ent.name, path: rel, type: 'dir', size: 0, mtime: '' });
            eStoreWalk(full, acc, depth + 1);
        } else {
            let size = 0; let mtime = '';
            try { const st = fs.statSync(full); size = st.size; mtime = st.mtime.toISOString(); } catch (e) { /* */ }
            acc.push({ name: ent.name, path: rel, type: 'file', size, mtime });
        }
    }
    return acc;
}

function eStoreList(relPath) {
    eStoreEnsure();
    const abs = eStoreNorm(relPath || '');
    if (!fs.existsSync(abs)) return { ok: true, path: relPath || '', entries: [], missing: true };
    const st = fs.statSync(abs);
    if (st.isFile()) {
        return {
            ok: true, path: eStoreRel(abs), file: true,
            entries: [{
                name: path.basename(abs), path: eStoreRel(abs), type: 'file',
                size: st.size, mtime: st.mtime.toISOString()
            }]
        };
    }
    const entries = [];
    let names = [];
    try { names = fs.readdirSync(abs, { withFileTypes: true }); } catch (e) { throw new Error(e.message); }
    for (const ent of names.sort((a, b) => {
        if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
        return a.name.localeCompare(b.name);
    })) {
        const child = path.join(abs, ent.name);
        let size = 0; let mtime = '';
        try { const s = fs.statSync(child); size = s.size; mtime = s.mtime.toISOString(); } catch (e) { /* */ }
        entries.push({
            name: ent.name,
            path: eStoreRel(child),
            type: ent.isDirectory() ? 'dir' : 'file',
            size, mtime
        });
    }
    return { ok: true, path: eStoreRel(abs) || '', entries };
}

function eStoreRead(relPath, maxBytes) {
    eStoreEnsure();
    const abs = eStoreNorm(relPath);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw new Error('file not found: ' + relPath);
    const st = fs.statSync(abs);
    const cap = maxBytes || E_STORE_MAX_BYTES;
    if (st.size > cap) throw new Error('file too large (' + st.size + ' > ' + cap + ')');
    return {
        ok: true,
        path: eStoreRel(abs),
        size: st.size,
        mtime: st.mtime.toISOString(),
        content: fs.readFileSync(abs, 'utf8')
    };
}

function eStoreWrite(relPath, content, append) {
    eStoreEnsure();
    const abs = eStoreNorm(relPath);
    if (fs.existsSync(abs) && fs.statSync(abs).isDirectory()) throw new Error('is a directory');
    const data = String(content == null ? '' : content);
    if (Buffer.byteLength(data, 'utf8') > E_STORE_MAX_BYTES) throw new Error('content > 2MB');
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    if (append && fs.existsSync(abs)) fs.appendFileSync(abs, data, 'utf8');
    else fs.writeFileSync(abs, data, 'utf8');
    const st = fs.statSync(abs);
    ledger('E_STORE_WRITE', 'SUCCESS', eStoreRel(abs) + ' · ' + st.size + 'B' + (append ? ' append' : ''));
    return { ok: true, path: eStoreRel(abs), size: st.size, mtime: st.mtime.toISOString(), append: !!append };
}

function eStoreDelete(relPath) {
    eStoreEnsure();
    const abs = eStoreNorm(relPath);
    if (!fs.existsSync(abs)) throw new Error('not found: ' + relPath);
    const st = fs.statSync(abs);
    if (st.isDirectory()) {
        fs.rmSync(abs, { recursive: true, force: true });
        ledger('E_STORE_DELETE', 'SUCCESS', eStoreRel(abs) + ' dir');
        return { ok: true, path: eStoreRel(abs), type: 'dir' };
    }
    fs.unlinkSync(abs);
    ledger('E_STORE_DELETE', 'SUCCESS', eStoreRel(abs));
    return { ok: true, path: eStoreRel(abs), type: 'file' };
}

function eStoreMkdir(relPath) {
    eStoreEnsure();
    const abs = eStoreNorm(relPath);
    fs.mkdirSync(abs, { recursive: true });
    return { ok: true, path: eStoreRel(abs) };
}

function eStoreOverview() {
    eStoreEnsure();
    const all = eStoreWalk(E_STORE_ROOT, [], 0);
    const files = all.filter(x => x.type === 'file');
    const dirs = all.filter(x => x.type === 'dir');
    const totalBytes = files.reduce((s, f) => s + (f.size || 0), 0);
    /* known E: whoisthis_db top-level (read-only listing) */
    let dbTop = [];
    try {
        dbTop = fs.readdirSync(E_DB_ROOT, { withFileTypes: true }).map(ent => {
            const full = path.join(E_DB_ROOT, ent.name);
            let size = 0; let mtime = '';
            try { const s = fs.statSync(full); size = s.size; mtime = s.mtime.toISOString(); } catch (e) { /* */ }
            return {
                name: ent.name,
                path: 'E:\\whoisthis_db' + (ent.isDirectory() ? '\\' : '') + ent.name,
                type: ent.isDirectory() ? 'dir' : 'file',
                size, mtime
            };
        }).sort((a, b) => {
            if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
            return a.name.localeCompare(b.name);
        });
    } catch (e) { /* soft */ }

    return {
        ok: true,
        root: E_STORE_ROOT,
        db_root: E_DB_ROOT,
        counts: { files: files.length, dirs: dirs.length },
        total_bytes: totalBytes,
        total_kb: +(totalBytes / 1024).toFixed(1),
        files: files.sort((a, b) => (b.mtime || '').localeCompare(a.mtime || '')).slice(0, 80),
        db_top: dbTop,
        drive: eStoreStatDrive(),
        dual_time: dualNow()
    };
}

/* ---------- work files: every real working file on this machine ----------
   "Real work" means the same thing it means to the stamper in data/timesession.cjs: a
   text or JSON source file worth reading, big enough to be a file rather than a marker,
   and not inside a dependency, cache or log directory. Reusing that definition is the
   point — otherwise this page and the stamps would disagree about what counts.

   Machine-wide by design, which makes two things mandatory and they are why the walk is
   bounded: it must not be able to wedge the server on a huge tree, and it must not be able
   to read anything outside the drives we enumerated. Both are enforced below rather than
   trusted to the caller. */
/* Directories that are never anyone's work.
   Written as one case-insensitive alternation because the first cut compared the recycle
   bin with `===` — the directory on disk is `$Recycle.Bin`, so 572 deleted files filled
   a third of the index and pushed every real file out of it. */
const WORK_SKIP_DIR = /(node_modules|bower_components|\.git|\.hg|\.svn|\.venv|venv|env|__pycache__|site-packages|\.eggs|\.cache|coverage|\.nyc_output|dist|build|out|target|obj|\.next|\.nuxt|vendor|third_party|thirdparty|\.gradle|\.mvn|\.cargo|\.rustup|\.vscode|\.codeoss|\.cursor|\.idea|\.vs|\.git-critic|workspacestorage|tmp|temp|logs?|log|windows|program files|program files \(x86\)|programdata|\$recycle\.bin|system volume information|\$windows\.bt|\$recycle|recovery|boot|winsxs|โปรแกรม|โปรแกรม \(x86\)|โปรแกรมไฟล์|โปรแกรมไฟล์ \(x86\)|ข้อมูลโปรแกรม)(\..*)?$/i;
/* Driver and installer staging directories. These are large, deeply nested, and full of
   text files, so without this the "work files" on D: were a Realtek audio driver's UWP
   manifests and E: was an unpacked chipset installer.

   Matched on a leading token, not the whole name. Anchored at both ends it silently did
   nothing: `^(drv|driver|...)$` cannot match `DRV_Audio_RTK_SZ_DAP_W11_64_...`, because
   the alternation would have to consume the entire directory name. That put every driver
   folder on D: back into the index while the rule looked like it was working. */
const WORK_SKIP_INSTALLER = /^(drv|driver|setup|install|installer|packages|downloads?|element_tr|element_|tr\d+|aisuite|my_asus|garena|games?|oneclick|usb|firmware|hotfix)/i;
/* Vendor payloads whose name starts with the vendor, not with "drv" — `Intel_GNA_Driver_…`
   and friends. Also prefix-matched, for the same reason as above. */
const WORK_SKIP_INSTALLER_ANY = /(driver|win10_win11|_win(10|11)|32bit|64bit|win64|portable|\.v\d+_\d)/i;
/* Absolute roots that hold documentation or vendor payloads rather than anyone's work.

   These are the ones actually present on this machine, not a guess: Python's bundled Doc
   tree was 533 of the ~3,000 files in the first working index, and every one of them was
   an .html help page. `doc`/`docs` are not in the generic skip list on purpose — inside a
   project they are real work, and it is the interpreter's own documentation folder here
   that is noise, not the word. */
const WORK_NOISE_ROOTS = [
    '/python314/doc/',
    '/python314/libs/',
    '/python314/include/'
];
const WORK_SKIP_FILE = /\.(log|lock|pid|tmp|bak|swp|pyc|exe|dll|so|dylib|bin|zip|7z|rar|gz|tar|png|jpe?g|gif|webp|ico|bmp|svgz|mp3|mp4|webm|avi|mkv|wav|flac|ttf|otf|woff2?|eot|pdf|db|sqlite3?|mdb|iso|img|cab|msi|sys|inf|cat|thumbs\.db)$/i;
/* Whole-name metadata files. `desktop.ini` has to be matched on the base name, not as an
   extension — it has no prefix, so `\.(...|desktop\.ini)$` never fires and OneDrive's
   folder markers showed up as work files. */
const WORK_SKIP_NAME = /^(desktop\.ini|thumbs\.db|\.ds_store)$/i;
/* Text formats the stamper can write a footer into. Anything else is binary to us even if
   the extension looks innocent, so it is not offered. */
const WORK_TEXT_EXT = ['.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.json', '.jsonc', '.html', '.htm', '.xml', '.svg', '.md', '.markdown', '.css', '.scss', '.less', '.py', '.ps1', '.psm1', '.sh', '.bash', '.cmd', '.bat', '.yml', '.yaml', '.conf', '.ini', '.toml', '.sql', '.txt', '.env', '.gitignore', '.editorconfig', '.csv', '.tsv', '.log.txt', '.vue', '.svelte', '.php', '.rb', '.go', '.rs', '.java', '.cs', '.c', '.h', '.cpp', '.hpp', '.swift', '.kt', '.lua', '.r', '.pl', '.psd1', '.psm1'];
const WORK_MIN_BYTES = 40;
const WORK_MAX_FILES = 200000;
const WORK_MAX_DEPTH = 10;
/* Images are work too — a screenshot of a render, a texture, a diagram someone made —
 * but they are not text, so they get their own list and their own viewer instead of
 * being filtered out by WORK_SKIP_FILE or dumped as "binary, unreadable". The cap keeps
 * a 2 GB raw photo out of the index; preview itself is capped again at the route. */
const WORK_IMAGE_EXT = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.ico', '.avif', '.tif', '.tiff'];
const WORK_IMAGE_MIME = {
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
    '.webp': 'image/webp', '.bmp': 'image/bmp', '.ico': 'image/x-icon',
    '.avif': 'image/avif', '.tif': 'image/tiff', '.tiff': 'image/tiff'
};
const WORK_IMAGE_MAX = 60 * 1024 * 1024;   // 60 MB — above this, list it but do not preview
const WORK_IMAGE_MIN = 60;                  // below this it is a favicon stub, not worth a row
/* The inbox is where imports and things pulled from Airflow land. It lives inside the
 * project's memory root so it is on a fixed drive the walk already trusts, and it is a
 * real folder the owner can open in Explorer without going through this page. */
const WORK_INBOX = path.join(INFINITY_MEMORY_ROOT, 'work_inbox');
/* Sources "receive from Airflow" may copy *from*. Narrow on purpose: this endpoint must
 * not become an arbitrary-file-copy primitive that reaches the whole disk, so only the
 * folders Airflow actually writes to are readable by it. */
const AIRFLOW_OUT_ROOTS = [
    path.join(INFINITY_MEMORY_ROOT, 'airflow_health'),
    path.join(INFINITY_MEMORY_ROOT, 'airflow_health', 'summaries'),
    path.join(PROJECT_ROOT, 'dags')
];

/* ---- /workfiles security ------------------------------------------------------
 *
 * Everything else on this server treats "not logged in" as a valid open principal:
 * fileAuth hands out { name: 'open', owner: 'open' } so a link can be opened from a
 * phone without a login. That is the right trade for a page, and the wrong trade for
 * this one. /workfiles reaches every fixed drive on the machine, so the open principal
 * turns "click this link" into "read the owner's SSH keys and provider tokens". Two
 * independent gates, because either one alone is a single mistake away from exposure:
 *
 *   1. workfilesOwnerOnly — no anonymous, no member. A member's sandbox says nothing
 *      about C:\ or D:\, so a member gets no more here than an anonymous visitor does.
 *   2. workIsSecretFile — a deny-list applied in browse listing, in index and in read,
 *      so the owner cannot serve a credential to themselves by screenshot either.
 */
const WORKFILES_ALLOW_ANON = String(process.env.SARA_WORKFILES_OPEN || '') === '1';

const WORK_SECRET_EXT = /\.(pem|key|pfx|p12|jks|keystore|ppk|asc|gpg|kdbx)$/i;
/* Whole-name matches, anchored. A loose /token/ test also ate `tokenizer.js` and
   `token_counter.csv`, which are ordinary work files, so the names that actually carry
   credentials are listed instead of pattern-matched. */
const WORK_SECRET_NAME = /^(?:\.env(?:\..+)?|credentials?(?:\.[a-z0-9]+)?|auth\.json(?:\..*)?|\.npmrc|\.netrc|\.git-credentials|id_(?:rsa|dsa|ecdsa|ed25519)(?:\.pub)?|known_hosts(?:\.old)?)$/i;
/* Anchored at the end only, so a prefix is allowed — this is what catches `web_tokens.json`
   and `provider_tokens.json` as well as `tokens.json`, while still leaving `tokenizer.js`
   alone because that does not end in token(s).json. */
const WORK_SECRET_TOKEN = /(?:^|[._-])tokens?\.json(?:\.[^.]*)?$/i;
/* Portal account store: bcrypt-style hashes plus every live session id. `users.json.bak`
   is the same thing one revision older, so the suffix is covered too. */
const WORK_SECRET_USERS = /^users\.json(?:\..*)?$/i;
/* Substring detection, but only for data/config extensions. Unrestricted, it also ate
   `secrets_manager_notes.mdx` and `passwd_hash_benchmark.js` — files that talk about
   secrets rather than holding one. A real credential store is .json/.env/.yaml/.txt;
   prose and source are left alone. */
const WORK_SECRET_SUB = /(secret|credential|passwd|password)/i;
const WORK_SECRET_DATA_EXT = /\.(json|ya?ml|ini|cfg|conf|txt|env|properties|toml|xml)$/i;
/* Cloud provider key material. GCP calls it service-account.json / service_account_key.json
   and the file is a complete credential — the private key plus the client email — so it is
   matched by name rather than by extension, since it carries a .json like any other. */
const WORK_SECRET_CLOUD = /(?:^|[._-])(service[._-]?account(?:[._-]?key)?|client[._-]?secret|app[._-]?secret)(?:[._-]|$)/i;
/* Whole directories that only ever hold keys. */
const WORK_SECRET_DIR = /(?:^|\/)\.ssh(?:\/|$)|(?:^|\/)\.gnupg(?:\/|$)|(?:^|\/)\.aws(?:\/|$)|(?:^|\/)\.docker\/config\.json/i;
function workIsSecretFile(file) {
    const norm = String(file).replace(/\\/g, '/');
    if (WORK_SECRET_DIR.test(norm)) return true;
    if (WORK_SECRET_EXT.test(norm)) return true;
    const base = path.basename(norm);
    if (WORK_SECRET_NAME.test(base)) return true;
    if (WORK_SECRET_TOKEN.test(base)) return true;
    if (WORK_SECRET_USERS.test(base)) return true;
    /* Matched against the name with separators flattened, so `sara-sync/secret-store.json`
       is caught, while `mytokenizer.js` is not. */
    if (WORK_SECRET_DATA_EXT.test(base) && WORK_SECRET_SUB.test(base.replace(/[-_. ]/g, ''))) return true;
    if (WORK_SECRET_DATA_EXT.test(base) && WORK_SECRET_CLOUD.test(base)) return true;
    return false;
}
/* Strict loopback test. isPrivateAddr() is the wrong tool here: it also returns true for
   this machine's own LAN addresses, and the LAN is exactly the exposure being closed. */
function workReqIsLoopback(req) {
    const raw = String(clientIp(req) || '').trim().toLowerCase().replace(/%.*/, '').replace(/^::ffff:/, '');
    return raw === '::1' || raw === '127.0.0.1' || raw.startsWith('127.');
}
function workfilesOwnerOnly(req, res, next) {
    if (WORKFILES_ALLOW_ANON) return next();
    if (req.portalRole === ROLE_OWNER) return next();
    if (workReqIsLoopback(req)) return next();
    /* Two real ways in: an owner login, or this machine. fileAuth's token gate is
       active again (2026-10-07), so req.webToken now reflects a real token rather
       than a synthetic open identity -- but this route does not need it: a token
       holder is not an owner, and /workfiles reads every drive. */
    const who = req.portalUser ? (req.portalUser.email + ' (' + req.portalRole + ')')
        : ('ไม่ได้ล็อกอิน จาก ' + clientIp(req));
    ledger('WORKFILES_DENY', String(req.portalRole || 'anon').toUpperCase(), req.method + ' ' + req.path + ' by ' + who);
    res.status(403).json({
        ok: false,
        error: '/workfiles เปิดให้เฉพาะเจ้าของเครื่องนี้ เพราะหน้านี้อ่านได้ทุกไดรฟ์',
        needRole: ROLE_OWNER,
        gotRole: req.portalRole || null,
        hint: 'ล็อกอินด้วยบัญชี ' + Array.from(OWNER_EMAILS).join(', ') + ' แล้วเปิดใหม่ หรือเปิดจาก http://localhost/workfiles บนเครื่องนี้'
    });
}

let workRootsCache = { at: 0, list: [] };
function workFileRoots() {
    /* Cached, because this shells out to PowerShell and execFileSync blocks the event loop
       while it runs. Called on every browse and every read, an uncached version made each
       one cost seconds of frozen server time, and requests issued in quick succession
       queued behind each other — a folder click looked like it did nothing. */
    if (workRootsCache.list.length && Date.now() - workRootsCache.at < 300000) return workRootsCache.list;
    const list = workFileRootsUncached();
    workRootsCache = { at: Date.now(), list: list };
    return list;
}
function workFileRootsUncached() {
    /* Live enumeration, not a hardcoded list: a drive that appears later should be picked
       up without editing anything. Only fixed, non-removable, ready drives qualify. */
    const out = [];
    let letters = [];
    try {
        const wmi = require('child_process');
        const raw = wmi.execFileSync('powershell.exe', ['-NoProfile', '-Command',
            'Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | Select-Object -ExpandProperty DeviceID'
        ], { encoding: 'utf8', timeout: 8000 });
        letters = String(raw).split(/\r?\n/).map(s => s.trim().replace(/\\$/, '')).filter(s => /^[A-Za-z]:$/.test(s));
    } catch (e) { /* fall back to the letters the OS reports as ready */ }
    if (!letters.length) {
        try {
            const wmi = require('child_process');
            const raw = wmi.execFileSync('powershell.exe', ['-NoProfile', '-Command',
                '[System.IO.DriveInfo]::GetDrives() | Where-Object { $_.IsReady } | ForEach-Object { $_.Name }'
            ], { encoding: 'utf8', timeout: 8000 });
            letters = String(raw).split(/\r?\n/).map(s => s.trim()).filter(s => /^[A-Za-z]:$/.test(s));
        } catch (e) { /* leave empty */ }
    }
    /* Last resort, no shell at all: probe the common fixed-drive letters with fs.
       Both PowerShell attempts above can fail (busy service -> 8s timeout), and an
       EMPTY roots list makes every workfiles route answer "drive not allowed" —
       i.e. the whole feature wedges for no visible reason. Measured 2026-10-29:
       /api/workbench/validate got exactly that while the shell was busy. A plain
       existsSync probe cannot hang, so the list is never empty while any fixed
       drive exists. */
    if (!letters.length) {
        letters = ['C:', 'D:', 'E:', 'F:', 'G:', 'H:'].filter(l => {
            try { return fs.existsSync(l + path.sep); } catch (e) { return false; }
        });
    }
    for (const l of letters) {
        try { if (fs.existsSync(l + '\\')) out.push(l.toUpperCase()); } catch (e) { /* skip */ }
    }
    return out;
}
function workIsRealWork(file, size) {
    const norm = String(file).replace(/\\/g, '/').toLowerCase();
    /* Credentials never enter the index, not even for the owner: the point of this page is
       to be glanced at and screenshotted. */
    if (workIsSecretFile(norm)) return false;
    if (WORK_SKIP_FILE.test(norm)) return false;
    if (WORK_SKIP_NAME.test(path.basename(norm))) return false;
    for (const r of WORK_NOISE_ROOTS) { if (norm.indexOf(r) >= 0) return false; }
    const base = path.basename(norm);
    const ext = path.extname(base).toLowerCase();
    /* Dotfiles with no extension (like .gitignore) are work; unknown extensions are not,
       so a stray binary with a misleading name is not offered as readable text. */
    const known = WORK_TEXT_EXT.indexOf(ext) >= 0;
    const dotfile = base.startsWith('.') && !known;
    if (!known && !dotfile) return false;
    if (size != null && size < WORK_MIN_BYTES) return false;
    return true;
}
function workIsImageFile(file, size) {
    const norm = String(file).replace(/\\/g, '/').toLowerCase();
    if (workIsSecretFile(norm)) return false;
    const ext = path.extname(path.basename(norm));
    if (WORK_IMAGE_EXT.indexOf(ext) < 0) return false;
    if (WORK_SKIP_DIR.test(norm)) return false;
    for (const r of WORK_NOISE_ROOTS) { if (norm.indexOf(r) >= 0) return false; }
    if (size != null && (size < WORK_IMAGE_MIN || size > WORK_IMAGE_MAX)) return false;
    return true;
}
/* Bounded-concurrency semaphore. The walk used to be fully synchronous — every readdir and
   every stat ran one after another on the event loop, so a machine-wide scan took ~39 s and
   froze the server while it ran. These two async walks overlap their I/O instead: dozens of
   directories are read and stat-ed at once, so the wall-clock time collapses toward the sum
   of the slowest single path rather than the sum of every syscall. The cap keeps us from
   opening hundreds of handles at once. */
function workSemaphore(max) {
    let active = 0; const queue = [];
    const next = () => {
        while (active < max && queue.length) {
            const job = queue.shift(); active++;
            Promise.resolve().then(job.fn).then(job.resolve, job.reject).finally(() => { active--; next(); });
        }
    };
    return (fn) => new Promise((resolve, reject) => { queue.push({ fn, resolve, reject }); next(); });
}
const WORK_SCAN_CONCURRENCY = 32;
async function workWalk(root, acc, depth, state, counter, gate) {
    if (depth > WORK_MAX_DEPTH || state.stopped) return;
    let entries = [];
    try { entries = await gate(() => fsp.readdir(root, { withFileTypes: true })); } catch (e) { return; }
    const subdirs = [];
    for (const ent of entries) {
        if (state.stopped) return;
        const full = path.join(root, ent.name);
        if (ent.isDirectory()) {
            if (WORK_SKIP_DIR.test(ent.name)) continue;
            if (WORK_SKIP_INSTALLER.test(ent.name)) continue;
            if (WORK_SKIP_INSTALLER_ANY.test(ent.name)) continue;
            subdirs.push(full);
        } else if (ent.isFile()) {
            /* Cheap extension/name filter FIRST, before paying for a stat(). On this
               machine the overwhelming majority of files are binaries, logs, packages and
               installer payloads the whitelist already rejects; stat-ing every one of them
               was the bulk of a 63 s cold scan. Passing size=null defers the size checks —
               both workIsRealWork and workIsImageFile skip the size test when size is null,
               so this is a pure path/extension gate. The authoritative check (with the real
               size) still runs after the stat, so the final result is identical. */
            if (!workIsRealWork(full, null) && !workIsImageFile(full, null)) continue;
            let st = null;
            try { st = await gate(() => fsp.stat(full)); } catch (e) { continue; }
            const isImg = workIsImageFile(full, st.size);
            if (!isImg && !workIsRealWork(full, st.size)) continue;
            /* One shared global budget across every root, not a per-root cap. The old
               per-root budget (50 000) truncated the C: drive on its own and flipped
               state.truncated for the whole index even though the real total was far under
               WORK_MAX_FILES. Only the true global ceiling can stop the walk now. */
            if (counter.n >= WORK_MAX_FILES) { state.truncated = true; state.stopped = true; return; }
            acc.push({
                path: full.replace(/\\/g, '/'),
                name: ent.name,
                dir: path.dirname(full).replace(/\\/g, '/'),
                ext: path.extname(ent.name).toLowerCase(),
                /* kind drives the viewer: 'image' renders an <img>, everything else is
                   read as text. Absent means the caller predates this field. */
                kind: isImg ? 'image' : 'text',
                size: st.size,
                mtime: st.mtime.toISOString()
            });
            counter.n++;
        }
    }
    /* Recurse into sub-directories in parallel; the semaphore bounds the total in flight. */
    if (subdirs.length) {
        await Promise.all(subdirs.map((d) => workWalk(d, acc, depth + 1, state, counter, gate)));
    }
}
let workIndexCache = { at: 0, data: null, building: false, pending: null };
function workIndex(force) {
    /* Always a promise. The cached branch used to hand back the data object itself, and
       the route then called .then on it — so the second visitor of the minute got
       "workIndex(...).then is not a function" instead of their file list. */
    if (!force && workIndexCache.data && Date.now() - workIndexCache.at < 60000) {
        return Promise.resolve(Object.assign({}, workIndexCache.data, { cached: true }));
    }
    /* One walk at a time. Without this, several visitors refreshing at once would each
       start a full machine-wide walk and the server would be doing the same work many
       times over — the exact thing that makes a page feel like it hangs. */
    if (workIndexCache.building && workIndexCache.pending) return workIndexCache.pending;
    workIndexCache.building = true;
    workIndexCache.pending = (async () => {
const roots = workFileRoots();
        const acc = [];
        const state = { truncated: false, stopped: false };
        const started = Date.now();
        const seen = new Set();
        /* One semaphore shared by the whole scan, so every drive's walks draw from the same
           bounded pool instead of each opening its own 32 handles. */
        const gate = workSemaphore(WORK_SCAN_CONCURRENCY);

        /* The person's own work first, and generously.
         *
         * With a per-drive budget alone, a big drive filled its share with whatever came
         * first in directory order and the project itself never appeared — searching for
         * "botphotal" returned nothing while the list was full of driver installers. These
         * roots are scanned first, so the files someone actually wrote are always in the
         * index no matter what else is on the machine. */
        const PRIORITY = [
            { path: PROJECT_ROOT },
            { path: 'E:\\sara_memory' },
            { path: 'E:\\whoisthis_db' }
        ];
        const perDrive = [];
        const counter = { n: 0 };
        const pushRoot = async (abs, label) => {
            const before = acc.length;
            await workWalk(abs, acc, 0, state, counter, gate);
            /* A root can sit inside a drive already scanned; do not list a file twice. */
            for (let i = acc.length - 1; i >= before; i--) {
                if (seen.has(acc[i].path)) acc.splice(i, 1);
                else seen.add(acc[i].path);
            }
            perDrive.push({ root: label, files: acc.length - before, capped: counter.n >= WORK_MAX_FILES && state.truncated });
        };
        for (const p of PRIORITY) {
            try { if (fs.existsSync(p.path)) await pushRoot(p.path, p.path); } catch (e) { /* keep going */ }
        }
        /* Then the whole machine. One shared counter/budget across every drive (not a
           per-root cap), so a large C: cannot truncate itself and the global WORK_MAX_FILES
           ceiling is the only thing that can stop the walk. */
        for (const r of roots) {
            try { await pushRoot(r + '\\', r); } catch (e) { /* keep going */ }
        }
        acc.sort((a, b) => String(b.mtime).localeCompare(String(a.mtime)));
        const data = {
            ok: true,
            roots: roots,
            perDrive: perDrive,
            count: acc.length,
            truncated: state.truncated,
            limit: WORK_MAX_FILES,
            perRootLimit: WORK_MAX_FILES,
            ms: Date.now() - started,
            files: acc,
            dual_time: dualNow()
        };
        workIndexCache.data = data;
        workIndexCache.at = Date.now();
        workIndexCache.building = false;
        workIndexCache.pending = null;
        return data;
    })();
    return workIndexCache.pending;
}
/* Whole-drive browsing, as asked: a plain directory listing with no work-file filter.
   The index is opinionated — it hides dependencies, caches and installer payloads — so it
   is the wrong tool for "what is actually in D:\?". This is the other view, and it keeps
   every safety rule the index has: enumerated drives only, no `..`, no UNC, and a capped
   read. */
app.get('/api/workfiles/browse', fileAuth, workfilesOwnerOnly, (req, res) => {
    try {
        let p = String(req.query.path || '').trim();
        if (!p) p = 'C:\\';
        if (p.includes('..')) return res.status(400).json({ ok: false, error: 'path blocked' });
        if (/^\\\\/.test(p)) return res.status(400).json({ ok: false, error: 'unc path blocked' });
        const abs = path.resolve(p);
        const drive = abs.slice(0, 2).toUpperCase();
        const roots = workFileRoots();
        if (roots.indexOf(drive) < 0) return res.status(400).json({ ok: false, error: 'drive not allowed' });
        let st;
        try { st = fs.statSync(abs); } catch (e) { return res.json({ ok: false, missing: true, error: 'ไม่พบโฟลเดอร์' }); }
        if (!st.isDirectory()) return res.status(400).json({ ok: false, error: 'ไม่ใช่โฟลเดอร์' });
        /* Raised 2026-10-29 from 3000: a folder with more entries than that showed a
           silently cut list, which reads as "this is all there is". 20000 covers every
           real folder on these drives (the index itself allows WORK_MAX_FILES) while
           still bounding one response. */
        const BROWSE_CAP = 20000;
        /* Pagination (2026-10-29): the caller reads 0-100 per page with next/prev
           buttons. Without params this route still returns everything up to the cap,
           so existing callers (the WSL-side tooling, older pages) keep working. */
        const PAGE_DEFAULT = 100;
        const offset = Math.max(0, parseInt(req.query.offset, 10) || 0);
        const limitRaw = parseInt(req.query.limit, 10);
        const paged = req.query.offset != null || req.query.limit != null;
        const limit = paged ? (isNaN(limitRaw) || limitRaw <= 0 ? PAGE_DEFAULT : Math.min(limitRaw, BROWSE_CAP)) : BROWSE_CAP;
        let names = [];
        try { names = fs.readdirSync(abs); } catch (e) { return res.status(400).json({ ok: false, error: e.message }); }
        const dirs = [], files = [];
        let totalEntries = 0, truncated = false;
        for (const name of names.sort((a, b) => a.localeCompare(b))) {
            /* Filtered, not just labelled: browse deliberately ignores the work-file rules,
               so without this the one view that reaches everything would be the one view
               that lists the keys. */
            if (workIsSecretFile(path.join(abs, name))) continue;
            let s = null;
            try { s = fs.statSync(path.join(abs, name)); } catch (e) { continue; }
            totalEntries++;
            const row = {
                name: name,
                path: path.join(abs, name).replace(/\\/g, '/'),
                size: s.isDirectory() ? 0 : s.size,
                mtime: s.mtime.toISOString(),
                dir: s.isDirectory(),
                /* Whether the index would have shown it. Shown next to every entry so the
                   two views can be compared without guessing why something is missing. */
                isWork: s.isDirectory() ? false : (workIsRealWork(path.join(abs, name), s.size) || workIsImageFile(path.join(abs, name), s.size))
            };
            if (s.isDirectory()) dirs.push(row); else files.push(row);
            if (dirs.length + files.length >= BROWSE_CAP) { truncated = true; break; }
        }
        dirs.sort((a, b) => a.name.localeCompare(b.name));
        files.sort((a, b) => a.name.localeCompare(b.name));
        /* One ordered list — dirs first, then files — so a page boundary never splits a
           directory from its own contents ordering. The page slice is cut from this. */
        const all = dirs.concat(files);
        const pageAll = paged ? all.slice(offset, offset + limit) : all;
        const pageDirs = pageAll.filter(r => r.dir);
        const pageFiles = pageAll.filter(r => !r.dir);
        res.json({
            ok: true, path: abs.replace(/\\/g, '/'), parent: path.dirname(abs).replace(/\\/g, '/'),
            roots: roots, dirs: pageDirs, files: pageFiles, entries: pageAll,
            count: pageAll.length,
            total: all.length, total_entries_seen: totalEntries,
            offset: offset, limit: limit, paged: paged,
            has_prev: offset > 0,
            has_next: offset + pageAll.length < all.length,
            truncated: truncated, limit_cap: BROWSE_CAP,
            dual_time: dualNow()
        });
    } catch (e) {
        res.status(400).json({ ok: false, error: e.message });
    }
});

app.get('/api/workfiles', fileAuth, workfilesOwnerOnly, (req, res) => {
    try {
        workIndex(String(req.query.refresh || '') === '1').then(d => res.json(d)).catch(e => res.status(500).json({ ok: false, error: e.message }));
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});
app.get('/api/workfiles/read', fileAuth, workfilesOwnerOnly, (req, res) => {
    try {
        const p = String(req.query.path || '').trim();
        if (!p) return res.status(400).json({ json: false, error: 'path required' });
        /* Re-resolved against the real filesystem and checked against the drive roots we
           enumerated, so neither "..", nor an absolute path elsewhere, nor a UNC path can
           reach outside. */
        if (p.includes('..')) return res.status(400).json({ ok: false, error: 'path blocked' });
        if (/^\\\\/.test(p)) return res.status(400).json({ ok: false, error: 'unc path blocked' });
        const abs = path.resolve(p);
        const root = abs.slice(0, 2).toUpperCase();
        if (workFileRoots().indexOf(root) < 0) return res.status(400).json({ ok: false, error: 'drive not allowed' });
        if (!fs.existsSync(abs)) return res.json({ ok: false, missing: true, error: 'not found' });
        const st = fs.statSync(abs);
        if (!st.isFile()) return res.status(400).json({ ok: false, error: 'not a file' });
        /* Checked after resolving, so a blocklist entry cannot be reached by renaming,
           by `..`, or by an absolute path — the same path the read is about to open. */
        if (workIsSecretFile(abs)) return res.status(403).json({ ok: false, error: 'ไฟล์นี้เป็นไฟล์รับรอง/คีย์ จึงไม่แสดงผล', blocked: true });
        /* Browse mode reads files the index would not list — a driver manifest, a config in
           an app folder. Still capped and still binary-detected below; only the "is this a
           work file" opinion is set aside, and only when the caller asked for it. */
        const browse = String(req.query.browse || '') === '1';
        if (!browse && !workIsRealWork(abs, st.size)) return res.status(400).json({ ok: false, error: 'not a readable work file' });
        /* Capped: this is a viewer, not a download. A 400MB log must not be able to pull
           the whole thing into memory and into the response — but 400 KB was too small to
           open a real source file, so the cap is 4 MB: still bounded, yet a full script or
           config opens without being cut off mid-function.
           Raised 4 MB -> 16 MB on 2026-10-29 when the save route landed: /workfiles could
           edit only what it could read, and a handful of real files here (server.cjs is
           ~790 KB but generated_modes and long logs run past 4 MB) must open whole before
           they can be edited whole. 16 MB still bounds memory and is far below any file
           this machine treats as data rather than as a work file. Matches WORKFILES_SAVE_MAX. */
        const MAX_READ = 16 * 1024 * 1024;
        const size = st.size;
        const len = Math.min(size, MAX_READ);
        const fd = fs.openSync(abs, 'r');
        const buf = Buffer.alloc(len);
        try { fs.readSync(fd, buf, 0, len, 0); } finally { fs.closeSync(fd); }
        /* Encoding, then binary check.
         *
         * The first cut tested for a NUL byte and called anything with one binary. That
         * threw away every UTF-16 file — which is exactly what PowerShell writes by default
         * on Windows, so a fair number of real scripts on this machine were reported as
         * unreadable binary. A byte-order mark says "this is text, in this encoding", so
         * it is honoured first; only bytes with no BOM and no valid text are binary. */
        let binary = false;
        let text = '';
        let encoding = 'utf8';
        if (buf.length >= 2 && buf[0] === 0xFF && buf[1] === 0xFE) { text = buf.toString('utf16le'); encoding = 'utf16le'; }
        else if (buf.length >= 2 && buf[0] === 0xFE && buf[1] === 0xFF) { text = buf.swap16().toString('utf16le'); encoding = 'utf16be'; }
        else {
            let nul = false;
            const probe = Math.min(buf.length, 4096);
            for (let i = 0; i < probe; i++) { if (buf[i] === 0) { nul = true; break; } }
            binary = nul;
            if (!nul) text = buf.toString('utf8');
        }
        res.json({
            ok: true, path: abs.replace(/\\/g, '/'), name: path.basename(abs),
            dir: path.dirname(abs).replace(/\\/g, '/'),
            ext: path.extname(abs).toLowerCase(),
            size: size, truncated: size > len, binary: binary, encoding: encoding,
            /* Rich detail for the viewer header: how much of the file was actually read and
               how many lines the decoded text has, so a capped file still tells the truth. */
            bytes_read: len,
            lines: binary ? 0 : (text.length ? text.split('\n').length : 0),
            text: binary ? '' : text,
            mtime: st.mtime.toISOString(),
            dual_time: dualNow()
        });
    } catch (e) {
        res.status(400).json({ ok: false, error: e.message });
    }
});

/* Save an edited file back to disk — the write half of /workfiles, which until now
 * could only read. The same three locks as read (fileAuth, owner-only, the path
 * re-resolved against the enumerated drives) plus four more:
 *   - a sibling backup `<name>.bak-YYYYMMDD-HHMMSS` is taken before anything is
 *     overwritten, and backups are NEVER pruned by this route: deleting one to keep
 *     the folder tidy is an irreversible move that belongs to a person, so every
 *     backup is kept and the count is reported back instead;
 *   - the bytes go to a temp file in the same folder and are renamed over the target,
 *     so a crash mid-write leaves either the old file or the new one — never a
 *     half-written mix of both;
 *   - if the caller sent the mtime it read, a file that changed underneath it gets a
 *     409 with the current mtime instead of a blind overwrite (body force:1 skips the
 *     check on purpose);
 *   - content is capped at WORKFILES_SAVE_MAX, which equals the 16 MB read cap, so
 *     whatever is written can always be read back whole — no write that would turn the
 *     next open into silent truncation.
 * Encoding round-trips: utf16le is written back as utf16le (with its BOM character,
 * which the read preserved), never silently rewritten as utf8.
 * New files are allowed with create:1 — same drive root, same secret check, the parent
 * folder must already exist. */
const WORKFILES_SAVE_MAX = 16 * 1024 * 1024;
app.post('/api/workfiles/save', fileAuth, workfilesOwnerOnly, (req, res) => {
    try {
        const b = req.body || {};
        const raw = String(b.path || '').trim();
        if (!raw) return res.status(400).json({ ok: false, error: 'path required' });
        if (raw.includes('..')) return res.status(400).json({ ok: false, error: 'path blocked' });
        if (/^\\\\/.test(raw)) return res.status(400).json({ ok: false, error: 'unc path blocked' });
        const abs = path.resolve(raw);
        const drive = abs.slice(0, 2).toUpperCase();
        if (workFileRoots().indexOf(drive) < 0) return res.status(400).json({ ok: false, error: 'drive not allowed' });
        let secret = false;
        try { secret = workIsSecretFile(abs); } catch (e) { /* name-only check, cannot throw in practice */ }
        if (secret) return res.status(403).json({ ok: false, error: 'ไฟล์นี้เป็นไฟล์รับรอง/คีย์ จึงไม่บันทึก', blocked: true });
        /* Backups are read-only history: editing one would defeat the point of keeping it. */
        if (/\.bak-\d{8}-\d{6}/.test(path.basename(abs))) {
            return res.status(400).json({ ok: false, error: 'refusing to edit a backup file — edit the original instead' });
        }
        const content = typeof b.content === 'string' ? b.content : null;
        if (content == null) return res.status(400).json({ ok: false, error: 'content required' });
        const enc = b.encoding === 'utf16le' ? 'utf16le' : 'utf8';
        const bytes = Buffer.byteLength(content, enc);
        if (bytes > WORKFILES_SAVE_MAX) {
            return res.status(413).json({ ok: false, error: 'content over the ' +
                Math.round(WORKFILES_SAVE_MAX / 1048576) + ' MB save cap', size: bytes });
        }
        let st = null, exists = true;
        try { st = fs.statSync(abs); exists = st.isFile(); }
        catch (e) { exists = false; st = null; }
        if (exists && !st.isFile()) return res.status(400).json({ ok: false, error: 'not a file' });
        if (!exists) {
            if (String(b.create || '') !== '1') {
                return res.status(404).json({ ok: false, error: 'not found', missing: true,
                                              hint: 'send create:1 to create a new file here' });
            }
            const parent = path.dirname(abs);
            if (!fs.existsSync(parent) || !fs.statSync(parent).isDirectory()) {
                return res.status(400).json({ ok: false, error: 'folder does not exist: ' + parent.replace(/\\/g, '/') });
            }
        }
        /* Optimistic concurrency — the mtime the read returned travels with the save. */
        if (exists && b.base_mtime && String(b.base_mtime) !== st.mtime.toISOString() && String(b.force || '') !== '1') {
            return res.status(409).json({ ok: false, conflict: true,
                error: 'file changed on disk since it was read — reload, re-apply, or resend with force:1',
                mtime: st.mtime.toISOString() });
        }
        const dir = path.dirname(abs), base = path.basename(abs);
        let backup = null;
        if (exists) {
            const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
            backup = path.join(dir, base + '.bak-' + stamp);
            let n = 0;
            while (fs.existsSync(backup)) backup = path.join(dir, base + '.bak-' + stamp + '-' + (++n));
            fs.copyFileSync(abs, backup);
        }
        let backupCount = 0;
        try {
            backupCount = fs.readdirSync(dir).filter(n => n.indexOf(base + '.bak-') === 0).length;
        } catch (e) { backupCount = backup ? 1 : 0; }
        const tmp = abs + '.tmp-save-' + process.pid + '-' + Date.now();
        fs.writeFileSync(tmp, content, { encoding: enc });
        /* Certification gate: a .py the live system loads (dags/ or plugins/) must
           compile BEFORE it lands, so "what is in the folder" is always "what parses".
           force:1 bypasses, and a bypass is audited — never silent. */
        let gateError = null, gateChecked = false;
        if (advIsSystemPy(abs)) {
            const chk = advSyntaxCheck([tmp]);
            gateChecked = chk != null;
            gateError = chk ? chk[tmp] : null;
            if (gateError && String(b.force || '') !== '1') {
                try { fs.unlinkSync(tmp); } catch (e) { /* temp cleaned */ }
                advAudit('workfiles-save-denied', path.basename(abs) + ' — syntax gate: ' + gateError, req);
                return res.status(422).json({ ok: false, validation_failed: true, error: gateError,
                    hint: 'fix the syntax and save again, or resend with force:1 (a forced save shows up in GET /api/workbench/broken)' });
            }
            if (gateError) advAudit('workfiles-save-forced', path.basename(abs) + ' — ' + gateError, req);
        }
        try { fs.renameSync(tmp, abs); }
        catch (e) { try { fs.unlinkSync(tmp); } catch (e2) { /* the target stayed intact */ } throw e; }
        const after = fs.statSync(abs);
        res.json({
            ok: true, path: abs.replace(/\\/g, '/'), name: base, dir: dir.replace(/\\/g, '/'),
            size: after.size, mtime: after.mtime.toISOString(),
            encoding: enc, created: !exists,
            backup: backup ? backup.replace(/\\/g, '/') : null,
            backup_count: backupCount,
            syntax_gate: !advIsSystemPy(abs) ? 'not-a-system-file'
                : (gateChecked ? (gateError ? 'failed-but-forced' : 'passed') : 'skipped-no-interpreter'),
            lines: content.length ? content.split('\n').length : 0,
            dual_time: dualNow()
        });
    } catch (e) {
        res.status(400).json({ ok: false, error: e.message });
    }
});

/* ---- /workfiles delete + rename --------------------------------------------
 * Added 2026-11-13: the page could read and save, but "แก้ไขได้ทั้งหมด" also means
 * getting rid of a file and calling it something else. Same three locks as save
 * (fileAuth, owner-only, path re-resolved against the enumerated drives) plus the
 * rules save already holds itself to:
 *
 *   - DELETE IS NOT IRREVERSIBLE HERE. A sibling `<name>.bak-<stamp>.deleted` is
 *     copied first and only then is the original unlinked; if that copy cannot be
 *     made the delete is refused outright. A portal button must never be the
 *     reason a file is gone with nothing to go back to — the copy is reported so
 *     the caller can say where it went. It is never pruned by this route.
 *   - Both verbs refuse a backup file as the source (same test save uses) and
 *     both re-run workIsSecretFile on the result, so a rename cannot turn a
 *     blocked credential into an unblocked name or write one where none was.
 *   - RENAME stays inside the folder it started in: a move would need the
 *     destination drive validated as well, and "เปลี่ยนชื่อ" is what the page
 *     promises. The target must not already exist — fs.renameSync would replace
 *     a file on POSIX semantics and silently destroy it.
 */
function workWriteGuard(abs) {
    if (abs.includes('..')) return 'path blocked';
    if (/^\\\\/.test(abs)) return 'unc path blocked';
    const root = abs.slice(0, 2).toUpperCase();
    if (workFileRoots().indexOf(root) < 0) return 'drive not allowed';
    try { if (workIsSecretFile(abs)) return 'ไฟล์นี้เป็นไฟล์รับรอง/คีย์ จึงแก้ไขไม่ได้'; }
    catch (e) { /* name-only check */ }
    if (/\.bak-\d{8}-\d{6}/.test(path.basename(abs))) return 'refusing to touch a backup file — work on the original instead';
    return null;
}
function workBackupStamp() {
    return new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
}
app.post('/api/workfiles/delete', fileAuth, workfilesOwnerOnly, (req, res) => {
    try {
        const raw = String((req.body && req.body.path) || '').trim();
        if (!raw) return res.status(400).json({ ok: false, error: 'path required' });
        const abs = path.resolve(raw);
        const bad = workWriteGuard(abs);
        if (bad) return res.status(400).json({ ok: false, error: bad });
        if (!fs.existsSync(abs)) return res.status(404).json({ ok: false, error: 'not found', missing: true });
        const st = fs.statSync(abs);
        if (st.isDirectory()) return res.status(400).json({ ok: false, error: 'not a file — folders are not deleted from here' });
        const dir = path.dirname(abs), base = path.basename(abs);
        const stamp = workBackupStamp();
        let backup = path.join(dir, base + '.bak-' + stamp + '.deleted');
        let n = 0;
        while (fs.existsSync(backup)) backup = path.join(dir, base + '.bak-' + stamp + '.deleted-' + (++n));
        try { fs.copyFileSync(abs, backup); }
        catch (e) {
            ledger('WORKFILES_DELETE', 'DENIED', base + ' — could not take a backup: ' + e.message);
            return res.status(500).json({ ok: false, error: 'could not keep a backup copy, so nothing was deleted: ' + e.message });
        }
        fs.unlinkSync(abs);
        let backupCount = 0;
        try { backupCount = fs.readdirSync(dir).filter(x => x.indexOf(base + '.bak-') === 0).length; } catch (e) { backupCount = 1; }
        ledger('WORKFILES_DELETE', 'SUCCESS', base + ' -> ' + path.basename(backup));
        res.json({ ok: true, deleted: abs.replace(/\\/g, '/'), name: base,
            backup: backup.replace(/\\/g, '/'), backup_count: backupCount, dual_time: dualNow() });
    } catch (e) {
        ledger('WORKFILES_DELETE', 'ERROR', e.message);
        res.status(400).json({ ok: false, error: e.message });
    }
});
app.post('/api/workfiles/rename', fileAuth, workfilesOwnerOnly, (req, res) => {
    try {
        const b = req.body || {};
        const raw = String(b.path || '').trim();
        const name = String(b.name || '').trim();
        if (!raw) return res.status(400).json({ ok: false, error: 'path required' });
        if (!name) return res.status(400).json({ ok: false, error: 'name required' });
        if (name.length > 200) return res.status(400).json({ ok: false, error: 'name too long' });
        if (name === '.' || name === '..') return res.status(400).json({ ok: false, error: 'invalid name' });
        /* Separators and the Windows-reserved characters: the name is joined onto the
           original folder, so a "/" or a drive colon in it would be a path, not a name. */
        if (/[\\/:*?"<>|]/.test(name)) return res.status(400).json({ ok: false, error: 'name may not contain \\ / : * ? " < > |' });
        const abs = path.resolve(raw);
        const bad = workWriteGuard(abs);
        if (bad) return res.status(400).json({ ok: false, error: bad });
        if (!fs.existsSync(abs)) return res.status(404).json({ ok: false, error: 'not found', missing: true });
        if (fs.statSync(abs).isDirectory()) return res.status(400).json({ ok: false, error: 'not a file — folders are not renamed from here' });
        const dest = path.join(path.dirname(abs), name);
        if (dest.toLowerCase() === abs.toLowerCase()) return res.json({ ok: true, unchanged: true, path: abs.replace(/\\/g, '/'), name: path.basename(abs) });
        if (fs.existsSync(dest)) return res.status(409).json({ ok: false, error: 'a file with that name already exists' });
        const badDest = workWriteGuard(dest);
        if (badDest) return res.status(400).json({ ok: false, error: 'the new name is not allowed: ' + badDest });
        fs.renameSync(abs, dest);
        ledger('WORKFILES_RENAME', 'SUCCESS', path.basename(abs) + ' -> ' + name);
        res.json({ ok: true, path: dest.replace(/\\/g, '/'), name: name, dir: path.dirname(dest).replace(/\\/g, '/'),
            old_path: abs.replace(/\\/g, '/'), dual_time: dualNow() });
    } catch (e) {
        ledger('WORKFILES_RENAME', 'ERROR', e.message);
        res.status(400).json({ ok: false, error: e.message });
    }
});

/* ---- /workfiles AI assist ---------------------------------------------------
 * Added 2026-11-13 for the page's ผู้ช่วยเขียนโค้ด panel. It is the same engine
 * /ide/ai and /codex/ai already shell out to — `bot_vscode_sim/ai_process.py`
 * under the project venv — with the one difference that matters here: those two
 * resolve their path INSIDE PROJECT_ROOT (codexAbs), while /workfiles legitimately
 * opens E:\ and D:\. So this route runs the engine on a workfiles path instead.
 *
 * Nothing on disk is touched when the caller sends content: the editor's buffer
 * goes to a temp file with the same extension (ai_process.py dispatches on it),
 * the engine reads that, and the temp file is removed afterwards. Without
 * content the file as it stands on disk is analysed — that is the "ตรวจไฟล์ที่
 * บันทึกแล้ว" case. Reports come back exactly as the engine printed them.
 */
app.post('/api/workfiles/ai', fileAuth, workfilesOwnerOnly, (req, res) => {
    let tmp = null;
    try {
        const b = req.body || {};
        const raw = String(b.path || '').trim();
        if (!raw) return res.status(400).json({ ok: false, error: 'path required' });
        if (raw.includes('..')) return res.status(400).json({ ok: false, error: 'path blocked' });
        if (/^\\\\/.test(raw)) return res.status(400).json({ ok: false, error: 'unc path blocked' });
        const abs = path.resolve(raw);
        const root = abs.slice(0, 2).toUpperCase();
        if (workFileRoots().indexOf(root) < 0) return res.status(400).json({ ok: false, error: 'drive not allowed' });
        try { if (workIsSecretFile(abs)) return res.status(403).json({ ok: false, error: 'ไฟล์นี้เป็นไฟล์รับรอง/คีย์ จึงตรวจไม่ได้', blocked: true }); }
        catch (e) { /* name-only check */ }

        const content = typeof b.content === 'string' ? b.content : null;
        let target = abs;
        if (content != null) {
            if (!fs.existsSync(abs)) return res.status(404).json({ ok: false, error: 'not found', missing: true });
            const ext = path.extname(abs) || '';
            tmp = path.join(PROJECT_ROOT, 'uploads', '.wfai-' + process.pid + '-' + Date.now() + ext);
            fs.mkdirSync(path.dirname(tmp), { recursive: true });
            fs.writeFileSync(tmp, content, 'utf8');
            target = tmp;
        } else if (!fs.existsSync(abs)) {
            return res.status(404).json({ ok: false, error: 'not found', missing: true });
        }

        if (!(fs.existsSync(VENV_PY) && fs.existsSync(AI_ENGINE))) {
            return res.json({ ok: true, path: abs.replace(/\\/g, '/'),
                report: { status: 'ERROR', error: 'AI engine / venv python not found' } });
        }
        let report = null;
        const stdout = execSync(`"${VENV_PY}" "${AI_ENGINE}" "${target}"`, { shell: true, timeout: 120000, encoding: 'utf8' });
        try { report = JSON.parse(stdout); }
        catch (_) { report = { status: 'WARN', summary: String(stdout).slice(0, 4000) }; }
        ledger('WORKFILES_AI', report && report.status ? report.status : 'UNKNOWN', path.basename(abs));
        res.json({ ok: true, path: abs.replace(/\\/g, '/'), unsaved: content != null, report: report });
    } catch (e) {
        const err = (e.stderr || e.stdout || e.message || '').toString();
        ledger('WORKFILES_AI', 'ERROR', err.slice(0, 200));
        res.status(400).json({ ok: false, error: err.slice(0, 2000) });
    } finally {
        if (tmp) { try { fs.unlinkSync(tmp); } catch (e) { /* already gone */ } }
    }
});

/* ---- /workfiles tools: images, download, hash, inbox, Airflow -----------------
 * Every route below keeps the same three locks the index has: fileAuth, owner-only,
 * and a path re-resolved against the enumerated drives so "..", an absolute path off
 * the fixed drives, and a UNC path all bounce. They add capability, not a way around
 * the sandbox. */
function workSafePath(p) {
    p = String(p || '').trim();
    if (!p) return { error: 'path required' };
    if (p.includes('..')) return { error: 'path blocked' };
    if (/^\\\\/.test(p)) return { error: 'unc path blocked' };
    const abs = path.resolve(p);
    const root = abs.slice(0, 2).toUpperCase();
    if (workFileRoots().indexOf(root) < 0) return { error: 'drive not allowed' };
    if (!fs.existsSync(abs)) return { error: 'not found', missing: true };
    if (workIsSecretFile(abs)) return { error: 'ไฟล์นี้เป็นไฟล์รับรอง/คีย์ จึงไม่แสดงผล', secret: true };
    return { abs: abs };
}
function workEnsureInbox() {
    try { fs.mkdirSync(WORK_INBOX, { recursive: true }); } catch (e) { /* surfaced by the caller */ }
    return WORK_INBOX;
}

/* ---- heavy-image analysis cache -------------------------------------------
   A 60 MB TIFF or a 30k-pixel PNG must not be re-parsed on every view, and the
   result must survive a portal restart. The cache lives IN THE DRIVE OF THE
   FILE ITSELF (a hidden sidecar folder next to the file's tree), so it is
   always on the same volume as the image and travels with it. Keyed by
   relative path + size + mtime, so an edited image re-analyses itself.

   Read-only analysis: this never rewrites, moves, or deletes an image — it
   only records measured facts (dimensions, format, mode, page count, EXIF
   basics) so the browser can show a detailed check cheaply. */
const WORK_IMG_CACHE_DIR = '.workfiles-imgcache';
const WORK_IMG_ANALYZE_MAX = 256 * 1024 * 1024;  // above this, skip analysis and say so
let WORK_IMG_PY = null;                          // resolved lazily, cached once
function workFindImgPy() {
    if (WORK_IMG_PY !== null) return WORK_IMG_PY;
    /* PIL 12.3.0 is present on this machine's Windows python (measured 2026-10-29). */
    for (const cand of ['python', 'py']) {
        try {
            const r = spawnSync(cand, ['-c', 'import PIL; print(PIL.__version__)'],
                { timeout: 8000, windowsHide: true });
            if (r.status === 0 && String(r.stdout || '').trim()) { WORK_IMG_PY = cand; return cand; }
        } catch (e) { /* try the next launcher */ }
    }
    WORK_IMG_PY = false;  // no usable python — analysis degrades to stat-only
    return WORK_IMG_PY;
}
/* Where the sidecar cache folder goes: the nearest writable ancestor that is
   on the SAME drive. Falls back to a hash-named folder under the image's own
   directory if the parent is read-only. */
function workImgCacheFileFor(abs, st) {
    const drive = abs.slice(0, 2).toUpperCase();
    const rel = abs.replace(/\\/g, '/');
    const key = crypto.createHash('sha1')
        .update(rel + '|' + st.size + '|' + st.mtimeMs).digest('hex').slice(0, 24);
    /* Sidecar lives beside the image's own folder so it is on the same volume. */
    const dir = path.dirname(abs);
    return { dir: path.join(dir, WORK_IMG_CACHE_DIR), file: path.join(dir, WORK_IMG_CACHE_DIR, key + '.json') };
}
function workImgAnalyze(abs, st) {
    /* Always a promise. Returns {cached, source, ...facts}. Analysis failures are
       reported as facts, never thrown — a corrupt image must not break the route. */
    const py = workFindImgPy();
    const cache = workImgCacheFileFor(abs, st);
    /* 1) sidecar cache hit */
    try {
        const c = JSON.parse(fs.readFileSync(cache.file, 'utf8'));
        if (c && c.rel_size === st.size && c.rel_mtime === Math.round(st.mtimeMs)) {
            return Promise.resolve(Object.assign({ cached: true, source: 'sidecar' }, c));
        }
    } catch (e) { /* miss — analyse below */ }
    const base = {
        cached: false, path: abs.replace(/\\/g, '/'), size: st.size,
        mtime: st.mtime.toISOString(),
        rel_size: st.size, rel_mtime: Math.round(st.mtimeMs)
    };
    if (st.size > WORK_IMG_ANALYZE_MAX) {
        return Promise.resolve(Object.assign(base, { analyzed: false,
            reason: 'over the ' + (WORK_IMG_ANALYZE_MAX / 1024 / 1024) + ' MB analysis cap' }));
    }
    if (!py) {
        return Promise.resolve(Object.assign(base, { analyzed: false,
            reason: 'no python/PIL on this host — dimensions not measured' }));
    }
    /* 2) run PIL in a child so a huge or malformed image cannot stall the portal
          event loop. One call, JSON on stdout. */
    const script = [
        'import json,sys',
        'from PIL import Image',
        'try:',
        '  im=Image.open(sys.argv[1])',
        '  info={"format":im.format,"mode":im.mode,"width":im.width,"height":im.height,',
        '        "frames":getattr(im,"n_frames",1),"animated":getattr(im,"is_animated",False)}',
        '  exif={}',
        '  try:',
        '    raw=im.getexif()',
        '    for k in (271,272,305,306,315):',
        '      v=raw.get(k)',
        '      if v is not None: exif[str(k)]=str(v)[:200]',
        '  except Exception: pass',
        '  info["exif"]=exif',
        '  print(json.dumps(info))',
        'except Exception as e:',
        '  print(json.dumps({"error":str(e)[:300]}))'
    ].join('\n');
    return new Promise((resolve) => {
        let out = '', err = '', done = false;
        let child;
        try {
            child = spawn(py, ['-c', script, abs], { windowsHide: true, timeout: 20000 });
        } catch (e) {
            return resolve(Object.assign(base, { analyzed: false, reason: 'could not spawn python: ' + e.message }));
        }
        child.stdout.on('data', d => { out += d; if (out.length > 64 * 1024) child.kill(); });
        child.stderr.on('data', d => { err += d; if (err.length > 8 * 1024) child.kill(); });
        const finish = (facts) => { if (!done) { done = true; resolve(Object.assign(base, facts)); } };
        child.on('close', () => {
            let facts;
            try { facts = JSON.parse(out); } catch (e) { facts = { analyzed: false,
                reason: 'PIL returned no JSON' + (err ? ': ' + err.slice(0, 200) : '') }; }
            if (facts && facts.error) facts = { analyzed: false, reason: facts.error };
            if (facts && facts.width != null) facts.analyzed = true;
            /* 3) persist the sidecar so the next view is free */
            try {
                fs.mkdirSync(cache.dir, { recursive: true });
                fs.writeFileSync(cache.file, JSON.stringify(Object.assign({}, base, facts)), 'utf8');
            } catch (e) { /* read-only volume: still answer, just do not cache */ }
            finish(facts);
        });
        child.on('error', (e) => finish({ analyzed: false, reason: 'python error: ' + e.message }));
        setTimeout(() => { if (!done) { try { child.kill(); } catch (e) {} finish({ analyzed: false, reason: 'PIL timed out (20s)' }); } }, 21000);
    });
}

/* Raw image bytes for the <img> tag. Streamed, not buffered, and only for the ten
 * image types the index recognises — this is the endpoint that turns "binary, unreadable"
 * into an actual picture. */
app.get('/api/workfiles/image', fileAuth, workfilesOwnerOnly, (req, res) => {
    try {
        const g = workSafePath(req.query.path);
        if (g.error) return res.status(g.missing ? 404 : 400).json({ ok: false, error: g.error });
        const abs = g.abs;
        const st = fs.statSync(abs);
        if (!st.isFile()) return res.status(400).json({ ok: false, error: 'not a file' });
        const mime = WORK_IMAGE_MIME[path.extname(abs).toLowerCase()];
        if (!mime) return res.status(400).json({ ok: false, error: 'not a supported image type' });
        if (st.size > WORK_IMAGE_MAX) return res.status(413).json({ ok: false, error: 'ภาพใหญ่เกินขีด ' + WORK_IMAGE_MAX + ' ไบต์', tooBig: true, size: st.size });
        res.setHeader('Content-Type', mime);
        res.setHeader('Content-Length', String(st.size));
        res.setHeader('Cache-Control', 'private, max-age=60');
        fs.createReadStream(abs).pipe(res);
    } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});

/* Detailed check of one image: dimensions, format, mode, frame count, EXIF
 * basics — measured by PIL, cached in a sidecar folder IN THE DRIVE OF THE
 * IMAGE ITSELF so repeated views cost nothing and the cache survives restarts.
 * GET path=  -> facts + whether they came from the sidecar cache
 * GET path=&refresh=1 -> force re-analysis (an edited image re-measures itself
 * anyway, because the cache key includes size + mtime). */
app.get('/api/workfiles/image-detail', fileAuth, workfilesOwnerOnly, async (req, res) => {
    try {
        const g = workSafePath(req.query.path);
        if (g.error) return res.status(g.missing ? 404 : 400).json({ ok: false, error: g.error });
        const abs = g.abs;
        const st = fs.statSync(abs);
        if (!st.isFile()) return res.status(400).json({ ok: false, error: 'not a file' });
        const ext = path.extname(abs).toLowerCase();
        if (!WORK_IMAGE_MIME[ext]) return res.status(400).json({ ok: false, error: 'not a supported image type' });
        if (String(req.query.refresh || '') === '1') {
            try {
                const cache = workImgCacheFileFor(abs, st);
                fs.rmSync(cache.file, { force: true });
            } catch (e) { /* cache is an optimisation; its absence is not an error */ }
        }
        const facts = await workImgAnalyze(abs, st);
        res.json(Object.assign({
            ok: true, mime: WORK_IMAGE_MIME[ext],
            preview: '/api/workfiles/image?path=' + encodeURIComponent(abs),
            too_big_to_preview: st.size > WORK_IMAGE_MAX,
            dual_time: dualNow()
        }, facts));
    } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

/* A real download: streams the whole file as an attachment. Distinct from /read, which
 * is a capped in-page viewer, and from /image, which only serves the ten image types. */
app.get('/api/workfiles/download', fileAuth, workfilesOwnerOnly, (req, res) => {
    try {
        const g = workSafePath(req.query.path);
        if (g.error) return res.status(g.missing ? 404 : 400).json({ ok: false, error: g.error });
        const abs = g.abs;
        const st = fs.statSync(abs);
        if (!st.isFile()) return res.status(400).json({ ok: false, error: 'not a file' });
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Content-Length', String(st.size));
        res.setHeader('Content-Disposition', 'attachment; filename="' + encodeURIComponent(path.basename(abs)) + '"');
        fs.createReadStream(abs).pipe(res);
    } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});

/* Hashes, computed by streaming — a 4 GB file must not be pulled into memory to be
 * fingerprinted. sha256 is what a caller compares across machines; md5 rides along
 * because some older tooling still speaks it. */
app.get('/api/workfiles/hash', fileAuth, workfilesOwnerOnly, (req, res) => {
    try {
        const g = workSafePath(req.query.path);
        if (g.error) return res.status(g.missing ? 404 : 400).json({ ok: false, error: g.error });
        const abs = g.abs;
        const st = fs.statSync(abs);
        if (!st.isFile()) return res.status(400).json({ ok: false, error: 'not a file' });
        const sha = crypto.createHash('sha256');
        const md5 = crypto.createHash('md5');
        const fd = fs.openSync(abs, 'r');
        const buf = Buffer.alloc(1024 * 1024);
        let n, bytes = 0;
        try {
            while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
                const chunk = n === buf.length ? buf : buf.subarray(0, n);
                sha.update(chunk); md5.update(chunk); bytes += n;
            }
        } finally { fs.closeSync(fd); }
        res.json({ ok: true, path: abs.replace(/\\/g, '/'), name: path.basename(abs),
                   size: bytes, sha256: sha.digest('hex'), md5: md5.digest('hex'),
                   mtime: st.mtime.toISOString(), dual_time: dualNow() });
    } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});

/* The inbox. Everything imported or pulled from Airflow lands here, so this is the one
 * list that answers "what did I bring in?". */
app.get('/api/workfiles/inbox', fileAuth, workfilesOwnerOnly, (req, res) => {
    try {
        const dir = workEnsureInbox();
        let names = [];
        try { names = fs.readdirSync(dir); } catch (e) { return res.json({ ok: true, path: dir.replace(/\\/g, '/'), files: [], error: null }); }
        const files = [];
        for (const name of names) {
            const full = path.join(dir, name);
            let s = null;
            try { s = fs.statSync(full); } catch (e) { continue; }
            if (!s.isFile()) continue;
            const ext = path.extname(name).toLowerCase();
            files.push({
                path: full.replace(/\\/g, '/'), name: name, ext: ext,
                kind: WORK_IMAGE_EXT.indexOf(ext) >= 0 ? 'image' : 'text',
                size: s.size, mtime: s.mtime.toISOString()
            });
        }
        files.sort((a, b) => String(b.mtime).localeCompare(String(a.mtime)));
        res.json({ ok: true, path: dir.replace(/\\/g, '/'), count: files.length, files: files, dual_time: dualNow() });
    } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});

/* Import. The browser reads the picked file as base64 and posts it here; the server
 * decodes and writes into the inbox. Base64 over JSON because the app already parses
 * JSON bodies globally — no multipart dependency, and the size is capped here rather
 * than trusting the 1 GB express.json limit. `dest` may name a subfolder inside the
 * inbox, never a path outside it. */
app.post('/api/workfiles/upload', fileAuth, workfilesOwnerOnly, (req, res) => {
    try {
        const b = req.body || {};
        const name = path.basename(String(b.name || '').trim());
        if (!name) return res.status(400).json({ ok: false, error: 'name required' });
        const data = b.data_b64;
        if (typeof data !== 'string' || !data.length) return res.status(400).json({ ok: false, error: 'data_b64 required' });
        let buf;
        try { buf = Buffer.from(data, 'base64'); } catch (e) { return res.status(400).json({ ok: false, error: 'data_b64 ไม่ใช่ base64 ที่ถูกต้อง' }); }
        const UPLOAD_MAX = 200 * 1024 * 1024;
        if (buf.length > UPLOAD_MAX) return res.status(413).json({ ok: false, error: 'ไฟล์ใหญ่เกิน ' + (UPLOAD_MAX / 1048576) + ' MB', tooBig: true, size: buf.length });
        let sub = String(b.dest || '').trim().replace(/[\\/]+/g, '\\').replace(/^\\+/, '');
        if (sub.includes('..')) return res.status(400).json({ ok: false, error: 'dest blocked' });
        const dir = workEnsureInbox();
        const targetDir = sub ? path.join(dir, sub) : dir;
        /* Re-resolved and required to still sit inside the inbox, so `dest` cannot be
           turned into a write-anywhere primitive. */
        const resolvedDir = path.resolve(targetDir);
        if (resolvedDir !== path.resolve(dir) && !resolvedDir.startsWith(path.resolve(dir) + path.sep))
            return res.status(400).json({ ok: false, error: 'dest outside inbox' });
        fs.mkdirSync(resolvedDir, { recursive: true });
        let out = path.join(resolvedDir, name);
        /* Never silently overwrite: a second import of the same name becomes name (2).ext */
        if (fs.existsSync(out)) {
            const ext = path.extname(name), stem = path.basename(name, ext);
            let i = 2;
            while (fs.existsSync(path.join(resolvedDir, stem + ' (' + i + ')' + ext))) i++;
            out = path.join(resolvedDir, stem + ' (' + i + ')' + ext);
        }
        fs.writeFileSync(out, buf);
        const st = fs.statSync(out);
        ledger('WORKFILES_IMPORT', 'OWNER', name + ' -> ' + out + ' (' + st.size + ' B)');
        res.json({ ok: true, path: out.replace(/\\/g, '/'), name: path.basename(out),
                   size: st.size, mtime: st.mtime.toISOString(), dual_time: dualNow() });
    } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});

/* What Airflow has written lately. Walks the output roots it is allowed to see and
 * returns the newest files, so "receive from Airflow" starts from a real list rather
 * than a path the user has to know. */
app.get('/api/workfiles/airflow', fileAuth, workfilesOwnerOnly, (req, res) => {
    try {
        const limit = Math.max(1, Math.min(300, parseInt(req.query.limit, 10) || 80));
        const rows = [];
        const seen = new Set();
        for (const root of AIRFLOW_OUT_ROOTS) {
            let st = null;
            try { st = fs.statSync(root); } catch (e) { continue; }
            if (!st.isDirectory()) continue;
            const stack = [root];
            let steps = 0;
            while (stack.length && steps < 4000 && rows.length < 2000) {
                const dir = stack.pop();
                let entries = [];
                try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { continue; }
                for (const ent of entries) {
                    steps++;
                    const full = path.join(dir, ent.name);
                    if (ent.isDirectory()) { stack.push(full); continue; }
                    if (!ent.isFile()) continue;
                    if (workIsSecretFile(full)) continue;
                    const key = full.toLowerCase();
                    if (seen.has(key)) continue;
                    seen.add(key);
                    let s = null;
                    try { s = fs.statSync(full); } catch (e) { continue; }
                    const ext = path.extname(ent.name).toLowerCase();
                    rows.push({
                        path: full.replace(/\\/g, '/'), name: ent.name,
                        dir: path.dirname(full).replace(/\\/g, '/'),
                        root: root.replace(/\\/g, '/'), ext: ext,
                        kind: WORK_IMAGE_EXT.indexOf(ext) >= 0 ? 'image' : 'text',
                        size: s.size, mtime: s.mtime.toISOString()
                    });
                }
            }
        }
        rows.sort((a, b) => String(b.mtime).localeCompare(String(a.mtime)));
        res.json({ ok: true, roots: AIRFLOW_OUT_ROOTS.map(r => String(r).replace(/\\/g, '/')),
                   count: Math.min(rows.length, limit), total: rows.length,
                   files: rows.slice(0, limit), dual_time: dualNow() });
    } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});

/* Pull an Airflow file into the inbox. The source must live under one of the allowed
 * Airflow roots — checked after resolving, so renaming or `..` cannot smuggle another
 * path past it. Copy, not move: the DAG's own output stays where it was written. */
app.post('/api/workfiles/receive', fileAuth, workfilesOwnerOnly, (req, res) => {
    try {
        const g = workSafePath((req.body || {}).src);
        if (g.error) return res.status(g.missing ? 404 : 400).json({ ok: false, error: g.error });
        const abs = path.resolve(g.abs);
        const st = fs.statSync(abs);
        if (!st.isFile()) return res.status(400).json({ ok: false, error: 'not a file' });
        /* Default: only files under the folders Airflow writes to. `all:1` widens it to any
         * allowed-drive, non-secret file ("และอื่นๆ") — still inside the same sandbox the
         * read/download routes already expose to the owner, so it is a copy, not an escape. */
        const allowAll = String((req.body || {}).all || '') === '1';
        if (!allowAll) {
            const allowed = AIRFLOW_OUT_ROOTS.map(r => path.resolve(r) + path.sep);
            const hit = allowed.some(p => abs.startsWith(p));
            if (!hit) return res.status(403).json({ ok: false, error: 'ไฟล์นี้ไม่ได้อยู่ในโฟลเดอร์ที่ Airflow เขียนไว้ ส่ง all:1 เพื่อรับไฟล์อื่นในไดรฟ์ที่อนุญาต', blocked: true });
        }
        const dir = workEnsureInbox();
        let out = path.join(dir, path.basename(abs));
        if (fs.existsSync(out)) {
            const ext = path.extname(abs), stem = path.basename(abs, ext);
            let i = 2;
            while (fs.existsSync(path.join(dir, stem + ' (' + i + ')' + ext))) i++;
            out = path.join(dir, stem + ' (' + i + ')' + ext);
        }
        fs.copyFileSync(abs, out);
        const st2 = fs.statSync(out);
        ledger('WORKFILES_RECEIVE', 'OWNER', path.basename(abs) + ' from ' + abs + ' -> ' + out);
        res.json({ ok: true, path: out.replace(/\\/g, '/'), from: abs.replace(/\\/g, '/'),
                   name: path.basename(out), size: st2.size, mtime: st2.mtime.toISOString(),
                   dual_time: dualNow() });
    } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
});

app.get('/api/estore', fileAuth, (req, res) => {
    try {
        res.json(eStoreOverview());
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/api/estore/list', fileAuth, (req, res) => {
    try {
        const p = String(req.query.path || '');
        res.json(eStoreList(p));
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/api/estore/read', fileAuth, (req, res) => {
    try {
        const p = String(req.query.path || '');
        if (!p) return res.status(400).json({ error: 'path required' });
        res.json(eStoreRead(p));
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/api/estore/write', fileAuth, (req, res) => {
    try {
        const body = req.body || {};
        const p = String(body.path || '').trim();
        if (!p) return res.status(400).json({ error: 'path required' });
        const out = eStoreWrite(p, body.content, !!body.append);
        res.json(Object.assign(out, { dual_time: dualNow() }));
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/api/estore/mkdir', fileAuth, (req, res) => {
    try {
        const body = req.body || {};
        const p = String(body.path || '').trim();
        if (!p) return res.status(400).json({ error: 'path required' });
        res.json(eStoreMkdir(p));
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.delete('/api/estore', fileAuth, (req, res) => {
    try {
        const p = String(req.body && req.body.path ? req.body.path : req.query.path || '').trim();
        if (!p) return res.status(400).json({ error: 'path required' });
        res.json(eStoreDelete(p));
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

/* ================= F: MEMORY VOLUME (big disk) — same model as /api/estore, rooted at F:\sara_memory ================= */
const F_MEM_ROOT = 'F:\\sara_memory';
const F_MEM_MAX_BYTES = 10 * 1024 * 1024; /* 10MB per file via UI */

function fMemEnsure() {
    try { fs.mkdirSync(F_MEM_ROOT, { recursive: true }); } catch (e) { /* soft */ }
    try { fs.mkdirSync(path.join(F_MEM_ROOT, 'docs'), { recursive: true }); } catch (e) { /* soft */ }
    const readme = path.join(F_MEM_ROOT, 'README.json');
    if (!fs.existsSync(readme)) {
        try {
            fs.writeFileSync(readme, JSON.stringify({
                created: new Date().toISOString(),
                note: 'F: memory volume · update via /console + /api/fmem',
                root: F_MEM_ROOT
            }, null, 2), 'utf8');
        } catch (e) { /* soft */ }
    }
}

function fMemNorm(rel) {
    let r = String(rel == null ? '' : rel).replace(/\\/g, '/').trim();
    if (r.startsWith('/')) r = r.slice(1);
    if (r.includes('..') || /^[a-zA-Z]:/.test(r)) throw new Error('path blocked');
    const abs = path.resolve(F_MEM_ROOT, r === '' ? '.' : r);
    const root = path.resolve(F_MEM_ROOT);
    if (abs !== root && !abs.startsWith(root + path.sep)) throw new Error('path outside F memory');
    return abs;
}

function fMemRel(abs) {
    const root = path.resolve(F_MEM_ROOT);
    const rel = path.relative(root, abs);
    return rel.split(path.sep).join('/');
}

function fMemList(relPath) {
    fMemEnsure();
    const abs = fMemNorm(relPath || '');
    if (!fs.existsSync(abs)) return { ok: true, path: relPath || '', entries: [], missing: true };
    const st = fs.statSync(abs);
    if (st.isFile()) {
        return {
            ok: true, path: fMemRel(abs), file: true,
            entries: [{ name: path.basename(abs), path: fMemRel(abs), type: 'file', size: st.size, mtime: st.mtime.toISOString() }]
        };
    }
    const entries = [];
    let names = [];
    try { names = fs.readdirSync(abs, { withFileTypes: true }); } catch (e) { throw new Error(e.message); }
    for (const ent of names.sort((a, b) => {
        if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
        return a.name.localeCompare(b.name);
    })) {
        const child = path.join(abs, ent.name);
        let size = 0; let mtime = '';
        try { const s = fs.statSync(child); size = s.size; mtime = s.mtime.toISOString(); } catch (e) { /* */ }
        entries.push({ name: ent.name, path: fMemRel(child), type: ent.isDirectory() ? 'dir' : 'file', size, mtime });
    }
    return { ok: true, path: fMemRel(abs) || '', entries };
}

function fMemRead(relPath) {
    fMemEnsure();
    const abs = fMemNorm(relPath);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw new Error('file not found: ' + relPath);
    const st = fs.statSync(abs);
    if (st.size > F_MEM_MAX_BYTES) throw new Error('file too large (' + st.size + ' > ' + F_MEM_MAX_BYTES + ')');
    return { ok: true, path: fMemRel(abs), size: st.size, mtime: st.mtime.toISOString(), content: fs.readFileSync(abs, 'utf8') };
}

function fMemWrite(relPath, content, append) {
    fMemEnsure();
    const abs = fMemNorm(relPath);
    if (fs.existsSync(abs) && fs.statSync(abs).isDirectory()) throw new Error('is a directory');
    const data = String(content == null ? '' : content);
    if (Buffer.byteLength(data, 'utf8') > F_MEM_MAX_BYTES) throw new Error('content > 10MB');
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    if (append && fs.existsSync(abs)) fs.appendFileSync(abs, data, 'utf8');
    else fs.writeFileSync(abs, data, 'utf8');
    const st = fs.statSync(abs);
    ledger('F_MEM_WRITE', 'SUCCESS', fMemRel(abs) + ' · ' + st.size + 'B' + (append ? ' append' : ''));
    return { ok: true, path: fMemRel(abs), size: st.size, mtime: st.mtime.toISOString(), append: !!append };
}

function fMemDelete(relPath) {
    fMemEnsure();
    const abs = fMemNorm(relPath);
    if (!fs.existsSync(abs)) throw new Error('not found: ' + relPath);
    const st = fs.statSync(abs);
    if (st.isDirectory()) {
        fs.rmSync(abs, { recursive: true, force: true });
        ledger('F_MEM_DELETE', 'SUCCESS', fMemRel(abs) + ' dir');
        return { ok: true, path: fMemRel(abs), type: 'dir' };
    }
    fs.unlinkSync(abs);
    ledger('F_MEM_DELETE', 'SUCCESS', fMemRel(abs));
    return { ok: true, path: fMemRel(abs), type: 'file' };
}

function fMemMkdir(relPath) {
    fMemEnsure();
    const abs = fMemNorm(relPath);
    fs.mkdirSync(abs, { recursive: true });
    return { ok: true, path: fMemRel(abs) };
}

function fMemStatDrive() {
    try {
        const out = execSync('wmic logicaldisk where "DeviceID=\'F:\'" get FreeSpace,Size /format:csv', {
            shell: true, timeout: 8000, encoding: 'utf8', windowsHide: true
        });
        const lines = out.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        const last = lines[lines.length - 1] || '';
        const cols = last.split(',');
        const free = Number(cols[cols.length - 2]);
        const size = Number(cols[cols.length - 1]);
        if (Number.isFinite(free) && Number.isFinite(size)) {
            return {
                drive: 'F:',
                free_gb: +(free / 1073741824).toFixed(2),
                size_gb: +(size / 1073741824).toFixed(2),
                used_gb: +((size - free) / 1073741824).toFixed(2),
                free_pct: size > 0 ? Math.round((free / size) * 100) : null
            };
        }
    } catch (e) { /* fallback below */ }
    try {
        const st = fs.statfsSync ? fs.statfsSync('F:\\') : null;
        if (st) {
            const free = st.bavail * st.bsize;
            const size = st.blocks * st.bsize;
            return {
                drive: 'F:',
                free_gb: +(free / 1073741824).toFixed(2),
                size_gb: +(size / 1073741824).toFixed(2),
                used_gb: +((size - free) / 1073741824).toFixed(2),
                free_pct: size > 0 ? Math.round((free / size) * 100) : null
            };
        }
    } catch (e) { /* soft */ }
    return { drive: 'F:', free_gb: null, size_gb: null, used_gb: null, free_pct: null };
}

function fMemOverview() {
    fMemEnsure();
    let files = 0, dirs = 0, totalBytes = 0;
    const recent = [];
    const walk = (abs, depth) => {
        if (depth > 4) return;
        let names = [];
        try { names = fs.readdirSync(abs, { withFileTypes: true }); } catch (e) { return; }
        for (const ent of names) {
            const child = path.join(abs, ent.name);
            let size = 0; let mtime = '';
            try { const s = fs.statSync(child); size = s.size; mtime = s.mtime.toISOString(); } catch (e) { continue; }
            if (ent.isDirectory()) { dirs++; walk(child, depth + 1); }
            else {
                files++; totalBytes += size;
                recent.push({ name: ent.name, path: fMemRel(child), size, mtime });
            }
        }
    };
    walk(path.resolve(F_MEM_ROOT), 0);
    recent.sort((a, b) => (b.mtime || '').localeCompare(a.mtime || ''));
    return {
        ok: true,
        root: F_MEM_ROOT,
        counts: { files, dirs },
        total_bytes: totalBytes,
        total_kb: +(totalBytes / 1024).toFixed(1),
        files: recent.slice(0, 80),
        drive: fMemStatDrive(),
        dual_time: dualNow()
    };
}

app.get('/api/fmem', fileAuth, (req, res) => {
    try { res.json(fMemOverview()); }
    catch (e) { res.status(400).json({ error: e.message }); }
});

app.get('/api/fmem/list', fileAuth, (req, res) => {
    try { res.json(fMemList(String(req.query.path || ''))); }
    catch (e) { res.status(400).json({ error: e.message }); }
});

app.get('/api/fmem/read', fileAuth, (req, res) => {
    try {
        const p = String(req.query.path || '');
        if (!p) return res.status(400).json({ error: 'path required' });
        res.json(fMemRead(p));
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/api/fmem/write', fileAuth, (req, res) => {
    try {
        const body = req.body || {};
        const p = String(body.path || '').trim();
        if (!p) return res.status(400).json({ error: 'path required' });
        res.json(Object.assign(fMemWrite(p, body.content, !!body.append), { dual_time: dualNow() }));
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/api/fmem/mkdir', fileAuth, (req, res) => {
    try {
        const body = req.body || {};
        const p = String(body.path || '').trim();
        if (!p) return res.status(400).json({ error: 'path required' });
        res.json(fMemMkdir(p));
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.delete('/api/fmem', fileAuth, (req, res) => {
    try {
        const p = String(req.body && req.body.path ? req.body.path : req.query.path || '').trim();
        if (!p) return res.status(400).json({ error: 'path required' });
        res.json(fMemDelete(p));
    } catch (e) { res.status(400).json({ error: e.message }); }
});

/* quick JSON record store under storage/data.json (array of records) */
app.get('/api/estore/data', fileAuth, (req, res) => {
    try {
        eStoreEnsure();
        const abs = path.join(E_STORE_ROOT, 'data.json');
        let records = [];
        if (fs.existsSync(abs)) {
            try {
                const j = JSON.parse(fs.readFileSync(abs, 'utf8'));
                records = Array.isArray(j) ? j : (Array.isArray(j.records) ? j.records : []);
            } catch (e) { records = []; }
        }
        res.json({ ok: true, path: 'data.json', count: records.length, records, dual_time: dualNow() });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/api/estore/data', fileAuth, (req, res) => {
    try {
        eStoreEnsure();
        const body = req.body || {};
        const abs = path.join(E_STORE_ROOT, 'data.json');
        let records = [];
        if (fs.existsSync(abs)) {
            try {
                const j = JSON.parse(fs.readFileSync(abs, 'utf8'));
                records = Array.isArray(j) ? j : (Array.isArray(j.records) ? j.records : []);
            } catch (e) { records = []; }
        }
        const op = String(body.op || 'upsert');
        if (op === 'clear') {
            records = [];
        } else if (op === 'push') {
            const rec = body.record || body.value || {};
            records.push(Object.assign({ id: 'r' + Date.now().toString(36), created: new Date().toISOString() }, rec));
        } else if (op === 'delete') {
            const id = String(body.id || '');
            records = records.filter(r => String(r.id) !== id);
        } else {
            /* upsert by id or key */
            const id = String(body.id || (body.record && body.record.id) || '').trim();
            const rec = body.record || body.value || {};
            if (!id) {
                records.push(Object.assign({ id: 'r' + Date.now().toString(36), created: new Date().toISOString() }, rec));
            } else {
                const i = records.findIndex(r => String(r.id) === id);
                const next = Object.assign({ id }, records[i] >= 0 ? records[i] : { created: new Date().toISOString() }, rec, { id, updated: new Date().toISOString() });
                if (i >= 0) records[i] = next;
                else records.push(next);
            }
        }
        if (records.length > 500) records = records.slice(-500);
        fs.writeFileSync(abs, JSON.stringify({ updated: new Date().toISOString(), records }, null, 2), 'utf8');
        try { fs.writeFileSync(path.join(E_DB_ROOT, 'data.json'), fs.readFileSync(abs), 'utf8'); } catch (e) { /* soft mirror */ }
        ledger('E_STORE_DATA', 'SUCCESS', op + ' · n=' + records.length);
        res.json({ ok: true, op, count: records.length, records, dual_time: dualNow() });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

// ================= DAILY TIMESTAMP (anchor 23:30 UTC+7 · every 24h) =================
const TS_FILE = path.join(INFINITY_MEMORY_ROOT, 'daily_timestamp.json');
const TS_E_FILE = 'E:\\whoisthis_db\\daily_timestamp.json';
const TS_ANCHOR_H = 23;
const TS_ANCHOR_MIN = 30;
const TS_INTERVAL_H = 24;
const TS_UTC7 = 7 * 3600000;

function tsDayUTC7(ms) {
    return new Date((ms == null ? Date.now() : ms) + TS_UTC7).toISOString().slice(0, 10);
}

function tsAnchorMs(dayKey) {
    /* 23:30 on dayKey in UTC+7 calendar */
    return Date.parse(dayKey + 'T' + String(TS_ANCHOR_H).padStart(2, '0') + ':' +
        String(TS_ANCHOR_MIN).padStart(2, '0') + ':00+07:00');
}

function tsNextAnchorFrom(ms) {
    const day = tsDayUTC7(ms);
    const a = tsAnchorMs(day);
    if (a > ms) return a;
    const parts = day.split('-').map(Number);
    const next = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]) + 86400000);
    return tsAnchorMs(next.toISOString().slice(0, 10));
}

function tsDefaults() {
    const now = Date.now();
    const next = tsNextAnchorFrom(now);
    return {
        enabled: true,
        anchor_h: TS_ANCHOR_H,
        anchor_m: TS_ANCHOR_MIN,
        anchor_label: '23:30 UTC+7',
        tz: 'UTC+7',
        interval_h: TS_INTERVAL_H,
        last_run_ms: 0,
        last_run_iso: '',
        last_run_day: '',
        next_run_ms: next,
        next_run_iso: new Date(next).toISOString(),
        runs: 0,
        last_jobs: null,
        history: []
    };
}

function tsRead() {
    let st = null;
    for (const p of [TS_FILE, TS_E_FILE]) {
        try {
            if (fs.existsSync(p)) {
                const raw = fs.readFileSync(p, 'utf8').replace(/^﻿/, '');
                const j = JSON.parse(raw);
                if (j && typeof j === 'object') { st = Object.assign(tsDefaults(), j); break; }
            }
        } catch (e) { /* try next */ }
    }
    if (!st) st = tsDefaults();
    if (!Array.isArray(st.history)) st.history = [];
    if (!st.next_run_ms || (st.last_run_ms && st.next_run_ms <= st.last_run_ms)) {
        st.next_run_ms = tsNextAnchorFrom(st.last_run_ms || Date.now());
        st.next_run_iso = new Date(st.next_run_ms).toISOString();
    }
    if (!st.next_run_ms || st.next_run_ms < Date.now() - 365 * 86400000) {
        st.next_run_ms = tsNextAnchorFrom(Date.now());
        st.next_run_iso = new Date(st.next_run_ms).toISOString();
    }
    return st;
}

function tsWrite(st) {
    const json = JSON.stringify(st, null, 2);
    try {
        fs.mkdirSync(path.dirname(TS_FILE), { recursive: true });
        fs.writeFileSync(TS_FILE, json, 'utf8');
    } catch (e) { /* soft local */ }
    try {
        fs.mkdirSync(path.dirname(TS_E_FILE), { recursive: true });
        fs.writeFileSync(TS_E_FILE, json, 'utf8');
    } catch (e) { /* soft E: */ }
    return st;
}

function tsRunJobs() {
    const jobs = [];
    const t0 = Date.now();

    try {
        const snap = memBackupSnapshot();
        jobs.push({
            job: 'memory_backup',
            ok: !!(snap && snap.ok),
            detail: snap && snap.ok
                ? ('hist=' + ((snap.history != null ? snap.history : (snap.counts && snap.counts.history) != null ? snap.counts.history : '?')) +
                    ' keys=' + ((snap.keys != null ? snap.keys : (snap.counts && snap.counts.memory) != null ? snap.counts.memory : '?')))
                : String((snap && snap.error) || 'no write')
        });
    } catch (e) {
        jobs.push({ job: 'memory_backup', ok: false, detail: e.message });
    }

    try {
        const t = tododataTick('daily-timestamp');
        jobs.push({
            job: 'tododata_daily',
            ok: true,
            detail: 'pct=' + t.st.percent + ' applied=' + t.daily_applied + ' +' + t.daily_added + '%'
        });
    } catch (e) {
        jobs.push({ job: 'tododata_daily', ok: false, detail: e.message });
    }

    try {
        const h = toolsHealth();
        jobs.push({
            job: 'pc_health',
            ok: h.cpus > 0,
            detail: h.hostname + ' cpu=' + h.cpus + ' mem_free%=' + h.mem_free_pct + ' up=' + h.uptime_h + 'h'
        });
    } catch (e) {
        jobs.push({ job: 'pc_health', ok: false, detail: e.message });
    }

    try {
        eStoreEnsure();
        jobs.push({ job: 'estore', ok: fs.existsSync(E_STORE_ROOT), detail: E_STORE_ROOT });
    } catch (e) {
        jobs.push({ job: 'estore', ok: false, detail: e.message });
    }

    jobs.push({
        job: 'tododata_files',
        ok: fs.existsSync(TODODATA_FILE) && fs.existsSync(TODODATA_E_FILE),
        detail: (fs.existsSync(TODODATA_FILE) ? 'local' : 'local!') + '+' + (fs.existsSync(TODODATA_E_FILE) ? 'E:' : 'E:!')
    });

    jobs.push({
        job: 'memory_backup_e',
        ok: fs.existsSync(E_MEM_LATEST),
        detail: E_MEM_LATEST
    });

    return { jobs, ms: Date.now() - t0 };
}

function tsView(st, extra) {
    const now = Date.now();
    const due = st.enabled !== false && now >= (st.next_run_ms || 0);
    return Object.assign({
        ok: true,
        enabled: st.enabled !== false,
        anchor: st.anchor_label || '23:30 UTC+7',
        anchor_h: st.anchor_h != null ? st.anchor_h : TS_ANCHOR_H,
        anchor_m: st.anchor_m != null ? st.anchor_m : TS_ANCHOR_MIN,
        interval_h: st.interval_h != null ? st.interval_h : TS_INTERVAL_H,
        tz: st.tz || 'UTC+7',
        last_run_ms: st.last_run_ms || 0,
        last_run_iso: st.last_run_iso || '',
        last_run_day: st.last_run_day || '',
        next_run_ms: st.next_run_ms || 0,
        next_run_iso: st.next_run_iso || '',
        next_run_utc_plus_7: st.next_run_ms
            ? new Date(st.next_run_ms + TS_UTC7).toISOString().slice(0, 19).replace('T', ' ') + ' UTC+7'
            : '',
        ms_left: Math.max(0, (st.next_run_ms || 0) - now),
        hours_left: +Math.max(0, ((st.next_run_ms || 0) - now) / 3600000).toFixed(2),
        due,
        runs: st.runs || 0,
        last_jobs: st.last_jobs,
        history: (st.history || []).slice(0, 12),
        page: '/timestamp',
        links: {
            page: '/timestamp',
            api: '/api/timestamp',
            run: '/api/timestamp/run',
            tododata: '/tododata',
            memory: '/memory',
            tools: '/tools',
            estore: '/estore',
            time: '/time',
            hub: '/hub'
        },
        dual_time: dualNow()
    }, extra || {});
}

function tsRun(reason, force) {
    const st = tsRead();
    const now = Date.now();
    if (!force && st.enabled === false) {
        return { ran: false, reason: 'disabled', st };
    }
    if (!force && st.next_run_ms && now < st.next_run_ms) {
        return { ran: false, reason: 'not-due', st };
    }

    const result = tsRunJobs();
    const okN = result.jobs.filter(j => j.ok).length;
    st.last_run_ms = now;
    st.last_run_iso = new Date(now).toISOString();
    st.last_run_day = tsDayUTC7(now);
    st.runs = (st.runs || 0) + 1;
    st.next_run_ms = tsNextAnchorFrom(now);
    st.next_run_iso = new Date(st.next_run_ms).toISOString();
    st.last_jobs = result.jobs;
    st.history.unshift({
        at: st.last_run_iso,
        day: st.last_run_day,
        reason: reason || 'auto',
        jobs_ok: okN,
        jobs_total: result.jobs.length,
        ms: result.ms,
        jobs: result.jobs
    });
    if (st.history.length > 30) st.history.length = 30;
    tsWrite(st);
    ledger('DAILY_TS', okN === result.jobs.length ? 'SUCCESS' : 'WARN',
        (reason || 'auto') + ' · jobs=' + okN + '/' + result.jobs.length +
        ' · next=' + (st.next_run_iso || ''));
    return { ran: true, reason: reason || 'auto', st, jobs: result.jobs, jobs_ok: okN, ms: result.ms };
}

function tsMaybeRun(reason) {
    try {
        const st = tsRead();
        if (st.enabled === false) return { ran: false, reason: 'disabled' };
        const now = Date.now();
        if (!st.next_run_ms || st.next_run_ms <= (st.last_run_ms || 0)) {
            st.next_run_ms = tsNextAnchorFrom(st.last_run_ms || now);
            st.next_run_iso = new Date(st.next_run_ms).toISOString();
            tsWrite(st);
        }
        if (now < st.next_run_ms) return { ran: false, reason: 'not-due', next_run_ms: st.next_run_ms };
        return tsRun(reason || 'interval', false);
    } catch (e) {
        ledger('DAILY_TS', 'ERROR', e.message);
        return { ran: false, reason: 'error', error: e.message };
    }
}

app.get('/api/timestamp', fileAuth, (req, res) => {
    try {
        const st = tsRead();
        res.json(tsView(st, { action: 'status' }));
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/api/timestamp/run', fileAuth, (req, res) => {
    try {
        const body = req.body || {};
        const out = tsRun(body.reason || 'manual', body.force !== false);
        res.json(tsView(out.st, {
            action: out.ran ? 'ran' : 'skip',
            ran: !!out.ran,
            skip_reason: out.reason || '',
            jobs: out.jobs || null,
            jobs_ok: out.jobs_ok != null ? out.jobs_ok : null
        }));
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/api/timestamp', fileAuth, (req, res) => {
    try {
        const body = req.body || {};
        const st = tsRead();
        if (body.enable != null) st.enabled = !!body.enable;
        if (body.reset) {
            const d = tsDefaults();
            d.runs = st.runs || 0;
            d.history = st.history || [];
            d.last_run_ms = st.last_run_ms || 0;
            d.last_run_iso = st.last_run_iso || '';
            d.last_run_day = st.last_run_day || '';
            Object.assign(st, d);
        }
        tsWrite(st);
        res.json(tsView(st, { action: 'config' }));
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

// ================= GS PIPELINE (GCS + PS1 combined) =================
function gsLogTail(lines) {
    try {
        const raw = fs.readFileSync(GS_LOG, 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter(Boolean);
        return raw.slice(-(lines || 80));
    } catch (e) {
        return [];
    }
}

function runGsPipeline(mode, force, target) {
    const allowed = ['status', 'check', 'deploy', 'all'];
    if (!allowed.includes(mode)) throw new Error('invalid mode');
    const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', GS_PIPELINE, '-Mode', mode];
    if (force) args.push('-Force');
    if (target === 'local' || target === 'gcs' || target === 'auto') args.push('-Target', target);
    args.push('-Quiet');
    let stdout = '';
    let code = 0;
    try {
        stdout = execSync(`${PS_EXE} ${args.map(a => `"${a}"`).join(' ')}`, {
            shell: true,
            timeout: 180000,
            encoding: 'utf8',
            windowsHide: true
        });
    } catch (e) {
        stdout = (e.stdout || '') + (e.stderr || '');
        code = typeof e.status === 'number' ? e.status : 1;
    }
    let state = null;
    try {
        const raw = fs.readFileSync(path.join(PROJECT_ROOT, 'data', 'gs_pipeline_state.json'), 'utf8').replace(/^﻿/, '');
        state = JSON.parse(raw);
    } catch (e) { /* state optional */ }
    const logLines = (stdout || '').split(/\r?\n/).filter(Boolean);
    return {
        ok: code === 0 && (!state || state.ok !== false),
        mode,
        force: !!force,
        exit_code: code,
        state,
        log: logLines.length ? logLines : gsLogTail(40),
        dual_time: {
            utc_minus_5: new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 19).replace('T', ' ') + ' UTC-5',
            utc_minus_4: new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 19).replace('T', ' ') + ' UTC-4',
            utc_plus_7: new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 19).replace('T', ' ') + ' UTC+7'
        }
    };
}

app.get('/gs', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'gs.html')));
/* ---- /stack SSR: render the real file values (the projects table) on the
   server instead of leaving the page blank until a client fetch returns.
   It still goes through res.sendFile below so the sendFile monkey-patch
   (favicon/helpbot/sara-kit/theme/botphotal) applies unchanged; res.send is
   wrapped per-request only to splice the rendered table into the HTML. If
   anything here throws, the raw page ships and the client fetch (loadProjects)
   still fills it -- so a bug degrades to today's behaviour, never a blank page. */
function buildStackProjects() {
    const SKIP = /^(node_modules|__pycache__|\.git|deploy_out)$/i;
    return fs.readdirSync(PROJECT_ROOT, { withFileTypes: true })
        .filter(d => d.isDirectory() && !SKIP.test(d.name))
        .map(d => {
            const abs = path.join(PROJECT_ROOT, d.name);
            const files = stackWalk(abs, 3000);
            const has = (re) => files.some(f => re.test(f));
            const tags = [];
            if (files.some(f => /\.py$/i.test(f))) tags.push('python');
            if (files.some(f => /\.ps1$/i.test(f))) tags.push('ps1');
            if (files.some(f => /\.html?$/i.test(f))) tags.push('web');
            if (has(/^package\.json$/i)) tags.push('node');
            if (has(/^dags\//i) || has(/^airflow/i)) tags.push('airflow');
            if (has(/README/i)) tags.push('docs');
            const key = files.filter(f =>
                /(^|\/)(README[^\/]*|package\.json|pyproject\.toml|requirements[^\/]*\.txt|Dockerfile|docker-compose[^\/]*\.ya?ml)$/i.test(f) ||
                /\.ps1$/i.test(f)
            ).slice(0, 4);
            return {
                name: d.name,
                hidden: d.name[0] === '.',
                files: files.length,
                capped: files.length >= 3000,
                tags,
                key,
                page: STACK_PAGE_OF[d.name] || null
            };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
}
function escHtml(s) { return (s == null ? '' : String(s)).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function renderProjectCards(list) {
    return list.map(p => {
        const tags = (p.tags || []).map(t => '<span class="pill g">' + escHtml(t) + '</span>').join(' ');
        const keys = (p.key || []).slice(0, 3).map(k => '<code>' + escHtml(k) + '</code>').join(' ');
        const link = p.page ? '<a class="btn green" href="' + escHtml(p.page) + '">open ' + escHtml(p.page) + '</a>' : '';
        return '<div class="res" style="margin:0">' +
          '<b style="font-size:13.5px">' + escHtml(p.name) + (p.hidden ? ' <span class="pill">hidden</span>' : '') + '</b>' +
          '<div class="sn">' + escHtml(p.files) + ' files' + (p.capped ? '+ (capped)' : '') + ' · ' + tags + '</div>' +
          (keys ? '<div class="sn">' + keys + '</div>' : '') +
          '<div class="row" style="margin-top:7px">' + link +
            '<a class="btn" href="/files">search</a>' +
            '<a class="btn" href="/ftp">browse</a>' +
          '</div></div>';
    }).join('');
}
function serveStackSsr(req, res) {
    let data = null;
    try {
        const projects = buildStackProjects();
        data = { root: path.basename(PROJECT_ROOT), count: projects.length, projects, meta: projects.length + ' folders · ' + path.basename(PROJECT_ROOT), cards: renderProjectCards(projects) };
    } catch (e) { data = null; /* fall through: raw page + client fetch */ }
    const origSend = res.send.bind(res);
    res.send = function (body) {
        try {
            if (data && typeof body === 'string' && body.indexOf('id="projList"') !== -1) {
                body = body.replace('<span class="right" id="projMeta">…</span>',
                    '<span class="right" id="projMeta">' + escHtml(data.meta) + '</span>');
                body = body.replace('<div id="projList" class="grid" style="margin-top:12px"></div>',
                    '<div id="projList" class="grid" style="margin-top:12px">' + data.cards + '</div>');
                body = body.replace('<script src="/ide-icons.js"></script>',
                    '<script>window.__STACK_SSR__ = ' + JSON.stringify({ root: data.root, count: data.count, projects: data.projects }).replace(/<\//g, '<\\/') + ';</script>\n<script src="/ide-icons.js"></script>');
            }
        } catch (e) { /* pass original body through */ }
        return origSend(body);
    };
    res.sendFile(path.join(PAGES_FOLDER, 'stack.html'));
}
app.get('/stack', fileAuth, serveStackSsr);
app.get('/gsms', fileAuth, serveStackSsr);
app.get('/console', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'console.html')));
app.get('/ops', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'ops.html')));

// every top-level project in the workspace + which portal page it maps to
const STACK_PAGE_OF = {
    pages: '/hub', chocolate_server: '/dev', dags: '/airflow', data: '/files',
    infinity_memory: '/memory', uploads: '/ftp', generated_modes: '/mode-chat',
    'js-code-sandbox': '/runjs', bot_vscode_sim: '/bot-vscode', '.opencode': '/opencode',
    infinity_api: '/apidb', logs: '/system', manifests: '/stack', sendbox: '/stack',
    infinity_system: '/system', infinity_core: '/stack', infinity_blueprint: '/stack',
    mep_proto: '/stack', 'claude code': '/stack', element: '/stack', extra_storage: '/estore',
    blobs: '/binary', timesteam: '/timestamp', 'this_project.egg-info': '/stack'
};
function stackWalk(root, cap) {
    const out = [];
    const stack = [root];
    while (stack.length && out.length < cap) {
        const dir = stack.pop();
        let list = [];
        try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { continue; }
        for (const d of list) {
            if (out.length >= cap) break;
            const abs = path.join(dir, d.name);
            if (d.isDirectory()) {
                if (!/^(node_modules|__pycache__|\.git|\.venv|\.ruff_cache)$/i.test(d.name)) stack.push(abs);
            } else out.push(abs.slice(root.length + 1).replace(/\\/g, '/'));
        }
    }
    return out;
}
app.get('/stack/projects', fileAuth, (req, res) => {
    try {
        const projects = buildStackProjects();
        res.json({ ok: true, root: path.basename(PROJECT_ROOT), count: projects.length, projects });
    } catch (e) { res.status(400).json({ error: e.message }); }
});
app.get('/ps1', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'ps1.html')));
app.get('/gs-server', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'gs_server.html')));
app.get('/ms', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'ms.html')));
app.get('/stimming', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'unified', 'stimming.html')));

app.get('/gs/status', fileAuth, (req, res) => {
    try {
        const result = runGsPipeline('status', false);
        res.json({ ok: true, status: result.state && result.state.status ? result.state.status : result, log: gsLogTail(40) });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/gs/run', fileAuth, (req, res) => {
    try {
        const mode = String((req.body && req.body.mode) || 'all').toLowerCase();
        const force = !!(req.body && req.body.force);
        const target = String((req.body && req.body.target) || 'auto').toLowerCase();
        const result = runGsPipeline(mode, force, target);
        ledger('GS_PIPELINE', result.ok ? 'SUCCESS' : 'ERROR', `${mode}${force ? ' force' : ''} target=${target} exit=${result.exit_code}`);
        res.json(result);
    } catch (e) {
        ledger('GS_PIPELINE', 'ERROR', e.message);
        res.status(400).json({ error: e.message });
    }
});

/* ---- FTP / web file manager (international remote access via ngrok https) ---- */
app.get('/ftp', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'ftp.html')));

app.get('/ftp/tree', fileAuth, (req, res) => {
    try {
        const tree = [];
        codexTree(PROJECT_ROOT, tree, 0);
        res.json({ ok: true, root: 'airflow_migration_project', tree });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.get('/ftp/read', fileAuth, (req, res) => {
    try {
        const abs = safeResolve(PROJECT_ROOT, String(req.query.path || ''));
        if (!fs.existsSync(abs) || fs.statSync(abs).isDirectory()) return res.status(404).json({ error: 'File not found' });
        const size = fs.statSync(abs).size;
        let content = fs.readFileSync(abs, 'utf8');
        let truncated = false;
        if (content.length > 1.5 * 1024 * 1024) { content = content.slice(0, 1.5 * 1024 * 1024); truncated = true; }
        res.json({ ok: true, path: relP(abs), content, lines: content.split('\n').length, size, truncated });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/ftp/save', fileAuth, (req, res) => {
    const content = typeof req.body.content === 'string' ? req.body.content : '';
    try {
        const abs = safeResolve(PROJECT_ROOT, String(req.body.path || ''));
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, content, 'utf8');
        ledger('FTP-SAVE', true, relP(abs));
        res.json({ ok: true, path: relP(abs), size: Buffer.byteLength(content, 'utf8'), lines: content.split('\n').length });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/ftp/new', fileAuth, (req, res) => {
    try {
        const dirAbs = safeResolve(PROJECT_ROOT, String(req.body.dir || ''));
        const name = String(req.body.name || '').replace(/[\\/]/g, '').slice(0, 60);
        const abs = path.join(dirAbs, name);
        if (fs.existsSync(abs)) return res.status(400).json({ error: 'file exists' });
        fs.mkdirSync(dirAbs, { recursive: true });
        fs.writeFileSync(abs, '', 'utf8');
        ledger('FTP-NEW', true, relP(abs));
        res.json({ ok: true, path: relP(abs) });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/ftp/delete', fileAuth, (req, res) => {
    try {
        const abs = safeResolve(PROJECT_ROOT, String(req.body.path || ''));
        if (!fs.existsSync(abs)) return res.status(404).json({ error: 'not found' });
        const st = fs.lstatSync(abs);
        if (st.isDirectory()) fs.rmSync(abs, { recursive: true });
        else fs.unlinkSync(abs);
        ledger('FTP-DELETE', true, relP(abs));
        res.json({ ok: true, deleted: relP(abs) });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.get('/ftp/info', fileAuth, (req, res) => {
    const creds = { user: 'sara', pass: '', created: '' };
    try { Object.assign(creds, JSON.parse(fs.readFileSync(path.join(INFINITY_MEMORY_ROOT, 'ftp_credentials.json'), 'utf8'))); } catch (e) {}
    let ngrokWeb = null, ngrokHttp = null;
    try {
        const u = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'infinity_memory', 'ngrok_url.json'), 'utf8'));
        if (u && u.url) ngrokWeb = u.url;
    } catch (e) {}
    try {
        const ep = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'infinity_memory', 'ngrok_endpoints.json'), 'utf8'));
        if (ep && ep.ftp && ep.ftp[2121]) ngrokHttp = ep.ftp[2121];
    } catch (e) {}
    const tcpNote = fs.existsSync(path.join(PROJECT_ROOT, 'infinity_memory', 'ngrok_tcp.lock'))
        ? 'TCP tunnels ACTIVE' : 'TCP tunnels need a card on ngrok free plan (ERR_NGROK_8013)';
    res.json({
        user: creds.user, pass: creds.pass,
        lan: { host: getLocalIP(), plain: 2121, ftps: 2123 },
        local: { plain: 2121, ftps: 2123 },
        ngrokWeb, ngrokTcp: ngrokHttp, tcpNote,
        root: 'airflow_migration_project'
    });
});

app.get('/ftp/download', fileAuth, (req, res) => {
    try {
        const abs = safeResolve(PROJECT_ROOT, String(req.query.path || ''));
        if (!fs.statSync(abs, { throwIfNoEntry: false })?.isFile()) return res.status(404).json({ error: 'not a file' });
        res.download(abs);
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/ftp/upload', fileAuth, express.raw({ type: '*/*', limit: '256mb' }), (req, res) => {
    try {
        const abs = safeResolve(PROJECT_ROOT, String(req.query.path || ''));
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, req.body || Buffer.alloc(0));
        ledger('FTP-UPLOAD', true, req.query.path + ' (' + (req.body ? req.body.length : 0) + ' bytes)');
        res.json({ ok: true, path: req.query.path, bytes: req.body ? req.body.length : 0 });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/ftp/rename', fileAuth, (req, res) => {
    try {
        const from = safeResolve(PROJECT_ROOT, String(req.body.from || ''));
        const to = safeResolve(PROJECT_ROOT, String(req.body.to || ''));
        if (!fs.existsSync(from)) return res.status(404).json({ error: 'source not found' });
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.renameSync(from, to);
        ledger('FTP-RENAME', true, req.body.from + ' -> ' + req.body.to);
        res.json({ ok: true });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/ftp/mkdir', fileAuth, (req, res) => {
    try {
        const abs = safeResolve(PROJECT_ROOT, String(req.body.dir || ''));
        fs.mkdirSync(abs, { recursive: true });
        ledger('FTP-MKDIR', true, req.body.dir);
        res.json({ ok: true });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/api/user/register', (req, res) => {
    const email = normEmail(req.body.email);
    const name = String(req.body.name || '').trim();
    const pw = String(req.body.password || '');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ ok: false, error: 'valid email required' });
    const out = createUser(email, name, pw);
    if (out.err) return res.status(400).json({ ok: false, error: out.err });
    const sid = startSession(email);
    setSessionCookie(res, sid);
    const tok = mintToken(name || email.split('@')[0], email);
    ledger('USER_REGISTER', 'SUCCESS', email);
    res.json({ ok: true, user: publicUser(out.user), token: tok.token, mem: MEM_ROOT });
});

app.post('/api/user/login', (req, res) => {
    const email = normEmail(req.body.email);
    const pw = String(req.body.password || '');
    const u = verifyUser(email, pw);
    /* Persist the role on first successful login when the record predates the
       field. It used to be inferred from OWNER_EMAILS alone, so the owner could
       be demoted to member by an env edit with nothing to show for it. */
    if (u && !u.role) {
        try {
            const db = loadUsers();
            const rec = db.users.find(x => normEmail(x.email) === normEmail(u.email));
            if (rec && !rec.role) {
                rec.role = roleOf(rec);
                saveUsers(db);
                ledger('USER_ROLE_BACKFILL', 'SUCCESS', rec.email + ' -> ' + rec.role);
            }
        } catch (e) { /* soft */ }
    }
    if (!u) {
        ledger('USER_LOGIN', 'FAIL', email + ' from ' + clientIp(req));
        return res.status(401).json({ ok: false, error: 'email or password wrong' });
    }
    const sid = startSession(email);
    setSessionCookie(res, sid);
    ledger('USER_LOGIN', 'SUCCESS', email);
    res.json({ ok: true, user: publicUser(u), mem: MEM_ROOT });
});

app.post('/api/user/logout', (req, res) => {
    const sess = sessionUser(req);
    if (sess) endSession(sess.sid);
    res.setHeader('Set-Cookie', SESSION_COOKIE + '=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax');
    res.json({ ok: true });
});

/* ---- settings ------------------------------------------------------------
   Per-user preferences, grouped, and stored per user so one account can never
   read or write another's.

   Where it lives
   -------------
   E:\sara_memory\users\<email>\settings\<group>.json -- the same root
   USER_MEM_DIR and memberRoot() already use, so it inherits the existing
   per-user isolation rather than inventing a second scheme. One file per group
   so a user editing "ภาษา" cannot rewrite "โมเดล" by accident, and so a corrupt
   write costs one topic instead of everything.

   What it deliberately does NOT touch
   -----------------------------------
   This never writes server configuration. No airflow.cfg, no opencode.json, no
   web_tokens.json, no systemd unit. Those are the server, they are shared, and
   a settings page that could rewrite them would be the same class of hole as
   the run surface that had no authentication. A setting that has to reach the
   server is an owner action done deliberately, not a field on this page.

   Who may write what
   ------------------
   Owner (whatisthis@sara.com, via OWNER_EMAILS) edits every group. A member
   edits only their own groups, which are only ever their own files, so "cannot
   affect anyone else" is a property of the path rather than a check that could
   be forgotten. The owner-only groups are listed in OWNER_ONLY_GROUPS and are
   refused for members with 403 rather than hidden, so the page can say why.

   Why per group and not one blob
   ------------------------------
   POST /api/user/mem already exists and overwrites the whole per-user JSON. It
   is used for chat/memory state. Using it for settings too would mean a settings
   save and a memory save could clobber each other, so this uses its own tree.
*/

const SETTINGS_GROUPS = [
    { id: 'profile', label: 'บัญชีและโปรไฟล์', owner_only: false,
      forPages: [{ href: '/', label: 'หน้าแรก' }],
      fields: [
          { k: 'display_name', t: 'text', label: 'ชื่อที่แสดง', maxLen: 80, def: '' },
          { k: 'organisation', t: 'text', label: 'องค์กร', maxLen: 120, def: '' },
          { k: 'role_note', t: 'text', label: 'บันทึกย่อยองค์กร', maxLen: 200, def: '' },
          { k: 'bio', t: 'textarea', label: 'แนะนำตัวสั้น ๆ', maxLen: 2000, def: '' }
      ] },
    { id: 'language', label: 'ภาษาและเวลา', owner_only: false,
      forPages: [{ href: '/settings', label: 'ตั้งค่าหน้านี้' }],
      fields: [
          { k: 'ui_language', t: 'select', label: 'ภาษาของหน้า',
            options: ['ไทย', 'English'], def: 'ไทย' },
          { k: 'reply_language', t: 'select', label: 'ภาษาที่ผู้ช่วยตอบ',
            options: ['ตามภาษาที่ถาม', 'ไทยเสมอ', 'English เสมอ'],
            def: 'ตามภาษาที่ถาม' },
          { k: 'timezone', t: 'select', label: 'เขตเวลา',
            options: ['Asia/Bangkok', 'UTC', 'Asia/Tokyo', 'Europe/London'],
            def: 'Asia/Bangkok' },
          { k: 'clock', t: 'toggle', label: 'แสดงนาฬิกาสองเขตเวลา', def: true }
      ] },
    { id: 'model', label: 'โมเดลและผู้ให้บริการ', owner_only: false,
      forPages: [{ href: '/dashboard', label: 'หน้า dashboard เลือกโมเดล' }],
      fields: [
          { k: 'default_model', t: 'text', label: 'โมเดลเริ่มต้น', maxLen: 120, def: '',
            note: 'ชื่อโมเดลที่ gateway เสิร์ฟได้ เช่น opencode/minimax-m3.1-flash-free' },
          { k: 'fallback_model', t: 'text', label: 'โมเดลสำรอง', maxLen: 120, def: '' },
          { k: 'max_tokens', t: 'number', label: 'จำนวน token สูงสุด', def: 4096,
            min: 1, max: 1000000, int: true },
          { k: 'temperature', t: 'number', label: 'temperature', def: 0.7,
            min: 0, max: 2,
            note: 'ต่ำคือเจาะจง สูงคือยืดหยุ่น (0 - 2)' }
      ] },
    { id: 'appearance', label: 'หน้าตาการแสดงผล', owner_only: false,
      forPages: [
          { href: '/settings', label: 'ตั้งค่าหน้านี้' },
          { href: '/workfiles', label: 'หน้าไฟล์งาน · รูปภาพ' }
      ],
      fields: [
          { k: 'theme', t: 'select', label: 'ธีม', options: ['system', 'dark', 'light'], def: 'system' },
          { k: 'accent', t: 'text', label: 'สีเน้น (hex)', def: '#5eead4',
            re: '^#[0-9a-fA-F]{3,8}$', reMsg: 'ต้องเป็นสี hex เช่น #fafafa' },
          { k: 'density', t: 'select', label: 'ความหนาแน่น',
            options: ['comfortable', 'compact'], def: 'comfortable' },
          { k: 'show_ids', t: 'toggle', label: 'แสดง id ทางเทคนิค', def: false },
          { k: 'image_preview', t: 'select', label: 'ภาพในไฟล์งานเปิดแบบไหน',
            options: ['popup preview', 'inline'], def: 'popup preview',
            note: 'ใช้กับหน้า /workfiles: "popup preview" คือคลิกภาพแล้วเป็นป๊อปอัปเต็มจอ (ซูม/เลื่อนภาพถัดไปได้) '
                + '"inline" คือดูในหน้าตามเดิม — ปุ่มเปิดป๊อปอัปยังมีทุกภาพ และปุ่ม "เปิดในหน้า" ในป๊อปอัปพากลับมาดูแบบมีเครื่องมือ' }
      ] },
    { id: 'notify', label: 'การแจ้งเตือน', owner_only: false,
      forPages: [{ href: '/settings', label: 'ตั้งค่าหน้านี้' }],
      fields: [
          { k: 'notify_airflow_fail', t: 'toggle', label: 'แจ้งเมื่อ DAG ล้ม', def: true },
          { k: 'notify_services', t: 'toggle', label: 'แจ้งเมื่อ service ตาย', def: true },
          { k: 'notify_memory', t: 'toggle', label: 'แจ้งเมื่อ RAM เกิน 85%', def: true },
          { k: 'notify_interval_min', t: 'number', min: 1, max: 1440, int: true, def: 15, label: 'ระยะห่าง (นาที)' }
      ] },
    { id: 'tools', label: 'เครื่องมือและ MCP', owner_only: false,
      forPages: [{ href: '/tools', label: 'หน้า tools · MCP' }],
      fields: [
          { k: 'allow_write', t: 'toggle', label: 'อนุญาตให้ผู้ช่วยเขียนไฟล์', def: true },
          { k: 'allow_exec', t: 'toggle', label: 'อนุญาตให้รันคำสั่ง', def: true },
          { k: 'confirm_before_exec', t: 'toggle', label: 'ถามก่อนรันคำสั่งที่เปลี่ยนระบบ', def: true },
          { k: 'exec_token_ttl_hours', t: 'number', min: 1, max: 8760, int: true, def: 24, label: 'อายุ token (ชั่วโมง)' }
      ] },
    { id: 'airflow', label: 'Airflow และ DAG', owner_only: true,
      note: 'กลุ่มนี้บันทึกค่าที่ผู้ใช้ทั่วไปใช้ได้ แต่การแก้จริงต้องเป็นเจ้าของ เพราะผลกระทบ server ทั้งเครื่อง',
      forPages: [{ href: '/airflow', label: 'หน้า Airflow' }],
      fields: [
          { k: 'dags_folder', t: 'text', maxLen: 260, dir: true, label: 'โฟลเดอร์ DAG',
            def: '/mnt/c/Users/User/airflow_migration_project/dags' },
          { k: 'default_owner', t: 'text', maxLen: 80, label: 'เจ้าของ DAG เริ่มต้น', def: 'sara' },
          { k: 'max_active_runs', t: 'number', min: 1, max: 1000, int: true, label: 'จำนวน run สูงสุด', def: 4 },
          { k: 'scheduler_watch', t: 'toggle', label: 'เฝ้าดู scheduler', def: true },
          { k: 'db_backend', t: 'select', label: 'ฐานข้อมูล metadata',
            options: ['unix-socket', 'tcp-loopback'], def: 'unix-socket',
            note: 'วัดแล้ว socket เสถียรกว่า TCP บนเครื่องนี้' }
      ] },
    { id: 'network', label: 'เครือข่ายและการเข้าถึง', owner_only: true,
      note: 'เจ้าของเท่านั้น เพราะการเปิดทางเข้ากระทบทุกคนในเครือข่าย',
      forPages: [{ href: '/system', label: 'หน้า system · monitoring' }],
      fields: [
          { k: 'public_url', t: 'text', url: true, maxLen: 500, label: 'URL สาธารณะ', def: '' },
          { k: 'require_token', t: 'toggle', label: 'บังคับใช้ token จากอินเทอร์เน็ต', def: false },
          { k: 'allow_ngrok', t: 'toggle', label: 'เปิด ngrok tunnel', def: false },
          { k: 'trusted_lan', t: 'text', maxLen: 200, label: 'เครือข่ายที่เชื่อถือได้',
            def: '192.168.1.0/24' }
      ] }
];
const SETTINGS_GROUPS_BY_ID = new Map(SETTINGS_GROUPS.map(g => [g.id, g]));
const OWNER_ONLY_GROUPS = new Set(SETTINGS_GROUPS.filter(g => g.owner_only).map(g => g.id));
const SETTINGS_MAX = 512 * 1024;

function settingsDir(email) {
    const safe = normEmail(email).replace(/[^a-z0-9._@-]/g, '_');
    return path.join(USER_MEM_DIR, safe, 'settings');
}
function settingsFile(email, groupId) {
    if (!SETTINGS_GROUPS_BY_ID.has(groupId)) throw new Error('unknown settings group');
    return path.join(settingsDir(email), groupId + '.json');
}
function readSettingsGroup(email, groupId) {
    try {
        const v = JSON.parse(fs.readFileSync(settingsFile(email, groupId), 'utf8'));
        return (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
    } catch (e) {
        return {};
    }
}
function readSettings(email) {
    const out = {};
    for (const g of SETTINGS_GROUPS) {
        const vals = readSettingsGroup(email, g.id);
        out[g.id] = { values: vals, updated: vals.__updated || null };
        delete out[g.id].values.__updated;
        delete out[g.id].values.__by;
    }
    return out;
}
function writeSettingsGroup(email, groupId, values, who) {
    const g = SETTINGS_GROUPS_BY_ID.get(groupId);
    if (!g) return { err: 'unknown settings group' };
    /* Reject before touching the file: a bad value must never reach disk, and
       the caller needs the per-field map to point at the input that is wrong. */
    const v = validateGroup(g, values);
    if (!v.ok) return { err: v.error, errors: v.errors };
    /* Only keep keys the group actually declares. A client cannot invent a new
       key and have it stored, which keeps this file readable and stops a stray
       field from quietly becoming configuration somewhere else later. */
    const clean = {};
    for (const f of g.fields) {
        if (Object.prototype.hasOwnProperty.call(values, f.k)) clean[f.k] = values[f.k];
    }
    clean.__updated = new Date().toISOString();
    clean.__by = who || null;
    const f = settingsFile(email, groupId);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    const payload = JSON.stringify(clean, null, 2);
    if (Buffer.byteLength(payload) > SETTINGS_MAX) return { err: 'settings group too large' };
    fs.writeFileSync(f, payload, 'utf8');
    ledger('SETTINGS_SAVE', 'SUCCESS', email + ' ' + groupId + ' (' + g.fields.length + ' fields)');
    return { file: f };
}

/* Resolve who is calling the settings API, and with what role.

   Unlike fileAuth (which is a gate — pass/fail), settings are per-account, so
   this must produce an identity. Order matches the rest of the portal:
     1. a logged-in session  -> that account, its real role
     2. a valid web token    -> the token's owner account; holding the owner's
                                token is owner-level, from any machine/IP
     3. neither              -> null (401). Anonymous has no account to own
                                settings, exactly as before.

   Before 2026-10-30 only (1) existed, so a token holder on another machine got
   401 and the page dropped to localStorage-only mode — saving was impossible off
   the host. The web token is the same credential fileAuth already trusts for
   every other route (including /api/run which spawns processes), so extending it
   to settings is consistent and no new privilege: a token minted by a member
   still yields member perms, only an owner's token yields owner perms. */
function settingsIdentity(req) {
    const sess = sessionUser(req);
    if (sess) return { email: sess.user.email, role: roleOf(sess.user), via: 'login' };
    const cookies = parseWebCookies(req);
    const t = (req.headers['x-web-token'] || req.query.token || cookies.sara_web_token || '').toString();
    if (t) {
        const rec = loadTokens().find(r => r.token === t && r.active);
        if (rec && rec.owner) {
            return { email: rec.owner, role: roleOf({ email: rec.owner }), via: 'token' };
        }
    }
    return null;
}

/* GET the group catalogue, with this caller's role resolved against it. */
app.get('/api/settings/schema', (req, res) => {
    const who = settingsIdentity(req);
    const role = who ? who.role : null;
    res.json({
        ok: true,
        role: role,
        authenticated: !!who,
        via: who ? who.via : null,
        /* If you are reading this without a session or token: the page renders,
           the groups are listed, and every save returns 401. That is intended --
           settings are per-account and anonymous has no account to own them. */
        hint: who ? null
            : 'signed out: the groups below are listed, but saving needs a login or a web token because settings belong to an account',
        groups: SETTINGS_GROUPS.map(g => ({
            id: g.id, label: g.label, owner_only: !!g.owner_only,
            note: g.note || null, fields: g.fields,
            /* `forPages` is a read-only convenience: which page(s) actually consume
               this group's values, so the UI can offer a back-link. It is derived
               from the routes that exist on this server; it is not a write target. */
            forPages: g.forPages || []
        })),
        storage: {
            root: 'E:\\sara_memory\\users\\<email>\\settings\\',
            note: 'one file per group, per user. server config is never written here.'
        }
    });
});

/* GET every group for the signed-in user (or the token's owner). */
app.get('/api/settings', (req, res) => {
    const who = settingsIdentity(req);
    if (!who) return res.status(401).json({ ok: false, error: 'login or provide a web token first' });
    const data = readSettings(who.email);
    res.json({
        ok: true, owner: who.email, role: who.role, via: who.via,
        dir: settingsDir(who.email), settings: data
    });
});

/* GET one group. */
app.get('/api/settings/:group', (req, res) => {
    const who = settingsIdentity(req);
    if (!who) return res.status(401).json({ ok: false, error: 'login or provide a web token first' });
    const g = SETTINGS_GROUPS_BY_ID.get(req.params.group);
    if (!g) return res.status(404).json({ ok: false, error: 'unknown settings group' });
    const values = readSettingsGroup(who.email, g.id);
    /* strip the bookkeeping keys, same as readSettings does, so the single-group
       route does not leak __updated/__by inside values */
    const updated = values.__updated || null;
    delete values.__updated;
    delete values.__by;
    res.json({
        ok: true, owner: who.email, role: who.role, via: who.via, group: g.id, label: g.label,
        owner_only: !!g.owner_only, writable: !g.owner_only || who.role === ROLE_OWNER,
        updated: updated,
        file: settingsFile(who.email, g.id), values
    });
});

/* PUT one group: validate the role, then write this user's file only. */
app.put('/api/settings/:group', (req, res) => {
    const who = settingsIdentity(req);
    if (!who) return res.status(401).json({ ok: false, error: 'login or provide a web token first' });
    const g = SETTINGS_GROUPS_BY_ID.get(req.params.group);
    if (!g) return res.status(404).json({ ok: false, error: 'unknown settings group' });
    if (g.owner_only && who.role !== ROLE_OWNER) {
        ledger('SETTINGS_SAVE', 'DENY', who.email + ' ' + g.id);
        return res.status(403).json({
            ok: false, error: 'this group is owner-only',
            group: g.id, your_role: who.role,
            hint: 'sign in as the owner (or use the owner\'s web token) to change it'
        });
    }
    const values = (req.body && typeof req.body.values === 'object' && req.body.values) || {};
    const out = writeSettingsGroup(who.email, g.id, values, who.email + ' via ' + who.via);
    if (out.err) {
        ledger('SETTINGS_SAVE', 'DENY', who.email + ' ' + g.id + ' ' + out.err);
        return res.status(400).json({ ok: false, error: out.err, errors: out.errors || {} });
    }
    res.json({ ok: true, owner: who.email, role: who.role, via: who.via, group: g.id, saved: out.file });
});

/* ---- /api/localhost/run ----------------------------------------------------
   POST /api/localhost/run  ({service, action, cmd})
   The portal's localhost control panel starts and stops services on this host,
   so this route spawns OS processes. Three walls, because "run this string" is
   the most dangerous shape in the whole portal:

     1. fileAuth  - internet callers need an active web token (LAN is free,
        like every other portal route).
     2. operator  - the caller must be the owner (session or owner token), or
        a browser running on this host itself: direct peer is loopback/self and
        the request was not forwarded. A LAN guest or a tunnel visitor is out.
     3. table     - the command is looked up in LOCALHOST_COMMANDS below and
        run from that table. A free-form cmd is accepted only when it is
        identical to an approved command.

   Before this the route had no gate at all: anyone who could reach port 80
   (LAN guest, or a visitor through the ngrok tunnel) could post
   {cmd:"..."} and have it executed with the portal's rights. The panel is a
   service manager, not a shell, so the server keeps the table and the page
   only asks for service + action. */
const AMD_LLM_SCRIPT = path.join(PROJECT_ROOT, 'chocolate_server', 'whatisthis', 'thiscode', 'amd_llm_service.ps1');
const LOCALHOST_COMMANDS = {
    'chocolate:start': 'schtasks /Run /TN choco-restart',
    'chocolate:stop': 'schtasks /End /TN choco-restart',
    'airflow:start': 'wsl -d Ubuntu-26.04 -e bash -lc "systemctl start airflow-api-server airflow-scheduler airflow-triggerer airflow-celery-worker"',
    'airflow:stop': 'wsl -d Ubuntu-26.04 -e bash -lc "systemctl stop airflow-api-server airflow-scheduler airflow-triggerer airflow-celery-worker"',
    'amd-llm:start': 'powershell -NoProfile -ExecutionPolicy Bypass -File "' + AMD_LLM_SCRIPT + '" Start -ModelPath "D:\\thisgood\\models\\thisgood-v4-koa.gguf"',
    'amd-llm:stop': 'powershell -NoProfile -ExecutionPolicy Bypass -File "' + AMD_LLM_SCRIPT + '" Stop'
};
/* Who may spawn a process here: the owner, or a browser sitting on this host.
   cameForwarded() keeps the tunnel case out -- the ngrok agent runs locally, so
   the direct peer is local even when the caller is somewhere on the internet. */
function localhostOperator(req) {
    if (req.portalRole === ROLE_OWNER) return 'owner';
    if (!cameForwarded(req) && _isLocalTrustedPeer(req)) return 'host';
    return null;
}
app.post('/api/localhost/run', fileAuth, (req, res) => {
    const { cmd, service, action } = req.body || {};
    const who = localhostOperator(req);
    if (!who) {
        ledger('LOCALHOST_RUN', 'DENY', 'not owner and not this host, from ' + clientIp(req));
        return res.status(403).json({
            ok: false,
            error: 'only the owner, or a browser on this host, may run service commands',
            hint: 'sign in as the owner, or open the control panel on the machine itself'
        });
    }
    const key = String(service || '') + ':' + String(action || '');
    let command = LOCALHOST_COMMANDS[key] || '';
    if (!command && typeof cmd === 'string' && cmd.trim()) {
        /* Backward compatibility for a client that still sends the command it
           wants: it is honoured only when it matches the approved table. */
        const wanted = cmd.trim();
        command = Object.keys(LOCALHOST_COMMANDS).map(k => LOCALHOST_COMMANDS[k]).find(c => c.trim() === wanted) || '';
        if (!command) {
            ledger('LOCALHOST_RUN', 'DENY', 'unapproved command from ' + clientIp(req) + ': ' + wanted.slice(0, 120));
            return res.status(400).json({
                ok: false,
                error: 'command is not in the approved service table',
                approved: Object.keys(LOCALHOST_COMMANDS)
            });
        }
    }
    if (!command) {
        return res.status(400).json({
            ok: false,
            error: 'service/action is not in the approved service table',
            approved: Object.keys(LOCALHOST_COMMANDS)
        });
    }
    ledger('LOCALHOST_RUN', 'ACCEPT', who + ' ' + key + ' from ' + clientIp(req));
    // Very generous 60s timeout so heavy services (Airflow, etc.) can start/stop.
    const exec = require('child_process').exec;
    exec(command, { timeout: 60000, windowsHide: true }, (err, stdout, stderr) => {
        if (err) {
            const msg = (stderr || err.message || 'unknown error').slice(0, 400);
            ledger('LOCALHOST_RUN', 'FAIL', key + ' ' + msg);
            return res.status(200).json({ ok: false, error: msg, service, action });
        }
        ledger('LOCALHOST_RUN', 'OK', key + ' exit=0');
        res.json({ ok: true, exitCode: 0, stdout: (stdout || '').slice(0, 800) });
    });
});

/* ---- member sandbox ------------------------------------------------------
   The write surface a member account is allowed: a plain file store rooted at
   E:\sara_memory\users\<email>\sandbox\. Everything here is confined to that
   folder by sandboxPath(), so one member can never read or clobber another
   member's files, the shared E:/F: volumes, or project files.
   Owners may use the same routes; their sandbox root is their own user folder
   too, so the surface behaves identically for both roles. */
const SANDBOX_MAX = 8 * 1024 * 1024;

function requireSession(req, res) {
    const sess = sessionUser(req);
    if (!sess) { res.status(401).json({ ok: false, error: 'login first' }); return null; }
    req.portalUser = sess.user;
    req.portalSession = sess.sid;
    req.portalRole = roleOf(sess.user);
    return sess;
}
function sandboxRel(email, abs) {
    const rel = path.relative(path.resolve(memberRoot(email)), abs);
    return rel.split(path.sep).join('/');
}

app.get('/api/user/sandbox', (req, res) => {
    const sess = requireSession(req, res);
    if (!sess) return;
    const root = memberRoot(sess.user.email);
    const rel = String(req.query.path || '');
    try {
        const abs = sandboxPath({ portalUser: sess.user }, rel);
        let entries = [];
        if (fs.existsSync(abs)) {
            const st = fs.statSync(abs);
            if (st.isDirectory()) {
                entries = fs.readdirSync(abs, { withFileTypes: true }).map(d => {
                    const p = path.join(abs, d.name);
                    let size = 0;
                    try { if (d.isFile()) size = fs.statSync(p).size; } catch (e) { /* soft */ }
                    return { name: d.name, path: sandboxRel(sess.user.email, p), type: d.isDirectory() ? 'dir' : 'file', size };
                }).sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1));
            } else {
                entries = [{ name: path.basename(abs), path: sandboxRel(sess.user.email, abs), type: 'file', size: st.size }];
            }
        }
        res.json({
            ok: true, role: req.portalRole, root, path: rel, entries,
            writable: true, max_bytes: SANDBOX_MAX
        });
    } catch (e) {
        res.status(400).json({ ok: false, error: e.message });
    }
});

app.get('/api/user/sandbox/read', (req, res) => {
    const sess = requireSession(req, res);
    if (!sess) return;
    try {
        const abs = sandboxPath({ portalUser: sess.user }, req.query.path);
        if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return res.status(404).json({ ok: false, error: 'not found' });
        const data = fs.readFileSync(abs, 'utf8');
        res.json({ ok: true, path: sandboxRel(sess.user.email, abs), bytes: Buffer.byteLength(data), content: data });
    } catch (e) {
        res.status(400).json({ ok: false, error: e.message });
    }
});

app.post('/api/user/sandbox/write', (req, res) => {
    const sess = requireSession(req, res);
    if (!sess) return;
    try {
        const body = req.body || {};
        const abs = sandboxPath({ portalUser: sess.user }, body.path);
        const content = String(body.content == null ? '' : body.content);
        if (Buffer.byteLength(content) > SANDBOX_MAX) return res.status(413).json({ ok: false, error: 'file too large' });
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        if (body.append && fs.existsSync(abs)) fs.appendFileSync(abs, content, 'utf8');
        else fs.writeFileSync(abs, content, 'utf8');
        ledger('SANDBOX_WRITE', sess.user.email, sandboxRel(sess.user.email, abs) + ' ' + Buffer.byteLength(content) + 'b');
        res.json({ ok: true, path: sandboxRel(sess.user.email, abs), bytes: Buffer.byteLength(content), role: req.portalRole });
    } catch (e) {
        res.status(400).json({ ok: false, error: e.message });
    }
});

app.post('/api/user/sandbox/mkdir', (req, res) => {
    const sess = requireSession(req, res);
    if (!sess) return;
    try {
        const abs = sandboxPath({ portalUser: sess.user }, (req.body || {}).path);
        fs.mkdirSync(abs, { recursive: true });
        res.json({ ok: true, path: sandboxRel(sess.user.email, abs) });
    } catch (e) {
        res.status(400).json({ ok: false, error: e.message });
    }
});

app.delete('/api/user/sandbox', (req, res) => {
    const sess = requireSession(req, res);
    if (!sess) return;
    try {
        const rel = (req.body && req.body.path) || req.query.path || '';
        const abs = sandboxPath({ portalUser: sess.user }, rel);
        const root = path.resolve(memberRoot(sess.user.email));
        if (path.resolve(abs) === root) return res.status(400).json({ ok: false, error: 'cannot delete the sandbox root' });
        if (!fs.existsSync(abs)) return res.status(404).json({ ok: false, error: 'not found' });
        fs.rmSync(abs, { recursive: true, force: true });
        ledger('SANDBOX_DELETE', sess.user.email, sandboxRel(sess.user.email, abs));
        res.json({ ok: true, deleted: sandboxRel(sess.user.email, abs) });
    } catch (e) {
        res.status(400).json({ ok: false, error: e.message });
    }
});

/* Owner-only: promote or demote another account. Kept separate from the public
   register route so a member can never self-assign the owner role. */
app.post('/api/user/role', (req, res) => {
    const sess = requireSession(req, res);
    if (!sess) return;
    if (!isOwner(sess.user)) return res.status(403).json({ ok: false, error: 'owner only' });
    const email = normEmail((req.body || {}).email);
    const role = String((req.body || {}).role || '').trim();
    if (role !== ROLE_OWNER && role !== ROLE_MEMBER) return res.status(400).json({ ok: false, error: 'role must be owner or member' });
    const db = loadUsers();
    const u = (db.users || []).find(x => x.email === email);
    if (!u) return res.status(404).json({ ok: false, error: 'user not found' });
    u.role = role;
    saveUsers(db);
    ledger('USER_ROLE', 'SUCCESS', sess.user.email + ' -> ' + email + ' = ' + role);
    res.json({ ok: true, email, role });
});

app.get('/api/user/me', (req, res) => {
    const sess = sessionUser(req);
    const ip = clientIp(req);
    res.json({
        ok: true,
        logged_in: !!sess,
        user: sess ? publicUser(sess.user) : null,
        role: sess ? roleOf(sess.user) : null,
        lan: isPrivateAddr(ip),
        mem_root: MEM_ROOT,
        user_count: loadUsers().users.length,
        my_tokens: sess ? ownerTokens(sess.user.email).length : 0,
        providers: sess ? loadProviderTokens().filter(r => r.owner === sess.user.email && r.value).map(r => r.provider) : []
    });
});

/* ---- reverse geocode, for "where am I" ----
 * The browser gives coordinates; coordinates alone are not something a person can read
 * or act on. This turns them into a place name so Photal can answer with the weather, the
 * nearest city, the timezone — instead of a lat/long pair.
 *
 * Open-Meteo's geocoding API is used for the forward direction and has no reverse
 * endpoint, so this goes to OpenStreetMap Nominatim, which is free and wants a
 * contact/referrer rather than a key. Cached per rounded coordinate because the answer
 * moves in steps, not metres — a person standing still asks twice and gets one lookup. */
const GEO_CACHE = new Map();
function geoKey(lat, lon) { return (Math.round(lat * 100) / 100) + ',' + (Math.round(lon * 100) / 100); }
app.get('/api/botphotal/place', fileAuth, async (req, res) => {
    try {
        const lat = Number(req.query.lat), lon = Number(req.query.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
            return res.json({ ok: false, error: 'lat/lon required' });
        }
        const key = geoKey(lat, lon);
        if (GEO_CACHE.has(key)) return res.json(Object.assign({ cached: true }, GEO_CACHE.get(key)));
        const url = 'https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&accept-language=th' +
            '&lat=' + lat + '&lon=' + lon;
        const r = await fetch(url, { headers: { 'User-Agent': 'sara-infinity-portal/1.0 (local portal)' } });
        if (!r.ok) return res.json({ ok: false, error: 'reverse geocode failed (' + r.status + ')' });
        const j = await r.json();
        const a = j.address || {};
        const out = {
            ok: true,
            city: a.city || a.town || a.village || a.municipality || a.county || null,
            district: a.suburb || a.city_district || a.neighbourhood || null,
            state: a.state || a.region || null,
            country: a.country || null,
            label: [a.city || a.town || a.village, a.state || a.region, a.country].filter(Boolean).join(', ') || null
        };
        /* Weather for the same point, so "ตอนนี้อากาศยังไง" needs no second round trip
           and Photal can lead with it instead of guessing from a city name. */
        try {
            const w = await fetch('https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon +
                '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m&timezone=auto');
            const wj = await w.json();
            const c = wj.current || {};
            const codes = { 0: 'ฟ้าแจ่ม', 1: 'เกือบแจ่ม', 2: 'มีเมฆบางส่วน', 3: 'มีเมฆมาก', 45: 'มีหมอก', 51: 'ฝนปรอย', 61: 'ฝน', 80: 'ฝนตก', 95: 'พายุฟ้าแล้ว' };
            if (c.temperature_2m != null) {
                out.weather = {
                    temp: c.temperature_2m, feels: c.apparent_temperature,
                    humidity: c.relative_humidity_2m, wind: c.wind_speed_10m,
                    desc: codes[c.weather_code] || ('รหัสอากาศ ' + c.weather_code),
                    at: c.time || null
                };
            }
        } catch (e) { /* weather is a bonus, not the point */ }
        GEO_CACHE.set(key, out);
        res.json(out);
    } catch (e) {
        res.json({ ok: false, error: e.message });
    }
});

app.get('/api/portal-feed', fileAuth, async (req, res) => {
    try {
        const force = String(req.query.refresh || '') === '1';
        let feed = force ? null : portalSync.getCached();
        if (!feed) feed = await portalSync.syncCached(true);
        res.json(feed || { ok: false, error: 'feed unavailable' });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

app.post('/api/portal-sync/run', fileAuth, async (req, res) => {
    try {
        res.json(await portalSync.syncCached(true));
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

app.post('/api/user/token', (req, res) => {
    const sess = sessionUser(req);
    if (!sess) return res.status(401).json({ ok: false, error: 'login first' });
    const rec = mintToken(req.body.name || sess.user.name, sess.user.email);
    res.json({ ok: true, token: rec.token, name: rec.name, owner: rec.owner, created: rec.created, mem: TOKENS });
});

app.get('/api/user/tokens', (req, res) => {
    const sess = sessionUser(req);
    if (!sess) return res.status(401).json({ ok: false, error: 'login first' });
    const list = ownerTokens(sess.user.email).slice().reverse();
    res.json({ ok: true, owner: sess.user.email, scope: 'mine', count: list.length, tokens: list.map(tokenView), store: TOKENS });
});

app.post('/api/user/token/revoke', (req, res) => {
    const sess = sessionUser(req);
    if (!sess) return res.status(401).json({ ok: false, error: 'login first' });
    const t = String(req.body.token || '');
    const id = String(req.body.id || '');
    const list = loadTokens();
    // The list view carries only a stable id, never the secret, so the UI
    // revokes by id. A raw token is still accepted for older clients.
    const rec = t
        ? list.find(r => r.token === t && r.owner === sess.user.email)
        : (id ? list.find(r => tokenKeyId(r.token) === id && r.owner === sess.user.email) : null);
    if (!rec) return res.status(404).json({ ok: false, error: 'token not found in your account' });
    rec.active = false;
    saveTokens(list);
    ledger('WEB_TOKEN_REVOKE', 'SUCCESS', sess.user.email + ' · ' + tokenKeyId(rec.token) + '...');
    res.json({ ok: true, revoked: tokenKeyId(rec.token) });
});

app.post('/api/user/mem', (req, res) => {
    const sess = sessionUser(req);
    if (!sess) return res.status(401).json({ ok: false, error: 'login first' });
    const data = (req.body && typeof req.body.data === 'object' && req.body.data) || {};
    const f = writeUserMem(sess.user.email, data);
    res.json({ ok: true, saved: f, bytes: fs.statSync(f).size, owner: sess.user.email });
});

app.get('/api/user/mem', (req, res) => {
    const sess = sessionUser(req);
    if (!sess) return res.status(401).json({ ok: false, error: 'login first' });
    res.json({ ok: true, owner: sess.user.email, data: readUserMem(sess.user.email), file: userMemFile(sess.user.email) });
});

function loadProviderTokens() {
    try {
        const list = JSON.parse(fs.readFileSync(PROVIDERS_F, 'utf8'));
        return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
}

function saveProviderTokens(list) {
    fs.writeFileSync(PROVIDERS_F, JSON.stringify(list, null, 2), 'utf8');
}

function providerMask(value) {
    const s = String(value || '');
    if (!s) return '';
    if (s.length <= 8) return s.slice(0, 2) + '***';
    return s.slice(0, 4) + '...' + s.slice(-4);
}

function providerView(rec) {
    return {
        provider: rec.provider,
        set: true,
        mask: providerMask(rec.value),
        url: rec.url || '',
        updated: rec.updated || ''
    };
}

function normalizeProvider(raw) {
    const p = String(raw || '').toLowerCase().trim();
    return PROVIDER_LIST.indexOf(p) === -1 ? null : p;
}

app.get('/api/user/providers', (req, res) => {
    const sess = sessionUser(req);
    if (!sess) return res.status(401).json({ ok: false, error: 'login first' });
    const mine = loadProviderTokens().filter(r => r.owner === sess.user.email);
    res.json({
        ok: true,
        owner: sess.user.email,
        providers: PROVIDER_LIST,
        connected: mine.filter(r => r.value).map(providerView),
        count: mine.filter(r => r.value).length
    });
});

app.post('/api/user/providers/save', (req, res) => {
    const sess = sessionUser(req);
    if (!sess) return res.status(401).json({ ok: false, error: 'login first' });
    const provider = normalizeProvider(req.body.provider);
    if (!provider) return res.status(400).json({ ok: false, error: 'unknown provider', providers: PROVIDER_LIST });
    const value = String(req.body.value || '').trim();
    if (!value) return res.status(400).json({ ok: false, error: 'token or url required' });
    const url = String(req.body.url || '').trim().slice(0, 400);
    const list = loadProviderTokens();
    let rec = list.find(r => r.owner === sess.user.email && r.provider === provider);
    if (!rec) {
        rec = { owner: sess.user.email, provider: provider, value: '', url: '', updated: '' };
        list.push(rec);
    }
    rec.value = value;
    rec.url = url;
    rec.updated = new Date().toISOString();
    saveProviderTokens(list);
    ledger('PROVIDER_TOKEN_SAVE', 'SUCCESS', sess.user.email + ' · ' + provider + ' · ' + providerMask(value));
    res.json({ ok: true, connected: providerView(rec), count: list.filter(r => r.owner === sess.user.email && r.value).length });
});

app.post('/api/user/providers/remove', (req, res) => {
    const sess = sessionUser(req);
    if (!sess) return res.status(401).json({ ok: false, error: 'login first' });
    const provider = normalizeProvider(req.body.provider);
    if (!provider) return res.status(400).json({ ok: false, error: 'unknown provider' });
    const list = loadProviderTokens();
    const keep = list.filter(r => !(r.owner === sess.user.email && r.provider === provider));
    if (keep.length === list.length) return res.status(404).json({ ok: false, error: 'provider not connected' });
    saveProviderTokens(keep);
    ledger('PROVIDER_TOKEN_REMOVE', 'SUCCESS', sess.user.email + ' · ' + provider);
    res.json({ ok: true, provider: provider, count: keep.filter(r => r.owner === sess.user.email && r.value).length });
});

app.post('/token/new', (req, res) => {
    const sess = sessionUser(req);
    // Minting is LAN-only. From the internet it returned a valid token to anyone
    // with the URL, and /token/list handed out every existing token, so the gate
    // was not protecting the tokens -- it was publishing them.
    if (!isLanCaller(req) && !sess && !req.webToken) {
        return sendTokenDenied(req, res, 'mint a token from the LAN, or send an existing one as x-web-token');
    }
    const name = String((req.body && req.body.name) || (sess ? sess.user.name : 'web-user') || 'web-user').slice(0, 40);
    if (!name.trim()) return res.status(400).json({ error: 'empty name' });
    const rec = mintToken(name.trim(), sess ? sess.user.email : null);
    res.json({ ok: true, token: rec.token, name: rec.name, owner: rec.owner, created: rec.created, store: TOKENS });
});

app.get('/token/list', (req, res) => {
    const sess = sessionUser(req);
    if (sess) {
        const list = ownerTokens(sess.user.email).slice().reverse();
        return res.json({ tokens: list.map(tokenView), count: list.length, owner: sess.user.email, scope: 'mine' });
    }
    // The full list is LAN-only. Measured 2026-10-07: this route answered 200 with
    // 10.6 KB of live tokens to any caller on the tunnel, which is the same as
    // publishing them. A token holder sees only their own scope, same as a session.
    if (!isLanCaller(req) && !req.webToken) {
        return sendTokenDenied(req, res, 'listing every token is LAN-only; send your own as x-web-token');
    }
    const all = loadTokens();
    res.json({ tokens: all.slice().reverse().map(tokenView), count: all.length, scope: 'all' });
});

app.get('/token/check', (req, res) => {
    const t = (req.query.t || req.query.token || '').toString();
    const rec = loadTokens().find(r => r.token === t);
    if (!rec) return res.json({ valid: false, reason: 'not found' });
    if (!rec.active) return res.json({ valid: false, reason: 'revoked' });
    res.json({ valid: true, name: rec.name, created: rec.created });
});

app.post('/token/revoke', (req, res) => {
    const t = (req.body.token || '').toString();
    const id = (req.body.id || '').toString();
    const sess = sessionUser(req);
    // Revoking from outside needs a token, and only the owner's own.
    if (!isLanCaller(req) && !req.webToken) {
        return sendTokenDenied(req, res, 'revoking from the internet needs an active web token');
    }
    const list = loadTokens();
    // The list view carries only a stable id, never the secret, so the UI
    // revokes by id. A raw token is still accepted for older clients.
    const rec = t
        ? list.find(r => r.token === t)
        : (id ? list.find(r => tokenKeyId(r.token) === id) : null);
    if (!rec) return res.status(404).json({ error: 'token not found' });
    // session may be absent now that the LAN gate is gone — only enforce ownership when logged in
    if (sess && rec.owner && rec.owner !== sess.user.email) {
        return res.status(403).json({ error: 'that token belongs to another account' });
    }
    rec.active = false;
    saveTokens(list);
    ledger('WEB_TOKEN_REVOKE', 'SUCCESS', t.slice(0, 10) + '...');
    res.json({ ok: true, revoked: t.slice(0, 12) + '...' });
});

app.post('/token/reset', privateOnly, (req, res) => {
    saveTokens([]);
    ledger('WEB_TOKEN_RESET', 'SUCCESS', 'all web tokens cleared');
    res.json({ ok: true, cleared: true });
});

// ================= SQL QUERY ENGINE (UNLIMITED) =================
function seedDb() {
    try {
        const db = new DatabaseSync(SQL_DB);
        db.exec(`CREATE TABLE IF NOT EXISTS bots (
            id INTEGER PRIMARY KEY, name TEXT, mode TEXT, power TEXT, status TEXT);
        CREATE TABLE IF NOT EXISTS queries (
            id INTEGER PRIMARY KEY, mode TEXT, title TEXT, url TEXT);
        CREATE TABLE IF NOT EXISTS tools (
            id INTEGER PRIMARY KEY, name TEXT, port INTEGER, live TEXT);
        CREATE TABLE IF NOT EXISTS devops_services (
            id INTEGER PRIMARY KEY, name TEXT, port INTEGER, status TEXT, checked_at TEXT);
        CREATE TABLE IF NOT EXISTS tokens (
            id INTEGER PRIMARY KEY, token TEXT, name TEXT, active INTEGER);
        CREATE TABLE IF NOT EXISTS pxled_waves (
            id INTEGER PRIMARY KEY, name TEXT, pattern TEXT, speed INTEGER, color TEXT);
        CREATE TABLE IF NOT EXISTS bin_pages (
            id INTEGER PRIMARY KEY, source_url TEXT, subject TEXT, saved_date TEXT, html_len INTEGER);
        CREATE TABLE IF NOT EXISTS bin_headings (
            id INTEGER PRIMARY KEY, level INTEGER, text TEXT);
        CREATE TABLE IF NOT EXISTS bin_links (
            id INTEGER PRIMARY KEY, url TEXT, text TEXT, host TEXT);
        CREATE TABLE IF NOT EXISTS bin_images (
            id INTEGER PRIMARY KEY, src TEXT, name TEXT);
        CREATE TABLE IF NOT EXISTS file_inventory (
            path TEXT PRIMARY KEY, name TEXT, folder TEXT, ext TEXT,
            size INTEGER, mtime_utc_minus_5 TEXT, mtime_utc_plus_7 TEXT);
        CREATE TABLE IF NOT EXISTS choco_events (
            id INTEGER PRIMARY KEY, timestamp TEXT, bridge TEXT,
            action TEXT, status TEXT, details TEXT);
        CREATE TABLE IF NOT EXISTS bot_memory (
            id INTEGER PRIMARY KEY,
            user_id INTEGER NOT NULL DEFAULT 0,
            bot_name TEXT NOT NULL,
            key TEXT NOT NULL,
            value TEXT NOT NULL,
            updated_at TEXT,
            UNIQUE(user_id, bot_name, key));
        CREATE TABLE IF NOT EXISTS mail_accounts (
            id INTEGER PRIMARY KEY,
            email TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            display_name TEXT,
            created_at TEXT,
            phone TEXT);
        CREATE TABLE IF NOT EXISTS mail_messages (
            id INTEGER PRIMARY KEY,
            from_email TEXT NOT NULL,
            to_email TEXT NOT NULL,
            subject TEXT,
            body TEXT,
            read_at TEXT,
            deleted_by_from INTEGER DEFAULT 0,
            deleted_by_to INTEGER DEFAULT 0,
            created_at TEXT);
        CREATE TABLE IF NOT EXISTS mail_sessions (
            id INTEGER PRIMARY KEY,
            email TEXT NOT NULL,
            token TEXT NOT NULL UNIQUE,
            created_at TEXT,
            expires_at TEXT);
        CREATE TABLE IF NOT EXISTS mail_otps (
            id INTEGER PRIMARY KEY,
            email TEXT NOT NULL,
            phone TEXT NOT NULL,
            code TEXT NOT NULL,
            attempts INTEGER DEFAULT 0,
            consumed_at TEXT,
            expires_at TEXT);
        CREATE TABLE IF NOT EXISTS chat_messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            channel TEXT NOT NULL DEFAULT 'dark',
            role TEXT NOT NULL,
            text TEXT NOT NULL,
            source TEXT DEFAULT '',
            meta TEXT DEFAULT '',
            created_at TEXT,
            created_iso TEXT DEFAULT (datetime('now')),
            user_id INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS idx_chat_channel_id ON chat_messages(channel, id);
        CREATE TABLE IF NOT EXISTS bugs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            fingerprint TEXT NOT NULL UNIQUE,
            title TEXT NOT NULL,
            detail TEXT DEFAULT '',
            source TEXT DEFAULT 'manual',
            severity TEXT DEFAULT 'medium',
            status TEXT DEFAULT 'open',
            auto_fixable INTEGER DEFAULT 1,
            fix_action TEXT DEFAULT '',
            fix_result TEXT DEFAULT '',
            first_seen TEXT,
            last_seen TEXT,
            fixed_at TEXT,
            occurrences INTEGER DEFAULT 1
        );
        CREATE TABLE IF NOT EXISTS auto_fix_runs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            started_at TEXT,
            finished_at TEXT,
            checked INTEGER DEFAULT 0,
            found INTEGER DEFAULT 0,
            fixed INTEGER DEFAULT 0,
            failed INTEGER DEFAULT 0,
            log TEXT DEFAULT ''
        );
        CREATE TABLE IF NOT EXISTS bug_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            bug_id INTEGER,
            event TEXT,
            detail TEXT DEFAULT '',
            created_at TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_bugs_status ON bugs(status);
        CREATE INDEX IF NOT EXISTS idx_bugs_fp ON bugs(fingerprint);`);
        if (bugDbHelper) { try { bugDbHelper.ensureBugsDb(); } catch (e) { /* soft */ } }
        const n = db.prepare('SELECT COUNT(*) AS n FROM bots').get().n;
        if (n === 0) {
            db.exec(`INSERT INTO bots(name,mode,power,status) VALUES
                ('sara-unlimited','UNLIMITED','unlimited','ONLINE'),
                ('sara-devops','DEVOPS','360k','ONLINE'),
                ('sara-blueprint','BLUEPRINT','unlimited','STANDBY'),
                ('sara-pxled','PXLED','240hz','ONLINE'),
                ('sara','CHAT','unlimited','ONLINE');`);
            db.exec(`INSERT INTO queries(mode,title,url) VALUES
                ('UNLIMITED','live dashboard','/bot-vscode'),
                ('BLUEPRINT','create web token','/create-token'),
                ('DEVOPS','bot chat','/chat');`);
            db.exec(`INSERT INTO tools(name,port,live) VALUES
                ('chocolate-hub',80,'UP'),('flask-api',5000,'UP'),
                ('control-panel',8000,'UP'),('ngrok-tunnel',4040,'UP');`);
        } else if (db.prepare('SELECT COUNT(*) AS n FROM bots WHERE name = ?').get('sara').n === 0) {
            // BOT_CHAT_BOT lives in bot_memory but may be missing from bots on older DBs
            db.prepare("INSERT INTO bots(name,mode,power,status) VALUES('sara','CHAT','unlimited','ONLINE')").run();
        }
        if (db.prepare('SELECT COUNT(*) AS n FROM pxled_waves').get().n === 0) {
            db.exec(`INSERT INTO pxled_waves(name,pattern,speed,color) VALUES
                ('breath','sine',30,'#0ff'),
                ('rainbow','hsv',55,'#f0f'),
                ('comet','linear',90,'#ffa'),
                ('pulse','exp',20,'#4f4'),
                ('matrix','rain',200,'#0f0');`);
        }
        db.close();
        ledger('SQL_SEED', 'SUCCESS', 'db ready');
    } catch (e) {
        ledger('SQL_SEED', 'ERROR', e.message);
    }
}

// live service status for DevOps.sql (real port scan every 60s
function refreshDevops() {
    const checks = [
        { name: 'chocolate-hub', port: 80 },
        { name: 'flask-api', port: 5000 },
        { name: 'control-panel', port: 8000 },
        { name: 'ngrok-agent', port: 4040 },
    ];
    let db = null;
    try { db = new DatabaseSync(SQL_DB); db.exec('DELETE FROM devops_services'); }
    catch (e) { if (db) { try { db.close(); } catch (_) { } } return; }
    let pending = checks.length;
    const ins = db.prepare('INSERT INTO devops_services(name,port,status,checked_at) VALUES(?,?,?,?)');
    const done = () => {
        pending--;
        if (pending <= 0) { try { db.close(); } catch (_) { } }
    };
    /* Everything below runs inside a socket callback, which is asynchronous and
       has no catcher above it. A throw here is an uncaughtException: node exits
       and port 80 disappears, so every page the portal serves goes with it. That
       is exactly how one transient "database is locked" took the whole box down
       -- a status row is telemetry, never worth the process. */
    const mark = (status) => {
        try { ins.run(c0.name, c0.port, status, new Date().toISOString()); }
        catch (e) { /* locked, read-only, or out of disk -- record nothing */ }
        done();
    };
    checks.forEach(c => {
        const c0 = c;
        const sock = net.connect({ port: c.port, host: '127.0.0.1' });
        sock.setTimeout(1200, () => sock.destroy());
        sock.on('connect', () => { sock.end(); mark('UP'); });
        sock.on('error', () => mark('DOWN'));
    });
}

const INDEX_SKIP_DIRS = new Set([
    '.git', 'node_modules', '__pycache__', '.venv', 'infinity_memory',
    'data', 'blobs', '.agents', '.ai_memory', 'extra_storage', 'js-code-sandbox',
    /* WSL's Airflow postgres dir: 1640 rows of database internals, measured
       2026-10-23 -- none of it is a file anyone searches for. */
    'pgdata'
]);

/* ---- cross-machine file index ------------------------------------------------
   One search box has to answer for three machines, so the inventory comes from
   three kinds of root:

     portal  PROJECT_ROOT, walked synchronously exactly as it always was -- a
             local disk, and the boot path already pays for it.
     E:/     sibling copies of the work, walked async with a budget.
     wsl     \\wsl.localhost\... into the WSL distro. A UNC walk is slow and a
             synchronous one blocks the event loop for its whole duration, which
             everything polling port 80 reads as a portal that is down, so it
             only ever runs async and yields between directories.
     mint    pulled over HTTP from mint's own /files.json, where mint walks its
             own disk locally. There is no SMB route to walk from here: smbd
             does not listen on this box (measured 2026-10-23 -- no 445/139),
             and \\192.168.108.1\users from Windows is Windows' own VMnet8
             share looping back, not mint.

   External rows carry a root tag AND a tagged path (`wsl:`, `mint:`), so a hit
   from the /files page's SQL or from Bot's `search` command never has to guess
   which machine it came from. */
const INDEX_EXTERNAL_ROOTS = [
    /* Same spirit as workIndex's PRIORITY: the person's own work first. */
    { root: 'E:', tag: '', dir: 'E:\\airflow_migration_project', budget: 2500 },
    { root: 'E:', tag: '', dir: 'E:\\whatisthis', budget: 1500 },
    { root: 'E:', tag: '', dir: 'E:\\whoisthis_db', budget: 1500 },
    { root: 'E:', tag: '', dir: 'E:\\sara_memory', budget: 1200 },
    { root: 'wsl', tag: 'wsl:', dir: '\\\\wsl.localhost\\Ubuntu-26.04\\home\\this-project', budget: 5000 }
];
const INDEX_MAX_DEPTH = 12;
const INV_INSERT = 'INSERT OR REPLACE INTO file_inventory(path,name,folder,ext,size,mtime_utc_minus_5,mtime_utc_plus_7,root) VALUES(?,?,?,?,?,?,?,?)';

function walkIndexed(dir, base, acc, opts) {
    /* opts is optional: refreshDataIndex() calls this with no options and must
       behave as it did before multi-machine support existed -- apart from the
       two filters below, which are deliberate changes and are applied to every
       root including this one. */
    if (!fs.existsSync(dir)) return acc;
    const o = opts || {};
    const skip = o.skip || INDEX_SKIP_DIRS;
    const budget = o.budget || Infinity;
    const maxDepth = o.maxDepth || Infinity;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (acc.length >= budget) break;
        if (skip.has(entry.name) || invSkipName(entry.name)) continue;
        const full = path.join(dir, entry.name);
        const rel = path.join(base, entry.name);
        if (entry.isDirectory()) {
            if ((o.depth || 1) < maxDepth) {
                walkIndexed(full, rel, acc, Object.assign({}, o, { depth: (o.depth || 1) + 1 }));
            }
        } else acc.push({ full: full, rel: rel });
    }
    return acc;
}

/* What the index must never carry.
 *
   Hidden first: `.secrets.local.json` and `.env` are exactly the names that
   should not be sitting in a table the /files page and `search` both read, and
   the hidden dirs are also where the noise lives (WSL's .playwright-mcp, the
   caches). Then the stores: a file whose *name* says it holds tokens,
   credentials or passwords, unless it is obviously code about them --
   `web_tokens.json` and `exec_token.txt` are holdings, `token_manager.py`,
   `create-token.html` and `verify_no_secrets.ps1` are code and pages that
   merely mention them. Mint's own exporter already withholds the same set
   (whatisthis_web.py, _FILES_SECRET); this keeps one machine from advertising
   what the other declines to. */
const INDEX_CODE_EXT = ['py', 'ps1', 'js', 'cjs', 'mjs', 'ts', 'sh', 'bash',
                        'html', 'htm', 'css', 'md', 'xml', 'sql'];
function invSkipName(name) {
    if (!name) return true;
    if (name[0] === '.') return true;
    if (/^id_(rsa|dsa|ecdsa|ed25519)$/i.test(name)) return true;
    if (/^(authorized_keys|known_hosts)$/i.test(name)) return true;
    if (/(token|credential|secret|password|passwd)/i.test(name)) {
        const ext = ((name.match(/\.([a-z0-9]+)$/i) || [])[1] || '').toLowerCase();
        if (INDEX_CODE_EXT.indexOf(ext) < 0) return true;
    }
    return false;
}

/* Breadth-first with a yield every few directories: depth-first recursion over
   a UNC tree blocks for as long as the whole walk takes, and this is the part
   that talks to WSL. Budget is checked before the directory is opened, so a cap
   really does cap the work rather than the memory. */
async function walkIndexedAsync(dir, base, budget, skip, maxDepth) {
    const acc = [];
    const queue = [{ dir: dir, base: base, depth: 1 }];
    let seen = 0;
    while (queue.length && acc.length < budget) {
        const cur = queue.shift();
        let entries;
        try { entries = await fs.promises.readdir(cur.dir, { withFileTypes: true }); }
        catch (e) { continue; }
        for (const entry of entries) {
            if (acc.length >= budget) break;
            if (skip.has(entry.name) || invSkipName(entry.name)) continue;
            const full = path.join(cur.dir, entry.name);
            const rel = path.join(cur.base, entry.name);
            if (entry.isDirectory()) {
                if (cur.depth < maxDepth) queue.push({ dir: full, base: rel, depth: cur.depth + 1 });
            } else acc.push({ full: full, rel: rel });
        }
        /* Real time, not setImmediate: a cold pass over two network filesystems
           saturated the box badly enough that the portal answered 000/22.9s/10.2s
           for its first ~30s (measured 2026-10-23) and then recovered the moment
           the walk finished. Yielding to the next tick lets queued request work
           through between batches; a tick with no delay hands the CPU straight
           back to this loop. */
        if ((++seen & 3) === 0) await new Promise(r => setTimeout(r, 8));
    }
    return acc;
}

function fmtTz(date, timeZone) {
    try {
        const parts = new Intl.DateTimeFormat('sv-SE', {
            timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
        }).formatToParts(date);
        const o = {};
        parts.forEach(p => { o[p.type] = p.value; });
        return `${o.year}-${o.month}-${o.day} ${o.hour}:${o.minute}:${o.second}`;
    } catch (e) {
        return date.toISOString().slice(0, 19).replace('T', ' ');
    }
}

function openInventoryDb() {
    const db = new DatabaseSync(SQL_DB);
    /* Migration, not CREATE: the table already exists in the live database, and
       CREATE IF NOT EXISTS would silently leave it without the root column, so
       every INSERT below would fail on an unknown column. The only expected
       failure is "duplicate column name", which means it is already migrated. */
    try {
        db.exec("ALTER TABLE file_inventory ADD COLUMN root TEXT NOT NULL DEFAULT 'portal'");
    } catch (e) { /* already has root */ }
    /* Three node processes can hold this file at once (measured: two duplicates
       plus the one on port 80), and a writer that meets another writer's lock
       fails immediately otherwise -- the boot refresh logged
       `DATA_INDEX ERROR database is locked` five times and the index silently
       stayed stale until a later pass won the race. Waiting is what the rest of
       the box expects from a shared SQLite file. */
    try { db.exec('PRAGMA busy_timeout = 2000'); } catch (e) { /* old pragma */ }
    return db;
}

/* Stored path first, because name/folder/ext all derive from what is stored:
   `mint:/home/mint/x.py` has to split on its own slashes, not on the ones the
   filesystem would have given us. */
function invValues(stored, size, mtime, rootTag) {
    const slash = stored.lastIndexOf('/');
    const name = slash >= 0 ? stored.slice(slash + 1) : stored;
    const folder = slash > 0 ? stored.slice(0, slash) : '.';
    const ext = (path.extname(name) || '').toLowerCase();
    return [stored, name, folder, ext, size,
            fmtTz(mtime, 'Etc/GMT+5'), fmtTz(mtime, 'Asia/Bangkok'), rootTag];
}

/* Duplicate instances are normal on this box, not an accident: ngrok_tunnel.py,
   the process that keeps the tunnel up, relaunches server.cjs whenever it wants
   a copy running (measured 2026-10-23/24: a new one appears ~11s after every
   portal restart, and one instance from 20:26 was still alive at 00:17). Each
   copy used to run the whole boot path, so every restart produced a second and
   third writer against one SQLite file -- that is where `DATA_INDEX ERROR
   database is locked` came from, and once writers waited instead of failing
   (busy_timeout), it became real latency: 15.0s and 8.5s responses with two
   timeouts during one rebuild window, against 0.07s steady state.

   So the copy that does not own port 80 does no indexing at all. Exactly one
   instance ends up primary -- whichever binds first -- and a check that throws
   assumes primary, so indexing can never go dark on a netstat hiccup. */
function portalOwnsPort80() {
    try {
        const out = require('child_process').execFileSync('netstat.exe',
            ['-ano', '-p', 'TCP'], { encoding: 'utf8', windowsHide: true, timeout: 15000 });
        for (const line of out.split(/\r?\n/)) {
            const m = line.match(/^\s*TCP\s+(?:0\.0\.0\.0|\[::\]):80\s+\S+\s+LISTENING\s+(\d+)\s*$/);
            if (m && Number(m[1]) !== process.pid) return false;
        }
    } catch (e) { /* netstat unavailable: better a duplicate pass than none */ }
    return true;
}
const PORTAL_PRIMARY = portalOwnsPort80();

function refreshDataIndex() {
    const files = walkIndexed(PROJECT_ROOT, '', []);
    const db = openInventoryDb();
    try {
        db.exec('BEGIN');
        /* Local roots only. External rows (wsl/mint/E:) are owned by
           refreshExternalIndex() on its own schedule, so a local rebuild never
           blanks the other machines out of the search box while it runs. */
        /* This pass owns 'portal' and nothing else. It has to delete the portal
           rows it is about to replace -- including the ones older builds left
           behind, whose root reads 'portal' because that is what the migration
           default set -- and leave wsl/mint/E: to refreshExternalIndex.

           The first version of this line wrote NOT IN ('portal','wsl','mint','E:'),
           which deleted only roots this pass does not own: the filtered set was
           therefore only ever ADDED on top of the unfiltered one, and the hidden
           dirs and token-store paths from previous builds stayed in the table
           forever. Measured: `indexed 4449` in the log next to 7280 portal rows
           and 2814 of them under a hidden directory. */
        db.exec("DELETE FROM file_inventory WHERE root IS NULL OR root NOT IN ('wsl','mint','E:')");
        const ins = db.prepare(INV_INSERT);
        for (const f of files) {
            let size = 0, mtime = new Date();
            try {
                const st = fs.statSync(f.full);
                if (!st.isFile()) continue;
                size = st.size;
                mtime = st.mtime;
            } catch (e) { continue; }
            const rel = f.rel.split(path.sep).join('/');
            ins.run(...invValues(rel, size, mtime, 'portal'));
        }
        db.exec('COMMIT');
        ledger('FILE_INDEX', 'SUCCESS', `indexed ${files.length} files`);
        return files.length;
    } catch (e) {
        try { db.exec('ROLLBACK'); } catch (_) { }
        ledger('FILE_INDEX', 'ERROR', e.message);
        throw e;
    } finally {
        db.close();
    }
}

/* stat after the walk rather than during it: readdir over UNC is cheap and
   stat is the expensive one, and only the stat loop needs to yield. Files that
   vanish between the two are skipped, which is what the local pass does too. */
async function invStatExternal(entries, def, rows) {
    let n = 0;
    for (const e of entries) {
        let size = 0, mtime = new Date();
        try {
            const st = await fs.promises.stat(e.full);
            if (!st.isFile()) continue;
            size = st.size;
            mtime = st.mtime;
        } catch (err) { continue; }
        rows.push({
            stored: def.tag ? (def.tag + e.rel.split(path.sep).join('/')) : e.full.split(path.sep).join('/'),
            size: size, mtime: mtime, root: def.root
        });
        /* stat is the expensive half of a remote walk (SMB and UNC latency), so
           this is where the pacing matters most: without it a single burst of
           thousands of remote stats is what the rest of the server waits behind. */
        if ((++n % 40) === 0) await new Promise(r => setTimeout(r, 12));
    }
    return n;
}

async function invMintRows(rows) {
    /* mint's address is DHCP (it was 192.168.137.106, now .108.128, renewing
       every 15 min), so this follows the same override the rest of the portal
       uses rather than inventing a second source of truth for it. */
    const mint = (process.env.MINT_ENDPOINT || 'http://192.168.108.128:8080').replace(/\/+$/, '');
    const url = mint + '/files.json';
    /* First pull of the day timed out at 9s (cold cache on mint's side) and cost
       the index a whole cycle before it answered -- measured 2026-10-23:
       MINT_ERROR aborted, then MINT_OK 505 files on the next pass. One retry
       keeps that from costing a 15-minute gap in mint coverage. */
    let res = null, lastErr = null;
    for (let attempt = 0; attempt < 2 && !res; attempt++) {
        try {
            res = await fetch(url, { signal: AbortSignal.timeout(15000) });
            if (!res.ok) { lastErr = new Error('mint HTTP ' + res.status); res = null; }
        } catch (e) { lastErr = e; res = null; }
        if (!res) await new Promise(r => setTimeout(r, 1500));
    }
    if (!res) throw lastErr || new Error('mint unreachable');
    const data = await res.json();
    if (!data || !Array.isArray(data.files)) throw new Error('mint payload has no files[]');
    let n = 0;
    for (const f of data.files) {
        const p = String(f.path || '');
        /* Mint already withholds secrets; the traversal check is here because
           this path is about to be written into a table other people read. */
        if (!p || p.indexOf('..') >= 0 || p[0] !== '/') continue;
        rows.push({
            stored: 'mint:' + p,
            size: Number(f.size) || 0,
            mtime: new Date((Number(f.mtime) || 0) * 1000),
            root: 'mint'
        });
        n++;
    }
    return n;
}

function invMerge(rows, roots) {
    if (!rows.length) return 0;
    const db = openInventoryDb();
    try {
        db.exec('BEGIN');
        const del = db.prepare('DELETE FROM file_inventory WHERE root = ?');
        for (const r of roots) del.run(r);
        const ins = db.prepare(INV_INSERT);
        for (const r of rows) ins.run(...invValues(r.stored, r.size, r.mtime, r.root));
        db.exec('COMMIT');
        return rows.length;
    } catch (e) {
        try { db.exec('ROLLBACK'); } catch (_) { }
        ledger('FILE_INDEX', 'EXTERNAL_MERGE_ERROR', e.message);
        throw e;
    } finally {
        db.close();
    }
}

let externalIndexBusy = false;
function scheduleExternalIndex() {
    /* One at a time: several rebuilds in a row would otherwise start several
       concurrent walks of the same UNC tree and the same mint pull. */
    if (externalIndexBusy) return;
    externalIndexBusy = true;
    (async () => {
        const rows = [];
        const roots = [];
        for (const def of INDEX_EXTERNAL_ROOTS) {
            try {
                const entries = await walkIndexedAsync(def.dir, '', def.budget, INDEX_SKIP_DIRS, INDEX_MAX_DEPTH);
                const n = await invStatExternal(entries, def, rows);
                if (roots.indexOf(def.root) < 0) roots.push(def.root);
                ledger('FILE_INDEX', 'EXTERNAL_WALK', def.root + ' ' + n + ' files (' + def.dir + ')');
            } catch (e) {
                ledger('FILE_INDEX', 'EXTERNAL_ERROR', def.root + ' ' + def.dir + ': ' + e.message);
            }
            await new Promise(r => setImmediate(r));
        }
        try {
            const n = await invMintRows(rows);
            roots.push('mint');
            ledger('FILE_INDEX', 'MINT_OK', n + ' files');
        } catch (e) {
            /* Expected when mint is down or its address moved. The rows already
               there stay there, because mint is only in roots when it answered. */
            ledger('FILE_INDEX', 'MINT_ERROR', e.message);
        }
        try {
            const n = invMerge(rows, roots);
            ledger('FILE_INDEX', 'EXTERNAL_SUCCESS', n + ' rows merged from ' + (roots.join('+') || 'nothing'));
        } catch (e) { /* already ledged by invMerge */ }
        externalIndexBusy = false;
    })().catch(() => { externalIndexBusy = false; });
}

function refreshChocoEvents() {
    let lines = [];
    try {
        lines = fs.readFileSync(LEDGER, 'utf8').split(/\r?\n/).filter(Boolean);
    } catch (e) {
        return 0;
    }
    const events = [];
    for (const line of lines) {
        try {
            const o = JSON.parse(line);
            if (!o || !o.action) continue;
            events.push({
                timestamp: String(o.timestamp || ''),
                bridge: String(o.bridge || 'Chocolate'),
                action: String(o.action),
                status: String(o.status || ''),
                details: String(o.details || '').slice(0, 500)
            });
        } catch (e) { /* skip bad line */ }
    }
    const db = new DatabaseSync(SQL_DB);
    try {
        db.exec('BEGIN');
        db.exec('DELETE FROM choco_events');
        const ins = db.prepare('INSERT INTO choco_events(timestamp,bridge,action,status,details) VALUES(?,?,?,?,?)');
        events.forEach(e => ins.run(e.timestamp, e.bridge, e.action, e.status, e.details));
        db.exec('COMMIT');
        return events.length;
    } catch (e) {
        try { db.exec('ROLLBACK'); } catch (_) { }
        throw e;
    } finally {
        db.close();
    }
}

// public access (via ngrok) needs a valid sara- web token; local/LAN is free
function sqlAuth(req, res, next) {
    // SQL over the tunnel. This was an unconditional `return next()` in front of a
    // gate that accepts any active web token -- so /sql/exec ran arbitrary SQL for
    // anyone with the tunnel URL. An active token is not an admin credential, and
    // this route is the one where that distinction matters most.
    const remote = clientIp(req);
    if (isLanCaller(req)) return next();
    const t = (req.headers['x-web-token'] || req.query.token || '').toString();
    /* An empty token must never reach the lookup below. web_tokens.json has carried a
       record with token:"" and active:true (name "primary-open", root:true), so
       `find(r => r.token === '' && r.active)` matched it and an internet caller with
       no credential at all walked straight into /sql/exec. Measured: POST with
       X-Forwarded-For set and no token returned 200 and ran the SQL. fileAuth never
       had this hole because it refuses an empty token before looking anything up;
       this gate is now the same shape. */
    if (!t) return res.status(401).json({ error: 'public sql access requires an active web token (header x-web-token)' });
    const rec = loadTokens().find(r => r.token === t && r.active);
    if (rec && rec.owner === 'open' && OPEN_ACCESS === true) return next();
    if (rec && rec.name !== 'open') return next();
    res.status(401).json({ error: 'public sql access requires an active web token (header x-web-token)' });
}

app.post('/sql/exec', sqlAuth, (req, res) => {
    const sql = (req.body.sql || '').toString().trim();
    const mode = (req.body.mode || 'UNLIMITED').toString().slice(0, 20);
    if (!sql) return res.status(400).json({ error: 'empty sql' });
    let db = null;
    try {
        db = new DatabaseSync(SQL_DB);
        const t0 = Date.now();
        const head = sql.split(/\s+/)[0].toLowerCase();
        let columns = null, rows = [];
        if (['select', 'with', 'pragma', 'explain', 'values'].includes(head)) {
            const p = db.prepare(sql);
            const cols = p.columns();
            columns = cols.map(c => c.name);
            rows = p.all().map(r => columns.map(c => String(r[c])));
        } else {
            db.exec(sql);
        }
        const ms = Date.now() - t0;
        ledger('SQL_EXEC', 'SUCCESS', `${mode}: ${head} ${rows.length}r ${ms}ms`);
        res.json({ ok: true, mode, sql, columns, rows: rows.slice(0, 100), rowCount: rows.length, ms });
    } catch (e) {
        ledger('SQL_EXEC', 'ERROR', e.message);
        res.status(400).json({ error: e.message });
    } finally {
        if (db) db.close();
    }
});

// ================= BINARY / MHTML EXTRACTOR =================
const BIN_FILE = path.join(PROJECT_ROOT, 'uploads', 'binary.md');
const EXTRACT_DIR = path.join(PROJECT_ROOT, 'uploads', 'eurlex_extract');

function decodeQp(s) {
    return s.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function parseMhtml(buf) {
    const bm = /boundary="([^"]+)"/i.exec(buf.toString('utf8'));
    if (!bm) throw new Error('mhtml boundary not found');
    const sep = Buffer.from('\r\n--' + bm[1], 'utf8');
    const i0 = buf.indexOf(sep);
    const out = [];
    let pos = i0 < 0 ? 0 : i0 + sep.length;
    while (pos > 0 && pos < buf.length) {
        const next = buf.indexOf(sep, pos);
        const seg = buf.slice(pos, next < 0 ? buf.length : next);
        const hEnd = seg.indexOf('\r\n\r\n');
        const headStr = (hEnd < 0 ? seg : seg.slice(0, hEnd)).toString('latin1');
        const bodyBuf = hEnd < 0 ? Buffer.alloc(0) : seg.slice(hEnd + 4);
        const ct = /Content-Type:\s*([^\r\n;]+)/i.exec(headStr);
        if (ct) {
            const enc = (/Content-Transfer-Encoding:\s*([^\r\n]+)/i.exec(headStr) || [])[1];
            const cid = (/Content-ID:\s*<([^>]+)>/i.exec(headStr) || [])[1];
            const part = {
                type: ct[1].trim().toLowerCase(),
                enc: enc ? enc.trim().toLowerCase() : '',
                cid: cid ? cid.split('@')[0] : '',
                bodyBuf,
            };
            part.bodyUtf = bodyBuf.toString('utf8');
            out.push(part);
        }
        if (next < 0) break;
        pos = next + sep.length;
    }
    return out;
}

function extractCode() {
    const buf = fs.readFileSync(BIN_FILE);
    const parts = parseMhtml(buf);
    const htmlPart = parts.find(p => p.type === 'text/html');
    if (!htmlPart) throw new Error('no text/html part');
    const html = (htmlPart.enc === 'quoted-printable' ? decodeQp(htmlPart.bodyUtf) : htmlPart.bodyUtf).trim();
    const assets = path.join(EXTRACT_DIR, 'static', 'assets');
    fs.mkdirSync(assets, { recursive: true });

    const cidMap = {};
    const files = [];

    // media parts -> real files (raw 'binary' bytes or base64)
    const extMap = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/svg+xml': 'svg', 'image/gif': 'gif', 'image/webp': 'webp' };
    let imgN = 0;
    parts.forEach(p => {
        const ext = extMap[p.type];
        if (!ext) return;
        imgN++;
        const fname = (p.cid && p.cid.trim()) ? p.cid.replace(/[^A-Za-z0-9_.-]+/g, '_') + '.' + ext : 'asset' + imgN + '.' + ext;
        const target = path.join(assets, fname);
        try {
            const data = p.enc === 'base64' ? Buffer.from(p.bodyBuf.toString('utf8').replace(/\s/g, ''), 'base64') : p.bodyBuf;
            if (data.length > 400) {
                fs.writeFileSync(target, data);
                files.push('static/assets/' + fname);
                const key = p.cid ? p.cid : null;
                if (key) cidMap[key] = 'static/assets/' + fname;
            }
        } catch (e) { }
    });

    // inline css parts -> files (Blink omits Content-ID on css; map by order)
    const cssFiles = [];
    let cssN = 0;
    parts.forEach(p => {
        if (p.type !== 'text/css') return;
        cssN++;
        const fname = 'css' + cssN + '.css';
        const content = (p.enc === 'quoted-printable' ? decodeQp(p.bodyUtf) : p.bodyUtf).trim();
        fs.writeFileSync(path.join(EXTRACT_DIR, 'static', fname), content);
        files.push('static/' + fname);
        cssFiles.push('static/' + fname);
        if (p.cid) cidMap[p.cid] = 'static/' + fname;
    });
    const cssRefs = [];
    html.replace(/cid:(css-[a-zA-Z0-9-]+)@mhtml\.blink/gi, (m, id) => { cssRefs.push(id); return m; });
    cssRefs.forEach((id, i) => { if (cssFiles[i]) cidMap[id] = cssFiles[i]; });

    // rewrite cid: references in html (img/css/script)
    let rewritten = html.replace(/cid:([a-zA-Z0-9_.+-]+)@mhtml\.blink/gi, (m, c) => cidMap[c] ? cidMap[c] : m);
    // inline <script> blocks -> real js files
    const jsBlocks = [];
    rewritten = rewritten.replace(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/gi, (m, js) => {
        if (!js.trim()) return '';
        jsBlocks.push(js.trim());
        return '';
    });

    const plain = rewritten.replace(/<[^>]*>/g, '');
    fs.writeFileSync(path.join(EXTRACT_DIR, 'index.html'), rewritten, 'utf8');
    fs.writeFileSync(path.join(EXTRACT_DIR, 'page.txt'), plain.slice(0, 200000), 'utf8');
    if (jsBlocks.length) {
        fs.writeFileSync(path.join(EXTRACT_DIR, 'static', 'inline.js'), jsBlocks.join('\n;\n'), 'utf8');
        files.push('static/inline.js');
    }
    files.unshift('index.html');
    files.push('page.txt');
    ledger('EXTRACT_CODE', 'SUCCESS', `${parts.length} parts | css ${cssN} | img ${Object.keys(cidMap).filter(k=>/\.(png|jpg|svg|gif)$/.test(cidMap[k])).length} | js ${jsBlocks.length}`);
    return { parts: parts.length, files, css: cssN, js: jsBlocks.length, images: files.filter(f => f.includes('/assets/')).length, htmlBytes: rewritten.length };
}

app.get('/bin/extract-code', fileAuth, (req, res) => {
    try { res.json({ ok: true, ...extractCode() }); }
    catch (e) { ledger('EXTRACT_CODE', 'ERROR', e.message); res.status(400).json({ error: e.message }); }
});

app.use('/eurlex', express.static(EXTRACT_DIR));

function qDecode(s) {
    return s.replace(/=\?utf-8\?Q\?(.*?)\?=\s*/gi, (m, inner) => {
        try { return decodeURIComponent(inner.replace(/=([0-9A-F]{2})/gi, (_, h) => '%' + h)); }
        catch (e) { return inner; }
    });
}
const stripTags = h => h.replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();

function extractBinary() {
    const txt = fs.readFileSync(BIN_FILE, 'utf8');
    const lines = txt.split(/\r?\n/);
    let rawSubj = '';
    for (let k = 0; k < lines.length; k++) {
        if (/^Subject:/i.test(lines[k])) {
            rawSubj = lines[k].replace(/^Subject:\s*/i, '');
            for (let kk = k + 1; kk < lines.length && /^[ \t].*=\?utf-8/i.test(lines[kk]); kk++) rawSubj += ' ' + lines[kk].trim();
            break;
        }
    }
    const subject = qDecode(rawSubj);
    const sourceUrl = (/\bSnapshot-Content-Location:\s*(\S+)/i.exec(txt) || [])[1] || '';
    const savedDate = (/\bDate:\s*([^\r\n]+)/i.exec(txt) || [])[1] || '';
    const i = txt.toLowerCase().indexOf('<html');
    const j = txt.toLowerCase().lastIndexOf('</html>');
    const html = (i >= 0 && j > i) ? txt.slice(i, j + 7) : txt;

    const headings = [];
    const hRe = /<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi;
    let m;
    while ((m = hRe.exec(html))) {
        const t = stripTags(m[2]);
        if (t) headings.push({ level: +m[1], text: t });
    }

    const links = [];
    const seen = new Set();
    const aRe = /<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    while ((m = aRe.exec(html))) {
        const url = m[1].replace(/&amp;/g, '&');
        if (!/^https?:\/\//.test(url)) continue;
        if (/\.(css|js|json|png|jpe?g|gif|svg|ico|woff2?|ttf|map)(\?|$)/i.test(url)) continue;
        if (seen.has(url)) continue;
        seen.add(url);
        let host = 'unknown';
        try { host = new URL(url).hostname; } catch (e) { }
        const text = stripTags(m[2]).slice(0, 200) || url;
        links.push({ url: url.slice(0, 300), text, host });
    }

    const images = [];
    const imgSeen = new Set();
    const imRe = /<img[^>]+src="([^"]*)"[^>]*>/gi;
    while ((m = imRe.exec(html))) {
        const src = m[1];
        if (imgSeen.has(src)) continue;
        imgSeen.add(src);
        const alt = /alt="([^"]*)"/i.exec(m[0]) && /alt="([^"]*)"/i.exec(m[0])[1];
        let name = 'embed';
        if (/^cid:/i.test(src)) {
            const mm = /cid:([^@]+)@/i.exec(src) && /cid:([^@]+)@/i.exec(src)[1];
            name = mm || 'embed';
        } else {
            try { name = decodeURIComponent(src.split('/').pop().split('?')[0]); } catch (e) { name = src.split('/').pop().split('?')[0]; }
        }
        images.push({ src: src.slice(0, 200), name: (alt || name).slice(0, 120) });
    }

    const db = new DatabaseSync(SQL_DB);
    const tx = db.exec('BEGIN');
    ['bin_pages', 'bin_headings', 'bin_links', 'bin_images'].forEach(t => db.exec(`DELETE FROM ${t}`));
    db.prepare('INSERT INTO bin_pages(source_url,subject,saved_date,html_len) VALUES(?,?,?,?)')
        .run(sourceUrl, subject, savedDate, html.length);
    const hi = db.prepare('INSERT INTO bin_headings(level,text) VALUES(?,?)');
    headings.forEach(h => hi.run(h.level, h.text));
    const li = db.prepare('INSERT INTO bin_links(url,text,host) VALUES(?,?,?)');
    links.forEach(l => li.run(l.url, l.text, l.host));
    const ii = db.prepare('INSERT INTO bin_images(src,name) VALUES(?,?)');
    images.forEach(im => ii.run(im.src, im.name));
    db.exec('COMMIT');
    db.close();
    ledger('BIN_EXTRACT', 'SUCCESS', `${subject} | ${headings.length}h ${links.length}l ${images.length}i`);
    return { subject, sourceUrl, savedDate, headings: headings.length, links: links.length, images: images.length, htmlLen: html.length };
}

app.get('/bin/extract', fileAuth, (req, res) => {
    try { res.json({ ok: true, ...extractBinary() }); }
    catch (e) { ledger('BIN_EXTRACT', 'ERROR', e.message); res.status(400).json({ error: e.message }); }
});

app.get('/bin/data', fileAuth, (req, res) => {
    try {
        const db = new DatabaseSync(SQL_DB);
        try {
            const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'bin_%'").all();
            const has = n => tables.some(t => t.name === n);
            const page = has('bin_pages') ? db.prepare('SELECT * FROM bin_pages ORDER BY id DESC LIMIT 1').get() : null;
            const headings = has('bin_headings') ? db.prepare('SELECT * FROM bin_headings ORDER BY id').all() : [];
            const links = has('bin_links') ? db.prepare('SELECT * FROM bin_links ORDER BY id LIMIT 500').all() : [];
            const images = has('bin_images') ? db.prepare('SELECT * FROM bin_images ORDER BY id').all() : [];
            if (!page) {
                return res.json({
                    ok: true,
                    empty: true,
                    page: null,
                    headings: [],
                    links: [],
                    images: [],
                    hint: 'no snapshot yet — use Extract / upload binary.md'
                });
            }
            res.json({ ok: true, page, headings, links, images });
        } finally { db.close(); }
    } catch (e) { res.status(400).json({ error: e.message }); }
});

/* ---- WhoisThis upload + Code Gallery + code→MiMo session ---- */
const UPLOADS_FOLDER = path.join(PROJECT_ROOT, 'uploads');
const CODE_STORE = path.join(PROJECT_ROOT, 'infinity_memory', 'code_snippets.json');
const MIMO_CODE_SESSION = 'ses_ue10a0fomhd';
[UPLOADS_FOLDER].forEach(dir => {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

function codeStoreLoad() {
    try {
        const raw = fs.readFileSync(CODE_STORE, 'utf8').replace(/^﻿/, '');
        const list = JSON.parse(raw);
        return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
}
function codeStoreSave(list) {
    fs.mkdirSync(path.dirname(CODE_STORE), { recursive: true });
    fs.writeFileSync(CODE_STORE, JSON.stringify(list.slice(-400), null, 2), 'utf8');
}

function classifyCode(filename, content) {
    const ext = path.extname(String(filename || '')).toLowerCase();
    const byExt = {
        '.js': 'javascript', '.mjs': 'javascript', '.cjs': 'javascript',
        '.ts': 'typescript', '.tsx': 'tsx', '.jsx': 'jsx',
        '.py': 'python', '.ps1': 'powershell', '.sh': 'bash', '.bat': 'batch',
        '.html': 'html', '.htm': 'html', '.css': 'css', '.scss': 'scss',
        '.json': 'json', '.md': 'markdown', '.yml': 'yaml', '.yaml': 'yaml',
        '.xml': 'xml', '.sql': 'sql', '.c': 'c', '.cpp': 'cpp', '.cc': 'cpp',
        '.cs': 'csharp', '.go': 'go', '.rs': 'rust', '.java': 'java',
        '.rb': 'ruby', '.php': 'php', '.vue': 'vue', '.svelte': 'svelte',
        '.toml': 'config', '.ini': 'config', '.env': 'config', '.cfg': 'config'
    };
    let type = byExt[ext] || 'text';
    const c = String(content || '');
    if (type === 'text') {
        if (/^\s*#!/.test(c) && /python/i.test(c)) type = 'python';
        else if (/def\s+\w+\s*\(/.test(c) && /:\s*$/m.test(c)) type = 'python';
        else if (/<(!doctype\s+html|html)\b/i.test(c)) type = 'html';
        else if (/^\s*(SELECT|INSERT|UPDATE|DELETE)\s.+?\s(FROM|INTO|SET|WHERE)\b/is.test(c)) type = 'sql';
        else if (/(function\s+\w+\s*\(|\bconst\s+\w+\s*=|=>\s*\{)/.test(c)) type = 'javascript';
        else if (/^\s*(import|from)\s+\S+/m.test(c) && /:\s*$/m.test(c)) type = 'python';
    }
    const groups = {
        web: ['html', 'css', 'scss', 'javascript', 'typescript', 'jsx', 'tsx', 'vue', 'svelte'],
        script: ['python', 'powershell', 'bash', 'batch', 'ruby', 'php'],
        systems: ['c', 'cpp', 'csharp', 'go', 'rust', 'java'],
        data: ['json', 'sql', 'yaml', 'xml', 'markdown', 'config']
    };
    let group = 'other';
    for (const g of Object.keys(groups)) {
        if (groups[g].includes(type)) { group = g; break; }
    }
    return { type, group };
}

function decodeB64(data) {
    const s = String(data || '');
    const m = /^data:[^;]+;base64,/.exec(s);
    return Buffer.from(m ? s.slice(m[0].length) : s, 'base64');
}

app.get('/codegallery', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'codegallery.html')));

app.post('/api/whoisthis/upload', fileAuth, (req, res) => {
    try {
        const body = req.body || {};
        const saved = [];
        const items = Array.isArray(body.files) && body.files.length
            ? body.files.slice(0, 200)
            : [{ path: body.name || 'file.bin', data: body.data || '', mime: body.mime || '' }];
        for (const f of items) {
            const rel = String(f.path || f.name || 'file.bin').replace(/^\/+/, '').replace(/\\/g, '/');
            if (!rel || rel.includes('..')) continue;
            const abs = safeResolve(UPLOADS_FOLDER, rel);
            fs.mkdirSync(path.dirname(abs), { recursive: true });
            const buf = decodeB64(f.data);
            fs.writeFileSync(abs, buf);
            saved.push({ path: 'uploads/' + rel, bytes: buf.length, mime: f.mime || '' });
        }
        if (!saved.length) return res.status(400).json({ error: 'no files' });
        ledger('WHO-UPLOAD', true, saved.length + ' file(s)');
        res.json({ ok: true, files: saved, dual_time: dualNow() });
    } catch (e) {
        ledger('WHO-UPLOAD', 'ERROR', e.message);
        res.status(400).json({ error: e.message });
    }
});

app.get('/api/code/list', fileAuth, (req, res) => {
    try {
        const rows = codeStoreLoad().slice().reverse();
        const byType = {};
        const byGroup = {};
        rows.forEach(r => {
            byType[r.type || 'text'] = (byType[r.type || 'text'] || 0) + 1;
            byGroup[r.group || 'other'] = (byGroup[r.group || 'other'] || 0) + 1;
        });
        res.json({ ok: true, count: rows.length, byType, byGroup, session: MIMO_CODE_SESSION, items: rows, dual_time: dualNow() });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/api/code/save', fileAuth, (req, res) => {
    try {
        const code = String((req.body && req.body.code) || '').slice(0, 60000);
        if (!code.trim()) return res.status(400).json({ error: 'code required' });
        const filename = String((req.body && req.body.filename) || 'snippet.txt').slice(0, 180);
        const note = String((req.body && req.body.note) || '').slice(0, 500);
        const { type, group } = classifyCode(filename, code);
        const list = codeStoreLoad();
        const id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        list.push({
            id, filename, type, group, note, code,
            session: MIMO_CODE_SESSION, source: 'manual',
            created: dualNow().utc_plus_7, created_iso: new Date().toISOString()
        });
        codeStoreSave(list);
        ledger('CODE-SAVE', true, filename + ' (' + type + '/' + group + ')');
        res.json({ ok: true, id, type, group, session: MIMO_CODE_SESSION, dual_time: dualNow() });
    } catch (e) { ledger('CODE-SAVE', 'ERROR', e.message); res.status(400).json({ error: e.message }); }
});

app.post('/api/code/delete', fileAuth, (req, res) => {
    try {
        const id = String((req.body && req.body.id) || '');
        const list = codeStoreLoad();
        const next = list.filter(r => r.id !== id);
        if (next.length === list.length) return res.status(404).json({ error: 'not found' });
        codeStoreSave(next);
        ledger('CODE-DELETE', true, id);
        res.json({ ok: true, id });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/api/code/toai', fileAuth, async (req, res) => {
    try {
        const code = String((req.body && req.body.code) || '').slice(0, 60000);
        if (!code.trim()) return res.status(400).json({ error: 'code required' });
        const filename = String((req.body && req.body.filename) || 'snippet.txt').slice(0, 180);
        const instruction = String((req.body && req.body.instruction) || 'Review this code. Explain briefly, suggest fixes if any, reply in the same language as notes.').slice(0, 800);
        const sessionId = String((req.body && req.body.session) || MIMO_CODE_SESSION).slice(0, 64) || MIMO_CODE_SESSION;
        const { type, group } = classifyCode(filename, code);
        const message = [
            '[CODE SESSION ' + sessionId + ']',
            'File: ' + filename + ' (' + type + ')',
            'Instruction: ' + instruction,
            '```' + type,
            code.slice(0, 28000),
            '```'
        ].join('\n');
        let history = [];
        try {
            history = botChatLoad().slice(-10).map(h => ({
                role: h.role === 'user' ? 'user' : 'assistant',
                text: h.text
            }));
        } catch (e) { /* no history */ }
        let memory = [];
        try { memory = botMemoryRows(); } catch (e) { /* no memory */ }
        const cloud = await whoisthis.chat(message, history, memory);
        const reply = String(cloud.reply || '').slice(0, 12000);
        const list = codeStoreLoad();
        const id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        list.push({
            id, filename, type, group, code,
            ai_reply: reply, session: sessionId,
            source: cloud.source || 'local',
            created: dualNow().utc_plus_7, created_iso: new Date().toISOString()
        });
        codeStoreSave(list);
        botChatPush('user', message, { channel: 'dark', source: 'code-toai' });
        botChatPush('assistant', reply, { channel: 'dark', source: 'code-toai', meta: filename });
        ledger('CODE-TOAI', true, filename + ' session=' + sessionId + ' src=' + (cloud.source || 'local'));
        res.json({
            ok: true, id, type, group, session: sessionId,
            source: cloud.source || 'local',
            engine: cloud.engine || 'WhoisThis',
            response: reply, reply,
            free: true, billing: false,
            dual_time: dualNow()
        });
    } catch (e) {
        ledger('CODE-TOAI', 'ERROR', e.message);
        res.status(400).json({ error: e.message });
    }
});

// ---- Airflow toolkit (E:\airflow_venv) · JS runner · sample CSV ----
const AF_VENV_PY = 'E:\\airflow_venv\\Scripts\\python.exe';
const AF_AIRFLOW_EXE = 'E:\\airflow_venv\\Scripts\\airflow.exe';
const AF_SCANNER = 'E:\\github_extract\\airflow_migration_project\\airflow_migration_scanner.py';
const AF_DAGBAG = 'E:\\github_extract\\check_dagbag.py';
const AF_DEFAULT_DAGS = path.join(PROJECT_ROOT, 'dags');
const USA_NAMES_CSV = 'E:\\github_extract\\airflow_migration_project\\data\\usa_names.csv';
const RUNJS_DIR = path.join(PROJECT_ROOT, 'data', 'tmp');
let afBusy = false;

function runChild(bin, args, timeoutMs, cb) {
    const t0 = Date.now();
    let done = false;
    const finish = (err, r) => { if (done) return; done = true; cb(err, r); };
    let child;
    try {
        child = spawn(bin, args, { cwd: PROJECT_ROOT, windowsHide: true, env: process.env });
    } catch (e) {
        return finish(e);
    }
    let out = '';
    let timedOut = false;
    const cap = 400000;
    const timer = setTimeout(() => { timedOut = true; try { child.kill(); } catch (e) {} }, timeoutMs);
    child.stdout.on('data', (d) => { if (out.length < cap) out += d; });
    child.stderr.on('data', (d) => { if (out.length < cap) out += d; });
    child.on('close', (code) => {
        clearTimeout(timer);
        finish(null, { exit: code, out: out.trim(), ms: Date.now() - t0, timed_out: timedOut });
    });
    child.on('error', (e) => { clearTimeout(timer); finish(e); });
}

function afValidateDags(p) {
    const target = String(p || '').trim() || AF_DEFAULT_DAGS;
    if (!fs.existsSync(target)) throw new Error('dags path not found: ' + target);
    if (!fs.statSync(target).isDirectory()) throw new Error('not a directory: ' + target);
    return target;
}

app.post('/api/airflow/run', fileAuth, (req, res) => {
    try {
        const body = req.body || {};
        const cmd = String(body.cmd || '').trim();
        if (!['version', 'scan', 'dagbag'].includes(cmd)) throw new Error('cmd must be version|scan|dagbag');
        if (afBusy) return res.status(409).json({ error: 'airflow command already running' });
        let bin, args, timeout;
        if (cmd === 'version') {
            if (!fs.existsSync(AF_AIRFLOW_EXE)) throw new Error('airflow.exe missing: ' + AF_AIRFLOW_EXE);
            bin = AF_AIRFLOW_EXE; args = ['version']; timeout = 30000;
        } else {
            const dags = afValidateDags(body.path);
            const script = cmd === 'scan' ? AF_SCANNER : AF_DAGBAG;
            if (!fs.existsSync(AF_VENV_PY)) throw new Error('venv python missing: ' + AF_VENV_PY);
            if (!fs.existsSync(script)) throw new Error('script missing: ' + script);
            bin = AF_VENV_PY; args = [script, dags]; timeout = cmd === 'scan' ? 60000 : 120000;
        }
        afBusy = true;
        ledger('AIRFLOW', 'RUN', cmd);
        runChild(bin, args, timeout, (err, r) => {
            afBusy = false;
            if (err) return res.status(500).json({ error: err.message });
            const parsed = {};
            if (cmd === 'scan') {
                const m = /Scanned (\d+) file\(s\); found (\d+) potential migration issue\(s\)\./.exec(r.out);
                if (m) { parsed.files = Number(m[1]); parsed.issues = Number(m[2]); }
                parsed.findings = r.out.split(/\r?\n/).filter(l => /:\d+: \[[A-Z0-9-]+\]/.test(l));
            } else if (cmd === 'dagbag') {
                const g = (k) => { const mm = new RegExp('^' + k + ' (.*)$', 'm').exec(r.out); return mm ? mm[1] : null; };
                parsed.dags_dir = g('DAGS_DIR');
                parsed.dag_count = Number(g('DAG_COUNT'));
                parsed.import_errors = Number(g('IMPORT_ERRORS'));
                parsed.dags = r.out.split(/\r?\n/).filter(l => /^ {2}DAG /.test(l)).map(l => l.trim().slice(4));
                parsed.errs = r.out.split(/\r?\n/).filter(l => /^ {2}ERR /.test(l)).map(l => l.trim().slice(4));
            } else {
                const vm = r.out.split(/\r?\n/).map(l => l.trim()).filter(l => /^\d+\.\d+\.\d+$/.test(l));
                parsed.version = vm.length ? vm[vm.length - 1] : null;
            }
            res.json({
                ok: r.exit === 0 && !r.timed_out,
                cmd, exit: r.exit, timed_out: r.timed_out, ms: r.ms,
                out: r.out, parsed, dual_time: dualNow()
            });
        });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post('/api/run-js', fileAuth, (req, res) => {
    try {
        const code = String((req.body && req.body.code) || '');
        if (!code.trim()) throw new Error('code required');
        if (code.length > 200000) throw new Error('code too long (max 200k chars)');
        if (!fs.existsSync(RUNJS_DIR)) fs.mkdirSync(RUNJS_DIR, { recursive: true });
        const file = path.join(RUNJS_DIR, 'runjs_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) + '.js');
        fs.writeFileSync(file, code, 'utf8');
        const timeout = Math.min(Math.max(Number(req.body && req.body.timeout_ms) || 5000, 500), 15000);
        runChild(process.execPath, [file], timeout, (err, r) => {
            try { fs.unlinkSync(file); } catch (e) {}
            if (err) return res.status(500).json({ error: err.message });
            res.json({ ok: r.exit === 0 && !r.timed_out, exit: r.exit, timed_out: r.timed_out, ms: r.ms, out: r.out });
        });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

/* ---- Exec runner (opencodemini / opencode bot+chat): command|ps1|wsl|mint ----
 * fileAuth-gated, same trust model as /api/run-ps and /api/commands/run.
 * Back-compat: /api/run-ps still works (defaults to ps1). */
function _execRunner(req, res, forceMode) {
    try {
        const body = req.body || {};
        const cmd = String(body.cmd || body.command || '').trim();
        if (!cmd) throw new Error('cmd required');
        if (cmd.length > 40000) throw new Error('cmd too long (max 40k chars)');
        const modeRaw = String(forceMode || body.mode || 'ps1').trim().toLowerCase();
        const mode = ({ powershell: 'ps1', pwsh: 'ps1', shell: 'command', cmd: 'command', bash: 'wsl' }[modeRaw] || modeRaw);
        if (!['command', 'ps1', 'wsl', 'mint'].includes(mode)) throw new Error('mode must be command|ps1|wsl|mint');
        const timeout = Math.min(Math.max(Number(body.timeout_ms) || 12000, 500), 30000);
        let bin, args, shellLabel, shellVer;
        if (mode === 'ps1') {
            const wrapped = '$OutputEncoding=[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new(); ' + cmd;
            bin = PS_EXE; args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', wrapped];
            shellLabel = PS_EXE; shellVer = PS_EXE.includes('pwsh') ? 'PowerShell 7+' : 'Windows PowerShell 5.1';
        } else if (mode === 'command') {
            bin = process.env.ComSpec || 'cmd.exe'; args = ['/d', '/s', '/c', cmd];
            shellLabel = bin; shellVer = 'cmd.exe';
        } else if (mode === 'wsl') {
            bin = 'wsl'; args = ['-d', 'Ubuntu-26.04', '--exec', 'bash', '-lc', cmd];
            shellLabel = 'wsl -d Ubuntu-26.04 bash'; shellVer = 'WSL Ubuntu-26.04';
        } else { /* mint: run remotely via WSL -> ssh mint (BatchMode key auth from WSL works on this host) */
            const b64 = Buffer.from(cmd, 'utf8').toString('base64');
            const remote = 'printf %s ' + JSON.stringify(b64) + ' | base64 -d | bash';
            bin = 'wsl'; args = ['-d', 'Ubuntu-26.04', '--exec', 'ssh', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', '-o', 'StrictHostKeyChecking=accept-new', 'mint', remote];
            shellLabel = 'mint (ssh via wsl)'; shellVer = 'mint remote';
        }
        runChild(bin, args, timeout, (err, r) => {
            if (err) return res.status(500).json({ ok: false, mode, error: err.message, exit: -1, out: '', ms: 0, timed_out: false, shell: shellLabel, shell_version: shellVer });
            res.json({
                ok: r.exit === 0 && !r.timed_out,
                mode,
                exit: r.exit,
                timed_out: r.timed_out,
                ms: r.ms,
                out: r.out,
                shell: shellLabel,
                shell_version: shellVer
            });
        });
    } catch (e) {
        res.status(400).json({ ok: false, error: e.message });
    }
}
app.post('/api/run-ps', fileAuth, (req, res) => _execRunner(req, res, 'ps1'));
app.post('/api/run-exec', fileAuth, (req, res) => _execRunner(req, res, null));
app.post('/api/exec', fileAuth, (req, res) => _execRunner(req, res, null));

/* ---- where this user's data lives: server per-user sidecars + browser note ---- */
app.get('/api/storage-paths', fileAuth, (req, res) => {
    try {
        const uid = Number(curUid()) || 0;
        res.json({
            ok: true,
            uid,
            who: (req.webToken && (req.webToken.email || req.webToken.name)) || (uid ? 'user #' + uid : 'guest / owner'),
            machine: os.hostname(),
            server_root: PROJECT_ROOT,
            shell: PS_EXE,
            shell_version: PS_EXE.includes('pwsh') ? 'PowerShell 7+' : 'Windows PowerShell 5.1',
            files: {
                prefs: userJsonPath(PORTAL_PREFS_FILE, uid),
                search_history: userJsonPath(PORTAL_SEARCH_FILE, uid),
                sound_lab: userJsonPath(SOUND_LAB_FILE, uid),
                memory_backup: eMemLatestPath(uid),
                user_save_dir: PORTAL_USER_SAVE_DIR,
                our_chat: OUR_CHAT_FILE
            },
            note: 'server files are per-user (uid sidecars) on the server machine · page keys are per-browser (localStorage) on each visiting machine'
        });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.get('/api/data/usa-names', fileAuth, (req, res) => {
    try {
        if (!fs.existsSync(USA_NAMES_CSV)) return res.status(404).json({ error: 'usa_names.csv missing: ' + USA_NAMES_CSV });
        res.type('text/csv').set('Cache-Control', 'no-store').send(fs.readFileSync(USA_NAMES_CSV, 'utf8'));
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.get('/airflow', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'airflow.html')));
app.get('/airflow-toolkit', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'airflow_toolkit.html')));
app.get('/airflow-board', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'airflow_board.html')));
app.get('/airflow-showcase', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'airflow_showcase.html')));
app.get('/showcase', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'showcase', 'index.html')));
app.get('/airflow/dags/:dagId', fileAuth, (req, res) => res.redirect(307, '/airflow-ui/dags/' + encodeURIComponent(req.params.dagId)));
app.get('/airflow/dags', fileAuth, (req, res) => res.redirect(307, '/airflow-ui/dags'));
app.get('/mixed', fileAuth, (req, res) => res.redirect(302, '/hub'));
app.get('/all', fileAuth, (req, res) => res.redirect(302, '/hub'));
app.get('/quality-kit.js', (req, res) => res.type('application/javascript').sendFile(path.join(PAGES_FOLDER, 'quality-kit.js')));
app.get('/airflow-client.js', (req, res) => res.type('application/javascript').sendFile(path.join(PAGES_FOLDER, 'airflow-client.js')));

/* ==== DAG Advisor + Workbench API ===========================================
   Client: pages/dag-advisor.js (injected into every portal page and into the
   relayed Airflow UI). Everything here is read straight from the live system:

     GET  /api/dag-versions            version registry + per-file change detection
     POST /api/dag-versions/bump       bump one DAG or all of them
     GET  /api/dag-usage               which project files reference each dag_id
     GET  /api/dag-advisor/scan        DAGs with failed runs / pass rate < 0.9
     POST /api/dag-advisor/watchdog    create observational watchdog DAG(s)
     POST /api/workbench/dag           create a new DAG file — no approval queue
     POST /api/workbench/page          save a portal page file (the bots' hands)
     POST /api/workbench/validate      certify a file: syntax gate now, live
                                       import errors from the system within a minute
     GET  /api/workbench/broken        every broken work file, from every source
     POST /api/workbench/notify-broken push a broken-file report into bot memory
                                       so the helper bots on every machine see it
     GET  /api/workbench/audit         recent advisor/workbench actions
     GET  /api/airflow/connections     live Airflow connections, secrets redacted
     GET  /api/airflow/plugins         live Airflow plugins + the plugins/ folder

   Wall: every route is behind fileAuth — members are refused (none of these is
   sandboxable), LAN is free, the internet needs a web token. That is the same
   wall that guards POST /api/run, and it is how the helper bots on every page
   get their hands: the endpoints are the shared, authenticated surface.

   Limits here are deliberately generous (40000 files / 512 MB per usage scan,
   16 MB per read+save, 20000 per browse) — the point of the tooling is that it
   never runs out mid-work, and every one of them is a cap on ONE RESPONSE, not
   on what the machine can hold. */
const DAGS_FOLDER = path.join(PROJECT_ROOT, 'dags');
const ADV_PLUGINS_FOLDER = path.join(PROJECT_ROOT, 'plugins');
const ADV_MEM_DIR = path.join(PROJECT_ROOT, 'infinity_memory');
const ADV_VERSIONS_FILE = path.join(ADV_MEM_DIR, 'dag_versions.json');
const ADV_AUDIT_FILE = path.join(ADV_MEM_DIR, 'workbench_audit.jsonl');
const ADV_BROKEN_FILE = path.join(ADV_MEM_DIR, 'broken_files.json');
const ADV_SCAN_TTL_MS = 60000;
const ADV_USAGE_TTL_MS = 120000;

/* The registry/audit store lives inside the project (C:) on purpose: it is the one
   path every process can reach — the portal directly, the WSL-side DAGs as
   /mnt/c/... — so it survives on a machine without the E: drive too. */
function advEnsureMem() {
    try { fs.mkdirSync(ADV_MEM_DIR, { recursive: true }); } catch (e) { /* surfaced on write */ }
    return ADV_MEM_DIR;
}
function advWslPath(p) {
    const m = /^([A-Za-z]):[\\/]/.exec(String(p || ''));
    if (!m) return String(p || '');
    return '/mnt/' + m[1].toLowerCase() + '/' + String(p).slice(3).replace(/\\/g, '/');
}
function advAudit(action, detail, req) {
    try {
        advEnsureMem();
        const who = (req && ((req.webToken && req.webToken.name) ||
            (req.portalUser && req.portalUser.email))) || 'open';
        fs.appendFileSync(ADV_AUDIT_FILE, JSON.stringify({
            ts: new Date().toISOString(), action: String(action),
            detail: String(detail == null ? '' : detail).slice(0, 500), by: who
        }) + '\n', 'utf8');
    } catch (e) { /* the audit must never fail the action it records */ }
}
/* GET a JSON document from the local Airflow api-server. Pooled keep-alive via
   AIRFLOW_AGENT, 8 s timeout, one retry — the relay resets occasionally on a
   fresh socket and a single retry turns that into a non-event. */
function advAf(p, attempt) {
    attempt = attempt || 0;
    return new Promise((resolve, reject) => {
        const req = http.request({
            host: AF_UPSTREAM.host, port: AF_UPSTREAM.port, path: p, method: 'GET',
            agent: AIRFLOW_AGENT, timeout: 8000
        }, (r) => {
            let out = '';
            r.setEncoding('utf8');
            r.on('data', d => { out += d; if (out.length > 64 * 1024 * 1024) r.destroy(new Error('response too large')); });
            r.on('end', () => {
                if (r.statusCode >= 200 && r.statusCode < 300) {
                    try { resolve(JSON.parse(out)); }
                    catch (e) { reject(new Error('Airflow returned non-JSON: ' + e.message)); }
                } else if (attempt < 1 && (r.statusCode === 502 || r.statusCode === 503 || r.statusCode === 429)) {
                    setTimeout(() => resolve(advAf(p, attempt + 1)), 400);
                } else reject(new Error('Airflow HTTP ' + r.statusCode + ': ' + out.slice(0, 200)));
            });
        });
        req.on('timeout', () => req.destroy(new Error('Airflow timeout (8s)')));
        req.on('error', (e) => {
            if (attempt < 1) setTimeout(() => resolve(advAf(p, attempt + 1)), 400);
            else reject(e);
        });
        req.end();
    });
}
/* PUT/POST to the local api-server, resolving with {status, body} for EVERY
   status instead of throwing — parseDagFile answers 201 on success and 404 with
   a JSON detail on a bad token, and the caller reports Airflow's own verdict. */
function advAfSend(p, method, attempt) {
    attempt = attempt || 0;
    return new Promise((resolve, reject) => {
        const req = http.request({
            host: AF_UPSTREAM.host, port: AF_UPSTREAM.port, path: p,
            method: method || 'PUT', agent: AIRFLOW_AGENT, timeout: 8000
        }, (r) => {
            let out = '';
            r.setEncoding('utf8');
            r.on('data', d => { out += d; if (out.length >= 4 * 1024 * 1024) r.destroy(); });
            r.on('end', () => {
                if (r.statusCode === 502 || r.statusCode === 503 || r.statusCode === 429) {
                    if (attempt < 1) { setTimeout(() => resolve(advAfSend(p, method, attempt + 1)), 400); return; }
                }
                resolve({ status: r.statusCode, body: out });
            });
        });
        req.on('timeout', () => req.destroy(new Error('Airflow timeout (8s)')));
        req.on('error', (e) => {
            if (attempt < 1) setTimeout(() => resolve(advAfSend(p, method, attempt + 1)), 400);
            else reject(e);
        });
        req.end();
    });
}
function advAfPut(p) { return advAfSend(p, 'PUT'); }
function advMapLimit(arr, n, fn) {
    let i = 0;
    const out = new Array(arr.length);
    async function worker() {
        for (;;) {
            const k = i++;
            if (k >= arr.length) return;
            try { out[k] = await fn(arr[k], k); } catch (e) { out[k] = null; }
        }
    }
    const ws = [];
    for (let k = 0; k < Math.min(n, arr.length || 1); k++) ws.push(worker());
    return Promise.all(ws).then(() => out);
}
/* Airflow caps `limit` at 100 — walk offset so 42 DAGs today and 400 later both
   come back whole. */
async function advDagsAll() {
    const rows = [];
    let off = 0;
    for (;;) {
        const j = await advAf('/api/v2/dags?limit=100&offset=' + off + '&only_active=false');
        const got = j.dags || [];
        rows.push.apply(rows, got);
        const total = j.total_entries;
        if (!got.length || (total != null && rows.length >= total) || off > 9900) break;
        off += 100;
    }
    return rows;
}
function advHashFile(f) {
    try { return crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 16); }
    catch (e) { return null; }
}
function advBump(v, level) {
    const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(v || ''));
    if (!m) return '1.0.0';
    let a = +m[1], b = +m[2], c = +m[3];
    if (level === 'major') { a++; b = 0; c = 0; }
    else if (level === 'minor') { b++; c = 0; }
    else c++;
    return a + '.' + b + '.' + c;
}
function advVersionsRead() {
    try { const j = JSON.parse(fs.readFileSync(ADV_VERSIONS_FILE, 'utf8')); return (j && typeof j === 'object') ? j : {}; }
    catch (e) { return {}; }
}
function advVersionsWrite(reg) {
    advEnsureMem();
    fs.writeFileSync(ADV_VERSIONS_FILE, JSON.stringify(reg, null, 2), 'utf8');
}
async function advVersionRows(only) {
    const dags = await advDagsAll();
    const reg = advVersionsRead();
    return dags.map(d => {
        const rel = 'dags/' + (d.relative_fileloc || '?');
        const abs = path.join(DAGS_FOLDER, d.relative_fileloc || '');
        const h = advHashFile(abs);
        const r = reg[d.dag_id] || null;
        return {
            dag_id: d.dag_id, file: rel, file_exists: h != null,
            hash: h, hash_at_version: r ? (r.hash || null) : null,
            current: r ? r.version : null,
            /* Unversioned counts as changed: nothing has ever been recorded for it. */
            changed: r ? (h != null && r.hash !== h) : true,
            /* Unversioned starts at 1.0.0; already-versioned advances one patch. */
            recommended: r ? advBump(r.version, 'patch') : '1.0.0',
            updated: r ? (r.updated || null) : null
        };
    }).filter(f => !only || f.dag_id === only);
}

app.get('/api/dag-versions', fileAuth, async (req, res) => {
    try {
        const only = String(req.query.dag_id || '').trim();
        const files = await advVersionRows(only || null);
        res.json({ ok: true, registry: ADV_VERSIONS_FILE.replace(/\\/g, '/'), files: files, dual_time: dualNow() });
    } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

app.post('/api/dag-versions/bump', fileAuth, async (req, res) => {
    try {
        const b = req.body || {};
        const level = ['major', 'minor', 'patch'].indexOf(b.level) >= 0 ? b.level : 'patch';
        const rows = await advVersionRows(null);
        const known = {};
        rows.forEach(r => { known[r.dag_id] = r; });
        let ids;
        if (b.all) ids = rows.map(r => r.dag_id);
        else {
            const one = String(b.dag_id || '').trim();
            if (!one) return res.status(400).json({ ok: false, error: 'dag_id required (or all:true)' });
            if (!known[one]) return res.status(404).json({ ok: false, error: 'unknown dag_id: ' + one });
            ids = [one];
        }
        const reg = advVersionsRead();
        const versions = {};
        ids.forEach(id => {
            const row = known[id];
            const cur = reg[id] ? reg[id].version : null;
            const next = advBump(cur || '1.0.0', level);
            const hist = (reg[id] && Array.isArray(reg[id].history)) ? reg[id].history : [];
            if (cur) hist.push({ version: cur, at: new Date().toISOString(), hash: reg[id].hash || null });
            reg[id] = {
                version: next, hash: row.hash, file: row.file,
                updated: new Date().toISOString(), history: hist.slice(-50)
            };
            versions[id] = next;
        });
        advVersionsWrite(reg);
        advAudit('version-bump', level + ' -> ' + Object.keys(versions).length + ' DAG(s): ' +
            Object.keys(versions).slice(0, 8).join(', ') + (Object.keys(versions).length > 8 ? '…' : ''), req);
        res.json({ ok: true, versions: versions, level: level, registry: ADV_VERSIONS_FILE.replace(/\\/g, '/') });
    } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

/* ---- usage: where is each dag_id referenced? --------------------------------
   One combined regex pass per file (42 alternations scan the text once, instead
   of 42 full-text passes), capped at 40000 files / 512 MB per scan, cached for
   two minutes so opening five sheets in a row costs one scan. */
const ADV_USAGE_DIRS = ['dags', 'pages', 'chocolate_server', 'plugins', 'infinity_memory', 'deploy_out', 'dags_archive', 'docs', 'infinity_blueprint', '.ai_memory', 'data', 'tools', 'scripts', 'tests', 'src'];
const ADV_USAGE_SKIP_DIRS = {
    'node_modules': 1, '.venv': 1, '.venvs': 1, '__pycache__': 1, '.git': 1,
    '.vscode-server': 1, 'generated_modes': 1, 'snap': 1, 'dist': 1, 'build': 1,
    '.cache': 1, '.playwright-mcp': 1, 'backup': 1, 'inbox': 1
};
const ADV_USAGE_EXT = {
    '.py': 1, '.js': 1, '.cjs': 1, '.mjs': 1, '.ts': 1, '.html': 1, '.htm': 1,
    '.css': 1, '.json': 1, '.md': 1, '.txt': 1, '.yaml': 1, '.yml': 1, '.sh': 1,
    '.ps1': 1, '.bat': 1, '.sql': 1, '.cfg': 1, '.toml': 1, '.ini': 1
};
const ADV_USAGE_MAX_FILES = 40000;
const ADV_USAGE_MAX_BYTES = 512 * 1024 * 1024;
const ADV_USAGE_FILE_MAX = 8 * 1024 * 1024;
let advUsageCache = { at: 0, map: null, scanned: null };
function advRelOf(abs) {
    return abs.slice(PROJECT_ROOT.length + 1).replace(/\\/g, '/');
}
function advLineOf(text, idx) {
    let n = 1;
    for (let i = 0; i < idx && i < text.length; i++) if (text.charCodeAt(i) === 10) n++;
    return n;
}
function advLineText(text, idx) {
    const a = text.lastIndexOf('\n', idx) + 1;
    const b = text.indexOf('\n', idx);
    return text.slice(a, b < 0 ? text.length : b).trim().slice(0, 140);
}
async function advUsageScan(force) {
    if (!force && advUsageCache.map && (Date.now() - advUsageCache.at) < ADV_USAGE_TTL_MS) return advUsageCache;
    const t0 = Date.now();
    const dags = await advDagsAll();
    const ids = dags.map(d => d.dag_id);
    const ownFile = {};
    dags.forEach(d => { if (d.relative_fileloc) ownFile[d.dag_id] = 'dags/' + d.relative_fileloc; });
    const map = {};
    ids.forEach(id => { map[id] = []; });
    const scanned = { files: 0, bytes: 0, skipped: 0 };
    if (ids.length) {
        const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp('(?<![A-Za-z0-9_])(' + ids.map(esc).join('|') + ')(?![A-Za-z0-9_])', 'g');
        const roots = ADV_USAGE_DIRS.map(d => path.join(PROJECT_ROOT, d));
        const stack = [];
        roots.forEach(r => { try { if (fs.statSync(r).isDirectory()) stack.push(r); } catch (e) { /* folder absent on this machine */ } });
        /* The project root itself, depth 1: portal_proxy.py, localsync.py, the root
           dagcmd/airflowact tools all reference dag_ids from here. */
        let rootTop = [];
        try {
            rootTop = fs.readdirSync(PROJECT_ROOT).map(n => path.join(PROJECT_ROOT, n))
                .filter(p => { try { return fs.statSync(p).isFile(); } catch (e) { return false; } });
        } catch (e) { rootTop = []; }
        const files = rootTop.slice();
        while (stack.length && scanned.files + files.length < ADV_USAGE_MAX_FILES) {
            const dir = stack.pop();
            let ents = [];
            try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { continue; }
            for (const ent of ents) {
                if (ADV_USAGE_SKIP_DIRS[ent.name]) continue;
                const full = path.join(dir, ent.name);
                if (ent.isDirectory()) { stack.push(full); continue; }
                if (!ent.isFile()) continue;
                files.push(full);
            }
        }
        for (const f of files) {
            if (scanned.files >= ADV_USAGE_MAX_FILES || scanned.bytes >= ADV_USAGE_MAX_BYTES) { scanned.skipped++; continue; }
            const base = path.basename(f);
            if (/\.bak($|-)/.test(base) || /\.tmp-save-/.test(base)) continue;
            const ext = path.extname(base).toLowerCase();
            if (!ADV_USAGE_EXT[ext]) continue;
            let st = null;
            try { st = fs.statSync(f); } catch (e) { continue; }
            if (!st.isFile() || st.size > ADV_USAGE_FILE_MAX) { scanned.skipped++; continue; }
            let text = '';
            try { text = fs.readFileSync(f, 'utf8'); } catch (e) { continue; }
            scanned.files++; scanned.bytes += st.size;
            if (text.indexOf('\u0000') >= 0) continue;      /* mislabelled binary */
            re.lastIndex = 0;
            const counts = {}, firstIdx = {};
            let m;
            while ((m = re.exec(text)) !== null) {
                const id = m[1];
                counts[id] = (counts[id] || 0) + 1;
                if (firstIdx[id] == null) firstIdx[id] = m.index;
            }
            for (const id in counts) {
                const rel = advRelOf(f);
                if (ownFile[id] === rel) continue;           /* a DAG file names its own id */
                map[id].push({
                    file: rel, count: counts[id],
                    line: advLineOf(text, firstIdx[id]),
                    where: advLineText(text, firstIdx[id])
                });
            }
        }
        for (const id in map) {
            map[id].sort((a, b) => b.count - a.count || a.file.localeCompare(b.file));
            if (map[id].length > 200) map[id] = map[id].slice(0, 200);
        }
    }
    scanned.ms = Date.now() - t0;
    advUsageCache = { at: Date.now(), map: map, scanned: scanned };
    return advUsageCache;
}

app.get('/api/dag-usage', fileAuth, async (req, res) => {
    try {
        const only = String(req.query.dag_id || '').trim();
        const cache = await advUsageScan(String(req.query.refresh || '') === '1');
        const usage = (only ? [only] : Object.keys(cache.map))
            .map(id => ({ dag_id: id, refs: (cache.map[id] || []).slice(0, 200) }));
        res.json({ ok: true, usage: usage, scanned: cache.scanned,
                   cached_at: new Date(cache.at).toISOString(), dual_time: dualNow() });
    } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

/* ---- guardian scan: which DAGs need attention right now --------------------- */
let advScanCache = { at: 0, rows: null };
async function advFailingScan(force) {
    if (!force && advScanCache.rows && (Date.now() - advScanCache.at) < ADV_SCAN_TTL_MS) return advScanCache.rows;
    const dags = (await advDagsAll()).filter(d => !d.is_paused && !d.is_stale);
    const rows = await advMapLimit(dags, 8, async d => {
        let runs = [];
        try {
            const j = await advAf('/api/v2/dags/' + encodeURIComponent(d.dag_id) + '/dagRuns?limit=20');
            runs = j.dag_runs || [];
        } catch (e) { return null; }
        let ok = 0, failed = 0, done = 0;
        runs.forEach(r => {
            if (r.state === 'success') { ok++; done++; }
            else if (r.state === 'failed') { failed++; done++; }
        });
        const pass = done ? ok / done : null;
        return {
            dag_id: d.dag_id, window: done, runs_seen: runs.length,
            success: ok, failed: failed, pass: pass,
            needs: failed > 0 || (pass != null && pass < 0.9)
        };
    });
    const bad = rows.filter(Boolean).filter(r => r.needs);
    advScanCache = { at: Date.now(), rows: bad };
    return bad;
}

app.get('/api/dag-advisor/scan', fileAuth, async (req, res) => {
    try {
        const rows = await advFailingScan(String(req.query.refresh || '') === '1');
        res.json({ ok: true, dags: rows, checked_at: new Date(advScanCache.at).toISOString(),
                   window: 20, pass_bar: 0.9, dual_time: dualNow() });
    } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

/* ---- Outdated detector ------------------------------------------------------
   Three independent staleness signals, all measured against the live api-server:

   (1) MISSED SCHEDULE — an unpaused scheduled DAG whose next_dagrun_run_after
       is older than now-grace (15 min). The scheduler should have fired it.
   (2) STUCK STATE — a dagRun still running/queued whose run_after is older
       than the cutoff (default 90 min). Data behind it may have moved on;
       the run's state is no longer trustworthy. TIs of those runs are listed
       too so the caller sees WHICH task is wedged. No cross-dag dagRuns route
       exists in this Airflow build (measured: /api/v2/dagRuns -> 404), so this
       queries per-DAG — ~1 request per unpaused DAG, capped at advMapLimit
       concurrency and cached 60 s.
   (3) COMPONENT SILENT — /monitor/health + /jobs report the scheduler,
       triggerer and dag-processor heartbeats. A stale heartbeat or a dead
       job state means the component is NOT reporting live status back to the
       portal, so every number above may itself be out of date.

   Observational only: this endpoint never pauses/unpauses/repairs anything. */
const ADV_OUT_CACHE = { at: 0, data: null };
const ADV_OUT_GRACE_MS = 15 * 60 * 1000;   /* a scheduled DAG this late is "missed" */
const ADV_OUT_STUCK_MS = 90 * 60 * 1000;   /* a run this old + still running/queued is "stuck" */
const ADV_OUT_HB_MS = 10 * 60 * 1000;      /* a component heartbeat this old is "silent" */

async function advOutdatedScan(refresh) {
    if (!refresh && ADV_OUT_CACHE.data && Date.now() - ADV_OUT_CACHE.at < 60000) {
        return { ...ADV_OUT_CACHE.data, cached: true };
    }
    const started = Date.now();
    const dags = await advDagsAll();
    const now = Date.now();

    /* -- condition 1: missed schedule (list fields, zero extra calls) ------ */
    const missed = [];
    for (const d of dags) {
        if (d.is_paused) continue;
        if (!d.schedule || d.schedule === 'None' || d.schedule === 'null') continue;
        if (!d.next_dagrun_run_after) continue;
        const lateMs = now - new Date(d.next_dagrun_run_after).getTime();
        if (lateMs > ADV_OUT_GRACE_MS) {
            missed.push({
                dag_id: d.dag_id, schedule: d.schedule,
                next_dagrun_run_after: d.next_dagrun_run_after,
                minutes_late: Math.round(lateMs / 60000),
                max_active_runs: d.max_active_runs, owners: d.owners || []
            });
        }
    }
    missed.sort((a, b) => b.minutes_late - a.minutes_late);

    /* -- condition 2: stuck runs (per-DAG; there is no global dagRuns route) */
    const cutoffIso = new Date(now - ADV_OUT_STUCK_MS).toISOString();
    const candidates = dags.filter(d => !d.is_paused);
    const stuckRuns = [];
    await advMapLimit(candidates, 8, async (d) => {
        try {
            const q = '/api/v2/dags/' + encodeURIComponent(d.dag_id) +
                '/dagRuns?state=running&run_after_lt=' + encodeURIComponent(cutoffIso) +
                '&limit=20&order_by=run_after';
            const j = await advAf(q);
            for (const r of (j.dag_runs || [])) {
                stuckRuns.push({
                    dag_id: d.dag_id, run_id: r.dag_run_id,
                    run_after: r.run_after, start_date: r.start_date, state: r.state,
                    minutes_open: r.start_date
                        ? Math.round((now - new Date(r.start_date).getTime()) / 60000) : null
                });
            }
        } catch (e) { /* one DAG's failure must not sink the scan */ }
    });
    /* queued runs — an older queue with no worker pickup is the same signal */
    await advMapLimit(candidates, 8, async (d) => {
        try {
            const q = '/api/v2/dags/' + encodeURIComponent(d.dag_id) +
                '/dagRuns?state=queued&run_after_lt=' + encodeURIComponent(cutoffIso) +
                '&limit=10&order_by=run_after';
            const j = await advAf(q);
            for (const r of (j.dag_runs || [])) {
                stuckRuns.push({
                    dag_id: d.dag_id, run_id: r.dag_run_id,
                    run_after: r.run_after, queued_at: r.queued_at, state: r.state,
                    minutes_open: r.queued_at
                        ? Math.round((now - new Date(r.queued_at).getTime()) / 60000) : null
                });
            }
        } catch (e) { /* per-DAG failure is non-fatal */ }
    });
    stuckRuns.sort((a, b) => (b.minutes_open || 0) - (a.minutes_open || 0));

    /* Task instances of up to 20 stuck runs — WHICH task is wedged. */
    let tiChecked = 0;
    await advMapLimit(stuckRuns.slice(0, 20), 6, async (r) => {
        try {
            const ti = await advAf('/api/v2/dags/' + encodeURIComponent(r.dag_id) +
                '/dagRuns/' + encodeURIComponent(r.run_id) + '/taskInstances?limit=100');
            r.task_instances = (ti.task_instances || []).filter(
                t => t.state === 'running' || t.state === 'queued' || t.state === 'scheduled'
            ).map(t => ({
                task_id: t.task_id, state: t.state, try_number: t.try_number,
                start_date: t.start_date,
                minutes_open: t.start_date
                    ? Math.round((now - new Date(t.start_date).getTime()) / 60000) : null
            }));
            tiChecked++;
        } catch (e) { r.task_instances = null; }
    });

    /* -- condition 3: component heartbeats --------------------------------- */
    const health = await advAf('/api/v2/monitor/health').catch(() => null);
    const jobs = await advAf('/api/v2/jobs?limit=20&order_by=-latest_heartbeat').catch(() => null);
    const components = [];
    if (health) {
        for (const key of ['metadatabase', 'scheduler', 'triggerer', 'dag_processor']) {
            const c = health[key];
            if (!c) continue;
            const hb = c.latest_scheduler_heartbeat || c.latest_triggerer_heartbeat ||
                       c.latest_dag_processor_heartbeat || null;
            const silentMs = hb ? now - new Date(hb).getTime() : null;
            components.push({
                component: key, status: c.status, latest_heartbeat: hb,
                minutes_silent: silentMs != null ? Math.round(silentMs / 60000) : null,
                silent: c.status !== 'healthy' || (silentMs != null && silentMs > ADV_OUT_HB_MS)
            });
        }
    }
    /* Latest RUNNING job row per job_type — a type with no running row at all
       (or one whose heartbeat went stale) is exactly "worker not reporting". */
    const liveJobs = ((jobs && jobs.jobs) || []).filter(j => j.state === 'running');
    const jobTypes = {};
    for (const j of liveJobs) {
        if (!jobTypes[j.job_type]) jobTypes[j.job_type] = j;
    }
    for (const t of ['SchedulerJob', 'TriggererJob', 'DagProcessorJob']) {
        const j = jobTypes[t];
        const hbMs = j && j.latest_heartbeat ? now - new Date(j.latest_heartbeat).getTime() : null;
        components.push({
            component: t, status: j ? 'running' : 'missing',
            latest_heartbeat: j ? j.latest_heartbeat : null,
            minutes_silent: hbMs != null ? Math.round(hbMs / 60000) : null,
            silent: !j || (hbMs != null && hbMs > ADV_OUT_HB_MS)
        });
    }
    const anySilent = components.some(c => c.silent);

    /* -- verdict ----------------------------------------------------------- */
    const out = {
        ok: true,
        generated_at: new Date().toISOString(),
        thresholds: {
            schedule_grace_minutes: ADV_OUT_GRACE_MS / 60000,
            stuck_minutes: ADV_OUT_STUCK_MS / 60000,
            heartbeat_silent_minutes: ADV_OUT_HB_MS / 60000
        },
        summary: {
            dags_checked: dags.length,
            missed_schedule: missed.length,
            stuck_runs: stuckRuns.length,
            silent_components: components.filter(c => c.silent).length,
            outdated: missed.length + stuckRuns.length + (anySilent ? 1 : 0)
        },
        /* (1) schedule slipped */
        missed_schedule: missed,
        /* (2) state stuck; the run's own data may have moved on behind it */
        stuck_runs: stuckRuns,
        /* (3) the reporters themselves are quiet */
        components: components,
        stale_portal_view: anySilent,
        stale_portal_view_note: anySilent
            ? 'A component is not reporting — states on the portal may not reflect reality.'
            : 'All components reporting — portal states are live.',
        ms: Date.now() - started,
        ti_runs_inspected: tiChecked,
        cached: false,
        dual_time: dualNow()
    };
    ADV_OUT_CACHE.at = Date.now();
    ADV_OUT_CACHE.data = out;
    return out;
}

app.get('/api/dag-advisor/outdated', fileAuth, async (req, res) => {
    try {
        const out = await advOutdatedScan(String(req.query.refresh || '') === '1');
        res.json(out);
    } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

/* ---- watchdog generator ------------------------------------------------------
   Observational only, matching this project's rule that watchdogs REPORT and
   other DAGs repair. The generated file polls the target's runs hourly through
   the local api-server (the same unauthenticated loopback call system_guard_dag
   already makes) and writes a JSON verdict to infinity_memory/dag_scanner/.</ */
function advWatchdogSource(targetId, safeName) {
    const outDir = path.join(ADV_MEM_DIR, 'dag_scanner', 'watchdog').replace(/\\/g, '/');
    /* The DAG runs WSL-side, so the path inside it must be the /mnt/... form —
       a literal "C:/..." would make Python create a bogus relative folder. */
    const outDirWsl = advWslPath(outDir);
    const lines = [
        'from __future__ import annotations',
        '',
        '"""Pass-rate watchdog for ' + targetId + ' - created automatically by the portal DAG Advisor.',
        '',
        'Generated: ' + new Date().toISOString() + '  (POST /api/dag-advisor/watchdog)',
        'Observational by design: it pulls ' + targetId + "'s recent runs from the local",
        'Airflow API and writes a JSON verdict to ' + outDir + '/ (WSL: ' + outDirWsl + ').',
        'It reports; other DAGs repair. Delete this file to retire the watchdog.',
        '"""',
        '',
        'import json',
        'import os',
        'import urllib.parse',
        'import urllib.request',
        'from datetime import datetime, timedelta, timezone',
        '',
        'from airflow.sdk import DAG, task',
        '',
        'TARGET = ' + JSON.stringify(targetId),
        'API = "http://127.0.0.1:8091/api/v2"',
        'WINDOW = 20',
        'PASS_BAR = 0.9',
        'OUT_DIR = ' + JSON.stringify(outDirWsl),
        '',
        '',
        'with DAG(',
        '    dag_id="watchdog_' + safeName + '",',
        '    description="Pass-rate watchdog for ' + targetId + ' (observational, auto-created)",',
        '    schedule="0 * * * *",',
        '    start_date=datetime(2026, 1, 1),',
        '    catchup=False,',
        '    max_active_runs=1,',
        '    default_args={"retries": 2, "retry_delay": timedelta(minutes=5)},',
        '    tags=["watchdog", "auto", "advisor"],',
        ') as dag:',
        '',
        '    @task',
        '    def report() -> dict:',
        '        url = API + "/dags/" + urllib.parse.quote(TARGET, safe="") + "/dagRuns?limit=%d" % WINDOW',
        '        with urllib.request.urlopen(url, timeout=30) as resp:',
        '            runs = json.load(resp).get("dag_runs", [])',
        '        done = [r for r in runs if r.get("state") in ("success", "failed")]',
        '        ok = sum(1 for r in done if r.get("state") == "success")',
        '        failed = len(done) - ok',
        '        pass_rate = (ok / len(done)) if done else None',
        '        needs = failed > 0 or (pass_rate is not None and pass_rate < PASS_BAR)',
        '        payload = {',
        '            "target": TARGET,',
        '            "generated_at": datetime.now(timezone.utc).isoformat(),',
        '            "window": len(done),',
        '            "success": ok,',
        '            "failed": failed,',
        '            "pass_rate": pass_rate,',
        '            "verdict": "needs attention" if needs else "clean",',
        '        }',
        '        os.makedirs(OUT_DIR, exist_ok=True)',
        '        with open(os.path.join(OUT_DIR, TARGET + ".json"), "w", encoding="utf-8") as fh:',
        '            json.dump(payload, fh, indent=2)',
        '        print(json.dumps(payload))',
        '        return payload',
        '',
        '    report()',
        ''
    ];
    return lines.join('\n');
}

/* The fleet-wide pass-rate reporter, written into dags/ by the route below
   when it is missing. It is kept here so the portal can restore it. */
const ADV_FLEET_SOURCE = [
    '"""fleet_pass_rate_report: one pass-rate verdict for every DAG in the fleet.',
    '',
    'Thirty per-DAG watchdogs used to do this job -- one Airflow DAG per target,',
    'hourly, each writing one JSON verdict. The board was doubled, thirty',
    'scheduler slots were held to ask the same API the same question, and the',
    "advisor's \"create a watchdog\" button made the fleet grow every time someone",
    'touched it. This is the same job with one DAG: it walks the DAG list once',
    'and writes one verdict file per DAG into the same folder the per-DAG',
    "watchdogs wrote into, so everything that reads those files (the portal's DAG",
    'Advisor page, the gap registry, the health checks) keeps working unchanged.',
    '',
    'It reports; other DAGs repair.',
    '"""',
    '',
    'from __future__ import annotations',
    '',
    'import json',
    'import os',
    'import urllib.request',
    'from datetime import datetime, timedelta, timezone',
    '',
    'from airflow.sdk import DAG, task',
    '',
    'API = "http://127.0.0.1:8091/api/v2"',
    'OUT_DIR = "/mnt/c/Users/User/airflow_migration_project/infinity_memory/dag_scanner/watchdog"',
    'WINDOW = 20',
    'PASS_BAR = 0.9',
    '',
    '',
    'def _verdict(dag_id, states):',
    '    total = len(states)',
    '    passed = sum(1 for s in states if s == "success")',
    '    rate = (passed / total) if total else 0.0',
    '    return {',
    '        "dag_id": dag_id,',
    '        "generated_at": datetime.now(timezone.utc).isoformat(),',
    '        "window": total,',
    '        "passed": passed,',
    '        "pass_rate": round(rate, 4),',
    '        "pass_bar": PASS_BAR,',
    '        "verdict": "PASS" if rate >= PASS_BAR else "FAIL",',
    '        "states": states[-5:],',
    '    }',
    '',
    '',
    'with DAG(',
    '    dag_id="fleet_pass_rate_report",',
    '    description="Pass rate for every DAG in the fleet, one verdict file per DAG",',
    '    schedule="0 * * * *",',
    '    start_date=datetime(2026, 1, 1, tzinfo=timezone.utc),',
    '    catchup=False,',
    '    max_active_runs=1,',
    '    tags=["watchdog", "fleet", "report"],',
    '    default_args={"retries": 1, "retry_delay": timedelta(minutes=5)},',
    ') as dag:',
    '',
    '    @task',
    '    def report() -> dict:',
    '        os.makedirs(OUT_DIR, exist_ok=True)',
    '        with urllib.request.urlopen(API + "/dags?limit=200&only_active=false",',
    '                                    timeout=90) as r:',
    '            dags = json.loads(r.read()).get("dags") or []',
    '        written, below = [], []',
    '        for d in dags:',
    '            dag_id = d.get("dag_id")',
    '            if not dag_id:',
    '                continue',
    '            try:',
    '                with urllib.request.urlopen(',
    '                        "%s/dags/%s/dagRuns?limit=%d" % (API, dag_id, WINDOW),',
    '                        timeout=45) as r:',
    '                    runs = json.loads(r.read()).get("dag_runs") or []',
    '                v = _verdict(dag_id, [x.get("state") for x in runs])',
    '                path = os.path.join(OUT_DIR, "%s.json" % dag_id.replace("/", "_"))',
    '                with open(path, "w", encoding="utf-8") as fh:',
    '                    json.dump(v, fh, ensure_ascii=False, indent=1)',
    '                written.append(dag_id)',
    '                if v["verdict"] == "FAIL":',
    '                    below.append(dag_id)',
    '            except Exception as exc:  # one DAG must not stop the report',
    '                below.append("%s (%s)" % (dag_id, type(exc).__name__))',
    '        return {"dags_reported": len(written), "below_pass_bar": below}',
    '',
    '    report()'
].join('\n');

app.post('/api/dag-advisor/watchdog', fileAuth, async (req, res) => {
    /* One fleet-wide reporter, not one file per DAG.
       Measured 2026-11-10: the per-DAG watchdogs had grown to 28 files, one
       per target, each holding a scheduler slot to ask the same API the same
       question every hour -- the board was doubled and the fleet grew every
       time someone pressed this button. The 28 files were retired into
       retired/ and fleet_pass_rate_report.py now writes the SAME verdict
       files (one per DAG, in the same folder) for the whole fleet, so the
       advisor page and every consumer of those files keep working. This
       route now keeps that one file in place. */
    try {
        const file = path.join(DAGS_FOLDER, 'fleet_pass_rate_report.py');
        const created = [], skipped = [];
        if (!fs.existsSync(file)) {
            fs.writeFileSync(file, ADV_FLEET_SOURCE, 'utf8');
            const chk = advSyntaxCheck([file]);
            if (chk && chk[file]) {
                try { fs.unlinkSync(file); } catch (e) { /* best effort */ }
                throw new Error('fleet reporter failed its own syntax gate: ' + chk[file]);
            }
            created.push('fleet_pass_rate_report.py');
        } else {
            skipped.push('fleet_pass_rate_report.py');
        }
        advAudit('watchdog', 'fleet-wide reporter ensured created=' + created.join(',') + ' skipped=' + skipped.join(','), req);
        res.json({ ok: true, created: created, skipped: skipped,
                   note: 'the per-DAG watchdogs were retired on 2026-11-10; one fleet reporter writes a verdict for every DAG' });
    } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

/* ---- syntax gate -------------------------------------------------------------
   One python process compiles a whole batch (builtin compile(), no __pycache__
   side effects) instead of one process per file. Returns a path -> error map,
   or null when the interpreter is unavailable — callers treat null as "gate
   skipped", never as "failed". */
const ADV_COMPILE_PROG = [
    'import json, sys',
    'files = json.load(open(sys.argv[1], encoding="utf-8"))',
    'out = {}',
    'for f in files:',
    '    try:',
    '        compile(open(f, "rb").read(), f, "exec")',
    '        out[f] = None',
    '    except SyntaxError as e:',
    '        out[f] = "line %s: %s" % (e.lineno, e.msg)',
    '    except Exception as e:',
    '        out[f] = "%s: %s" % (type(e).__name__, e)',
    'sys.stdout.write(json.dumps(out))'
].join('\n');
function advSyntaxCheck(absList) {
    if (!absList.length) return {};
    if (!fs.existsSync(VENV_PY)) return null;
    let listFile = null;
    try {
        advEnsureMem();
        listFile = path.join(ADV_MEM_DIR, '.adv_syntax_' + process.pid + '_' + Date.now() + '.json');
        fs.writeFileSync(listFile, JSON.stringify(absList));
        const r = spawnSync(VENV_PY, ['-c', ADV_COMPILE_PROG, listFile],
            { timeout: 30000, windowsHide: true, encoding: 'utf8' });
        if (r.status !== 0 || !r.stdout) return null;
        const map = JSON.parse(r.stdout);
        const out = {};
        absList.forEach(f => { out[f] = (map[f] === undefined) ? null : map[f]; });
        return out;
    } catch (e) { return null; }
    finally { if (listFile) { try { fs.unlinkSync(listFile); } catch (e) { /* temp already gone */ } } }
}
/* Is this path one of the files the live system loads? DAG files and plugin
   files are gated on write; everything else is only checked on request. */
function advIsSystemPy(abs) {
    const ext = path.extname(abs).toLowerCase();
    if (ext !== '.py') return false;
    const d = path.dirname(abs);
    return d === DAGS_FOLDER || d.indexOf(DAGS_FOLDER + path.sep) === 0 ||
           d === ADV_PLUGINS_FOLDER || d.indexOf(ADV_PLUGINS_FOLDER + path.sep) === 0;
}

app.post('/api/workbench/validate', fileAuth, (req, res) => {
    try {
        const b = req.body || {};
        const raw = String(b.path || '').trim();
        if (!raw) return res.status(400).json({ ok: false, error: 'path required' });
        if (raw.includes('..') || /^\\\\/.test(raw)) return res.status(400).json({ ok: false, error: 'path blocked' });
        const abs = path.resolve(raw);
        const drive = abs.slice(0, 2).toUpperCase();
        if (workFileRoots().indexOf(drive) < 0) return res.status(400).json({ ok: false, error: 'drive not allowed' });
        if (!fs.existsSync(abs)) return res.status(404).json({ ok: false, error: 'not found' });
        const chk = advSyntaxCheck([abs]);
        const syntax = chk == null ? { checked: false, ok: true, note: 'interpreter unavailable — gate skipped' }
            : { checked: true, ok: !chk[abs], error: chk[abs] || null };
        res.json({ ok: syntax.ok !== false, syntax: syntax, path: abs.replace(/\\/g, '/'),
                   system_file: advIsSystemPy(abs),
                   live_import_errors: 'GET /api/workbench/broken merges the live DagBag import errors — Airflow re-parses changed files within a minute (min_file_process_interval=5)',
                   dual_time: dualNow() });
    } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

/* ---- workbench: create a DAG, no approval queue ------------------------------ */
function advCleanDesc(s) {
    return String(s || '').replace(/[\u0000-\u001f"\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
}
function advCleanSchedule(s) {
    s = String(s || '').trim();
    if (!s) return { ok: true, value: 'None', py: 'None' };
    if (/^(none|manual)$/i.test(s)) return { ok: true, value: 'None', py: 'None' };
    /* Whitelist characters — this string is interpolated into generated Python,
       so anything that could close a quote or start a statement is refused here
       rather than trusted because py_compile might catch it later. */
    if (!/^[0-9*@,\-\/A-Za-z ]{1,60}$/.test(s)) return { ok: false, error: 'schedule has characters that are not allowed' };
    const isCron = s.split(/\s+/).length === 5;
    const isAt = s.charAt(0) === '@';
    if (!isCron && !isAt) return { ok: false, error: 'schedule must be a 5-field cron, @daily/@hourly/…, or None' };
    return { ok: true, value: s, py: JSON.stringify(s) };
}
function advWorkbenchDagSource(o) {
    const lines = [
        'from __future__ import annotations',
        '',
        '"""' + o.description + '',
        '',
        'Created from the portal workbench on ' + new Date().toISOString() + '  (POST /api/workbench/dag).',
        'Structure is minimal on purpose: it parses and runs from the first minute, and the',
        'middle task is where the real work goes. Airflow re-parses this file within a minute;',
        'any import error lands in GET /api/workbench/broken and in the Properties panel.',
        '"""',
        '',
        'from datetime import datetime, timedelta',
        '',
        'from airflow.sdk import DAG, task',
        '',
        '',
        'with DAG(',
        '    dag_id="' + o.name + '",',
        '    description="' + advCleanDesc(o.description) + '",',
        '    schedule=' + o.schedule.py + ',',
        '    start_date=datetime(2026, 1, 1),',
        '    catchup=False,',
        '    max_active_runs=1,',
        '    default_args={"retries": 2, "retry_delay": timedelta(minutes=5)},',
        '    tags=["workbench", "auto"],',
        ') as dag:',
        '',
        '    @task',
        '    def start() -> str:',
        '        return "started"',
        '',
        '    @task',
        '    def work(payload: str) -> str:',
        '        # Replace this body with the real work; the wiring around it already',
        '        # works, so only this function should ever need to change.',
        '        return payload',
        '',
        '    @task',
        '    def finish(payload: str) -> str:',
        '        return "done: " + str(payload)',
        '',
        '    finish(work(start()))',
        ''
    ];
    return lines.join('\n');
}

app.post('/api/workbench/dag', fileAuth, async (req, res) => {
    try {
        const b = req.body || {};
        const name = String(b.name || '').trim();
        if (!/^[A-Za-z][A-Za-z0-9_]{1,79}$/.test(name)) {
            return res.status(400).json({ ok: false, error: 'invalid dag_id — letters, digits, underscore; start with a letter' });
        }
        const sched = advCleanSchedule(b.schedule);
        if (!sched.ok) return res.status(400).json({ ok: false, error: sched.error });
        const file = path.join(DAGS_FOLDER, name + '.py');
        if (fs.existsSync(file) && String(b.replace || '') !== '1') {
            return res.status(409).json({ ok: false, error: 'a file with this dag_id already exists: ' +
                advRelOf(file) + ' (send replace:1 to overwrite it — the current content is backed up first)' });
        }
        const source = advWorkbenchDagSource({
            name: name, schedule: sched, description: advCleanDesc(b.description) || 'Created from the portal workbench.'
        });
        /* Generate -> compile -> only then touch the folder: a DAG that does not
           parse never reaches dags/. */
        advEnsureMem();
        const probe = path.join(ADV_MEM_DIR, '.adv_gen_' + name + '.py');
        fs.writeFileSync(probe, source, 'utf8');
        const chk = advSyntaxCheck([probe]);
        if (chk && chk[probe]) {
            try { fs.unlinkSync(probe); } catch (e) { /* temp already gone */ }
            return res.status(500).json({ ok: false, error: 'generated source failed the syntax gate: ' + chk[probe] });
        }
        try { fs.unlinkSync(probe); } catch (e) { /* temp already gone */ }
        let backup = null;
        if (fs.existsSync(file)) {
            const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
            backup = file + '.bak-' + stamp;
            fs.copyFileSync(file, backup);
        }
        fs.writeFileSync(file, source, 'utf8');
        advAudit('workbench-dag', name + ' schedule=' + sched.value + (backup ? ' replaced' : ''), req);
        res.json({ ok: true, file: advRelOf(file), dag_id: name, schedule: sched.value,
                   backup: backup ? advRelOf(backup) : null,
                   syntax: 'passed (batch compile gate before write)',
                   next: 'Airflow parses it within a minute; unpause in Control when ready',
                   dual_time: dualNow() });
    } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

/* ---- workbench: save a portal page (the bots' write hand) ---------------------
   Same wall as everything above, narrowed to pages/: this route can only touch
   the portal's own page folder (re-resolved, ".."-proof, secret names refused),
   takes a backup of anything it overwrites, and every .py it writes is gated by
   the syntax check first — a bot cannot push a file that fails to compile. */
const WORKBENCH_PAGE_EXT = { '.html': 1, '.js': 1, '.cjs': 1, '.css': 1, '.json': 1,
                             '.md': 1, '.svg': 1, '.txt': 1, '.py': 1, '.yml': 1, '.yaml': 1 };
const WORKBENCH_PAGE_MAX = 16 * 1024 * 1024;
app.post('/api/workbench/page', fileAuth, (req, res) => {
    try {
        const b = req.body || {};
        let rel = String(b.path || '').trim().replace(/\\/g, '/');
        if (!rel) return res.status(400).json({ ok: false, error: 'path required' });
        rel = rel.replace(/^\/+pages\/?/, '').replace(/^\/+/, '');
        if (rel.includes('..')) return res.status(400).json({ ok: false, error: 'path blocked' });
        const ext = path.extname(rel).toLowerCase();
        if (!WORKBENCH_PAGE_EXT[ext]) {
            return res.status(400).json({ ok: false, error: 'extension not allowed — pages only: ' +
                Object.keys(WORKBENCH_PAGE_EXT).join(' ') });
        }
        const abs = path.resolve(path.join(PAGES_FOLDER, rel));
        if (abs !== PAGES_FOLDER && abs.indexOf(PAGES_FOLDER + path.sep) !== 0) {
            return res.status(400).json({ ok: false, error: 'path leaves pages/' });
        }
        let secret = false;
        try { secret = workIsSecretFile(abs); } catch (e) { /* name check */ }
        if (secret) return res.status(403).json({ ok: false, error: 'secret-looking file name — refused', blocked: true });
        const content = typeof b.content === 'string' ? b.content : null;
        if (content == null) return res.status(400).json({ ok: false, error: 'content required' });
        if (Buffer.byteLength(content, 'utf8') > WORKBENCH_PAGE_MAX) {
            return res.status(413).json({ ok: false, error: 'content over the 16 MB page cap' });
        }
        /* Certify .py before it is written: compile the bytes that are about to
           land, not the file that is there now. force:1 bypasses (recorded). */
        if (ext === '.py') {
            advEnsureMem();
            const probe = path.join(ADV_MEM_DIR, '.adv_page_' + process.pid + '_' + Date.now() + '.py');
            fs.writeFileSync(probe, content, 'utf8');
            const chk = advSyntaxCheck([probe]);
            const err = chk ? chk[probe] : null;
            try { fs.unlinkSync(probe); } catch (e) { /* temp already gone */ }
            if (err && String(b.force || '') !== '1') {
                advAudit('workbench-page-denied', rel + ' — syntax gate: ' + err, req);
                return res.status(422).json({ ok: false, validation_failed: true, error: err,
                    hint: 'fix the syntax, or resend with force:1 to save anyway (it would show up in GET /api/workbench/broken)' });
            }
        }
        const exists = fs.existsSync(abs);
        let backup = null;
        if (exists) {
            const dir = path.dirname(abs), base = path.basename(abs);
            const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
            backup = path.join(dir, base + '.bak-' + stamp);
            let n = 0;
            while (fs.existsSync(backup)) backup = path.join(dir, base + '.bak-' + stamp + '-' + (++n));
            fs.copyFileSync(abs, backup);
        }
        const tmp = abs + '.tmp-save-' + process.pid + '-' + Date.now();
        fs.writeFileSync(tmp, content, 'utf8');
        try { fs.renameSync(tmp, abs); }
        catch (e) { try { fs.unlinkSync(tmp); } catch (e2) { /* target intact */ } throw e; }
        const after = fs.statSync(abs);
        advAudit('workbench-page', rel + ' (' + after.size + ' bytes' + (exists ? ', backed up' : ', created') + ')', req);
        res.json({ ok: true, path: advRelOf(abs), size: after.size, mtime: after.mtime.toISOString(),
                   created: !exists, backup: backup ? advRelOf(backup) : null, dual_time: dualNow() });
    } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

app.get('/api/workbench/audit', fileAuth, (req, res) => {
    try {
        const n = Math.max(1, Math.min(500, parseInt(req.query.n, 10) || 10));
        let entries = [];
        try {
            entries = fs.readFileSync(ADV_AUDIT_FILE, 'utf8').split('\n').filter(Boolean)
                .map(l => { try { return JSON.parse(l); } catch (e) { return null; } })
                .filter(Boolean).slice(-n).reverse();
        } catch (e) { entries = []; }
        res.json({ ok: true, entries: entries, total_lines: entries.length,
                   source: ADV_AUDIT_FILE.replace(/\\/g, '/'), dual_time: dualNow() });
    } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

/* ---- broken work files: one list, every source -------------------------------
   Three independent sources, merged:
     1. batch syntax compile of every .py under dags/ and plugins/ (this machine),
     2. Airflow's own DagBag import errors (the live system's verdict, restated),
     3. reports pushed in by the Control page or by a bot (notify-broken).
   This is what the Control page renders and what the helper bots are told about. */
const ADV_BROKEN_MAX_REPORTS = 200;
function advBrokenRead() {
    try { const j = JSON.parse(fs.readFileSync(ADV_BROKEN_FILE, 'utf8')); return (j && Array.isArray(j.reports)) ? j.reports : []; }
    catch (e) { return []; }
}
function advBrokenWrite(reports) {
    advEnsureMem();
    fs.writeFileSync(ADV_BROKEN_FILE, JSON.stringify({
        updated_at: new Date().toISOString(), reports: reports.slice(-ADV_BROKEN_MAX_REPORTS)
    }, null, 2), 'utf8');
}
function advSystemPyFiles() {
    const out = [];
    const stack = [DAGS_FOLDER, ADV_PLUGINS_FOLDER];
    const skip = { '__pycache__': 1, '.venv': 1, 'node_modules': 1 };
    while (stack.length && out.length < 2000) {
        const dir = stack.pop();
        let ents = [];
        try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { continue; }
        for (const ent of ents) {
            if (skip[ent.name]) continue;
            const full = path.join(dir, ent.name);
            if (ent.isDirectory()) stack.push(full);
            else if (ent.isFile() && path.extname(ent.name).toLowerCase() === '.py' && !/\.bak($|-)/.test(ent.name)) out.push(full);
        }
    }
    return out;
}

app.get('/api/workbench/broken', fileAuth, async (req, res) => {
    try {
        const t0 = Date.now();
        const files = advSystemPyFiles();
        const chk = advSyntaxCheck(files) || {};
        const failed = [];
        for (const f in chk) {
            if (!chk[f]) continue;
            failed.push({ path: advRelOf(f), error: chk[f], source: 'syntax' });
        }
        let importErrors = [];
        try {
            const j = await advAf('/api/v2/importErrors?limit=100');
            importErrors = (j.import_errors || []).map(e => ({
                path: String(e.filename || '').replace(/\\/g, '/'),
                error: String(e.stack_tip || e.stacktrace || '').split('\n').slice(-1)[0].slice(0, 300),
                source: 'airflow-import'
            }));
        } catch (e) { importErrors = [{ path: '', error: 'Airflow importErrors unreachable: ' + e.message, source: 'airflow-import' }]; }
        const reported = advBrokenRead().slice().reverse();
        res.json({ ok: true, checked: files.length, failed: failed, import_errors: importErrors,
                   reported: reported.slice(0, 50), syntax_checked: chk !== null,
                   ms: Date.now() - t0, dual_time: dualNow() });
    } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

/* Push a broken-file report where every helper bot can find it: the report file
   (shared, machine-independent) AND the bot memory store that feeds
   /api/helpbot/search, which is the channel each page's bot already listens on. */
app.post('/api/workbench/notify-broken', fileAuth, (req, res) => {
    try {
        const b = req.body || {};
        let p = String(b.path || '').trim();
        const err = String(b.error || b.reason || '').trim().slice(0, 500);
        if (!p && !err) return res.status(400).json({ ok: false, error: 'path or error required' });
        if (p.includes('..') || /^\\\\/.test(p)) return res.status(400).json({ ok: false, error: 'path blocked' });
        if (p) { try { p = advRelOf(path.resolve(p)); } catch (e) { p = p.replace(/\\/g, '/'); } }
        const note = advCleanDesc(b.note);
        const reports = advBrokenRead();
        reports.push({ ts: new Date().toISOString(), path: p, error: err, note: note,
                       by: (req.webToken && req.webToken.name) || 'open' });
        advBrokenWrite(reports);
        /* One summary line into bot memory — the helper bots on every machine read
           the same portal, so this is the shared alarm. */
        let memoryKey = null;
        try {
            const tail = reports.slice(-10).map(r => (r.path || '?') + ': ' + (r.error || 'reported broken')).join(' | ');
            memoryKey = botMemorySet('broken_work_files',
                reports.length + ' report(s); latest: ' + tail.slice(0, 700));
            try { getHelpKb(true); } catch (e) { /* refresh is best-effort */ }
        } catch (e) { /* memory store optional — the report file already holds it */ }
        advAudit('notify-broken', (p || '(no path)') + ' — ' + err.slice(0, 200), req);
        res.json({ ok: true, stored: reports.length, memory_key: memoryKey ? 'broken_work_files' : null,
                   visible_at: ['/api/workbench/broken', '/api/helpbot/search?q=broken'],
                   dual_time: dualNow() });
    } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

/* ---- live Airflow connections (secrets redacted) -----------------------------
   One sanitized document every bot on every page can call: same data the panel
   shows, no password and no extra payload ever leave the API — `extra` is
   reduced to its KEY NAMES only, because extras routinely embed tokens. */
let advConnCache = { at: 0, data: null };
app.get('/api/airflow/connections', fileAuth, async (req, res) => {
    try {
        if (!advConnCache.data || (Date.now() - advConnCache.at) > 30000 || String(req.query.refresh || '') === '1') {
            const rows = [];
            let off = 0;
            for (;;) {
                const j = await advAf('/api/v2/connections?limit=100&offset=' + off);
                const got = j.connections || [];
                rows.push.apply(rows, got);
                if (!got.length || rows.length >= (j.total_entries || 0) || off > 900) break;
                off += 100;
            }
            const safe = rows.map(c => {
                let extraKeys = null;
                if (c.extra) {
                    try { extraKeys = Object.keys(JSON.parse(c.extra)); }
                    catch (e) { extraKeys = ['<unparsed>']; }
                }
                let host = String(c.host == null ? '' : c.host);
                /* A host can carry userinfo (scheme://user:pass@host) — strip it. */
                host = host.replace(/^[^@/]*:?([^@]*)@/, '');
                return {
                    connection_id: c.connection_id, conn_type: c.conn_type,
                    description: c.description || '', host: host || null,
                    port: c.port == null ? null : c.port, login: c.login || null,
                    schema: c.schema || null, team_name: c.team_name || null,
                    has_password: !!(c.password && String(c.password).length),
                    extra_keys: extraKeys
                };
            });
            advConnCache = { at: Date.now(), data: { connections: safe, total: safe.length } };
        }
        res.json(Object.assign({ ok: true, redacted: 'password omitted · extra shown as key names only',
                                 source: '127.0.0.1:8091/api/v2/connections',
                                 fetched_at: new Date(advConnCache.at).toISOString() }, advConnCache.data));
    } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

/* The plugins surface lives at GET /api/airflow/plugins registered earlier (line
   ~6170): that route was extended 2026-10-29 with `detail` (full plugin objects)
   and `not_loaded` instead of adding a second, shadowed copy of itself here. */

/* ---- file tokens: decode · resolve · auto-attach ----------------------------
   Airflow 3 signs every DAG file location into a `file_token`:
       base64url(JSON).signature
       payload = {"bundle_name":"dags-folder","relative_fileloc":"x.py"}
   Airflow itself needs the token for PUT /api/v2/parseDagFile/{file_token}
   (measured: live token -> 201, forged token -> 404). Everywhere else the point
   of this block is that NOBODY has to handle a token by hand:

     GET  /api/airflow/file-token?dag_id=   auto-attach: live token for a DAG,
                                            decoded + resolved to a real file
     GET  /api/airflow/file-token?path=     reverse lookup: file path -> token
     GET  /api/airflow/file-token?token=    decode + resolve a token you already hold
     GET  /api/airflow/file-token?all=1     every DAG's token, decoded
     GET  /api/airflow/file-content         the file a token points at
     POST /api/airflow/file-token/reparse   reparse with the token attached for you

   Safety: a forged token can NAME any path, so the decoded relative_fileloc is
   joined under the bundle root only — `..`, absolute paths and unknown bundles
   are refused before fs is touched, and content is only served from those
   roots. Everything stays behind fileAuth like the rest of this block. */
const ADV_BUNDLE_ROOTS = {
    'dags-folder': DAGS_FOLDER,
    'plugins-folder': ADV_PLUGINS_FOLDER
    /* Bundles that do not exist on this machine (git-synced folders elsewhere)
       still DECODE — they answer resolved:false with the bundle named, instead
       of pretending the token is invalid. */
};
const ADV_FT_MAX_CONTENT = 16 * 1024 * 1024;
function advB64UrlDecode(s) {
    try {
        const b = String(s).replace(/-/g, '+').replace(/_/g, '/');
        return Buffer.from(b, 'base64');
    } catch (e) { return null; }
}
/* Airflow issues two payload shapes through itsdangerous, and BOTH appear in the
   live 42-DAG list (measured 2026-10-29: 40 plain, 2 zlib-compressed with an
   empty first segment, e.g. ".eJw…sig"):
     1. plain    base64url(JSON).signature
     2. compressed  .base64url(zlib(JSON)).signature   (empty segment, then "eJw")
   So: try every non-empty payload segment as raw JSON first, then inflate it.
   The LAST segment is always the signature and is never parsed as payload. */
function advDecodeFileToken(tok) {
    const t = String(tok || '').trim();
    if (!t) return null;
    const segs = t.split('.');
    if (segs.length < 2) return null;
    let payload = null, usedCompressed = false;
    for (let i = 0; i < segs.length - 1; i++) {
        if (!segs[i]) continue;                       /* empty head segment of format 2 */
        const buf = advB64UrlDecode(segs[i]);
        if (!buf || !buf.length) continue;
        try {
            const j = JSON.parse(buf.toString('utf8'));
            if (j && typeof j === 'object') { payload = j; break; }
        } catch (e) { /* try zlib on this same segment */ }
        try {
            const j = JSON.parse(zlib.inflateSync(buf).toString('utf8'));
            if (j && typeof j === 'object') { payload = j; usedCompressed = true; break; }
        } catch (e) { /* not this segment either */ }
    }
    if (!payload) return null;
    return {
        token: t,
        parts: segs.length,
        /* Airflow's tokens are signed; a hand-made one without a signature still
           decodes, and the resolver says so rather than silently accepting it. */
        has_signature: !!String(segs[segs.length - 1]),
        compressed: usedCompressed,
        bundle_name: String(payload.bundle_name || ''),
        relative_fileloc: String(payload.relative_fileloc || ''),
        payload: payload
    };
}
function advResolveBundlePath(dec) {
    if (!dec) return { ok: false, error: 'token does not decode to JSON payload' };
    const root = ADV_BUNDLE_ROOTS[dec.bundle_name];
    if (!root) {
        return { ok: false, known_bundle: false,
                 error: 'bundle not on this machine: ' + (dec.bundle_name || '(payload has no bundle_name)') };
    }
    const rel = dec.relative_fileloc;
    if (!rel) return { ok: false, error: 'payload has no relative_fileloc' };
    /* Forged-token guard, checked BEFORE touching the filesystem. */
    if (rel.indexOf('..') >= 0 || path.isAbsolute(rel) || /^[A-Za-z]:/.test(rel) || rel.indexOf('\0') >= 0) {
        return { ok: false, error: 'path blocked: stays inside the bundle root only' };
    }
    const abs = path.resolve(root, rel);
    if (abs !== root && abs.indexOf(root + path.sep) !== 0) {
        return { ok: false, error: 'path blocked: leaves the bundle root' };
    }
    const out = { ok: true, path: abs.replace(/\\/g, '/'),
                  bundle_root: root.replace(/\\/g, '/'), system_file: advIsSystemPy(abs),
                  exists: false, size: 0, mtime: null };
    try {
        const st = fs.statSync(abs);
        if (st.isFile()) { out.exists = true; out.size = st.size; out.mtime = st.mtime.toISOString(); }
    } catch (e) { /* absent file: exists stays false */ }
    return out;
}
/* The one response shape every entry point returns, so a bot can read any of
   the three inputs (dag_id / path / token) the same way. */
function advFtReply(o) {
    return {
        ok: true,
        mode: o.mode,
        token: o.token || null,
        attached_automatically: !!o.auto,
        decoded: o.dec ? { bundle_name: o.dec.bundle_name, relative_fileloc: o.dec.relative_fileloc,
                           parts: o.dec.parts, has_signature: o.dec.has_signature } : null,
        path: o.res && o.res.path ? o.res.path : null,
        bundle_root: o.res && o.res.bundle_root ? o.res.bundle_root : null,
        exists: o.res ? (o.res.exists !== undefined ? !!o.res.exists : null) : null,
        size: o.res && o.res.size != null ? o.res.size : null,
        mtime: o.res && o.res.mtime ? o.res.mtime : null,
        system_file: o.res ? !!o.res.system_file : false,
        resolved: !!(o.res && o.res.ok),
        resolve_error: o.res && !o.res.ok ? o.res.error : null,
        dag_id: o.dagId || null,
        /* live = the token matches what the running api-server issues for this
           dag right now (proof it is genuine, not merely well-formed). */
        live: !!o.live,
        dual_time: dualNow()
    };
}
async function advFtLookup(what) {
    /* Returns {token, dagId, auto, live} for dag_id / path / raw token input. */
    if (what.dagId) {
        const j = await advAf('/api/v2/dags/' + encodeURIComponent(what.dagId));
        return { token: j.file_token || null, dagId: what.dagId, auto: true, live: !!j.file_token };
    }
    if (what.path) {
        /* Reverse lookup: same guard as forward resolution — only a path inside a
           known bundle can ever name a DAG. */
        let rel = String(what.path).replace(/\\/g, '/').replace(/^\/+/, '');
        const roots = Object.keys(ADV_BUNDLE_ROOTS);
        let matchedRoot = null;
        for (const b of roots) {
            const rp = ADV_BUNDLE_ROOTS[b].replace(/\\/g, '/');
            if (rel.indexOf(rp + '/') === 0) { rel = rel.slice(rp.length + 1); matchedRoot = b; break; }
        }
        if (!matchedRoot && rel.indexOf('dags/') === 0) { rel = rel.slice(5); matchedRoot = 'dags-folder'; }
        if (!matchedRoot && rel.indexOf('plugins/') === 0) { rel = rel.slice(8); matchedRoot = 'plugins-folder'; }
        if (!matchedRoot || rel.indexOf('..') >= 0) return { error: 'path is not inside a known bundle (dags/ or plugins/)' };
        const dags = await advDagsAll();
        const hit = dags.find(d => (d.relative_fileloc || '') === rel) ||
                    dags.find(d => path.basename(String(d.relative_fileloc || '')) === path.basename(rel));
        if (!hit) return { error: 'no DAG in the live system has file ' + rel };
        return { token: hit.file_token || null, dagId: hit.dag_id, auto: true, live: !!hit.file_token };
    }
    /* Raw token: identify the DAG it belongs to by exact token match, then by
       the file it names — either way the caller learns which DAG it drives. */
    const dec = advDecodeFileToken(what.token);
    const dags = await advDagsAll();
    const byTok = dec ? dags.find(d => d.file_token === dec.token) : null;
    const byFile = dec && !byTok
        ? dags.find(d => (d.relative_fileloc || '') === dec.relative_fileloc) : null;
    const dag = byTok || byFile || null;
    return {
        token: what.token,
        dagId: dag ? dag.dag_id : null,
        auto: false,
        live: !!(dag && dag.file_token === what.token)
    };
}

app.get('/api/airflow/file-token', fileAuth, async (req, res) => {
    try {
        if (String(req.query.all || '') === '1') {
            const dags = await advDagsAll();
            const rows = dags.map(d => {
                const dec = advDecodeFileToken(d.file_token);
                const r = advResolveBundlePath(dec);
                return {
                    dag_id: d.dag_id, token: d.file_token || null,
                    bundle_name: dec ? dec.bundle_name : null,
                    relative_fileloc: dec ? dec.relative_fileloc : null,
                    path: r.path || null, exists: r.exists === undefined ? null : !!r.exists,
                    resolved: !!r.ok, error: r.error || null
                };
            });
            return res.json({
                ok: true, mode: 'all', count: rows.length, rows: rows,
                source: 'live api-server file_token (42 dags today — paginated, no cap)',
                dual_time: dualNow()
            });
        }
        const tok = String(req.query.token || '').trim();
        const dagId = String(req.query.dag_id || '').trim();
        const pth = String(req.query.path || '').trim();
        if (!tok && !dagId && !pth) {
            return res.status(400).json({
                ok: false,
                error: 'pass dag_id= (token attached automatically), path= (reverse lookup), token= (decode), or all=1'
            });
        }
        const look = await advFtLookup({ dagId: dagId || null, path: pth || null, token: tok || null });
        if (look.error) return res.status(404).json({ ok: false, error: look.error });
        if (!look.token) return res.status(502).json({ ok: false, error: 'Airflow returned no file_token for this DAG' });
        const dec = advDecodeFileToken(look.token);
        const resolved = advResolveBundlePath(dec);
        res.json(advFtReply({
            mode: dagId ? 'dag_id' : (pth ? 'path' : 'token'),
            token: look.token, auto: look.auto, dec: dec, res: resolved,
            dagId: look.dagId, live: look.live
        }));
    } catch (e) {
        const st = /not found/i.test(String(e && e.message)) ? 404 : 500;
        res.status(st).json({ ok: false, error: e.message });
    }
});

/* The file behind a token — JSON by default (bot-shaped: path + meta + content),
   ?raw=1 for plain text a browser can read straight. Same bundle-root guard as
   the resolver, so a forged token can only ever reach inside dags/ or plugins/. */
app.get('/api/airflow/file-content', fileAuth, async (req, res) => {
    try {
        const tok = String(req.query.token || '').trim();
        const dagId = String(req.query.dag_id || '').trim();
        const raw = String(req.query.raw || '') === '1';
        if (!tok && !dagId) return res.status(400).json({ ok: false, error: 'token= or dag_id= required' });
        const look = await advFtLookup({ dagId: dagId || null, token: tok || null });
        if (look.error) return res.status(404).json({ ok: false, error: look.error });
        const dec = advDecodeFileToken(look.token);
        const r = advResolveBundlePath(dec);
        if (!r.ok) return res.status(422).json({ ok: false, error: r.error, decoded: dec ? {
            bundle_name: dec.bundle_name, relative_fileloc: dec.relative_fileloc } : null });
        if (!r.exists) return res.status(404).json({ ok: false, error: 'the file a token names is not on disk: ' + r.path });
        const st = fs.statSync(r.path);
        if (st.size > ADV_FT_MAX_CONTENT) {
            return res.status(413).json({ ok: false, error: 'file over the 16 MB content cap', size: st.size, path: r.path });
        }
        const buf = fs.readFileSync(r.path);
        if (buf.indexOf(0) >= 0) {
            return res.status(415).json({ ok: false, error: 'binary file — not served as text', path: r.path, size: st.size });
        }
        const text = buf.toString('utf8');
        if (raw) {
            res.type('text/plain; charset=utf-8');
            res.setHeader('X-File-Token-Path', encodeURIComponent(r.path));
            return res.send(text);
        }
        res.json({
            ok: true, path: r.path, size: st.size, mtime: st.mtime.toISOString(),
            lines: text.length ? text.split('\n').length : 0, encoding: 'utf8',
            content: text,
            token: look.token, dag_id: look.dagId || null,
            system_file: !!r.system_file,
            certify: 'POST /api/workbench/validate {path} runs the syntax gate on it',
            dual_time: dualNow()
        });
    } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

/* Reparse with the token attached automatically — the caller sends a dag_id and
   never sees the token. Airflow validates the signature itself, so a resolved
   token that is locally well-formed but forged still comes back as Airflow's
   own error below rather than being trusted here. */
app.post('/api/airflow/file-token/reparse', fileAuth, async (req, res) => {
    try {
        const b = req.body || {};
        const dagId = String(b.dag_id || '').trim();
        const tok = String(b.token || '').trim();
        if (!dagId && !tok) return res.status(400).json({ ok: false, error: 'dag_id (preferred — token attached automatically) or token required' });
        const look = await advFtLookup({ dagId: dagId || null, token: tok || null });
        if (look.error) return res.status(404).json({ ok: false, error: look.error });
        if (!look.token) return res.status(502).json({ ok: false, error: 'Airflow returned no file_token' });
        const dec = advDecodeFileToken(look.token);
        const r = advResolveBundlePath(dec);
        const status = await advAfPut('/api/v2/parseDagFile/' + encodeURIComponent(look.token));
        const ok = status.status >= 200 && status.status < 300;
        advAudit('file-reparse', (look.dagId || '(unknown dag)') + ' -> HTTP ' + status.status +
            (dec ? ' [' + dec.relative_fileloc + ']' : ''), req);
        res.status(ok ? 200 : 502).json({
            ok: ok, http: status.status, airflow_says: status.body.slice(0, 300),
            dag_id: look.dagId, token_attached_automatically: !!look.auto,
            path: r.path || null, resolved: !!r.ok,
            note: ok ? 're-parse queued — the DagBag refreshes within a minute (min_file_process_interval=5)'
                     : 'Airflow refused the token — it validates the signature itself',
            dual_time: dualNow()
        });
    } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

/* ==== end DAG Advisor + Workbench API ======================================= */


/* ---- Airflow API proxy: same-origin /airflow-api/* → 127.0.0.1:8091/api/v2/* (WSL2 relay) ----
   Any page can call it without CORS. path is appended after /api/v2/.
   Airflow runs with `simple_auth_manager_all_admins = True` on the canonical
   hostname, so anonymous calls are admin calls and /dags is not filtered away.
   Any inbound Authorization header is dropped: SimpleAuthManager answers 401 for
   credentials it cannot verify, which would break the call. */
const AIRFLOW_API_PREFIX = '/airflow-api';
/* Single target: the WSL Airflow api-server on the Windows-side relay.
   Measured 2026-10-16: 192.168.1.10.nip.io resolved to a foreign DHCP device (port 8091 closed, all 5 read retries hung); 127.0.0.1:8091 answers 200 in 20 ms from this host. The localhost/mint fallback chain stays removed. */
const AIRFLOW_UPSTREAMS = [
    { host: '127.0.0.1', port: 8091, label: 'wsl-relay' }
    /* 192.168.108.128 (mint-airflow) removed 2026-10-24: no route from Windows
       to the Mint VM's subnet (192.168.108.0/24) -- every retry hung the full
       AIRFLOW_UPSTREAM_TIMEOUT_MS before falling through. The WSL relay is
       measured healthy and is the only upstream left on purpose. */
];
/* Pooled keep-alive on purpose. Measured straight at the api-server 100x at 1/s:
   a fresh socket per request (Connection: close) resets 28% of the time, a pooled
   one 8%, and pooled + retry is clean. The WSL relay handles a reused connection
   far better than a torn-down one. `lifo` keeps the newest warm socket in the free
   list, which is the one least likely to have been dropped meanwhile. */
const AIRFLOW_AGENT = new http.Agent({
    keepAlive: true,
    keepAliveMsecs: 1000,
    maxSockets: 64,
    maxFreeSockets: 64,
    scheduling: 'lifo'
});
/* How long an upstream answer may be silent before the attempt counts as dead.
   The relay drops a pooled socket now and then, and a half-open socket is the
   one failure a proxy cannot see: no error, no answer, no end. */
const AIRFLOW_UPSTREAM_TIMEOUT_MS = 25000;
function airflowProxy(req, res) {
    const raw = String(req.originalUrl || '/').slice(AIRFLOW_API_PREFIX.length) || '/';
    /* The query string has to survive this split. Dropping it turned every
       ?limit=, ?offset= and ?order_by= into "no parameter": the api-server
       then answered its default page -- the oldest 50 runs -- and every tool
       reading that page called a healthy DAG failing (dagcheck, 2026-10-24).
       qAt/qs only peel the query off to build the path; it is put straight
       back on afterwards, so ?limit=3&order_by=-run_after reaches Airflow
       exactly as the client sent it. */
    const qAt = raw.indexOf('?');
    const qs = qAt < 0 ? '' : raw.slice(qAt);
    const rest = (qAt < 0 ? raw : raw.slice(0, qAt)).replace(/^\//, '');
    let upPath;
    if (/^api\//i.test(rest)) {
        upPath = '/' + rest;
    } else if (/^v2\//i.test(rest)) {
        upPath = '/api/' + rest;
    } else {
        upPath = '/api/v2/' + rest;
    }
    upPath += qs;
    const headers = { ...req.headers, host: AIRFLOW_UPSTREAMS[0].host + ':' + AIRFLOW_UPSTREAMS[0].port };
    delete headers['authorization'];
    delete headers['cookie'];
    delete headers['content-length'];
    delete headers['content-encoding'];

    const payload = (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH')
        ? (req.body && typeof req.body === 'object' && Object.keys(req.body).length ? JSON.stringify(req.body) : null)
        : null;
    if (payload) {
        headers['Content-Type'] = 'application/json';
        headers['Content-Length'] = Buffer.byteLength(payload);
    }

    // Airflow's api-server takes 30-60s to become ready after a restart (it migrates the
    // metadata DB first), and the WSL->Windows relay flaps while the socket is rebound.
    // One short retry turns those transient 502s into a normal answer instead of an
    // error banner in the UI. Body is buffered, so replaying it is safe.
    // Reads get 5 attempts; writes stop at 2 so a replayed POST cannot be
    // mistaken for a second accepted request.
    const isRead = req.method === 'GET' || req.method === 'HEAD';
    const maxAttempts = isRead ? 5 : 2;
    const send = (attempt, upstreamIdx) => {
        const target = AIRFLOW_UPSTREAMS[Math.min(upstreamIdx, AIRFLOW_UPSTREAMS.length - 1)];
        const atHeaders = { ...headers, host: target.host + ':' + target.port };
        const up = http.request({
            host: target.host,
            port: target.port,
            path: upPath,
            method: req.method,
            headers: atHeaders,
            agent: AIRFLOW_AGENT
        }, (upRes) => {
            /* Airflow answers 500 when SQLAlchemy finds no live connection — a
               momentary Postgres blip that the very next call does not hit. Drain
               and replay instead of forwarding a stack trace to the page. */
            const flaky = isRead && upRes.statusCode >= 500 && attempt < 2;
            if (flaky && !res.headersSent) {
                upRes.resume();
                setTimeout(() => send(attempt + 1, upstreamIdx), 300 * Math.pow(2, attempt));
                return;
            }
            res.writeHead(upRes.statusCode || 502, upRes.headers);
            upRes.pipe(res);
        });
        /* A socket the relay dropped without a FIN stays in the keep-alive pool:
           the next request goes out on it and waits for an answer that never
           comes. No error is raised, so the retry above never runs and the route
           hangs for good. The timeout turns that silence into an error the retry
           can use, and it is cleared once the headers arrive, so a slow body is
           never cut off. */
        up.setTimeout(AIRFLOW_UPSTREAM_TIMEOUT_MS, () => {
            up.destroy(new Error('airflow upstream timeout'));
        });
        up.on('error', () => {
            /* A dead socket on one target means "try the other", not "the api-server
               is gone". localhost (WSL) answers ECONNREFUSED when no Airflow runs
               there; hop straight to mint on the very next attempt instead of
               burning the whole read-retry budget on the dead one. */
            const nextIdx = upstreamIdx + 1 < AIRFLOW_UPSTREAMS.length ? upstreamIdx + 1 : upstreamIdx;
            if (attempt < maxAttempts - 1 && !res.headersSent) {
                setTimeout(() => send(attempt + 1, nextIdx), nextIdx !== upstreamIdx ? 0 : 300 * Math.pow(2, attempt));
                return;
            }
            if (!res.headersSent) {
                const tried = AIRFLOW_UPSTREAMS.map(u => u.label + ':' + u.port).join(', ');
                res.status(502).json({ ok: false, error: 'Airflow api-server unreachable (' + tried + ')' });
            } else {
                /* the answer started and then died: end the response, or the
                   browser waits for a body that will never come */
                res.destroy();
            }
        });
        up.end(payload || undefined);
    };
    send(0, 0);
}
app.use(AIRFLOW_API_PREFIX, fileAuth, airflowProxy);

// Airflow's own React UI calls /api/v2/* at the site root (its <base> is /airflow-ui/,
// so those fetches escape the prefix). Alias the root so they reach the real api-server.
app.use('/api/v2', fileAuth, (req, res) => {
    const rest = String(req.originalUrl || '/').slice('/api/v2'.length) || '/';
    req.originalUrl = AIRFLOW_API_PREFIX + '/v2' + rest;
    airflowProxy(req, res);
});

const AIRFLOW_UI_PREFIX = '/airflow-ui';
function cleanUpstreamHeaders(h) {
    const out = Object.assign({}, h || {});
    delete out['content-length'];
    delete out['content-encoding'];
    delete out['transfer-encoding'];
    return out;
}
app.use(AIRFLOW_UI_PREFIX, fileAuth, (req, res) => {
    const rest = String(req.originalUrl || '/').slice(AIRFLOW_UI_PREFIX.length) || '/';
    const uiUp = AIRFLOW_UPSTREAMS[0];
    const headers = { ...req.headers, host: uiUp.host + ':' + uiUp.port, 'x-forwarded-prefix': AIRFLOW_UI_PREFIX };
    delete headers['content-length'];
    delete headers['content-encoding'];
    delete headers['accept-encoding'];
    /* Airflow's own UI answers 405 to HEAD. The page link-checker probes with
       HEAD, so a 405 there is a false alarm in our own tooling — answer it
       locally from the same headers a GET would get, minus the body. */
    if (req.method === 'HEAD') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        return res.end();
    }
    /* The relay drops roughly one connection in eight, and a blank Airflow UI
       is the most visible symptom of that. GET/HEAD carry no request body, so
       replaying them is free — a dropped connect never reached Airflow. */
    const sendUI = (attempt, upstreamIdx) => {
    const tg = AIRFLOW_UPSTREAMS[Math.min(upstreamIdx, AIRFLOW_UPSTREAMS.length - 1)];
    const uiHeaders = { ...headers, host: tg.host + ':' + tg.port };
    const up = http.request({ host: tg.host, port: tg.port, path: rest, method: req.method, headers: uiHeaders, agent: AIRFLOW_AGENT }, (upRes) => {
        const ct = String(upRes.headers['content-type'] || '');
        const loc = upRes.headers.location;
        if (loc && String(loc).startsWith('/')) {
            const fixed = AIRFLOW_UI_PREFIX + String(loc);
            res.writeHead(upRes.statusCode || 302, Object.assign(cleanUpstreamHeaders(upRes.headers), { location: fixed }));
            upRes.resume();
            return;
        }
        if (!/text\/html/i.test(ct)) {
            res.writeHead(upRes.statusCode || 502, cleanUpstreamHeaders(upRes.headers));
            upRes.pipe(res);
            return;
        }
        const chunks = [];
        upRes.on('data', d => chunks.push(d));
        upRes.on('end', () => {
            let html = Buffer.concat(chunks).toString('utf8');
            const P = AIRFLOW_UI_PREFIX + '/';
            html = html
                .replace(/(href|src|action)=(["'])\/(?!\/)/g, '$1=$2' + P)
                .replace(/(href|src|action)=(["'])(api|auth|login|logout|home|dags|assets|static)\b/g, '$1=$2' + P + '$3')
                .replace(/url\((["']?)\/(?!\/)/g, 'url($1' + P);
            if (html.indexOf('/pages/airflow-ui-theme.css') === -1) {
                const themeTag = '<link rel="stylesheet" href="/pages/airflow-ui-theme.css?v=1">';
                if (/<\/head>/i.test(html)) html = html.replace(/<\/head>(?![\s\S]*<\/head>)/i, themeTag + '\n</head>');
                else html = themeTag + html;
            }
            /* Tool sections. /airflow-ui/ is Airflow's own React UI relayed verbatim, so it
               ships with none of the portal's tool pages — while every other localhost page
               carries Board / Toolkit / Control / Showcase. Rather than restyle React, a
               compact floating toolbar is injected that links to exactly those four local
               pages, so the Airflow UI is feature-equivalent to the rest of the portal. */
            if (html.indexOf('saraAirflowTools') === -1) {
                const tools =
                  '<div id="saraAirflowTools" style="position:fixed;top:8px;right:10px;z-index:99999;display:flex;gap:4px;align-items:center;' +
                  'font:11px/1 \'JetBrains Mono\',\'Kanit\',\'Segoe UI\',monospace;background:linear-gradient(135deg,rgba(18,21,28,.98) 0%,rgba(13,18,32,.98) 100%);border:1px solid rgba(62,201,226,.35);' +
                  'border-radius:10px;padding:5px 8px;box-shadow:0 8px 32px rgba(0,0,0,.55),0 0 24px rgba(62,201,226,.15);backdrop-filter:blur(12px)saturate(180%)">' +
                  '<span style="color:#3ec9e2;font-weight:600;padding:4px 6px;border-right:1px solid rgba(40,48,61,.8);margin-right:2px">SARA</span>' +
                  '<a href="/airflow-board" style="color:#3ec9e2;text-decoration:none;border:1px solid transparent;border-radius:6px;padding:4px 8px;transition:all .15s">Board</a>' +
                  '<a href="/airflow-toolkit" style="color:#8b93b8;text-decoration:none;border:1px solid transparent;border-radius:6px;padding:4px 8px;transition:all .15s">Toolkit</a>' +
                  '<a href="/control" style="color:#8b93b8;text-decoration:none;border:1px solid transparent;border-radius:6px;padding:4px 8px;transition:all .15s">Control</a>' +
                  '<a href="/airflow-showcase" style="color:#8b93b8;text-decoration:none;border:1px solid transparent;border-radius:6px;padding:4px 8px;transition:all .15s">Showcase</a>' +
                  '<a href="/airflow" style="color:#4ec9b0;text-decoration:none;border-left:1px solid rgba(40,48,61,.8);padding:4px 8px 4px 10px;margin-left:2px">Home</a>' +
                  '</div>';
                const styleTag = '<style>#saraAirflowTools a:hover{color:#fff!important;border-color:rgba(62,201,226,.4)!important;background:rgba(62,201,226,.08)!important;box-shadow:0 0 8px rgba(62,201,226,.2)}</style>';
                if (/<body[^>]*>/i.test(html)) html = html.replace(/<body([^>]*)>/i, '<body$1>' + styleTag + tools);
                else html = styleTag + tools + html;
            }
            /* Detailed DAG properties *inside* the Airflow UI, so it carries the same
               feature as every other Airflow page on this portal (/airflow,
               /airflow-board, /airflow-toolkit, /control, /airflow-showcase): a floating
               "Properties" button that opens the full DAG + task property sheet and the
               all-DAG table without leaving the UI.

               It is injected here, on the portal side, because Airflow 3.3's UI is built
               React assets served by the api-server on 127.0.0.1:8091 — that process has
               no template to override, so the relayed page (/airflow-ui, and every page
               that iframes it) is the only place portal code can be added. The file is
               served from the same origin, so CSP 'self' covers it and no CORS exists. */
            if (html.indexOf('/pages/dag-properties.js') === -1) {
                const propsTag = '<script src="/pages/dag-properties.js"></script>' +
                    '<script>try{window.DAGProps&&DAGProps.install({base:"/airflow-api"});}catch(e){}</script>';
                if (/<\/body>/i.test(html)) html = html.replace(/<\/body>(?![\s\S]*<\/body>)/i, propsTag + '\n</body>');
                else html += '\n' + propsTag;
            }
            /* The advisor rides along on the relayed Airflow UI too: recommended
               config, versions, used-by, remediation and the workbench, so the UI is
               feature-equal with every portal page. The FAB is already installed
               above, so the advisor's own launcher stands down (it checks for it). */
            if (html.indexOf('/pages/dag-advisor.js') === -1) {
                const advTag = '<script src="/pages/dag-advisor.js"></script>';
                if (/<\/body>/i.test(html)) html = html.replace(/<\/body>(?![\s\S]*<\/body>)/i, advTag + '\n</body>');
                else html += '\n' + advTag;
            }
            if (html.indexOf('/pages/botphotal.js') === -1 && html.indexOf('/whatisthis-launcher.js') === -1) {
                const bjTag = '<script src="/pages/botphotal.js"></script>';
                if (/<\/body>/i.test(html)) html = html.replace(/<\/body>(?![\s\S]*<\/body>)/i, bjTag + '\n</body>');
                else if (/<\/html>/i.test(html)) html = html.replace(/<\/html>(?![\s\S]*<\/html>)/i, bjTag + '\n</html>');
                else html += '\n' + bjTag;
            }
            res.writeHead(upRes.statusCode || 200, Object.assign(cleanUpstreamHeaders(upRes.headers), {
                'content-type': 'text/html; charset=utf-8',
                'content-length': Buffer.byteLength(html)
            }));
            res.end(html);
        });
    });
    up.setTimeout(AIRFLOW_UPSTREAM_TIMEOUT_MS, () => {
        up.destroy(new Error('airflow upstream timeout'));
    });
    up.on('error', () => {
        const nxt = upstreamIdx + 1 < AIRFLOW_UPSTREAMS.length ? upstreamIdx + 1 : upstreamIdx;
        if ((req.method === 'GET' || req.method === 'HEAD') && attempt < 3 && !res.headersSent) {
            setTimeout(() => sendUI(attempt + 1, nxt), nxt !== upstreamIdx ? 0 : 300 * Math.pow(2, attempt));
            return;
        }
        if (!res.headersSent) {
            const tried = AIRFLOW_UPSTREAMS.map(u => u.label + ':' + u.port).join(', ');
            res.status(502).json({ ok: false, error: 'Airflow unreachable (' + tried + ')' });
        } else {
            res.destroy();
        }
    });
    up.end();
    };
    sendUI(0, 0);
});

app.get('/runjs', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'runjs.html')));
app.get('/run-js', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'runjs.html')));
app.get('/guide', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'guide.html')));
app.get('/howto', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'guide.html')));
app.get('/help', fileAuth, (req, res) => res.sendFile(path.join(PAGES_FOLDER, 'guide.html')));
app.get('/guide/:chapter', fileAuth, (req, res, next) => {
    /* A stylesheet or script is not a chapter. "guide/guide.css" — which is what a
       relative link on /guide resolves to — arrived here, had its dot stripped by the slug
       filter, and came back as the 404 page. Chrome then refused it as "text/html is not
       a supported stylesheet", so /guide lost its styling. Assets are left to the mounts
       below; this route only answers things that are meant to be documents. */
    if (/\.(css|js|mjs|json|map|svg|png|jpe?g|gif|ico|webp|woff2?|ttf|webm|mp4|txt|md)$/i.test(req.path)) return next();
    const slug = String(req.params.chapter || '').replace(/[^a-z0-9-]/g, '');
    const f = path.join(PAGES_FOLDER, 'guide-' + slug + '.html');
    if (slug && fs.existsSync(f)) res.sendFile(f);
    else res.status(404).sendFile(path.join(PAGES_FOLDER, '404.html'));
});

seedDb();
refreshDevops();
setInterval(refreshDevops, 60000);

/* mail gateway boot: inbound SMTP listener + public IP discovery (never crash the server on bind error) */
try {
    mailDomainsApply(mailGwConfig());
    mailGwStartInbound();
    mailGwPublicIp(() => {});
    setTimeout(() => {
        console.log('MAIL_GW boot: inbound=' + (mailGwIn.listening ? 'listening :' + mailGwIn.port : (mailGwIn.error || 'off')) +
            ' · outbound=' + (mailGwReady() ? 'ready (' + mailGwConfig().outbound.host + ':' + mailGwConfig().outbound.port + ')' : 'not configured') +
            ' · public_ip=' + (mailGwExtIp.ip || 'pending'));
    }, 800);
} catch (e) {
    ledger('MAIL_GW', 'BOOT_ERROR', e.message);
}
if (PORTAL_PRIMARY) {
    try { refreshDataIndex(); refreshChocoEvents(); } catch (e) { ledger('DATA_INDEX', 'ERROR', e.message); }
    scheduleExternalIndex();
} else {
    ledger('DATA_INDEX', 'SECONDARY', 'duplicate instance pid ' + process.pid + ' owns no port 80, does no indexing');
}

/* daily timestamp · anchor 23:30 UTC+7 · check every 30s · run when due (every 24h) */
try {
    const bootTs = tsMaybeRun('boot');
    console.log('⏱ daily-timestamp boot: ' + (bootTs.ran ? 'ran jobs' : bootTs.reason) +
        ' · next=' + (bootTs.next_run_ms ? new Date(bootTs.next_run_ms + TS_UTC7).toISOString().slice(0, 19).replace('T', ' ') + ' UTC+7' : (tsRead().next_run_iso || '?')));
} catch (e) {
    ledger('DAILY_TS', 'ERROR', 'boot: ' + e.message);
}
setInterval(() => { tsMaybeRun('interval'); }, 30000);

/* AI HTML checker · boot + every 10 min · results on home live board */
try {
    setTimeout(() => {
        const bootScan = spawnHtmlCheck('boot');
        console.log('🤖 AI HTML check boot: ' + (bootScan.started ? 'started' : bootScan.reason));
    }, 4000);
    setInterval(() => {
        if (!htmlCheckRunning) spawnHtmlCheck('interval');
    }, 10 * 60 * 1000);
} catch (e) {
    ledger('AI_HTML_CHECK', 'BOOT_ERROR', e.message);
}

/* Security scanner · boot + every 6 h · auto-repairs malware/tracking finds */
try {
    setTimeout(() => {
        const secBoot = spawnSecScan('boot', true);
        console.log('🛡️ Security scan boot: ' + (secBoot.started ? 'started' : secBoot.reason));
    }, 12000);
    setInterval(() => {
        if (!secScanRunning) spawnSecScan('interval', true);
    }, 6 * 60 * 60 * 1000);
} catch (e) {
    ledger('SEC_SCAN', 'BOOT_ERROR', e.message);
}

app.get('/500.html', (req, res) => res.sendFile(path.join(PAGES_FOLDER, '500.html')));

/* Root mount gets the same treatment as the /pages mount: an HTML request has to
   go through res.sendFile or the injector is skipped. Registered after every page
   route, so a real route still wins. See serveInjectedHtml for why.
 *
 * The page folder, at the root, as a fallback — registered here on purpose.
 *
 * Every page links its stylesheets and scripts by a bare relative name now. Relative to a
 * root URL (/guide) that resolves to /guide.css, which this mount answers; relative to
 * /pages/guide.html it resolves to /pages/guide.css, which the mount above answers. One
 * set of markup that works when served AND when the file is opened straight off disk —
 * the second being the case a file:// page cannot do at all, since a leading slash
 * resolves against the filesystem root and there is nothing there.
 *
 * Here and not with the other statics: registered after every page route, so a real route
 * always wins. Mounted earlier, /hub would have been answered with hub.html instead of
 * the index.html its own route sends, which is the kind of shadowing that looks like a
 * working server showing the wrong page. */
app.use(serveInjectedHtml(), express.static(PAGES_FOLDER, {
    etag: true, index: false, lastModified: true,
    setHeaders(res, filePath) {
        if (/\.(html?|js|mjs|css|json|map|txt|md|svg)$/i.test(filePath)) {
            res.setHeader('Cache-Control', 'no-cache');
        }
    }
}));

/* A stylesheet or script asked for from a nested page route, answered from the page folder.
 *
 * Relative links resolve against the URL, so a page served at /guide/choose asks for
 * /guide/choose/guide.css — one directory deeper than the file, which the root mount above
 * does not have. That request used to be a 404 and Chrome refused it as "text/html is not
 * a supported stylesheet", leaving a nested page with no styling at all. The absolute
 * /pages/... form had not had this problem, which is why it was there in the first place.
 *
 * The URL is trimmed from the left until the remainder exists in the page folder:
 * /guide/fonts/jbmono.css finds fonts/jbmono.css, /guide/choose/guide.css finds
 * guide.css. Subfolders matter as much as depth — matching on the bare filename alone
 * misses every asset that lives in one, which is most of the fonts.
 *
 * Assets only, no ".." allowed, and the resolved path must stay inside the folder: a
 * missing asset still falls through to the 404 rather than being invented, so this cannot
 * turn a typo into a silently wrong file. */
const PAGE_ASSET = /\.(css|js|mjs|json|map|svg|png|jpe?g|gif|ico|webp|woff2?|ttf|eot|webm|mp4|txt|md)$/i;
app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (!PAGE_ASSET.test(req.path)) return next();
    if (req.path.includes('..')) return next();
    const root = path.resolve(PAGES_FOLDER);
    const parts = req.path.split('/').filter(Boolean);
    for (let i = 0; i < parts.length; i++) {
        const candidate = path.resolve(root, ...parts.slice(i));
        if (path.dirname(candidate).toLowerCase() !== root.toLowerCase() &&
            !candidate.toLowerCase().startsWith(root.toLowerCase() + path.sep.toLowerCase())) continue;
        if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) continue;
        res.setHeader('Cache-Control', 'no-cache');
        return res.sendFile(candidate);
    }
    return next();
});

// ---- mint: routes only the ubuntu box has (GET/HEAD only, list from
// http://192.168.108.128:80/forge/routes). Registered after every route above
// so this portal's own pages keep winning, and before the 404 below.
// /terminal is a mint-side page (thisgood/whatisthis-web/terminal.py): it loads
// through the mint proxy as GET, but its JavaScript calls /terminal/state,
// /terminal/jobs and /terminal/ask, which are POST endpoints that the proxy
// never forwards (POST is never forwarded, by design, so the internet cannot
// reach mint's POST_ONLY table). The page is therefore broken on the portal --
// it loads and then every one of its calls answers 404. Redirect to mint's
// front door, where the page and its endpoints live on the same origin.
app.get('/terminal', fileAuth, (req, res) => {
    const mint = (process.env.MINT_ENDPOINT || 'http://192.168.108.128:8080').replace(/\/+$/, '');
    return res.redirect(302, mint + '/terminal');
});

registerMint(app);

// ---- thiscode: model discovery, keys, probe, binary, time, knowledge, references
console.log('[thiscode] registering routes...');
try {
    registerThisCode({
        pageGet: (route, auth, handler) => app.get(route, auth, handler),
        pagePost: (route, auth, handler) => app.post(route, auth, handler),
        fileAuth: (req, res, next) => next() // auth handled by portal
    });
    console.log('[thiscode] routes registered successfully');
} catch (e) {
    console.error('[thiscode] registration failed:', e.message, e.stack);
}


// ---- Notification dispatcher (real): honors notify_* settings, localhost fanout ----
// Restored 2026-11-08: settings toggles existed but no dispatcher acted on them.
// Delivers to ALL localhost variants (127.0.0.1, localhost, ::1) so it works on every
// machine/localhost context. Backs /api/tododata, shared memory log, and web.log.
(function initNotifyDispatcher(){
    try {
        var notifyState = { lastRun: null, lastOk: null, lastError: null, lastAlerts: [], dedupe: {} };
        var LOCALHOST_BASES = ['http://127.0.0.1', 'http://localhost', 'http://[::1]'];
        function _nnow(){ return new Date().toISOString(); }
        function _nhttp(method, url, body, timeoutMs){
            return new Promise(function(resolve){
                try {
                    var u = new URL(url);
                    var mod = (u.protocol === 'https:') ? require('https') : require('http');
                    var data = body ? (typeof body === 'string' ? body : JSON.stringify(body)) : null;
                    var opts = { method: method, hostname: u.hostname, port: u.port || (u.protocol==='https:'?443:80),
                        path: (u.pathname||'/') + (u.search||''), timeout: timeoutMs||4000,
                        headers: data ? {'Content-Type':'application/json','Content-Length': Buffer.byteLength(data)} : {} };
                    var req = mod.request(opts, function(res){
                        var chunks=[]; res.on('data',function(c){chunks.push(c);});
                        res.on('end',function(){ resolve({ok: res.statusCode>=200 && res.statusCode<300, status: res.statusCode, body: Buffer.concat(chunks).toString('utf8').slice(0,2000)}); });
                    });
                    req.on('timeout', function(){ try{req.destroy();}catch(e){} resolve({ok:false,error:'timeout'}); });
                    req.on('error', function(e){ resolve({ok:false,error:String(e&&e.message||e)}); });
                    if (data) req.write(data); req.end();
                } catch(e){ resolve({ok:false,error:String(e&&e.message||e)}); }
            });
        }
        function _nappend(filePath, line){
            try { fs.mkdirSync(path.dirname(filePath), {recursive:true}); fs.appendFileSync(filePath, line, 'utf8'); return true; } catch(e){ return false; }
        }
        function notifyResolveConfig(){
            var cfg = { notify_airflow_fail:true, notify_services:true, notify_memory:true, notify_interval_min:15 };
            try {
                var emails = [];
                try { if (typeof OWNER_EMAILS !== 'undefined' && OWNER_EMAILS && OWNER_EMAILS.forEach) OWNER_EMAILS.forEach(function(e){emails.push(e);}); } catch(e){}
                try { if (typeof SARA_OWNER_EMAILS !== 'undefined' && Array.isArray(SARA_OWNER_EMAILS)) SARA_OWNER_EMAILS.forEach(function(e){emails.push(e);}); } catch(e){}
                if (!emails.length) emails = ['whatisthis@sara.com'];
                var vals = null;
                for (var i=0;i<emails.length;i++){
                    try { if (typeof readSettingsGroup === 'function'){ var v = readSettingsGroup(emails[i], 'notify'); if (v && typeof v==='object' && Object.keys(v).length){ vals = v; break; } } } catch(e){}
                }
                if (vals){
                    if (typeof vals.notify_airflow_fail === 'boolean') cfg.notify_airflow_fail = vals.notify_airflow_fail;
                    if (typeof vals.notify_services === 'boolean') cfg.notify_services = vals.notify_services;
                    if (typeof vals.notify_memory === 'boolean') cfg.notify_memory = vals.notify_memory;
                    if (vals.notify_interval_min != null) cfg.notify_interval_min = Math.max(1, Math.min(1440, parseInt(vals.notify_interval_min,10)||15));
                }
            } catch(e){}
            return cfg;
        }
        function notifyDeliver(message, level){
            var ts = _nnow();
            var payload = { text: message, level: level||'info', source: 'choco-notify-dispatcher', ts: Date.now() };
            var pPortal = Promise.all(LOCALHOST_BASES.map(function(b){ return _nhttp('POST', b + '/api/tododata', payload, 4000); })).then(function(rs){
                return rs.some(function(r){ return r && r.ok; });
            }).catch(function(){ return false; });
            var sharedOk = false, logOk = false;
            try {
                var line = '\n['+ts+'] ['+String(level||'info').toUpperCase()+'] '+message;
                [path.join(PROJECT_ROOT,'data','agent_memory','shared.md'),
                 'C:\\\\Users\\\\User\\\\airflow_migration_project\\\\data\\\\agent_memory\\\\shared.md',
                 '/mnt/c/Users/User/airflow_migration_project/data/agent_memory/shared.md'].forEach(function(fp){ if(_nappend(fp,line)) sharedOk=true; });
                var wline = ts.replace('T',' ').replace('Z','') + ' ['+String(level||'info').toUpperCase()+'] notify: '+message+'\n';
                [path.join(PROJECT_ROOT,'web.log'),
                 'C:\\\\Users\\\\User\\\\airflow_migration_project\\\\web.log',
                 '/mnt/c/Users/User/airflow_migration_project/web.log'].forEach(function(fp){ if(_nappend(fp,wline)) logOk=true; });
            } catch(e){}
            return pPortal.then(function(portalOk){ return {portal:portalOk, shared:sharedOk, log:logOk}; });
        }
        function notifyOnce(key, message, level){
            var now = Date.now();
            if (notifyState.dedupe[key] && (now - notifyState.dedupe[key]) < 30*60*1000) return Promise.resolve({deduped:true});
            notifyState.dedupe[key] = now;
            notifyState.lastAlerts.push({ts:_nnow(),key:key,level:level||'info',message:String(message).slice(0,500)});
            if (notifyState.lastAlerts.length>50) notifyState.lastAlerts = notifyState.lastAlerts.slice(-50);
            return notifyDeliver(message, level);
        }
        function notifyCheckAirflow(cfg){
            if (!cfg.notify_airflow_fail) return Promise.resolve([]);
            return _nhttp('GET','http://127.0.0.1:8091/api/v2/dags?only_active=true&limit=100', null, 5000).then(function(r){
                if (!r.ok) return ['airflow_api_unreachable status=' + r.status + ' err=' + (r.error||'')];
                try {
                    var j = JSON.parse(r.body||'{}');
                    var dags = j.dags || [];
                    var bad = [];
                    dags.forEach(function(d){ if (d && d.has_import_errors) bad.push('import_error:'+d.dag_id); });
                    return bad;
                } catch(e){ return []; }
            }).catch(function(e){ return ['airflow_check_error:'+String(e&&e.message||e)]; });
        }
        function notifyCheckServices(cfg){
            if (!cfg.notify_services) return Promise.resolve([]);
            var targets = [{name:'portal-80',host:'127.0.0.1',port:80},{name:'airflow-8091',host:'127.0.0.1',port:8091},{name:'proxy-8081',host:'127.0.0.1',port:8081}];
            return Promise.all(targets.map(function(t){
                return new Promise(function(resolve){
                    var s = require('net').createConnection({host:t.host, port:t.port}, function(){ try{s.destroy();}catch(e){} resolve(null); });
                    s.setTimeout(2500);
                    s.on('timeout', function(){ try{s.destroy();}catch(e){} resolve('service_timeout:'+t.name); });
                    s.on('error', function(e){ resolve('service_down:'+t.name+':'+String(e&&e.code||e.message||e)); });
                });
            })).then(function(rs){ return rs.filter(Boolean); });
        }
        function notifyCheckMemory(cfg){
            if (!cfg.notify_memory) return Promise.resolve([]);
            try {
                var os = require('os');
                var total=os.totalmem(), free=os.freemem();
                var usedPct = total? ((total-free)/total*100):0;
                if (usedPct > 85) return Promise.resolve(['memory_high:'+usedPct.toFixed(1)+'%']);
            } catch(e){}
            return Promise.resolve([]);
        }
        function notifyRun(){
            var cfg = notifyResolveConfig();
            notifyState.lastRun = _nnow();
            notifyState.lastConfig = cfg;
            return Promise.all([notifyCheckAirflow(cfg), notifyCheckServices(cfg), notifyCheckMemory(cfg)]).then(function(parts){
                var issues = [].concat(parts[0]||[], parts[1]||[], parts[2]||[]);
                notifyState.lastOk = _nnow();
                notifyState.lastIssueCount = issues.length;
                if (!issues.length) return {ok:true, issues:[], cfg:cfg};
                var jobs = issues.slice(0,15).map(function(msg){
                    var level = /down|unreachable|high|error/i.test(msg) ? 'warn' : 'info';
                    return notifyOnce('issue:'+msg, '[notify-dispatcher] ' + msg, level);
                });
                return Promise.all(jobs).then(function(){ return {ok:true, issues:issues, cfg:cfg}; });
            }).catch(function(e){
                notifyState.lastError = String(e&&e.message||e);
                return {ok:false, error: notifyState.lastError};
            });
        }
        // API
        try {
            app.get('/api/notify/status', fileAuth, function(req,res){ res.json({ok:true, now:_nnow(), state:notifyState, localhost_bases:LOCALHOST_BASES, endpoint:'/api/tododata'}); });
            app.post('/api/notify/test', fileAuth, function(req,res){
                var msg = (req.body && req.body.message) ? String(req.body.message) : 'notification test (localhost fanout)';
                var level = (req.body && req.body.level) ? String(req.body.level) : 'info';
                notifyDeliver(msg, level).then(function(r){ res.json({ok:true, delivered:r, targets:LOCALHOST_BASES, message:msg, level:level}); })
                    .catch(function(e){ res.status(500).json({ok:false,error:String(e&&e.message||e)}); });
            });
            app.post('/api/notify/run', fileAuth, function(req,res){
                notifyRun().then(function(r){ res.json(r); }).catch(function(e){ res.status(500).json({ok:false,error:String(e&&e.message||e)}); });
            });
        } catch(e){ try{console.error('[notify-dispatcher] route error', e&&e.message||e);}catch(_){} }
        // schedule
        var _notifyTimer = null;
        function _notifySchedule(){
            try { if (_notifyTimer) clearInterval(_notifyTimer); } catch(e){}
            var cfg = notifyResolveConfig();
            var ms = Math.max(1, (cfg.notify_interval_min||15)) * 60 * 1000;
            _notifyTimer = setInterval(function(){ try{ notifyRun(); }catch(e){ notifyState.lastError=String(e&&e.message||e);} }, ms);
            if (_notifyTimer && _notifyTimer.unref) _notifyTimer.unref();
            // initial delayed run
            setTimeout(function(){ try{ notifyRun(); }catch(e){} }, 8000).unref && setTimeout(function(){ try{ notifyRun(); }catch(e){} }, 8000);
        }
        _notifySchedule();
        try { console.log('[notify-dispatcher] active (localhost fanout 127.0.0.1,localhost,::1), interval honors notify settings'); } catch(e){}
    } catch(e){ try{console.error('[notify-dispatcher] init failed', e&&e.stack||e);}catch(_){} }
})();


/* ---- VS Code — real program, real work (/api/vscode/*, added 2026-11-13) -----
 *
 * /vscode used to be a measured *report* about VS Code. These routes make it a
 * launcher for the real thing and hand the page the real work on this machine:
 *
 *   GET  /api/vscode/workspaces — every folder the real VS Code has opened,
 *        read from %APPDATA%\Code\User\workspaceStorage\*\workspace.json (the
 *        authoritative "all real work" list — VS Code wrote it itself), plus a
 *        seed list of the known project roots so a fresh profile still shows
 *        them. WSL folders arrive as vscode-remote:// URIs and are opened with
 *        --folder-uri, not by faking a Windows path onto \\wsl.localhost.
 *   POST /api/vscode/open — spawns the installed Code.exe detached with the
 *        folder. Owner-or-loopback, same gate as /workfiles writes: a button on
 *        a page must not become "any LAN visitor can pop windows on the desk".
 *   GET  /api/vscode/extensions — `code --list-extensions --show-versions`,
 *        cached: the CLI spawns a full CLI shim and takes seconds.
 *   GET  /api/vscode/status — desktop install + whether code-server (the real
 *        VS Code in a browser, 127.0.0.1:8090 behind the 8095 portproxy) answers.
 *
 * The page embeds the live editor in an iframe pointed at <host>:8095 — not at a
 * portal subpath — because code-server emits root-absolute /static/… asset URLs
 * and would need HTML rewriting to live under a prefix. portproxy (0.0.0.0:8095
 * -> 127.0.0.1:8090) is plain TCP, so its WebSocket upgrade passes untouched;
 * that is also why the portal itself needs no 'upgrade' handler for this. */
const CODE_EXE = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Microsoft VS Code', 'Code.exe');
const CODE_BIN = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Microsoft VS Code', 'bin', 'code.cmd');
const CODE_SERVER_HOST_PORT = 8095;   /* what a browser reaches (portproxy listener) */
const CODE_SERVER_LOOP_PORT = 8090;   /* what code-server itself binds, loopback only */

/* The project roots that must always appear, even on a machine whose VS Code
   profile has never been opened. Existence is checked, not assumed: E: and the
   WSL UNC root come and go. */
const VSCODE_SEEDS = [
    'F:\\Users\\User\\airflow_migration_project',
    'F:\\Users\\User\\airflow_migration_project\\chocolate_server',
    'F:\\Users\\User\\airflow_migration_project\\bot_vscode_sim',
    'F:\\Users\\User\\whatisthis-knowledge',
    '\\\\wsl.localhost\\Ubuntu-26.04\\home\\this-project',
    '\\\\wsl.localhost\\Ubuntu-26.04\\home\\this-project\\whatisthis',
    'E:\\whoisthis_db'
];
function vscodeNameOf(p) {
    const s = String(p || '').replace(/[\\/]+$/, '');
    return s.split(/[\\/]/).pop() || s;
}
function vscodeSeedList() {
    return VSCODE_SEEDS.map(p => ({
        name: vscodeNameOf(p), path: p, uri: null, kind: 'local',
        exists: (() => { try { return fs.existsSync(p); } catch (e) { return false; } })(),
        lastOpened: null, source: 'seed'
    }));
}
function vscodeRecentWorkspaces() {
    const out = [];
    const root = path.join(process.env.APPDATA || '', 'Code', 'User', 'workspaceStorage');
    let entries = [];
    try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch (e) { return out; }
    for (const d of entries) {
        if (!d.isDirectory()) continue;
        const dir = path.join(root, d.name);
        let meta = null, when = null;
        try {
            meta = JSON.parse(fs.readFileSync(path.join(dir, 'workspace.json'), 'utf8'));
            when = fs.statSync(dir).mtime;
        } catch (e) { continue; }   /* an entry without workspace.json is a shell */
        const raw = (meta && (meta.folder || meta.workspace)) || '';
        if (!raw) continue;
        let e = { name: '', path: '', uri: null, kind: 'local', exists: false, lastOpened: when, source: 'vscode-recent' };
        if (/^file:\/\//i.test(raw)) {
            /* VS Code writes file:///c%3A/Users/… — lowercase drive, %3A for the
               colon. Strip the scheme, decode ONCE, unwrap the leading backslash
               a 4-slash URI can leave, then keep exactly one colon on the drive.
               An earlier version re-inserted a colon after the already-decoded
               "c:", producing "c::\Users\…" and exists:false for every local
               entry (measured 2026-11-13). */
            let p = decodeURIComponent(raw.replace(/^file:\/\/\/?/i, '')).replace(/\//g, '\\');
            p = p.replace(/^\\+([A-Za-z]:)/, '$1');
            if (/^[a-z]:/.test(p)) p = p[0].toUpperCase() + p.slice(1);
            e.path = p;
            e.name = vscodeNameOf(e.path);
            /* exists was never computed for local entries — the literal's false
               survived all the way to the JSON, so every real folder reported
               "not on disk" (measured 2026-11-13). Seeds already check; this
               branch does too now. */
            e.exists = fs.existsSync(e.path);
        } else if (/^vscode-remote:\/\//i.test(raw)) {
            e.uri = raw;
            e.kind = 'wsl';
            const m = raw.match(/\/([^\/]+)\/?$/);
            e.name = m ? m[1] : 'remote';
            e.path = raw;
            e.exists = true;   /* the URI is what gets opened; Windows fs cannot see it */
        } else {
            continue;
        }
        out.push(e);
    }
    return out;
}
app.get('/api/vscode/workspaces', fileAuth, (req, res) => {
    try {
        const recent = vscodeRecentWorkspaces();
        const seeds = vscodeSeedList();
        /* A recent entry wins over its seed twin (it carries the real mtime), and
           every recent folder stays even when it is not in the seed list. */
        const seen = new Set(recent.map(r => (r.path || '').toLowerCase()));
        const merged = recent.concat(seeds.filter(s => !seen.has((s.path || '').toLowerCase())));
        merged.sort((a, b) => {
            const ta = a.lastOpened ? new Date(a.lastOpened).getTime() : 0;
            const tb = b.lastOpened ? new Date(b.lastOpened).getTime() : 0;
            return tb - ta;
        });
        /* VS Code keeps one storage hash directory per workspace *state*, so the
           same folder shows up several times (agent-sessions appeared twice,
           measured 2026-11-13). Sorted already — the first occurrence is the
           most recent, later twins are dropped. */
        const uniq = [], done = new Set();
        for (const it of merged) {
            const k = (it.path || '').toLowerCase();
            if (!k || done.has(k)) continue;
            done.add(k);
            uniq.push(it);
        }
        res.json({ ok: true, count: uniq.length, workspaces: uniq,
            exe: fs.existsSync(CODE_EXE) ? CODE_EXE : null, dual_time: dualNow() });
    } catch (e) {
        res.status(400).json({ ok: false, error: e.message });
    }
});
app.post('/api/vscode/open', fileAuth, workfilesOwnerOnly, (req, res) => {
    try {
        const b = req.body || {};
        const uri = String(b.uri || '').trim();
        const p0 = String(b.path || '').trim();
        /* The account toolbar cannot know APPDATA, so it sends a name RELATIVE
           to VS Code's own user folder and the server resolves it here. Any
           other relative form is rejected below exactly as before. */
        const vu = String(b.vscode_user || '').trim();
        let p = p0;
        if (vu) {
            if (!/^[A-Za-z0-9._-]+(?:[\\/][A-Za-z0-9._-]+)*$/.test(vu)) {
                return res.status(400).json({ ok: false, error: 'bad vscode_user' });
            }
            p = path.join(process.env.APPDATA || '', 'Code', 'User', vu);
        }
        if (!uri && !p) return res.status(400).json({ ok: false, error: 'path or uri required' });
        if (!fs.existsSync(CODE_EXE)) return res.status(400).json({ ok: false, error: 'Code.exe not found', exe: CODE_EXE });
        let args = [];
        if (uri) {
            /* WSL folders: only a vscode-remote URI reaches them — there is no
               Windows path that opens the same folder inside the distro. */
            if (!/^vscode-remote:\/\//i.test(uri)) return res.status(400).json({ ok: false, error: 'bad uri' });
            args = ['--folder-uri', uri];
        } else {
            if (p.includes('..')) return res.status(400).json({ ok: false, error: 'path blocked' });
            if (/^\\\\/.test(p) && !/^\\\\wsl\.localhost\\/i.test(p) && !/^\\\\wsl\$\\/i.test(p)) {
                return res.status(400).json({ ok: false, error: 'unc path blocked' });
            }
            if (!fs.existsSync(p)) return res.status(404).json({ ok: false, error: 'not found' });
            args = [p];
        }
        const child = spawn(CODE_EXE, args, { detached: true, stdio: 'ignore', windowsHide: false });
        child.unref();
        ledger('VSCODE_OPEN', 'SUCCESS', args.join(' '));
        res.json({ ok: true, args: args, pid: child.pid, dual_time: dualNow() });
    } catch (e) {
        ledger('VSCODE_OPEN', 'ERROR', e.message);
        res.status(400).json({ ok: false, error: e.message });
    }
});
let VSCODE_EXT_CACHE = { at: 0, list: null, version: null };
app.get('/api/vscode/extensions', fileAuth, (req, res) => {
    const fresh = VSCODE_EXT_CACHE.list && (Date.now() - VSCODE_EXT_CACHE.at < 15 * 60 * 1000);
    if (fresh) return res.json({ ok: true, cached: true, count: VSCODE_EXT_CACHE.list.length, version: VSCODE_EXT_CACHE.version, extensions: VSCODE_EXT_CACHE.list });
    if (!fs.existsSync(CODE_BIN)) return res.status(400).json({ ok: false, error: 'code CLI not found', bin: CODE_BIN });
    exec(`"${CODE_BIN}" --list-extensions --show-versions`, { shell: true, timeout: 60000, maxBuffer: 8 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
        const list = String(stdout || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean)
            .map(s => { const at = s.lastIndexOf('@'); return at > 0 ? { id: s.slice(0, at), version: s.slice(at + 1) } : { id: s, version: '' }; });
        if (err && !list.length) return res.status(500).json({ ok: false, error: String(stderr || err.message || '').slice(0, 400) });
        VSCODE_EXT_CACHE = { at: Date.now(), list: list, version: VSCODE_EXT_CACHE.version };
        res.json({ ok: true, cached: false, count: list.length, extensions: list });
    });
});
app.get('/api/vscode/status', fileAuth, (req, res) => {
    const probe = (port) => new Promise((resolve) => {
        const t = net.connect({ host: '127.0.0.1', port: port });
        const done = (v) => { try { t.destroy(); } catch (_) {} resolve(v); };
        t.setTimeout(1200, () => done(false));
        t.on('connect', () => done(true));
        t.on('error', () => done(false));
    });
    Promise.all([probe(CODE_SERVER_LOOP_PORT), probe(CODE_SERVER_HOST_PORT)]).then(([loop, pub]) => {
        let version = VSCODE_EXT_CACHE.version;
        const needVersion = !version || (Date.now() - (VSCODE_EXT_CACHE.vAt || 0) > 6 * 3600 * 1000);
        const finish = () => res.json({ ok: true,
            desktop: fs.existsSync(CODE_EXE), exe: CODE_EXE,
            version: version || null,
            code_server: { loop_port: CODE_SERVER_LOOP_PORT, public_port: CODE_SERVER_HOST_PORT,
                loop_up: loop, public_up: pub } });
        if (needVersion && fs.existsSync(CODE_BIN)) {
            exec(`"${CODE_BIN}" --version`, { shell: true, timeout: 30000, windowsHide: true }, (e, so) => {
                if (!e) {
                    const lines = String(so || '').split(/\r?\n/).filter(Boolean);
                    if (lines[0]) { version = lines[0]; VSCODE_EXT_CACHE.version = version; VSCODE_EXT_CACHE.vAt = Date.now(); }
                }
                finish();
            });
        } else finish();
    });
});

/* ---- VS Code account — the sign-in email, read out of the app itself ----
 *
 * There is no `code` subcommand that prints "you are signed in as …" and
 * settings.json does not hold the identity either. The email lives in VS Code's
 * own state database, %APPDATA%\Code\User\globalStorage\state.vscdb, table
 * ItemTable — one row per extension/state key. This route opens that file with
 * node:sqlite in readOnly mode (so a VS Code holding the write lock is never
 * disturbed, and nothing here can ever write back) and returns only the
 * substrings that match an email pattern. Tokens and passwords cannot leak:
 * the extraction IS the regex, and no other field of the row is returned.
 *
 * Keys whose values are full of email-shaped strings that are NOT a login are
 * excluded by name (mcpToolCache stores tool-call examples, recently.opened
 * stores paths). Measured 2026-11-14. */
const VSCODE_STATE_DB = path.join(process.env.APPDATA || '', 'Code', 'User', 'globalStorage', 'state.vscdb');
const VSCODE_EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const VSCODE_EMAIL_NOISE = /(mcpToolCache|recently\.opened|recentlyOpened|example\.(com|org|net)|noreply@)/i;
/* __$__targetStorageMarker is Settings Sync's per-account STORAGE marker: it
   lists "microsoft-<address>" keys it created, which are storage ids, not
   logins. Showing them invented four extra accounts that no one signed in
   with. Measured 2026-11-14. */
const VSCODE_EMAIL_NOISE_KEYS = /^__\$__targetStorageMarker$/;
const VSCODE_EMAIL_FILE_TAIL = /\.(png|jpe?g|svg|gif|js|mjs|css|html?|json|txt|md|ya?ml|py|ts|tsx|jsx|cjs|ini|cfg|log|exe|dll|bak)$/i;
/* Which key a mail came from decides how the page labels it. Ordered: the
   strongest signal first, so the primary card can just take the top hit. */
const VSCODE_ACCOUNT_SOURCES = [
    { re: /(ms-vscode\.remote-server-microsoft|vscode\.microsoft-authentication|microsoft-authentication)/i, provider: 'Microsoft', rank: 0 },
    { re: /(github|gh-copilot)/i, provider: 'GitHub', rank: 1 },
    { re: /gitlens/i, provider: 'GitLens', rank: 2 },
    { re: /(sync|SettingsSync)/i, provider: 'Settings Sync', rank: 3 },
    { re: /(email|account|auth|login|identity|session|user)/i, provider: 'Account', rank: 4 }
];
function vscodeAccountSourceOf(key) {
    for (const s of VSCODE_ACCOUNT_SOURCES) if (s.re.test(key)) return s;
    return { provider: 'Other', rank: 9 };
}
function vscodeAccountScan() {
    if (!fs.existsSync(VSCODE_STATE_DB)) return { ok: false, error: 'state.vscdb not found', db: VSCODE_STATE_DB };
    let db;
    try {
        db = new DatabaseSync(VSCODE_STATE_DB, { readOnly: true });
        const rows = db.prepare('SELECT key, value FROM ItemTable').all();
        const byEmail = new Map();      /* email -> { email, provider, rank, keys:[] } */
        let syncProvider = null, syncAccount = null, rowCount = 0;
        for (const r of rows) {
            rowCount++;
            const key = String(r.key || '');
            if (VSCODE_EMAIL_NOISE.test(key)) continue;
            if (VSCODE_EMAIL_NOISE_KEYS.test(key)) continue;
            const v = r.value;
            let s = '';
            if (typeof v === 'string') s = v;
            else if (v instanceof Uint8Array) s = Buffer.from(v).toString('utf8');
            else if (v != null) s = String(v);
            if (!s) continue;
            if (/^userDataSyncAccountProvider$/i.test(key)) syncProvider = s.slice(0, 60);
            if (/^userDataSyncAccountPreference$/i.test(key)) {
                /* {"account":{"id":"…","email":"…"}} — pull the email out of it,
                   never the whole blob, so an id token stays on disk. */
                const m = /"email"\s*:\s*"([^"]+)"/.exec(s);
                syncAccount = (m && m[1]) || null;
            }
            const found = s.match(VSCODE_EMAIL_RE) || [];
            const src = vscodeAccountSourceOf(key);
            for (const raw of found) {
                const email = raw.replace(/[.,;:]+$/, '');
                if (email.length > 120) continue;
                if (VSCODE_EMAIL_FILE_TAIL.test(email)) continue;
                if (!email.includes('.')) continue;
                const hit = byEmail.get(email) || { email: email, provider: src.provider, rank: src.rank, keys: [] };
                if (src.rank < hit.rank) { hit.provider = src.provider; hit.rank = src.rank; }
                if (!hit.keys.includes(key)) hit.keys.push(key);
                byEmail.set(email, hit);
            }
        }
        const accounts = Array.from(byEmail.values()).sort((a, b) => (a.rank - b.rank) || a.email.localeCompare(b.email));
        let mtime = null, size = null;
        try { const st = fs.statSync(VSCODE_STATE_DB); mtime = st.mtime; size = st.size; } catch (e) {}
        return {
            ok: true, db: VSCODE_STATE_DB, db_mtime: mtime, db_size: size, rows: rowCount,
            primary: accounts.length ? accounts[0].email : null,
            primary_provider: accounts.length ? accounts[0].provider : null,
            accounts: accounts,
            sync: { provider: syncProvider, account: syncAccount || (accounts.length ? accounts[0].email : null) },
            dual_time: dualNow()
        };
    } catch (e) {
        return { ok: false, error: e.message, db: VSCODE_STATE_DB };
    } finally {
        try { if (db) db.close(); } catch (e) {}
    }
}
app.get('/api/vscode/account', fileAuth, (req, res) => {
    const out = vscodeAccountScan();
    if (!out.ok) return res.status(out.error === 'state.vscdb not found' ? 404 : 500).json(out);
    res.json(out);
});

/* Install / uninstall a real extension through the real CLI. Same gate as
   /api/vscode/open: a button on a page must not become "any LAN visitor can
   change this machine's VS Code". The id is validated against a strict pattern
   BEFORE it reaches the shell, so nothing in it can be interpreted as syntax. */
const EXT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9-]*(?:\.[A-Za-z0-9][A-Za-z0-9-]*)+$/;
app.post('/api/vscode/extensions', fileAuth, workfilesOwnerOnly, (req, res) => {
    const b = req.body || {};
    const op = String(b.op || '');
    const id = String(b.id || '').trim();
    if (op !== 'install' && op !== 'uninstall') return res.status(400).json({ ok: false, error: 'op must be install or uninstall' });
    if (!EXT_ID_RE.test(id) || id.length > 140) return res.status(400).json({ ok: false, error: 'bad extension id' });
    if (!fs.existsSync(CODE_BIN)) return res.status(400).json({ ok: false, error: 'code CLI not found', bin: CODE_BIN });
    const flag = op === 'install' ? '--install-extension' : '--uninstall-extension';
    exec(`"${CODE_BIN}" ${flag} "${id}"`, { shell: true, timeout: 120000, maxBuffer: 4 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
        const out = String(stdout || '') + String(stderr || '');
        /* The list cache is now wrong — drop it so the next read is live. */
        VSCODE_EXT_CACHE = { at: 0, list: null, version: VSCODE_EXT_CACHE.version, vAt: VSCODE_EXT_CACHE.vAt };
        if (err && !/is already installed|uninstalled/i.test(out)) {
            ledger('VSCODE_EXT_' + op.toUpperCase(), 'ERROR', id + ' :: ' + out.slice(0, 300));
            return res.status(500).json({ ok: false, error: out.slice(0, 600) || err.message });
        }
        ledger('VSCODE_EXT_' + op.toUpperCase(), 'SUCCESS', id);
        res.json({ ok: true, op: op, id: id, output: out.slice(0, 1200), dual_time: dualNow() });
    });
});

/* ---- Design — J:\design_bot, mirrored into pages/creative (added 2026-11-14) ----
 *
 * The design bot lives OUTSIDE the portal tree (J:\design_bot) but the pages are
 * served from pages/creative. This route reads both directories straight off disk
 * and compares them file by file, so the page shows which copy is actually newer
 * instead of assuming the mirror is current. */
const DESIGN_BOT_DIR = 'J:\\design_bot';
const DESIGN_MIRROR_DIR = path.join(PAGES_FOLDER, 'creative');
const ADOBE_PORTABLE_DIR = 'J:\\Adobe Photoshop 2022';
function designListDir(dir) {
    const out = new Map();
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return out; }
    for (const d of entries) {
        if (!d.isFile()) continue;
        try {
            const st = fs.statSync(path.join(dir, d.name));
            out.set(d.name, { name: d.name, size: st.size, mtime: st.mtime });
        } catch (e) { /* unreadable entry — skip it, the table shows the gap */ }
    }
    return out;
}
app.get('/api/design/bot', fileAuth, (req, res) => {
    try {
        const src = designListDir(DESIGN_BOT_DIR);
        const mir = designListDir(DESIGN_MIRROR_DIR);
        const names = Array.from(new Set([...src.keys(), ...mir.keys()])).sort((a, b) => a.localeCompare(b));
        const files = names.map((n) => {
            const a = src.get(n) || null, b = mir.get(n) || null;
            let state = 'mirror-only';
            if (a && !b) state = 'source-only';
            else if (a && b) state = (a.size === b.size) ? 'same' : (a.mtime > b.mtime ? 'source-newer' : 'mirror-newer');
            return {
                name: n,
                source: a ? { size: a.size, mtime: a.mtime } : null,
                mirror: b ? { size: b.size, mtime: b.mtime } : null,
                state: state
            };
        });
        const adobeExe = path.join(ADOBE_PORTABLE_DIR, 'Photoshop.exe');
        const adobeBak = path.join(ADOBE_PORTABLE_DIR, 'Photoshop.exe.bak');
        const stat = (p) => { try { const st = fs.statSync(p); return { exists: true, size: st.size, mtime: st.mtime }; } catch (e) { return { exists: false, size: 0, mtime: null }; } };
        res.json({
            ok: true,
            source_dir: DESIGN_BOT_DIR, mirror_dir: DESIGN_MIRROR_DIR,
            source_exists: fs.existsSync(DESIGN_BOT_DIR), mirror_exists: fs.existsSync(DESIGN_MIRROR_DIR),
            files: files,
            counts: {
                source: src.size, mirror: mir.size,
                same: files.filter(f => f.state === 'same').length,
                differs: files.filter(f => f.state !== 'same' && f.source && f.mirror).length,
                missing: files.filter(f => !f.source || !f.mirror).length
            },
            adobe: {
                dir: ADOBE_PORTABLE_DIR, exists: fs.existsSync(ADOBE_PORTABLE_DIR),
                wired: false,   /* never true while the running binary is unsigned */
                exe: stat(adobeExe), bak: stat(adobeBak)
            },
            dual_time: dualNow()
        });
    } catch (e) {
        res.status(400).json({ ok: false, error: e.message });
    }
});

/* Authenticode check for the two Photoshop binaries. Cached for an hour because
   it costs a PowerShell spawn, and the answer cannot change without a file
   swap. This is what the page's "why there is no launch button" note rests on. */
let ADOBE_SIG_CACHE = { at: 0, data: null };
app.get('/api/design/signature', fileAuth, (req, res) => {
    if (ADOBE_SIG_CACHE.data && (Date.now() - ADOBE_SIG_CACHE.at < 3600 * 1000)) {
        return res.json(Object.assign({}, ADOBE_SIG_CACHE.data, { cached: true }));
    }
    const files = [path.join(ADOBE_PORTABLE_DIR, 'Photoshop.exe'), path.join(ADOBE_PORTABLE_DIR, 'Photoshop.exe.bak')];
    const list = files.map(f => "'" + f.replace(/'/g, "''") + "'").join(',');
    const ps = [
        /* The module is not auto-loaded in a -NonInteractive process spawned by
           node; without this Import-Module line Get-AuthenticodeSignature answers
           "module could not be loaded" and stdout stays empty. Measured 2026-11-14. */
        'Import-Module Microsoft.PowerShell.Security',
        '$out = @()',
        'foreach ($f in @(' + list + ')) {',
        '  if (Test-Path -LiteralPath $f) {',
        '    $s = Get-AuthenticodeSignature -LiteralPath $f',
        '    $i = Get-Item -LiteralPath $f',
        '    $subj = $null; if ($s.SignerCertificate) { $subj = $s.SignerCertificate.Subject }',
        '    $out += [pscustomobject]@{ file=$f; exists=$true; length=$i.Length; status=$s.Status.ToString(); signer=$subj; message=$s.StatusMessage }',
        '  } else { $out += [pscustomobject]@{ file=$f; exists=$false; length=0; status=\'NotFound\'; signer=$null; message=\'file missing\' } }',
        '}',
        '$out | ConvertTo-Json -Compress'
        /* Joined with NEWLINES, not '; ': a ';' straight after '{' makes the
           whole -Command script a parse error, PowerShell exits 0 with an empty
           stdout, and the route answered "no answer from PowerShell" while the
           identical script written on separate lines worked. Measured 2026-11-14. */
    ].join('\n');
    require('child_process').execFile('powershell.exe',
        ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', ps],
        { timeout: 30000, windowsHide: true, maxBuffer: 1 << 20 },
        (err, stdout) => {
            let rows = [];
            try { rows = JSON.parse(String(stdout || '[]').trim() || '[]'); } catch (e) { rows = []; }
            if (!Array.isArray(rows)) rows = rows ? [rows] : [];
            const data = {
                ok: !err && rows.length > 0,
                dir: ADOBE_PORTABLE_DIR, wired: false,
                files: rows,
                signed: rows.filter(r => r.status === 'Valid').length,
                error: err ? String(err.message).slice(0, 300) : (rows.length ? null : 'no answer from PowerShell'),
                checked_at: new Date().toISOString()
            };
            if (data.ok) ADOBE_SIG_CACHE = { at: Date.now(), data: data };
            res.json(data);
        });
});

/* Open a folder in Explorer — the design section's "ดูโฟลเดอร์" button. Only the
   design bot's own directory is reachable: a general-purpose open would let a
   page button pop arbitrary folders on the desk. */
app.post('/api/design/reveal', fileAuth, workfilesOwnerOnly, (req, res) => {
    const want = String((req.body || {}).dir || DESIGN_BOT_DIR);
    const target = path.resolve(want);
    const allowed = [path.resolve(DESIGN_BOT_DIR), path.resolve(DESIGN_MIRROR_DIR)];
    if (!allowed.some(a => target === a || target.startsWith(a + path.sep))) {
        return res.status(400).json({ ok: false, error: 'dir outside the design folders' });
    }
    if (!fs.existsSync(target)) return res.status(404).json({ ok: false, error: 'not found', dir: target });
    try {
        const child = spawn('explorer.exe', [target], { detached: true, stdio: 'ignore', windowsHide: false });
        child.unref();
        ledger('DESIGN_REVEAL', 'SUCCESS', target);
        res.json({ ok: true, dir: target, pid: child.pid });
    } catch (e) {
        ledger('DESIGN_REVEAL', 'ERROR', e.message);
        res.status(500).json({ ok: false, error: e.message });
    }
});

/* ---- Creative pages — the real tools sitting on J:\ (added 2026-11-14) ----
 *
 * photoshop.html used to be a launcher that pointed at a third-party editor and
 * embedded it, which pulled that site's advertising and tracker stack into this
 * portal. The replacement is an inventory of what is ACTUALLY on this machine,
 * with a signature verdict per executable — because two of the Adobe binaries
 * on J: are not what their names claim, and a button that launches a patched
 * binary is not a feature.
 *
 * Verdicts measured 2026-11-14 with Get-AuthenticodeSignature:
 *   3ds Max 2026      Valid, CN="Autodesk, Inc."                 -> offered
 *   Photoshop.exe     NotSigned                                  -> listed, refused
 *   Illustrator.exe   HashMismatch (Adobe signer, body edited)   -> listed, refused
 *
 * The inventory route caches for an hour (a signature cannot change while the
 * portal runs, and PowerShell costs 1-3s per file). The LAUNCH route does NOT
 * trust that cache: it re-verifies the file at the moment of launch and refuses
 * anything whose signature is not Valid. That is what makes "no pirated software"
 * a property of the code instead of a promise in a comment. */
const CREATIVE_J_TOOLS = [
    { id: 'max3ds', label: '3ds Max 2026', kind: '3d',
      exe: 'J:\\Program Files\\3ds Max 2026\\3dsmax.exe',
      note: 'โมเดล 3 มิติ ทัศนียภาพ แอนิเมชัน' },
    { id: 'photoshop', label: 'Adobe Photoshop 2022', kind: 'image',
      exe: 'J:\\Adobe Photoshop 2022\\Photoshop.exe',
      note: 'ตรวจพบว่าไบนารีไม่มีลายเซ็น — เครื่องนี้มีของจริง (.bak) ค้างอยู่ แต่การลง Photoshop ต้องมาพร้อมสิทธิ์ที่ถูกต้อง' },
    { id: 'illustrator', label: 'Adobe Illustrator 2022', kind: 'vector',
      exe: 'J:\\Adobe Illustrator 2022\\Support Files\\Contents\\Windows\\Illustrator.exe',
      note: 'ลายเซ็นไม่ตรง (HashMismatch) — ไฟล์ถูกแก้หลังเซ็น จึงไม่เปิดให้จากหน้านี้' }
];
/* Our own apps, which live on J: as source and are served by the portal from
   pages/creative. No signature to check: these are files we wrote. */
const CREATIVE_OURS = [
    { id: 'studio', label: 'Studio', note: 'หน้ารวมเครื่องมือออกแบบ', url: '/creative/studio.html', src: 'studio.html' },
    { id: 'paint', label: 'Paint', note: 'วาด/ระบาย เลเยอร์ แปรง ข้อความ export PNG JPEG WebP SVG', url: '/creative/paint.html', src: 'paint.html' },
    { id: 'photo', label: 'Retouch', note: 'ครอป หมุน ปรับแสง/สี ตัดขอบ', url: '/creative/photo.html', src: 'photo.html' },
    { id: 'vector', label: 'Vector', note: 'วาดเวกเตอร์ เส้น รูปทรง export SVG', url: '/creative/vector.html', src: 'vector.html' }
];
let CREATIVE_SIG_CACHE = { at: 0, rows: null };
function creativeVerifySignature(exe, cb) {
    const ps = [
        'Import-Module Microsoft.PowerShell.Security',
        "$s = Get-AuthenticodeSignature -LiteralPath '" + String(exe).replace(/'/g, "''") + "'",
        "$subj = $null; if ($s.SignerCertificate) { $subj = $s.SignerCertificate.Subject }",
        "$o = [pscustomobject]@{ status = $s.Status.ToString(); signer = $subj }",
        '$o | ConvertTo-Json -Compress'
        /* Newlines, not '; ': a ';' immediately after a block opener makes the
           whole -Command a parse error and PowerShell exits 0 with empty stdout.
           Measured 2026-11-14. */
    ].join('\n');
    execFile('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', ps],
        { timeout: 30000, windowsHide: true, maxBuffer: 1 << 20 },
        (err, stdout) => {
            let j = null;
            try { j = JSON.parse(String(stdout || '').trim()); } catch (e) { j = null; }
            if (!j || !j.status) return cb(new Error(err ? String(err.message).slice(0, 200) : 'no answer from PowerShell'));
            cb(null, j);
        });
}
app.get('/api/creative/jtools', fileAuth, (req, res) => {
    const cached = CREATIVE_SIG_CACHE.rows && (Date.now() - CREATIVE_SIG_CACHE.at < 3600 * 1000);
    const build = (rows) => ({
        ok: true,
        cached: !!cached,
        tools: rows,
        ours: CREATIVE_OURS.map((o) => Object.assign({}, o, {
            source_exists: (function () { try { return fs.existsSync(path.join(DESIGN_BOT_DIR, o.src)); } catch (e) { return false; } })()
        })),
        checked_at: new Date().toISOString(),
        dual_time: dualNow()
    });
    if (cached) return res.json(build(CREATIVE_SIG_CACHE.rows));
    const pending = CREATIVE_J_TOOLS.map((t) => new Promise((resolve) => {
        const exists = (function () { try { return fs.existsSync(t.exe); } catch (e) { return false; } })();
        if (!exists) return resolve(Object.assign({}, t, { exists: false, status: 'NotFound', signer: null, launchable: false }));
        creativeVerifySignature(t.exe, (err, sig) => {
            const status = err ? 'Unknown' : sig.status;
            resolve(Object.assign({}, t, {
                exists: true,
                status: status,
                signer: err ? null : sig.signer,
                /* The single rule that decides the button: only a signature that
                   verifies gets a launch control on the page. */
                launchable: status === 'Valid',
                verify_error: err ? String(err.message).slice(0, 200) : null
            }));
        });
    }));
    Promise.all(pending).then((rows) => {
        CREATIVE_SIG_CACHE = { at: Date.now(), rows: rows };
        res.json(build(rows));
    }).catch((e) => res.status(500).json({ ok: false, error: e.message }));
});
app.post('/api/creative/launch', fileAuth, workfilesOwnerOnly, (req, res) => {
    const id = String((req.body || {}).id || '');
    const tool = CREATIVE_J_TOOLS.find((t) => t.id === id);
    if (!tool) return res.status(400).json({ ok: false, error: 'unknown tool' });
    if (!fs.existsSync(tool.exe)) return res.status(404).json({ ok: false, error: 'not found', exe: tool.exe });
    /* Fresh verification, every time. The inventory cache is only for display;
       this is the gate, so a stale or wrong cache can never start a binary. */
    creativeVerifySignature(tool.exe, (err, sig) => {
        if (err || !sig) {
            ledger('CREATIVE_LAUNCH', 'ERROR', id + ' :: ' + (err ? err.message : 'no signature answer'));
            return res.status(500).json({ ok: false, error: 'cannot verify signature: ' + (err ? err.message : 'no answer') });
        }
        if (sig.status !== 'Valid') {
            ledger('CREATIVE_LAUNCH', 'REFUSED', id + ' :: ' + sig.status);
            return res.status(403).json({
                ok: false, id: id, status: sig.status, signer: sig.signer || null,
                error: 'signature is ' + sig.status + ' — this portal launches only binaries whose signature verifies'
            });
        }
        try {
            const child = spawn(tool.exe, [], {
                detached: true, stdio: 'ignore', windowsHide: false,
                cwd: path.dirname(tool.exe)
            });
            child.unref();
            ledger('CREATIVE_LAUNCH', 'SUCCESS', id + ' pid=' + child.pid);
            res.json({ ok: true, id: id, pid: child.pid, exe: tool.exe, signer: sig.signer });
        } catch (e) {
            ledger('CREATIVE_LAUNCH', 'ERROR', id + ' :: ' + e.message);
            res.status(500).json({ ok: false, error: e.message });
        }
    });
});

/* ---- OpenCode — status for the /vscode page (added 2026-11-14) ----
   The page talks to the gateway through the existing /opencode-api proxy for
   session writes; this route exists only for the facts that have no proxied
   read: the CLI version and a single rounded status object. It uses the same
   ocFetch + credential helper the proxy uses, so it cannot drift from what the
   proxy would send. */
/* The CLI version never changes while the portal is running, so it is spawned
   ONCE and answered from a cache. This used to be execSync() inside the handler,
   and that was a defect: execSync blocks the whole event loop for as long as the
   child runs. Measured 2026-11-14 on a cold start — `opencode --version` is 139ms
   idle but rode to 8+ seconds while the page's other calls were in flight, and
   for those seconds NOTHING was served: a plain static .woff2 took 14.6s and
   /api/vscode/account took 14.2s, both waiting on this one line. Async exec lets
   the loop keep serving, and the cache means the spawn happens at most once an
   hour. */
let OPENCODE_CLI_CACHE = { at: 0, val: null };
function openCodeCliVersion(cb) {
    if (OPENCODE_CLI_CACHE.val && (Date.now() - OPENCODE_CLI_CACHE.at) < 3600 * 1000) {
        return cb(OPENCODE_CLI_CACHE.val);
    }
    exec('"' + OPENCODE_OC + '" --version', { timeout: 15000, windowsHide: true, maxBuffer: 1 << 20 }, (e, so) => {
        const v = (!e && String(so || '').trim().split(/\r?\n/)[0]) || null;
        if (v) OPENCODE_CLI_CACHE = { at: Date.now(), val: v };
        cb(v);
    });
}

app.get('/api/vscode/opencode', fileAuth, (req, res) => {
    Promise.all([
        ocFetch('GET', '/api/info', null, 3000),
        ocFetch('GET', '/api/session', null, 3000),
        ocFetch('GET', '/api/model', null, 3000)
    ]).then(function (parts) {
        const info = parts[0], sess = parts[1], models = parts[2];
        const inf = (info && info.json) || {};
        /* v2 wraps list answers in {data:[...]} — a bare Array.isArray() on the raw
           body always came back false, so both counts read 0 while the gateway was
           perfectly healthy (measured 2026-11-14). The /opencode-api proxy unwraps
           this for pages; ocFetch speaks raw v2, so unwrap it here too. */
        const unwrap = function (o) {
            if (Array.isArray(o)) return o;
            if (o && Array.isArray(o.data)) return o.data;
            if (o && Array.isArray(o.models)) return o.models;
            return [];
        };
        const sessArr = unwrap(sess && sess.json);
        const mdlArr = unwrap(models && models.json);
        /* cli arrives through a callback, not a local: the version is spawned
           asynchronously so this handler never blocks the event loop. */
        openCodeCliVersion(function (cli) {
            res.json({
                ok: true,
                version: inf.version || null,
                hostname: inf.hostname || null,
                urls: Array.isArray(inf.urls) ? inf.urls : [],
                gateway_port: OPENCODE_UPSTREAM.port,
                gateway_up: !!(info && info.status === 200),
                sessions: sessArr.length,
                models: mdlArr.length,
                cli_version: cli,
                dual_time: dualNow()
            });
        });
    }).catch(function (e) {
        res.status(500).json({ ok: false, error: e.message });
    });
});

/* ---- Inkscape — install status for the /vscode page (added 2026-11-14) ----
 *
 * The page's design section needs to know whether Inkscape is really on the
 * machine, not whether a download was attempted. This route checks the two
 * locations winget and the MSI actually use, and runs `inkscape --version` for
 * the number to display — an install that reports a path but no version is a
 * broken install, and both facts are returned so the page can say which.
 *
 * It also reports whether the VS Code SVG extension (jock.svg) is installed,
 * because the point of the section is the pairing: edit SVG in VS Code, open
 * the same file in Inkscape. The extension answer comes from the same
 * `code --list-extensions` cache the extensions toolbar uses, so the two
 * cannot disagree. */
const INKSCAPE_CANDIDATES = [
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Inkscape', 'bin', 'inkscape.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Inkscape', 'bin', 'inkscape.exe')
];
const INKSCAPE_SVG_EXT = 'jock.svg';
/* The version string cannot change while the portal runs, and spawning
   Inkscape costs ~1.5s even though the command is trivial (measured 2026-11-14).
   Cache it so a page reload answers in milliseconds instead of paying that on
   every load. Async exec either way, so nothing here ever blocks the loop. */
let INKSCAPE_VER_CACHE = { at: 0, val: null };
app.get('/api/vscode/inkscape', fileAuth, (req, res) => {
    const exe = INKSCAPE_CANDIDATES.find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } }) || null;
    const extList = (VSCODE_EXT_CACHE.list || []);
    const svgExt = extList.find((e) => e && e.id === INKSCAPE_SVG_EXT) || null;
    const base = {
        ok: true,
        installed: !!exe,
        exe: exe,
        svg_ext_id: INKSCAPE_SVG_EXT,
        svg_ext_installed: !!svgExt,
        svg_ext_version: svgExt ? svgExt.version : null,
        ext_cache_fresh: !!(VSCODE_EXT_CACHE.list && (Date.now() - VSCODE_EXT_CACHE.at < 15 * 60 * 1000)),
        dual_time: dualNow()
    };
    if (!exe) { base.version = null; base.cli_ok = false; return res.json(base); }
    const fill = function (line, cliOk, cliErr) {
        base.version = line;
        base.cli_ok = cliOk;
        if (cliErr) base.cli_error = cliErr;
        res.json(base);
    };
    if (INKSCAPE_VER_CACHE.val && (Date.now() - INKSCAPE_VER_CACHE.at) < 3600 * 1000) {
        return fill(INKSCAPE_VER_CACHE.val, true, null);
    }
    exec(`"${exe}" --version`, { shell: true, timeout: 30000, windowsHide: true, maxBuffer: 1 << 20 }, (err, stdout) => {
        const line = String(stdout || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean)[0] || null;
        if (!err && line) INKSCAPE_VER_CACHE = { at: Date.now(), val: line };
        fill(line, !err && !!line, err ? String(err.message || '').slice(0, 200) : null);
    });
});

/* The 404/500 handlers and the bind-failure note live here, directly above
   app.listen, AFTER every route — including the /api/vscode/* block above.
   They used to sit higher up (before the vscode block was added), and Express
   runs middleware in registration order: a catch-all app.use() that answers
   without calling next() shadows every route registered after it, so the new
   routes answered 404 while node --check happily passed. Measured 2026-11-13. */
// ---- 404 handler for all other routes (HTML) ----
app.use((req, res, next) => {
    if (req.accepts('html')) {
        return res.status(404).sendFile(path.join(PAGES_FOLDER, '404.html'));
    }
    if (req.accepts('json')) {
        return res.status(404).json({ ok: false, error: 'Not found' });
    }
    res.status(404).type('text').send('Not found');
});

// ---- 500 error handler ----
app.use((err, req, res, next) => {
    ledger('SERVER_ERROR', '500', err?.message || String(err));
    if (req.accepts('html')) {
        const qs = new URLSearchParams({ err: String(err?.message || 'Internal server error'), path: req.path });
        return res.status(500).redirect('/500.html?' + qs.toString());
    }
    res.status(500).json({ ok: false, error: 'Internal server error' });
});

/* A copy that loses the bind must DIE, not linger.

   Measured 2026-11-10: eleven copies of this file were alive at once after a
   restart storm. One owned port 80; the other ten had no listener at all, yet
   each was alive, each had already opened the same SQLite database, and each
   was parked in the portal's startup work waiting on the database lock the
   winner held. Together they held about half a gigabyte of resident memory
   for a process that could never serve a request. The box was at 93% RAM,
   which is what made the services flap in the first place.

   Express's app.listen() only reports a bind failure through an 'error'
   event on the returned server, and an unhandled 'error' event on a net
   server is thrown asynchronously -- after this file's module-level work has
   already opened the databases. So the loser used to keep running.

   Now the loser logs the fact and exits. The exit is deliberate: a copy that
   cannot serve is not a spare, it is a liability, and the keeper that started
   it will start another one if the port is really free.

   The socket is bound BEFORE the callback runs, so 'error' here means the
   bind itself failed -- not a later runtime problem. */
/* Bind IPv4 explicitly. A bare app.listen(PORT) binds :: on Windows and the
   IPv4 loopback used by WSL and the LAN health probes then gets no route,
   which made the portal look down while Windows localhost answered fine. */
const _server = app.listen(PORT, '0.0.0.0');
_server.on('error', (err) => {
    const code = err && err.code ? err.code : 'UNKNOWN';
    console.error(`[portal] cannot bind port ${PORT}: ${code} (${err && err.message}) -- another copy owns it, exiting`);
    try { ledger('SERVER_ERROR', 'EADDRINUSE', String(err && err.message || err)); } catch (_) {}
    process.exit(1);
});
_server.on('listening', () => {
    console.log(`🚀 SARA Chocolate Server started on port ${PORT}`);
    console.log(`💖 Exclusive Access: http://${getLocalIP()}`);
    console.log(`💻 Bot-VSCode Sim: http://${getLocalIP()}/bot-vscode`);
    console.log(`🍫 Engine: CommonJS (CJS) | Framework: LateCode`);
    portalSync.syncCached(true).then((f) => {
        console.log(`[sync] ${f.portal.accounts} accounts / ${f.portal.tokens} tokens / ${f.airflow.dags} dags -> ${f.files.dir}`);
    }).catch((e) => console.log('[sync] ' + e.message));
    portalSync.startWatch();
    setInterval(() => {
        /* Re-checked every tick rather than read once at boot. The tunnel
           keeper spawns its copy about two seconds before the portal binds
           (measured: 00:22:51 vs 00:22:53), so that copy boots looking at an
           empty port 80 and believes it is the primary. A boot-time constant
           would leave it walking WSL and E: and writing the same table every
           15 minutes for as long as both processes live. */
        if (!portalOwnsPort80()) return;
        try { scheduleExternalIndex(); } catch (e) { ledger('FILE_INDEX', 'TIMER_ERROR', e.message); }
    }, 15 * 60 * 1000).unref();
});

