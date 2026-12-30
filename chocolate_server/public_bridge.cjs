'use strict';
/*
 * public_bridge.cjs - one public HTTPS endpoint, many backends.
 *
 * The tunnel (Cloudflare quick tunnel, replacing quota-blocked ngrok) points
 * here on 8096. The listener is LAN-visible by default since 2026-11-30 so a
 * browser on the real IP can use the same dispatch as loopback; BRIDGE_HOST
 * can force it back to 127.0.0.1. Dispatch by path, no backend code is changed:
 *   /code/*        -> code-server on 127.0.0.1:8095 (prefix stripped)
 *   /local/<key>/* -> an allowlisted localhost service (prefix stripped)
 *                     keys map to a FIXED host:port, never a caller-supplied
 *                     address, so this cannot be used as an open proxy (SSRF).
 *   other          -> the portal on 127.0.0.1:80 (keeps its own auth)
 *
 * Every non-portal route is gated: from a private IP it is free, from the
 * internet it needs an active web token (x-web-token / ?token= / cookie).
 * HTTP and WebSocket upgrade are both forwarded.
 *
 * /local/4096/... is the Thiscode gateway on Mint (192.168.196.128:4096),
 * reachable from this Windows host over the LAN (measured open 2026-11-21;
 * owner order 2026-12-28: the 192.168.108.x subnet is retired, 196.x replaces
 * it -- re-measured 2026-12-28: 196.128 answers 80/8080/4096/445, 108.236
 * answers nothing).
 *
 * Created 2026-11-21. Managed by start_all.ps1 (service public-bridge).
 */
const http = require('http');
const fs = require('fs');

const PORT = Number(process.env.BRIDGE_PORT || 8096);
const HOST = process.env.BRIDGE_HOST || '0.0.0.0';
const PORTAL = { host: '127.0.0.1', port: 80 };
const CODE = { host: '127.0.0.1', port: 8095 };
const PREFIX = '/code';
const LOCAL_PREFIX = '/local';
/* Owner order 2026-12-28: 108 retired, 196 replaces it. Measured same day:
   192.168.196.128 (Mint's current VMnet position) answers 80/8080/4096/445;
   192.168.108.236 answers nothing. */
const MINT = '192.168.196.128';
/* Allowlist: caller picks a KEY, this table picks the address. */
const LOCAL = {
    '4096':  { host: MINT, port: 4096,  name: 'thiscode gateway (Mint)' },
    '49374': { host: MINT, port: 49374, name: 'thiscode chat UI (Mint)' },
    '8080':  { host: MINT, port: 8080,  name: 'front door (Mint)' },
    '8081':  { host: MINT, port: 8081,  name: 'portal proxy (Mint)' },
    '8088':  { host: MINT, port: 8088,  name: 'fix proxy (Mint, may be down)' },
    '8091':  { host: MINT, port: 8091,  name: 'airflow api (Mint)' },
    '8092':  { host: MINT, port: 8092,  name: 'localsync (Mint)' },
    '8099':  { host: MINT, port: 8099,  name: 'report (Mint)' },
    '8022':  { host: MINT, port: 8022,  name: 'mode-chat (Mint)' },
    'w5000': { host: '127.0.0.1', port: 5000, name: 'infinity api (Windows)' },
    'w8788': { host: '127.0.0.1', port: 8788, name: 'setup (Windows)' },
    'w8022': { host: '127.0.0.1', port: 8022, name: 'mode-chat (Windows)' },
    'w8000': { host: '127.0.0.1', port: 8000, name: 'control-panel (Windows)' }
};
const TOKEN_FILE = (process.env.SARA_MEM_ROOT || 'E:\\sara_memory') + '\\web_tokens.json';

let cache = { mtime: -1, active: new Set(), publicOnly: new Set() };
function tokens() {
    try {
        const st = fs.statSync(TOKEN_FILE);
        if (st.mtimeMs !== cache.mtime) {
            const j = JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8'));
            const list = Array.isArray(j) ? j : (j.tokens || []);
            const active = new Set();
            const publicOnly = new Set();
            for (const rec of list) {
                if (!rec || rec.active === false || !rec.token) continue;
                const t = String(rec.token);
                active.add(t);
                if (rec.public || rec.public_only || rec.scope === 'public') publicOnly.add(t);
            }
            cache = { mtime: st.mtimeMs, active: active, publicOnly: publicOnly };
        }
    } catch (e) {
        /* keep the last good set; an unreadable token file must not open the gate */
    }
    return cache;
}

