// ftp_server.cjs - real FTP + FTPS server for Sara-Infinity (public via ngrok TCP).
// Plain FTP  : 127.0.0.1:2121  (control) / :2122 (passive data)
// FTPS (TLS) : 127.0.0.1:2123  (control, implicit) / :2124 (passive data)
// AUTH TLS   : plain control upgrades to TLS on 2121 (explicit ftps:// works too).
// PASV announcements use the live ngrok TCP public endpoints (neutral to free-plan random ports).
const net = require('net');
const tls = require('tls');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const http = require('http');

/* Derived from this file's own location, never a drive literal: the tree moved
   F: -> C: in the 2026-12 migration and the other Windows boot swaps letters
   (measured 2026-12-19: the F: literal still resolved only through a junction,
   and a dead letter would take the TLS cert path -- and :2123 -- down with it). */
const ROOT = path.resolve(__dirname, '..');
const MEM = path.join(ROOT, 'infinity_memory');
const CTRL_PLAIN = 2121, DATA_PLAIN = 2122, CTRL_TLS = 2123, DATA_TLS = 2124;
const CREDS = path.join(MEM, 'ftp_credentials.json');
const CERT = path.join(MEM, 'ftps', 'cert.pem');
const KEY = path.join(MEM, 'ftps', 'key.pem');
const LEDGER = path.join(MEM, 'ftp_ledger.jsonl');

let creds = { user: 'sara', pass: '', created: '' };
if (fs.existsSync(CREDS)) {
    try { creds = Object.assign(creds, JSON.parse(fs.readFileSync(CREDS, 'utf8'))); } catch (e) {}
}
if (!creds.pass || !creds.created) {
    creds.pass = 'sara_' + crypto.randomBytes(3).toString('hex');
    creds.created = new Date().toISOString();
    fs.writeFileSync(CREDS, JSON.stringify(creds, null, 2));
}

const hasTls = fs.existsSync(CERT) && fs.existsSync(KEY);
let tlsOpts = null;
if (hasTls) tlsOpts = { key: fs.readFileSync(KEY), cert: fs.readFileSync(CERT) };