/* The client address, resolved the same way server.cjs does.

   The FIRST X-Forwarded-For entry is the one the caller wrote; every proxy
   appends the address it actually accepted the connection from, so the truth is
   the LAST entry. Measured 2026-12-04 on this bridge: forging
   `X-Forwarded-For: 192.168.137.99` answered 200 while `8.8.8.8` answered 401,
   i.e. an internet caller chose whether it counted as LAN.

   A remote peer's forwarded headers are never trusted -- they are the caller's
   own words. Only a loopback/self peer (a proxy we run ourselves) may supply a
   forwarded client, and then only its last entry. */
function _bridgePeer(req) {
    return String((req.socket && req.socket.remoteAddress) || '')
        .toLowerCase().replace(/^::ffff:/, '').replace(/%.*/, '');
}
function _bridgeSelfAddrs() {
    const set = new Set(['127.0.0.1', '::1']);
    try {
        const os = require('os');
        const nets = os.networkInterfaces();
        for (const k in nets) {
            (nets[k] || []).forEach(n => {
                if (n && n.address) set.add(String(n.address).toLowerCase().replace(/%.*/, ''));
            });
        }
    } catch (e) { /* best effort */ }
    return set;
}
function firstXff(req) {
    const peer = _bridgePeer(req);
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')
        .map(s => s.trim()).filter(Boolean);
    const trusted = _bridgeSelfAddrs().has(peer);
    if (trusted && forwarded.length) return forwarded[forwarded.length - 1];
    return peer || (forwarded.length ? forwarded[forwarded.length - 1] : '');
}
function privateIp(ip) {
    return ip === '127.0.0.1' || ip === '::1' || ip.startsWith('192.168.') ||
        ip.startsWith('10.') || /^172\.(1[6-9]|2\d|3[01])\./.test(ip);
}
function authorised(req, url) {
    if (privateIp(firstXff(req))) return true;
    const t = String(req.headers['x-web-token'] || url.searchParams.get('token') || '');
    const cookie = String(req.headers.cookie || '');
    const m = /(?:^|;\s*)sara_web_token=([^;]+)/.exec(cookie);
    const fromCookie = m ? decodeURIComponent(m[1]) : '';
    const set = tokens();
    return (t && set.active.has(t)) || (fromCookie && set.active.has(fromCookie));
}

function split(req) {
    const raw = req.url || '/';
    const qi = raw.indexOf('?');
    const pathname = qi >= 0 ? raw.slice(0, qi) : raw;
    const search = qi >= 0 ? raw.slice(qi) : '';
    if (pathname === PREFIX || pathname.startsWith(PREFIX + '/')) {
        return { kind: 'code', path: (pathname.slice(PREFIX.length) || '/') + search,
                 rewrite: PREFIX };
    }
    if (pathname === LOCAL_PREFIX || pathname.startsWith(LOCAL_PREFIX + '/')) {
        const rest = pathname.slice(LOCAL_PREFIX.length);
        const parts = rest.split('/').filter(Boolean);
        const key = parts.shift() || '';
        const target = LOCAL[key];
        if (target) {
            const sub = '/' + parts.join('/');
            return { kind: 'local', target: target,
                     path: (sub === '/' ? '/' : sub) + search,
                     rewrite: LOCAL_PREFIX + '/' + key, key: key };
        }
        return { kind: 'local-denied', path: raw };
    }
    return { kind: 'portal', path: raw };
}
function targetOf(where) {
    if (where.kind === 'code') return CODE;
    if (where.kind === 'local') return where.target;
    return PORTAL;
}
function isGated(where) { return where.kind === 'code' || where.kind === 'local'; }
function rewriteLocation(where, headers) {
    if (!isGated(where)) return;
    const loc = headers.location;
    if (!loc) return;
    const s = String(loc);
    if (s.startsWith('/')) { headers.location = where.rewrite + s; return; }
    /* An absolute redirect to a local host would send a public caller to a
       private LAN address. Keep it on the bridge instead. External hosts are
       left untouched so login/OAuth redirects still work. */
    if (/^https?:\/\//i.test(s)) {
        try {
            const u = new URL(s);
            const localHosts = ['127.0.0.1', 'localhost', '::1',
                                '192.168.196.128', '192.168.196.1'];
            if (localHosts.indexOf(u.hostname) >= 0 || u.hostname === where.target.host) {
                headers.location = where.rewrite + u.pathname + u.search;
            }
        } catch (e) { /* leave an unparsable Location untouched */ }
    }
}