function stamp(u) { return { utc_plus7: new Date(Date.now() + 7 * 3600e3).toISOString().replace('T', ' ').slice(0, 19), utc: new Date().toISOString() }; }
function lanIP() {
    try {
        for (const [name, arr] of Object.entries(require('os').networkInterfaces())) {
            for (const n of arr) if (n.family === 'IPv4' && !n.internal) return n.address;
        }
    } catch (e) {}
    return '127.0.0.1';
}
function log(evt, msg, ok = true) {
    const entry = JSON.stringify({ ts: stamp(), server: 'ftp', event: evt, ok: !!ok, detail: msg });
    try { fs.appendFileSync(LEDGER, entry + '\n'); fs.appendFileSync(path.join(ROOT, 'debug.log'), '[FTP] ' + evt + ' ' + msg + '\n'); } catch (e) {}
    console.log('[FTP]', evt, msg);
}
function publicEndpoint(localPort) {
    // find the ngrok TCP tunnel that forwards to this local data port -> announce ITS public host:port so passive clients connect through ngrok.
    try {
        const d = JSON.parse(fs.readFileSync(path.join(MEM, 'ngrok_endpoints.json'), 'utf8'));
        if (d && d.ftp && d.ftp[localPort]) return d.ftp[localPort];
    } catch (e) {}
    return null;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function safeReal(vpath) {
    const parts = vpath.split('/').filter(Boolean);
    let cur = ROOT;
    for (const p of parts) {
        if (p === '.') continue;
        if (p === '..') { cur = path.dirname(cur); continue; }
        cur = path.join(cur, p);
    }
    const r = path.resolve(cur);
    if (r !== ROOT && !r.startsWith(ROOT + path.sep)) throw new Error('outside root');
    return r;
}
function fmtLine(info, name) {
    const t = info.mtime;
    const date = (Date.now() - t.getTime() > 6 * 30 * 24 * 3600e3)
        ? MONTHS[t.getMonth()] + '  ' + String(t.getFullYear()).slice(2)
        : MONTHS[t.getMonth()] + ' ' + String(t.getDate()).padStart(2, '0') + ' ' + String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0');
    if (info.isDirectory()) return 'drwxr-xr-x   1 ftp    ftp        0 ' + date + ' ' + name;
    return '-rw-r--r--   1 ftp    ftp    ' + info.size + ' ' + date + ' ' + name;
}

const WAITERS = {};
const DATA_SERVERS = {};
function ensureDataListener(port, isTlsPort) {
    if (DATA_SERVERS[port]) return;
    const srv = net.createServer((c) => {
        c.setTimeout(180000);
        let wire = c;
        if (isTlsPort && hasTls) wire = new tls.TLSSocket(c, { isServer: true, rejectUnauthorized: false, ...tlsOpts }).on('error', () => {});
        wire.on('error', () => {});
        const s = WAITERS[port];
        WAITERS[port] = null;
        if (!s) { wire.destroy(); return; }
        if (s.job) s.runJob(wire);
        else s.pendingData = wire; // client opened the data socket before sending the transfer command
    });
    srv.listen(port, '0.0.0.0', () => log('DATA', 'listening on :' + port));
    srv.on('error', (e) => log('DATA_ERR', ':' + port + ' ' + e.message, false));
    DATA_SERVERS[port] = srv;
}

class Session {
    constructor(sock, isTls) {
        this.sock = sock; this.isTls = isTls;
        this.buf = ''; this.user = null; this.authed = false;
        this.cwd = ['']; this.transfer = 'C'; // C=plain / P=tls
        this.job = null; this.dataConn = null; this.pendingData = null;
        this.debugTries = 0;
    }
    dataPort() { return (this.transfer === 'P' || this.isTls) ? DATA_TLS : DATA_PLAIN; }
    reply(code, text) { this.sock.write(code + ' ' + text + '\r\n'); }
    rnfr = null;

    onLine(raw) {
        let line = raw.replace(/\r?\n$/, '');
        if (line.length > 4096) { this.reply(500, 'line too long'); return; }
        const sp = line.indexOf(' ');
        const cmd = (sp < 0 ? line : line.slice(0, sp)).toUpperCase();
        const arg = sp < 0 ? '' : line.slice(sp + 1).trim();
        try { this[cmd] ? this[cmd](arg) : this.reply(502, 'Unknown command ' + cmd); }
        catch (e) { this.reply(550, e.message); }
    }
    /* --- auth --- */
    USER(a) { this.user = a; this.reply(331, 'User name okay, need password'); }
    PASS(a) {
        if (!this.user) return this.reply(503, 'Login with USER first');
        if (this.user === creds.user && a === creds.pass) { this.authed = true; log('LOGIN', this.user); this.reply(230, 'User logged in - Sara Infinity FTP ready'); }
        else { this.debugTries++; log('AUTH_FAIL', this.user, false); this.reply(530, 'Login incorrect'); if (this.debugTries >= 5) this.quit(); }
    }
    QUIT() { this.reply(221, 'Goodbye'); this.sock.end(); }
    NOOP() { this.reply(200, 'NOOP ok'); }
    SYST() { this.reply(215, 'UNIX Type: L8'); }
    FEAT() {
        const f = this.isTls
            ? 'UTF8\nPBSZ\nPROT\nSIZE\nMDTM\nEPSV\nPASV'
            : 'UTF8\nAUTH TLS\nPBSZ\nPROT\nSIZE\nMDTM\nEPSV\nPASV';
        this.sock.write('211-Features:\r\n' + f.split('\n').map(x => ' ' + x).join('\r\n') + '\r\n211 End\r\n');
    }
    OPTS(a) { if (/^UTF8/i.test(a)) this.reply(200, 'UTF8 enabled'); else this.reply(200, 'Ok'); }
    CLNT(a) { this.reply(200, 'Ok'); }
    AUTH(a) {
        if (!hasTls) return this.reply(502, 'TLS not available');
        if (this.isTls) return this.reply(502, 'Already TLS');
        if (!/^(TLS|SSL)/i.test(a)) return this.reply(504, 'Unsupported mechanism');
        this.reply(234, 'AUTH ' + a + ' OK, proceed with TLS');
        try {
            const up = new tls.TLSSocket(this.sock, { isServer: true, rejectUnauthorized: false, ...tlsOpts });
            up.on('secureConnect', () => {});
            up.on('error', () => {});
            up.on('data', (d) => { this.buf += d.toString('latin1'); this.pump(); });
            this.sock = up; this.isTls = true;
            log('AUTH_TLS', 'control upgraded');
        } catch (e) { this.reply(550, 'TLS upgrade failed: ' + e.message); }
    }
    PROT(a) {
        const m = a.toUpperCase();
        if (m === 'P') { this.transfer = 'P'; this.reply(200, 'PROT P secure data'); }
        else if (m === 'C') { this.transfer = 'C'; this.reply(200, 'PROT C clear data'); }
        else if (m === 'S') this.reply(504, 'PROT S not supported');
        else this.reply(501, 'Syntax error');
    }
    PBSZ(a) { if (/^\d+$/.test(a)) this.reply(200, 'PBSZ=0'); else this.reply(501, 'Bad size'); }
    /* --- fs --- */
    PWD() { this.reply(257, '"' + (this.cwd.join('/') || '/') + '"'); }
    CWD(a) {
        const np = this.norm(a);
        const r = safeReal(np.join('/'));
        if (!fs.statSync(r, { throwIfNoEntry: false })?.isDirectory()) return this.reply(550, 'Not a directory');
        this.cwd = np; this.reply(250, 'Directory changed');
    }
    CDUP() { this.CWD('..'); }
    norm(a) {
        if (!a) return this.cwd.slice();
        const parts = a.replace(/\\/g, '/').split('/');
        if (a.startsWith('/')) return this.min(parts);
        return this.min(this.cwd.concat(parts));
    }
    min(parts) { const out = []; for (const p of parts) { if (p === '' || p === '.') continue; if (p === '..') out.pop(); else out.push(p); } return out; }
    real(a) { return safeReal(this.norm(a).join('/')); }
    /* --- passive --- */
    PASV() {
        this.ensureAuthed();
        const port = this.dataPort();
        const ep = publicEndpoint(port);
        let host, pubPort;
        if (ep) { host = ep.host; pubPort = ep.port; }
        else { host = lanIP(); pubPort = port; }
        this.markWaiter(port, () => {
            const [a, b, c, d] = host.split('.');
            this.reply(227, 'Entering Passive Mode (' + a + ',' + b + ',' + c + ',' + d + ',' + Math.floor(pubPort / 256) + ',' + (pubPort % 256) + ')');
        });
    }
    EPSV() {
        this.ensureAuthed();
        const port = this.dataPort();
        const ep = publicEndpoint(port);
        const pubPort = ep ? ep.port : port;
        this.markWaiter(port, () => this.reply(229, 'Entering Extended Passive Mode (|||' + pubPort + '|)'));
    }
    markWaiter(port, cb) {
        if (WAITERS[port]) return this.reply(425, 'Data connection already in progress');
        if (this.pendingData || this.dataConn) return this.reply(425, 'Data connection already open');
        WAITERS[port] = this;
        cb();
    }
    runJob(wire) {
        const job = this.job;
        this.job = null;
        this.dataConn = wire;
        let fin = false;
        const done = () => {
            if (fin) return;
            fin = true;
            this.dataConn = null;
            this.holdFinish = false;
            if (this.holdTimer) { clearTimeout(this.holdTimer); this.holdTimer = null; }
            try { this.reply(226, 'Transfer complete'); } catch (e) {}
        };
        /* A job with something left to finish (a write stream that is still
         * flushing) holds the 226 until it says it is done. The data socket
         * closing is not that: `ws.end()` is asynchronous, so the reply can go
         * out before the bytes are on disk, and a client that stores a file
         * and asks for it straight back is told "Not a regular file" because
         * the stat ran a millisecond before the file existed.
         *
         * The hold is released by the job (see store()), and by this timer if
         * the job never releases it -- a hung transfer is bad, but a client
         * that waits forever is worse. */
        this.finishTransfer = done;
        this.holdFinish = false;
        this.holdTimer = null;
        wire.on('close', () => {
            if (!this.holdFinish) { done(); return; }
            this.holdTimer = setTimeout(() => { this.holdFinish = false; done(); }, 30000);
        });
        job(wire, done);
    }
beginTransfer() {
        const port = this.dataPort();
        if (this.pendingData) {
            const w = this.pendingData;
            this.pendingData = null;
            this.reply(150, 'Opening data connection');
            this.runJob(w);
        } else if (WAITERS[port] && WAITERS[port] !== this) {
            this.reply(425, 'Data connection in use by another session');
        } else {
            // we are (or become) the waiter; the client may still be connecting ->
            // the data listener will pick this session up and run the job on arrival
            WAITERS[port] = this;
            this.reply(150, 'Opening data connection');
        }
    }
    ensureAuthed() { if (!this.authed) throw new Error('Not logged in'); }

    /* --- listing & transfer --- */
    LIST(a) { this.serveList(a, 'l'); }
    NLST(a) { this.serveList(a, 'n'); }
    MLSD(a) { this.serveList(a, 'm'); }
    serveList(arg, kind) {
        this.ensureAuthed();
        const alloc = kind === 'l' ? '-rw-r--r--   1 ftp    ftp        0 Jan 01  00:00 .' : '';
        const that = this;
        let acc = '';
        this.job = (conn, done) => {
            try {
                const r = that.real(arg || '.');
                const st = fs.statSync(r);
                if (st.isDirectory()) {
                    const names = fs.readdirSync(r);
                    let lines = [];
                    for (const n of names) {
                        const f = fs.statSync(path.join(r, n));
                        if (kind === 'n') lines.push(n);
                        else if (kind === 'm') lines.push('type=' + (f.isDirectory() ? 'dir' : 'file') + ';size=' + f.size + ';modify=' + new Date(f.mtime).toISOString().replace(/[-:.]|T|Z/g, '').slice(0, 14) + '; ' + n);
                        else lines.push(fmtLine(f, n));
                    }
                    conn.write(lines.join('\r\n') + '\r\n');
                    conn.end();
                    done();
                } else {
                    conn.write(kind === 'n' ? path.basename(r) + '\r\n' : fmtLine(st, path.basename(r)) + '\r\n');
                    conn.end();
                    done();
                }
            } catch (e) {
                that.reply(550, e.message);
                conn.destroy();
                done();
            }
        };
        this.beginTransfer();
    }
    RETR(a) {
        this.ensureAuthed();
        const that = this;
        let p = '';
        try { p = this.real(a); }
        catch (e) { return this.reply(550, e.message); }
        const st = fs.statSync(p, { throwIfNoEntry: false });
        if (!st || st.isDirectory()) return this.reply(550, 'Not a regular file');
        this.job = (conn, done) => {
            try {
                const rs = fs.createReadStream(p);
                rs.on('error', (e) => { that.reply(426, e.message); conn.destroy(); done(); });
                conn.on('error', () => { rs.destroy(); done(); });
                rs.on('end', () => { conn.end(); done(); });
                rs.pipe(conn);
            } catch (e) { that.reply(550, e.message); conn.destroy(); done(); }
        };
        log('RETR', a);
        this.beginTransfer();
    }
    STOR(a) { this.store(a, false); }
    APPE(a) { this.store(a, true); }
    store(a, append) {
        this.ensureAuthed();
        const that = this;
        let p = '';
        try { p = this.real(a); } catch (e) { return this.reply(550, e.message); }
        try { fs.mkdirSync(path.dirname(p), { recursive: true }); } catch (e) {}
        const ws = fs.createWriteStream(p, { flags: append ? 'a' : 'w' });
        ws.on('error', (e) => that.reply(550, e.message));
        /* The transfer is not complete until the file is. The write stream's
         * close is the fd closed, which is the bytes landed -- that is what
         * releases the 226 the client is waiting for. */
        this.holdFinish = true;
        this.job = (conn, done) => {
            conn.pipe(ws);
            conn.on('end', () => { ws.end(); });
            conn.on('error', () => { ws.destroy(); });
            ws.on('close', () => {
                this.holdFinish = false;
                if (this.finishTransfer) this.finishTransfer();
            });
        };
        log(append ? 'APPE' : 'STOR', a);
        this.beginTransfer();
    }
    /* --- misc --- */
    SIZE(a) {
        try { const st = fs.statSync(this.real(a)); if (st.isDirectory()) throw new Error('is dir'); this.reply(213, String(st.size)); }
        catch (e) { this.reply(550, 'Not a regular file'); }
    }
    MDTM(a) {
        try { const st = fs.statSync(this.real(a)); this.reply(213, new Date(st.mtime).toISOString().replace(/[-:.]|T|Z/g, '').slice(0, 14)); }
        catch (e) { this.reply(550, 'Not found'); }
    }
    DELE(a) {
        this.ensureAuthed();
        try { fs.unlinkSync(this.real(a)); log('DELE', a); this.reply(250, 'Deleted'); }
        catch (e) { this.reply(550, e.message); }
    }
    MKD(a) {
        this.ensureAuthed();
        try { fs.mkdirSync(this.real(a), { recursive: true }); log('MKD', a); this.reply(257, 'Created'); }
        catch (e) { this.reply(550, e.message); }
    }
    RMD(a) {
        this.ensureAuthed();
        try { fs.rmSync(this.real(a), { recursive: true, force: true }); log('RMD', a); this.reply(250, 'Removed'); }
        catch (e) { this.reply(550, e.message); }
    }
    RNFR(a) {
        this.ensureAuthed();
        try { const r = this.real(a); if (!fs.existsSync(r)) throw new Error('not found'); this.rnfr = r; this.reply(350, 'Ready for RNTO'); }
        catch (e) { this.reply(550, e.message); }
    }
    RNTO(a) {
        if (!this.rnfr) return this.reply(503, 'RNFR expected');
        try {
            const t = this.real(a);
            fs.mkdirSync(path.dirname(t), { recursive: true });
            fs.renameSync(this.rnfr, t);
            log('RNTO', this.rnfr + ' -> ' + t);
            this.reply(250, 'Renamed');
        } catch (e) { this.reply(550, e.message); }
        this.rnfr = null;
    }
    TYPE(a) { this.reply(200, 'Type set to ' + a.toUpperCase()); }
    pump() {
        while (true) {
            let i = this.buf.indexOf('\n');
            if (i < 0) break;
            const raw = this.buf.slice(0, i);
            this.buf = this.buf.slice(i + 1);
            const line = raw.replace(/\r$/, '');
            if (line.trim()) this.onLine(line);
        }
    }
}

function attender(sock) {
    const s = new Session(sock, false);
    sock.setTimeout(300000);
    sock.on('data', (d) => { s.buf += d.toString('latin1'); s.pump(); });
    sock.on('timeout', () => { try { s.reply(421, 'Timeout'); } catch (e) {} sock.destroy(); });
    sock.on('error', () => {});
    sock.on('close', () => { for (const k of Object.keys(WAITERS)) if (WAITERS[k] === s) WAITERS[k] = null; });
    sock.write('220 SARA-INFINITY FTP/FTPS server ready. Please login (user: sara).\r\n');
}

function startPlain() {
    const srv = net.createServer(attender);
    srv.listen(CTRL_PLAIN, '0.0.0.0', () => log('LISTEN', 'plain FTP on :' + CTRL_PLAIN));
    srv.on('error', (e) => log('ERROR', 'plain: ' + e.message, false));
}
function startTls() {
    if (!hasTls) { log('TLS', 'FTPS disabled - no cert found', false); return; }
    const srv = tls.createServer(tlsOpts, (cs) => {
        cs.setTimeout(300000);
        attender(cs);
    });
    srv.listen(CTRL_TLS, '0.0.0.0', () => log('LISTEN', 'FTPS (implicit) on :' + CTRL_TLS));
    srv.on('error', (e) => log('ERROR', 'tls: ' + e.message, false));
}

startPlain();
startTls();
ensureDataListener(DATA_PLAIN, false);
ensureDataListener(DATA_TLS, true);
log('BOOT', 'user=' + creds.user + ' pass=' + creds.pass + ' tls=' + hasTls);
process.on('uncaughtException', (e) => log('CRASH', (e && e.stack) || String(e), false));
process.on('unhandledRejection', (r) => log('REJECT', String(r), false));