function proxy(req, res, target, pathname, where) {
    const headers = Object.assign({}, req.headers);
    headers.host = headers.host || (target.host + ':' + target.port);
    /* Append the client address we observed, so the portal sees a chain ending in
       the truth. Without this the bridge forwarded the caller's own
       X-Forwarded-For untouched, and because the bridge connects to the portal
       from loopback the portal classified that forwarded value as a LAN caller --
       one forged header walked straight past fileAuth. The caller's entries are
       kept (they are the hops we did not see) and ours goes last, which is the
       position every proxy writes to. */
    const seen = firstXff(req);
    if (seen) {
        const prior = String(headers['x-forwarded-for'] || '').trim();
        headers['x-forwarded-for'] = prior ? (prior + ', ' + seen) : seen;
    }
    const up = http.request({
        host: target.host, port: target.port, path: pathname,
        method: req.method, headers: headers
    }, (upres) => {
        const out = Object.assign({}, upres.headers);
        rewriteLocation(where, out);
        res.writeHead(upres.statusCode || 502, out);
        upres.pipe(res);
    });
    up.on('error', (e) => {
        if (!res.headersSent) {
            res.writeHead(502, { 'content-type': 'application/json', 'cache-control': 'no-store' });
            res.end(JSON.stringify({ ok: false, error: 'bridge upstream: ' + e.message }));
        } else res.destroy();
    });
    req.pipe(up);
}
function denyJSON(res, where) {
    const msg = where.kind === 'local-denied'
        ? 'unknown /local key - use one of: ' + Object.keys(LOCAL).join(', ')
        : 'web token required for this route from the internet';
    res.writeHead(where.kind === 'local-denied' ? 404 : 401,
        { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ ok: false, error: msg,
        send: 'x-web-token header, ?token=, or sara_web_token cookie' }));
}

const server = http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://' + (req.headers.host || 'localhost'));
    if (url.pathname === '/healthz') {
        const local = {};
        for (const k of Object.keys(LOCAL)) local[k] = LOCAL[k].host + ':' + LOCAL[k].port;
        res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        res.end(JSON.stringify({ ok: true, service: 'public-bridge', port: PORT,
            code: CODE.port, portal: PORTAL.port, prefix: PREFIX,
            localPrefix: LOCAL_PREFIX, local: local }));
        return;
    }
    const where = split(req);
    if (where.kind === 'local-denied') { denyJSON(res, where); return; }
    if (isGated(where) && !authorised(req, url)) { denyJSON(res, where); return; }
    proxy(req, res, targetOf(where), where.path, where);
});

server.on('upgrade', (req, socket, head) => {
    const where = split(req);
    const url = new URL(req.url || '/', 'http://' + (req.headers.host || 'localhost'));
    if (where.kind === 'local-denied' || (isGated(where) && !authorised(req, url))) {
        socket.write('HTTP/1.1 401 Unauthorized\r\nContent-Type: text/plain\r\nContent-Length: 24\r\nConnection: close\r\n\r\nweb token required');
        socket.destroy();
        return;
    }
    const target = targetOf(where);
    const headers = Object.assign({}, req.headers);
    headers.host = headers.host || (target.host + ':' + target.port);
    const up = http.request({ host: target.host, port: target.port, path: where.path,
        method: 'GET', headers: headers });
    up.on('upgrade', (upres, upsock, uphead) => {
        socket.write('HTTP/1.1 101 Switching Protocols\r\n');
        for (const k of Object.keys(upres.headers)) {
            const v = upres.headers[k];
            if (Array.isArray(v)) for (const one of v) socket.write(k + ': ' + one + '\r\n');
            else socket.write(k + ': ' + v + '\r\n');
        }
        socket.write('\r\n');
        if (uphead && uphead.length) socket.write(uphead);
        upsock.pipe(socket);
        socket.pipe(upsock);
    });
    up.on('error', () => socket.destroy());
    if (head && head.length) up.write(head);
    up.end();
});

server.listen(PORT, HOST, () => {
    console.log('public-bridge listening ' + HOST + ':' + PORT +
        '  /code -> ' + CODE.port + '  /local/<key> -> allowlist  other -> ' + PORTAL.port);
});