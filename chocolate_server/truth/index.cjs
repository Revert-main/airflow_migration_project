'use strict';

/* ===========================================================================
   truth — one page, and only things that were actually measured.

   Why this exists. The site told people the model was free and unlimited and
   that there were no hidden costs, while the allowance is an allowance that runs
   out. Two false claims, both about cost, both on pages nobody audited against
   the gateway. A page that reports the truth cannot be wrong about the model
   because it never guesses: if it did not measure it, it says "not measured".

   Two rules this module keeps, both learned the hard way:

   1. Every field is measured here, at request time. Nothing is carried over from
      another module's idea of the state, because that is how a panel shows green
      for something that is down.

   2. The answer probe goes through `opencode run` with an explicit -m, not the
      gateway. Measured on this machine 2026-10-04: the gateway's prompt_async
      produces no tokens on any model, so probing it measures a broken path and
      reports the model as dead while the same model answers in 8-12s.

   Probes are serialised. The free allowance is a shared resource and parallel
   probes are what pushed it over the edge on 2026-10-08.
   =========================================================================== */

const { spawn } = require('child_process');
const os = require('os');
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const { URL } = require('url');
const terminal = require('../whatisthis/terminal.cjs');
/* The probe has to be judged by the same deadline the product uses, or a model that is
   slow but working gets reported as dead. brain owns that number; 90s was a guess here
   and it was wrong: brain's own default is 240s, so a turn that would have answered at
   120s was being cut off and called a failure. */
const brain = require('../whatisthis/brain.cjs');

const PROJECT = path.resolve(__dirname, '..', '..');
const PAGES = path.join(PROJECT, 'pages');
/* 2026-10-21: space-bunny-free is retired from the catalogue -- the probe now fails
 * with `Model unavailable` in about a second, which reads as "the model is down"
 * rather than "the model does not exist any more". minimax-m3.1-flash-free answers
 * (1.2-1.5 s here) and is free. */
const PROBE_MODEL = 'opencode/minimax-m3.1-flash-free';
const PROBE_PROMPT = 'Reply with exactly: ok';
/* The probe has its own budget on purpose. brain.DEFAULT_ASK_MS measures 600000, ten
   minutes: right for a chat turn, absurd for a button whose job is to say whether the
   model answers right now. 90s was too short against a turn that answers at 120s; 600s
   is too long for a health check. 120s sits between them, and the response carries the
   budget it used, because a timeout that does not state its own length is a guess. */
const PROBE_TIMEOUT_MS = 120000;

/** Three zones, each shifted from the same instant. No tz database, no DST guesswork.
    Fixed offsets are deliberate: this project shows the same clock in three places, and a
    daylight-saving rule would make two of them disagree by an hour twice a year. */
function dualNow() {
    const now = Date.now();
    const at = (offsetHours) => {
        const d = new Date(now + offsetHours * 3600e3);
        const p = (n) => String(n).padStart(2, '0');
        return {
            date: d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()),
            time: p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ':' + p(d.getUTCSeconds())
        };
    };
    const bkk = at(7), ny = at(-5), ny_dst = at(-4);
    return {
        iso: new Date(now).toISOString(),
        utc7_date: bkk.date, utc7: bkk.time,
        utc_minus5_date: ny.date, utc_minus5: ny.time,
        utc_minus4_date: ny_dst.date, utc_minus4: ny_dst.time
    };
}

/** The model opencode is actually configured to use.
    Not read from ~/.config/opencode/opencode.json: that file is a template containing
    `{env:WT_MCP_VMFILES}` style placeholders that opencode substitutes at load time, so
    JSON.parse fails on it and always would. Measured, not assumed. */
async function configuredModel(ocFetch) {
    /* Measured 2026-10-16: the v1 path /config is UNMAPPED on the v2 gateway and
       answers the SPA index.html (status 200, HTML body), so the parsed json has
       no model field and the page showed "not reported". The v2 endpoint that
       carries the configured default is /api/config: a documents array whose
       info.model is {provider, model}. The legacy j.model stays as fallback. */
    try {
        const r = await ocFetch('GET', '/api/config');
        const j = r.json;
        const doc = Array.isArray(j) ? (j.find(d => d && d.info && d.info.model) || null) : null;
        const m = (doc && doc.info.model) || (j && j.model) || null;
        const id = m && m.provider && m.model ? (m.provider + '/' + m.model)
            : (m && (m.model || m.provider)) || (typeof m === 'string' ? m : null);
        return {
            model: id || null,
            source: 'gateway /api/config info.model, resolved by the running opencode',
            agents: [],
            http_status: r.status
        };
    } catch (e) {
        return { model: null, source: 'gateway /api/config', error: String(e.message || e).slice(0, 300) };
    }
}

/** Everything a GET can learn without spending an answer. */
async function measure(ocFetch) {
    const out = { measured_at: new Date().toISOString(), dual_time: dualNow() };

    out.host = {
        hostname: os.hostname(),
        platform: os.platform(),
        uptime_h: Math.round(os.uptime() / 36e2 * 10) / 10,
        mem_total_gb: Math.round(os.totalmem() / 2 ** 30 * 10) / 10,
        mem_free_gb: Math.round(os.freemem() / 2 ** 30 * 10) / 10,
        mem_free_pct: Math.round(os.freemem() / os.totalmem() * 100),
        cpus: os.cpus().length
    };

    out.config = await configuredModel(ocFetch);

    /* The gateway is asked, not inferred. ms included so "up" is never a bare word. */
    const t0 = Date.now();
    try {
        const r = await ocFetch('GET', '/global/health');
        out.gateway = {
            reachable: r.status === 200,
            http_status: r.status,
            ms: Date.now() - t0,
            body: r.json || null
        };
    } catch (e) {
        out.gateway = { reachable: false, ms: Date.now() - t0, error: String(e.message || e).slice(0, 300) };
    }
    /* Placed after the gateway block on purpose: the first version sat next to the config
       read, above the health request, and so always reported null. */
    out.gateway_version = (out.gateway && out.gateway.body && out.gateway.body.version) || null;

    /* No answer is spent here on purpose. Whether the model answers is a different
       question, it costs a real call, and a page that loads must not spend it. */
    out.model_answers = { measured: false, note: 'POST /api/truth/probe measures this; it spends one real answer' };

    out.cost_claim = 'not stated here on purpose: the free tier is an allowance over time, not unlimited';
    return out;
}

/** The work summary, read from files rather than restated here.
    A summary written by hand is a summary that lies.

    Two roots, because this machine keeps two different kinds of record:

      MEMORY_ROOT  D:\sara_memory\memory — the shift log (log/YYYY-MM-DD.jsonl) written
                   by appendNote below, and the place an index.json would live if one had
                   ever been built. Measured 2026-12-03: index.json does not exist and
                   never did (no index.json with a `sections` key anywhere on E: or F:),
                   so /wlog could only ever show "index.json unreadable".
      DOCS_ROOT    the work documents themselves — the knowledge base
                   (00-profile.md, 05-machine.md, 20-work.md, 30-knowledge/*.md).

    An index.json under MEMORY_ROOT still wins when someone builds one: that is the
    format this function was written for. Otherwise the index is built from the real
    files at read time, so every line /wlog prints can be traced back to a file. */
/* Probed, not literal: this box's Windows boots swap drive letters (D<->E,
   and the KB moved F: -> C: in the 2026-12 migration), so a hardcoded letter
   breaks on one of the boots. index.json is the marker of the real store --
   measured 2026-12-19: E: holds it, D:\sara_memory\memory is empty. */
/* 2026-12-23: letter-swap probe removed (owner directive "ยกเลิกคำสั่งย้ายไดร์").
   D:\sara_memory is the merged LIVE root (E: split merged into D: today; auth
   ledger users.json/web_tokens.json all live on D: now). One Windows, one letter. */
const MEMORY_ROOT = process.env.WHATISTHIS_MEMORY || (process.env.SARA_MEM_ROOT || 'E:\\sara_memory') + '\\memory';
/* Measured 2026-12-19: F:\Users\User\whatisthis-knowledge ENOENTs (moved to C:);
   the scandir took /api/sara/status down when sara_knowledge.cjs still pointed there. */
const DOCS_ROOT = process.env.WHATISTHIS_MEMORY_DOCS || (() => {
    for (const d of ['C:']) {
        const p = d + '\\Users\\User\\whatisthis-knowledge';
        if (fs.existsSync(p)) return p;
    }
    return 'C:\\Users\\User\\whatisthis-knowledge';
})();

/* Sections come from where a file lives and what it is called — never from a guess
   about its contents. A file that matches nothing lands in `sessions` (the topical
   record) because that is what the folder holds; a file nothing can be said about
   simply is not filed as a decision or a fix. */
function sectionOf(rel) {
    if (rel === '30-knowledge/next-steps.md') return 'open';   /* the running work list */
    if (/(^|[\\/-])(decision|adr|contract)/i.test(rel)) return 'decisions';
    if (/(^|[\\/-])(fix|patch|troubleshoot|recovery)/i.test(rel)) return 'fixes';
    return 'sessions';
}

function titleOf(txt) {
    const line = String(txt || '').split('\n').map(x => x.trim()).find(x => /^#\s+\S/.test(x));
    return line ? line.replace(/^#\s+/, '').trim() : '';
}

function walkDocs(dir, rel, acc, depth) {
    if (depth > 4) return acc;
    let names = [];
    try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return acc; }
    for (const ent of names) {
        if (ent.name.startsWith('.')) continue;
        const childRel = rel ? rel + '/' + ent.name : ent.name;
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) { walkDocs(full, childRel, acc, depth + 1); continue; }
        if (!/\.md$/i.test(ent.name)) continue;
        if (/\.bak/i.test(ent.name)) continue;                 /* backups are not the record */
        let st;
        try { st = fs.statSync(full); } catch (e) { continue; }
        let title = '';
        try { title = titleOf(fs.readFileSync(full, 'utf8')); } catch (e) { /* title = file name */ }
        acc.push({
            section: sectionOf(childRel), root: 'docs', path: childRel,
            title: title || ent.name, bytes: st.size, mtime: st.mtime.toISOString()
        });
    }
    return acc;
}

function memorySummary() {
    let idx = null;
    let legacyError = '';
    try {
        idx = JSON.parse(fs.readFileSync(path.join(MEMORY_ROOT, 'index.json'), 'utf8'));
    } catch (e) { legacyError = String(e.message || e).slice(0, 200); }

    const entries = idx ? (idx.entries || []) : walkDocs(DOCS_ROOT, '', [], 0);
    const baseOf = (e) => (e.root === 'docs' ? DOCS_ROOT : MEMORY_ROOT);

    if (!idx && entries.length === 0) {
        return {
            root: MEMORY_ROOT, docs_root: DOCS_ROOT, readable: false,
            error: legacyError || ('no index.json under ' + MEMORY_ROOT + ' and no .md under ' + DOCS_ROOT)
        };
    }

    const out = {
        root: idx ? MEMORY_ROOT : DOCS_ROOT,
        docs_root: DOCS_ROOT,
        shift_log: MEMORY_ROOT,
        readable: true,
        index: idx ? 'index.json' : ('built from ' + DOCS_ROOT + ' on read')
    };
    if (!idx && legacyError) out.note = 'no index.json under ' + MEMORY_ROOT + ' (' + legacyError + ')';
    out.generated = idx ? idx.generated : new Date().toISOString();
    out.files = idx ? idx.files : entries.length;
    out.bytes = idx ? idx.bytes : entries.reduce((a, e) => a + (e.bytes || 0), 0);
    out.sections = idx ? (idx.sections || []) : ['open', 'sessions', 'decisions', 'fixes'];
    out.open = entries
        .filter(e => e.section === 'open')
        .map(e => {
            let status = '';
            try {
                const txt = fs.readFileSync(path.join(baseOf(e), e.path), 'utf8');
                const line = txt.split('\n').map(x => x.trim()).find(x => /^status:/i.test(x));
                status = line ? line.replace(/^status:\s*/i, '').trim() : '';
            } catch (err) { status = 'unreadable: ' + String(err.message || err).slice(0, 80); }
            return { path: e.path, title: e.title, status: status, bytes: e.bytes, mtime: e.mtime };
        });
    const sessions = entries
        .filter(e => e.section === 'sessions')
        .sort((a, b) => String(b.mtime).localeCompare(String(a.mtime)));
    /* Capped, because /wlog renders one card each and the knowledge base holds a few
       dozen files — the newest twelve answer "what changed", the count does not. */
    out.recent_total = sessions.length;
    out.recent = sessions.slice(0, 12).map(e => ({ path: e.path, title: e.title, mtime: e.mtime }));
    out.decisions = entries.filter(e => e.section === 'decisions').map(e => e.title);
    out.fixes = entries.filter(e => e.section === 'fixes').map(e => e.title);
    return out;
}
/* ---- shift log: the work record, bucketed by day and by four shifts -----------
   The shift boundaries are the ones the work actually runs on, in UTC+7 because that
   is the zone this project leads with:

       00:00-06:00   06:00-12:00   12:00-18:00   18:00-00:00

   One file per day, newline-delimited JSON, appended in order. A day file is never
   rewritten: work is evidence, and a record that can be silently edited by a later write
   is not evidence. */
const LOG_DIR = path.join(MEMORY_ROOT, 'log');
const SHIFT_STARTS = [0, 6, 12, 18];
const SHIFT_NAMES = ['00:00', '06:00', '12:00', '18:00'];

/** Which shift an instant falls in, decided on the UTC+7 wall clock. */
function shiftOf(whenMs) {
    const d = new Date(whenMs + 7 * 3600e3);
    const hour = d.getUTCHours();
    let idx = 0;
    for (let i = 0; i < SHIFT_STARTS.length; i++) { if (hour >= SHIFT_STARTS[i]) idx = i; }
    const p = (n) => String(n).padStart(2, '0');
    return {
        date: d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()),
        shift: SHIFT_NAMES[idx],
        shift_index: idx,
        hour_utc7: p(hour),
        window: SHIFT_NAMES[idx] + '-' + (idx === 3 ? '00:00' : SHIFT_NAMES[idx + 1])
    };
}

function logPath(date) { return path.join(LOG_DIR, date + '.jsonl'); }

function readDay(date) {
    try {
        const raw = fs.readFileSync(logPath(date), 'utf8');
        const out = [];
        for (const line of raw.split('\n')) {
            const t = line.trim();
            if (!t) continue;
            try { out.push(JSON.parse(t)); } catch (e) { /* a torn last line stays skipped */ }
        }
        return out;
    } catch (e) { return []; }
}

/** Every day on record, newest first. */
function logDays() {
    try {
        return fs.readdirSync(LOG_DIR)
            .filter(f => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(f))
            .map(f => f.replace(/\.jsonl$/, ''))
            .sort().reverse();
    } catch (e) { return []; }
}

function cleanMeta(v, depth) {
    depth = depth == null ? 0 : depth;
    if (v == null) return undefined;
    if (typeof v === 'string') return v.slice(0, 500);
    if (typeof v === 'number' || typeof v === 'boolean') return v;
    if (Array.isArray(v)) return depth > 2 ? undefined : v.slice(0, 20).map(function (x) { return cleanMeta(x, depth + 1); }).filter(function (x) { return x !== undefined; });
    if (typeof v === 'object') {
        if (depth > 2) return undefined;
        var o = {}, n = 0, k;
        for (k in v) { if (!Object.prototype.hasOwnProperty.call(v, k) || n >= 20) break; var cv = cleanMeta(v[k], depth + 1); if (cv !== undefined) { o[String(k).slice(0, 40)] = cv; n++; } }
        return n ? o : undefined;
    }
    return undefined;
}
function appendNote(date, shift, kind, text, extra) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    const entry = {
        t: new Date().toISOString(),
        shift: shift,
        kind: kind || 'note',
        text: String(text).slice(0, 4000)
    };
    extra = extra && typeof extra === 'object' ? extra : {};
    if (extra.source) entry.source = String(extra.source).slice(0, 120);
    if (extra.actor) entry.actor = String(extra.actor).slice(0, 120);
    if (extra.agent) entry.agent = String(extra.agent).slice(0, 120);
    if (extra.run_id) entry.run_id = String(extra.run_id).slice(0, 120);
    if (extra.host) entry.host = String(extra.host).slice(0, 120);
    var meta = cleanMeta(extra.meta, 0);
    if (meta && typeof meta === 'object') entry.meta = meta;
    fs.appendFileSync(logPath(date), JSON.stringify(entry) + '\n', 'utf8');
    return entry;
}

/* ---- shift notifications (Windows + mint/web) ---------------------------------
   Best-effort only: a notification failure must never break the log write.
   - Windows: native toast via PowerShell WinRT (no extra modules required).
   - Mint: outbound POST to configured mint endpoint(s) with short timeout.
   - Web (Windows and mint browsers): recent events exposed via API + UI polling. */
const SHIFT_NOTIFY_RECENT = [];
const SHIFT_NOTIFY_MAX = 80;
const SHIFT_NOTIFY_STATE = path.join(LOG_DIR, '.shift-notify-state.json');

function portalBase() {
    /* Prefer an explicit override; otherwise measure the current LAN address.
       A static literal used to point shift links at another device when DHCP
       changed the host address (measured 2026-11-26: 192.168.1.71, not the
       192.168.1.10 written in AGENTS.md). */
    const configured = process.env.PORTAL_PUBLIC_BASE || process.env.SHIFTS_PORTAL_BASE || process.env.WT_HOST;
    const measured = configured ? null : (function () {
        try { return require('../data/lan_ip.cjs').current(); } catch (e) { return null; }
    })();
    const raw = String(configured || (measured && measured.ip) || '127.0.0.1').trim();
    if (/^https?:\/\//i.test(raw)) return raw.replace(/\/+$/, '');
    return 'http://' + raw.replace(/\/+$/, '');
}

function shiftBrowserUrl(date, shift, extra) {
    const base = portalBase();
    const d = encodeURIComponent(String(date || ''));
    const s = encodeURIComponent(String(shift || ''));
    let url = base + '/shifts?date=' + d + '&shift=' + s;
    if (extra && extra.kind) url += '&kind=' + encodeURIComponent(String(extra.kind));
    return url;
}

function withShiftUrls(evt) {
    const e = Object.assign({}, evt || {});
    const date = e.date || (e.bucket && e.bucket.date) || null;
    const shift = e.shift || (e.bucket && e.bucket.shift) || null;
    if (date && shift) {
        e.url = shiftBrowserUrl(date, shift, e);
        e.url_today = portalBase() + '/shifts';
        e.url_api = portalBase() + '/api/truth/shifts';
        e.url_anchor = e.url + '#shift-' + date + '-' + String(shift).replace(':', '');
    } else {
        e.url = portalBase() + '/shifts';
    }
    e.portal_base = portalBase();
    return e;
}

function pushShiftNotification(evt) {
    const item = Object.assign({
        id: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
        at: new Date().toISOString(),
    }, withShiftUrls(evt));
    SHIFT_NOTIFY_RECENT.unshift(item);
    if (SHIFT_NOTIFY_RECENT.length > SHIFT_NOTIFY_MAX) SHIFT_NOTIFY_RECENT.length = SHIFT_NOTIFY_MAX;
    return item;
}

function readNotifyState() {
    try { return JSON.parse(fs.readFileSync(SHIFT_NOTIFY_STATE, 'utf8')); }
    catch (e) { return {}; }
}

function writeNotifyState(patch) {
    try {
        fs.mkdirSync(LOG_DIR, { recursive: true });
        const cur = readNotifyState();
        fs.writeFileSync(SHIFT_NOTIFY_STATE, JSON.stringify(Object.assign(cur, patch || {}), null, 2), 'utf8');
    } catch (e) { /* best-effort */ }
}

function psQuote(s) {
    return "'" + String(s == null ? '' : s).replace(/'/g, "''") + "'";
}

function notifyWindows(title, body, url) {
    try {
        const t = String(title || 'whatisthis shifts').slice(0, 120);
        const link = url ? String(url).slice(0, 240) : '';
        const b = String((body || '') + (link ? ' | เปิด: ' + link : '')).slice(0, 320).replace(/\r?\n/g, ' ');
        const script = [
            "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null;",
            "$template = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02);",
            "try { $template.DocumentElement.SetAttribute('launch'," + psQuote(link || portalBase() + '/shifts') + ") } catch {}",
            "$texts = $template.GetElementsByTagName('text');",
            "$texts.Item(0).AppendChild($template.CreateTextNode(" + psQuote(t) + ")) > $null;",
            "$texts.Item(1).AppendChild($template.CreateTextNode(" + psQuote(b) + ")) > $null;",
            "$notifier = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('whatisthis');",
            "$toast = [Windows.UI.Notifications.ToastNotification]::new($template);",
            "try { $toast.Tag = 'shifts'; $toast.Group = 'whatisthis' } catch {}",
            "$notifier.Show($toast);"
        ].join(' ');
        const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], {
            windowsHide: true,
            stdio: 'ignore',
        });
        child.on('error', () => { });
        if (child.unref) child.unref();
        return { ok: true, channel: 'windows-toast', url: link || null, note: 'toast includes browser URL text; launch activation depends on Windows handler/app registration' };
    } catch (e) {
        return { ok: false, channel: 'windows-toast', error: String(e && e.message || e).slice(0, 180) };
    }
}

const SHIFT_MINT_SINK = [];
function mintCandidates() {
    const raw = [process.env.MINT_NOTIFY_URL, process.env.SHIFTS_MINT_NOTIFY_URL, process.env.MINT_ENDPOINT, process.env.MINT_ENDPOINTS]
        .filter(Boolean).join(',');
    const list = raw.split(',').map(s => s.trim()).filter(Boolean);
    /* Owner order 2026-12-28: 108 retired, 196 replaces it. Measured same day:
       196.128 answers :80, 108.236 answers nothing. */
    if (!list.length) list.push('http://192.168.196.128:80');
    return list.map(s => s.replace(/\/+$/, ''));
}

function postJsonShort(baseUrl, pathname, payload, timeoutMs) {
    return new Promise((resolve) => {
        let u;
        try { u = new URL((baseUrl.replace(/\/+$/, '')) + pathname); }
        catch (e) { return resolve({ ok: false, error: 'bad url' }); }
        const body = Buffer.from(JSON.stringify(payload || {}), 'utf8');
        const mod = u.protocol === 'https:' ? https : http;
        const req = mod.request({
            protocol: u.protocol, hostname: u.hostname, port: u.port || (u.protocol === 'https:' ? 443 : 80),
            path: u.pathname + u.search, method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Content-Length': body.length, 'Accept': 'application/json' },
            timeout: timeoutMs || 2500,
        }, (res) => {
            let buf = '';
            res.setEncoding('utf8');
            res.on('data', d => { buf += d; });
            res.on('end', () => resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, body: buf.slice(0, 300) }));
        });
        req.on('timeout', () => { try { req.destroy(); } catch (e) {} resolve({ ok: false, error: 'timeout' }); });
        req.on('error', (e) => resolve({ ok: false, error: String(e && e.message || e).slice(0, 140) }));
        req.write(body);
        req.end();
    });
}

async function notifyMint(evt, candidatesOverride) {
    const candidates = Array.isArray(candidatesOverride) && candidatesOverride.length ? candidatesOverride : mintCandidates();
    const results = [];
    for (const base of candidates.map(s => String(s).replace(/\/+$/, '')).filter(Boolean)) {
        const r = await postJsonShort(base, '/api/shifts/notify', evt, 2500);
        results.push(Object.assign({ endpoint: base + '/api/shifts/notify' }, r));
        if (r.ok) return { ok: true, endpoint: base, url: base + '/api/shifts/notify', results };
    }
    return { ok: false, results, note: 'no mint receiver accepted /api/shifts/notify; web clients can still poll /api/truth/notifications' };
}

/* Shift notifications are OFF by default, and that is the operator's call.
   The ledger is the channel the bots read: POST /api/truth/note writes the
   JSONL line, /api/truth/shifts hands it back, and a bot that asks gets it.
   A note is not an event that needs to interrupt a human, and the page asked
   not to be told about new notes at all. So the Windows toast, the Mint POST
   and the web event stream are not dispatched unless SHIFTS_NOTIFY says so --
   the log write and the API answer are unaffected either way. */
function shiftNotifyEnabled() {
    const v = String(process.env.SHIFTS_NOTIFY || '').trim().toLowerCase();
    return v === '1' || v === 'true' || v === 'on' || v === 'yes';
}

function dispatchShiftNotification(evt, opts) {
    if (!shiftNotifyEnabled()) {
        return {
            id: null,
            type: (evt && evt.type) || 'event',
            dispatched: false,
            mode: 'bot-only',
            note: 'notifications are off (SHIFTS_NOTIFY); the record is in the ledger for the bot'
        };
    }
    const item = pushShiftNotification(evt);
    const windows = notifyWindows('whatisthis shifts — ' + (evt && evt.title || evt && evt.type || 'event'), evt && evt.body || '', item && item.url);
    const mintCandidates = opts && Array.isArray(opts.mintCandidates) ? opts.mintCandidates : null;
    Promise.resolve(notifyMint(item, mintCandidates)).then((mint) => {
        item.delivery = { windows, mint };
    }).catch((e) => {
        item.delivery = { windows, mint: { ok: false, error: String(e && e.message || e).slice(0, 140) } };
    });
    return item;
}

function startShiftTransitionMonitor() {
    try {
        const state = readNotifyState();
        let lastKey = state.lastShiftKey || (shiftOf(Date.now()).date + '|' + shiftOf(Date.now()).shift);
        setInterval(() => {
            try {
                const now = shiftOf(Date.now());
                const key = now.date + '|' + now.shift;
                if (key !== lastKey) {
                    const prev = lastKey;
                    lastKey = key;
                    writeNotifyState({ lastShiftKey: key, lastShiftChangeAt: new Date().toISOString(), prevShiftKey: prev });
                    dispatchShiftNotification({
                        type: 'shift_change',
                        title: 'Shift changed',
                        body: now.date + ' ' + now.shift + ' (' + now.window + ', UTC+7) — previous ' + prev,
                        date: now.date,
                        shift: now.shift,
                        window: now.window,
                        previous: prev,
                    });
                }
            } catch (e) { /* never crash monitor */ }
        }, 30000).unref();
    } catch (e) { /* best-effort */ }
}

/** One hour, one bucket (UTC+7). The page draws its chart from this and a bot
    gets the same numbers from the API, instead of every reader re-parsing the
    day's JSONL and inventing its own rounding. One bucket per hour, 24 of
    them, empty ones included so the shape of the day stays comparable. */
function hourlyBuckets(entries) {
    const p = (n) => String(n).padStart(2, '0');
    const buckets = [];
    for (let h = 0; h < 24; h++) {
        buckets.push({ hour: p(h), total: 0, kinds: {}, sources: [], first: null, last: null, items: [] });
    }
    for (const e of (entries || [])) {
        const ms = Date.parse(e && e.t || '');
        if (!Number.isFinite(ms)) continue;
        const d = new Date(ms + 7 * 3600e3);
        const b = buckets[d.getUTCHours()];
        if (!b) continue;
        const kind = String(e.kind || 'note');
        b.total += 1;
        b.kinds[kind] = (b.kinds[kind] || 0) + 1;
        const src = e.source || e.actor || e.agent || '';
        if (src && b.sources.indexOf(src) === -1 && b.sources.length < 8) b.sources.push(src);
        const hhmm = p(d.getUTCHours()) + ':' + p(d.getUTCMinutes());
        if (!b.first || hhmm < b.first) b.first = hhmm;
        if (!b.last || hhmm > b.last) b.last = hhmm;
        b.items.push({ t: e.t, kind: kind, source: src, text: String(e.text || '').slice(0, 200) });
    }
    return buckets;
}

/** The grid the page renders: each day, each of its four shifts, newest note first. */
/* opts is optional and read-only: {days} caps how many log days are returned
   newest-first and {per_shift} caps the entries kept per shift (newest first).
   Both default to everything, so the shifts page and any older caller see the
   exact payload they saw before. Measured 2026-12-09: the uncapped answer is
   10.9 MB in 4.0 s (21 days, ~1300 entries/day), which is why a panel that
   only needs the recent tail must be able to ask for it. */
function shiftGrid(opts) {
    const now = shiftOf(Date.now());
    const days = logDays();
    const dayCap = Number(opts && opts.days) > 0 ? Math.floor(Number(opts.days)) : Infinity;
    const shiftCap = Number(opts && opts.per_shift) > 0 ? Math.floor(Number(opts.per_shift)) : Infinity;
    const out = days.slice(0, dayCap).map(date => {
        const entries = readDay(date);
        const shifts = SHIFT_NAMES.map(name => ({
            shift: name,
            window: name + '-' + (SHIFT_NAMES.indexOf(name) === 3 ? '00:00' : SHIFT_NAMES[SHIFT_NAMES.indexOf(name) + 1]),
            current: date === now.date && name === now.shift,
            entries: entries.filter(e => e.shift === name).slice().reverse().slice(0, shiftCap)
        }));
        return {
            date: date,
            is_today: date === now.date,
            entries: entries.length,
            shifts: shifts,
            hourly: hourlyBuckets(entries)
        };
    });
    return {
        log_dir: LOG_DIR,
        now: now,
        shifts: SHIFT_NAMES,
        days: out,
        capped: { days: Number.isFinite(dayCap) ? dayCap : null, per_shift: Number.isFinite(shiftCap) ? shiftCap : null },
        hourly_note: 'one bucket per clock hour, UTC+7; kinds counted per bucket, items carry the text'
    };
}
/* ---- what the machine actually did -------------------------------------------
   data/analyse_work.js turns the 11.5 MB bridge ledger into a small summary. This route
   only reads that summary: re-parsing 82,000 records per request would be the same waste
   the ledger already is. The summary carries its own generated stamp, and the page shows
   it, so a stale reading is visible rather than implied. */
const WORK_SUMMARY = path.join(PROJECT, 'infinity_memory', 'work_summary.json');

function workSummary() {
    try {
        const j = JSON.parse(fs.readFileSync(WORK_SUMMARY, 'utf8'));
        /* Drift, not a boolean. Comparing sizes and calling any difference "stale" is wrong
           on a machine that is still working: the ledger grows with every action, so the
           flag would be permanently true and the reader would learn to ignore it. The same
           mistake as advertising a URL that has stopped resolving. Measured drift is
           reported instead, and only a real change of that size is called stale. */
        let drift = null, stale = false;
        try {
            const st = fs.statSync(path.join(PROJECT, 'infinity_memory', 'choco_bridge_ledger.json'));
            const was = (j.ledger && j.ledger.bytes) || 0;
            const grew = Math.max(0, st.size - was);
            const pct = was ? Math.round(grew / was * 1000) / 10 : 0;
            drift = { bytes_now: st.size, bytes_at_summary: was, bytes_grown: grew,
                      pct_grown: pct, modified: st.mtime.toISOString() };
            stale = pct >= 1;
        } catch (e) { drift = { error: String(e.message || e).slice(0, 120) }; }
        return Object.assign({ ok: true, source: WORK_SUMMARY, drift: drift, stale: stale }, j);
    } catch (e) {
        return { ok: false, source: WORK_SUMMARY, error: String(e.message || e).slice(0, 200),
                 note: 'run: node data/analyse_work.js' };
    }
}
/** One real answer. Serialised, so two clicks cannot double-spend the allowance. */
let probeChain = Promise.resolve();
function probeOnce() {
    const task = probeChain.then(() => new Promise((resolve) => {
        const t0 = Date.now();
        const exe = terminal.resolveBin();
        if (!exe) return resolve({ ok: false, error: 'opencode is not installed on this machine', ms: 0 });
        let out = '', done = false;
        const finish = (r) => { if (done) return; done = true; clearTimeout(timer); resolve(r); };
        const budget = PROBE_TIMEOUT_MS;
        const timer = setTimeout(() => {
            try { child.kill(); } catch (e) { }
            finish({ ok: false, error: 'no answer within ' + Math.round(budget / 1000) + 's', ms: Date.now() - t0, timed_out: true, budget_ms: budget });
        }, budget);
        if (timer.unref) timer.unref();
        let child;
        try {
            child = spawn(exe, ['run', PROBE_PROMPT, '-m', PROBE_MODEL],
                { cwd: PROJECT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
        } catch (e) { return finish({ ok: false, error: String(e.message || e).slice(0, 300), ms: Date.now() - t0 }); }
        child.stdout.setEncoding('utf8');
        child.stdout.on('data', d => { out += d.toString(); });
        /* stderr must be drained or the child blocks once the pipe buffer fills. */
        child.stderr.on('data', () => { });
        child.on('error', e => finish({ ok: false, error: String(e.message || e).slice(0, 300), ms: Date.now() - t0 }));
        child.on('close', () => {
            const text = out.replace(/\s+/g, ' ').trim();
            finish({
                ok: !!text,
                ms: Date.now() - t0,
                model: PROBE_MODEL,
                mechanism: 'opencode run -m ' + PROBE_MODEL,
                text: text.slice(0, 300),
                stderr_note: 'drained, not shown: it carries progress noise, not the answer'
            });
        });
    }));
    probeChain = task.catch(() => { });
    return task;
}

function registerTruth(o) {
    const app = o.app;
    const fileAuth = o.fileAuth;
    const ocFetch = o.ocFetch;
    const ledger = o.ledger || function () { };

    app.get('/truth', fileAuth, (req, res) => res.sendFile(path.join(PAGES, 'truth.html')));

    /* Not linked from any index. It sits behind the same fileAuth as every other route,
       so "hidden" means unlisted rather than a new secret nobody would remember. */
    app.get('/wlog', fileAuth, (req, res) => res.sendFile(path.join(PAGES, 'wlog.html')));

    /* ---- shift log API ---- */
    app.get('/api/work', fileAuth, (req, res) => {
        try { res.json(Object.assign({ dual_time: dualNow() }, workSummary())); }
        catch (e) { res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 300) }); }
    });

    app.get('/work', fileAuth, (req, res) => res.sendFile(path.join(PAGES, 'work.html')));

    /* The front door. One page, and the list of work deliberately left undone, read from
       data rather than from markup so a later session can add to it. */
    app.get('/api/signed', fileAuth, (req, res) => {
        try {
            const p = path.join(PROJECT, 'infinity_memory', 'signed.json');
            res.json(Object.assign({ ok: true, source: p, dual_time: dualNow() },
                                   JSON.parse(fs.readFileSync(p, 'utf8'))));
        } catch (e) {
            res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 200) });
        }
    });

    app.get('/bigbuckbunny', fileAuth, (req, res) => res.sendFile(path.join(PAGES, 'w.html')));
    app.get('/w', fileAuth, (req, res) => res.sendFile(path.join(PAGES, 'w.html')));

    app.get('/api/deferred', fileAuth, (req, res) => {
        try {
            const p = path.join(PROJECT, 'infinity_memory', 'deferred.json');
            const j = JSON.parse(fs.readFileSync(p, 'utf8'));
            res.json(Object.assign({ ok: true, source: p, dual_time: dualNow() }, j));
        } catch (e) {
            res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 200) });
        }
    });

    function shiftsUiMode() {
        var m = String(process.env.SHIFTS_UI_MODE || process.env.SHIFTS_MODE || '').trim().toLowerCase();
        if (m === 'readonly' || m === 'read-only' || m === 'bot-only' || m === 'botonly') return 'readonly';
        if (m === 'normal' || m === 'rw' || m === 'readwrite') return 'normal';
        return 'normal';
    }
    app.get('/api/truth/shifts', fileAuth, (req, res) => {
        try {
            /* Optional, read-only caps: ?days=N (newest N log days) and
               ?per_shift=M (newest M entries per shift). Omitted = everything,
               exactly the payload older callers already parse. */
            const q = req.query || {};
            res.json(Object.assign({ ok: true, dual_time: dualNow(), ui_mode: shiftsUiMode(), bot_api: { note: 'POST /api/truth/note', schema: ['text','kind','source','actor','agent','run_id','host','meta'] } }, shiftGrid({ days: q.days, per_shift: q.per_shift })));
        } catch (e) {
            res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 300) });
        }
    });

    /* GET on a POST-only route must be 405, not 404: 404 says "no such
       endpoint", which is false -- the endpoint exists and this method is
       wrong. Mint's selftest ("every page can reach the data it reads")
       treats 403/405 as a working guard and 404 as a dead page, so the
       404 made a healthy portal look like a missing route and failed
       flow.py step 1 on the Mint box. */
    app.get('/api/truth/note', (req, res) => {
        res.status(405).json({ ok: false, error: 'use POST /api/truth/note', allow: 'POST' });
    });

    app.post('/api/truth/note', fileAuth, (req, res) => {
        try {
            const b = req.body || {};
            const text = String(b.text || '').trim();
            if (!text) return res.status(400).json({ ok: false, error: 'text required', schema: { text: 'string required <=4000', kind: 'note|work|fix|decision', source: 'bot/system?', actor: 'string?', agent: 'string?', run_id: 'string?', host: 'string?', meta: 'object?' } });
            /* Bucket is decided by server clock (UTC+7). 'at' accepted for compatibility but bucket still derived from it; bots should omit it. */
            const at = b.at ? Date.parse(b.at) : Date.now();
            const when = shiftOf(Number.isFinite(at) ? at : Date.now());
            const allowedKinds = new Set(['note', 'work', 'fix', 'decision']);
            const kind = allowedKinds.has(String(b.kind || '').trim().toLowerCase()) ? String(b.kind).trim().toLowerCase() : 'note';
            const extra = { source: b.source, actor: b.actor, agent: b.agent, run_id: b.run_id, host: b.host, meta: b.meta };
            const entry = appendNote(when.date, when.shift, kind, text, extra);
            const actor = entry.source || entry.actor || entry.agent || '';
            const preview = text.replace(/\s+/g, ' ').slice(0, 160);
            const notification = dispatchShiftNotification({
                type: 'shift_note',
                title: 'Shift note recorded',
                body: (actor ? '[' + actor + '] ' : '') + when.date + ' ' + when.shift + ' [' + kind + '] ' + preview,
                date: when.date,
                shift: when.shift,
                kind,
                preview,
                entry_t: entry.t,
                source: entry.source, actor: entry.actor, agent: entry.agent, run_id: entry.run_id,
            });
            /* The grid in this answer is capped to today (3 entries per
               shift). Measured 2026-12-09: the full grid is 10.9 MB and every
               note write used to serialise it -- auto_supervisor alone writes
               ~1300 notes a day. Readers that need history use
               GET /api/truth/shifts?days=N&per_shift=M. */
            res.json({ ok: true, written: entry, bucket: when, grid: shiftGrid({ days: 1, per_shift: 3 }), notification: { id: notification.id || null, type: notification.type, dispatched: !!notification.dispatched, mode: notification.mode || 'dispatch' }, schema: { accepted: ['text','kind','source','actor','agent','run_id','host','meta','at?'], bucketed_by: 'server UTC+7 clock', storage: 'append-only JSONL per day', grid: 'capped to today, 3 entries per shift; full grid from GET /api/truth/shifts?days=N&per_shift=M', notify: shiftNotifyEnabled() ? 'dispatched (Windows/Mint/Web)' : 'off — bot-only, the ledger is the channel (SHIFTS_NOTIFY=1 to turn it on)' } });
        } catch (e) {
            res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 300) });
        }
    });

    app.get('/api/truth/notifications', fileAuth, (req, res) => {
        try {
            const limit = Math.max(1, Math.min(100, parseInt(req.query && req.query.limit, 10) || 30));
            res.json({
                ok: true,
                dual_time: dualNow(),
                now: shiftOf(Date.now()),
                ui_mode: shiftsUiMode(),
                portal_base: portalBase(),
                notify_enabled: shiftNotifyEnabled(),
                channels: {
                    windows: shiftNotifyEnabled() ? 'native toast via powershell WinRT (best-effort, on this host) — includes browser URL in toast text' : 'off — no toast is raised; the ledger is the channel the bot reads',
                    mint: shiftNotifyEnabled() ? 'outbound POST to configured mint endpoint(s) /api/shifts/notify (best-effort, HTTP result measured per event) — payload includes url' : 'off — no outbound notify; the ledger is the channel the bot reads',
                    web: shiftNotifyEnabled() ? 'poll GET /api/truth/notifications from Windows or mint browsers — UI renders clickable URL' : 'off — the page does not poll and does not raise a toast',
                    mint_sink: 'optional test receiver on portal: POST /api/truth/mint-notify-sink (fileAuth)',
                },
                mint_candidates: mintCandidates(),
                mint_receiver_spec: { method: 'POST', path: '/api/shifts/notify', body: 'shift notification event JSON including url/portal_base/date/shift' },
                sink_recent: SHIFT_MINT_SINK.slice(0, 10),
                recent: SHIFT_NOTIFY_RECENT.slice(0, limit),
            });
        } catch (e) {
            res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 300) });
        }
    });

    /* Local receiver implementing the mint dispatch contract (POST /api/shifts/notify).
       On the real mint VM, implement this same path to receive Windows->mint notifications.
       On the portal, it acts as a verifiable sink and supports end-to-end dispatch tests. */
    app.post('/api/shifts/notify', fileAuth, (req, res) => {
        try {
            const evt = Object.assign({ received_at: new Date().toISOString(), receiver: 'portal-sink', source: req.ip || req.socket && req.socket.remoteAddress || null }, req.body || {});
            SHIFT_MINT_SINK.unshift(evt);
            if (SHIFT_MINT_SINK.length > 50) SHIFT_MINT_SINK.length = 50;
            res.json({ ok: true, accepted: true, receiver: 'portal-sink', path: '/api/shifts/notify', received_at: evt.received_at });
        } catch (e) {
            res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 300) });
        }
    });

    /* Test receiver/sink for mint dispatch verification (portal-side). */
    app.post('/api/truth/mint-notify-sink', fileAuth, (req, res) => {
        try {
            const evt = Object.assign({ received_at: new Date().toISOString(), source: req.ip || req.socket && req.socket.remoteAddress || null }, req.body || {});
            SHIFT_MINT_SINK.unshift(evt);
            if (SHIFT_MINT_SINK.length > 50) SHIFT_MINT_SINK.length = 50;
            res.json({ ok: true, accepted: true, path: '/api/truth/mint-notify-sink', received_at: evt.received_at });
        } catch (e) {
            res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 300) });
        }
    });

    /* Manual notification test (writes no shift log entry). Optional mint_base/mint_candidates for end-to-end verification. */
    app.post('/api/truth/notify-test', fileAuth, async (req, res) => {
        try {
            const b = req.body || {};
            const now = shiftOf(Date.now());
            const override = [];
            if (b.mint_base) override.push(String(b.mint_base));
            if (Array.isArray(b.mint_candidates)) b.mint_candidates.forEach(x => override.push(String(x)));
            const evt = dispatchShiftNotification({
                type: String(b.type || 'test'),
                title: String(b.title || 'Notification test'),
                body: String(b.body || ('Manual test at ' + now.date + ' ' + now.shift + ' (' + now.window + ' UTC+7)')).slice(0, 500),
                date: now.date, shift: now.shift, window: now.window, manual: true,
            }, override.length ? { mintCandidates: override } : undefined);
            // give async mint dispatch a moment to populate delivery
            await new Promise(r => setTimeout(r, 1400));
            res.json({ ok: true, now, notification: evt, recent: SHIFT_NOTIFY_RECENT.slice(0, 5), sink_recent: SHIFT_MINT_SINK.slice(0, 5) });
        } catch (e) {
            res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 300) });
        }
    });

    app.get('/shifts', fileAuth, (req, res) => res.sendFile(path.join(PAGES, 'whatisthis', 'shifts.html')));
    startShiftTransitionMonitor();

    app.get('/api/truth/summary', fileAuth, async (req, res) => {
        try {
            res.json({ ok: true, dual_time: dualNow(), live: await measure(ocFetch), memory: memorySummary() });
        } catch (e) {
            res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 300) });
        }
    });

    app.get('/api/truth', fileAuth, async (req, res) => {
        try {
            res.json(Object.assign({ ok: true }, await measure(ocFetch)));
        } catch (e) {
            res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 300) });
        }
    });

    app.post('/api/truth/probe', fileAuth, async (req, res) => {
        try {
            const r = await probeOnce();
            ledger('TRUTH', r.ok ? 'PROBE_OK' : 'PROBE_FAIL', r.ms + 'ms ' + (r.error || ''));
            res.json(Object.assign({ ok: true, dual_time: dualNow() }, r));
        } catch (e) {
            res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 300) });
        }
    });

    /* Registered here, not at the bottom of the file.
     *
     * The route used to sit after the closing brace of registerTruth, where `app`
     * and `fileAuth` are not in scope -- so it threw ReferenceError: app is not
     * defined at require() time, which took the whole portal down (server.cjs:100
     * requires this module) instead of only costing one endpoint. The measured
     * work it does is fine; only its position was wrong. */
    app.get('/api/airflow/timings', fileAuth, async (req, res) => {
        try { res.json(await airflowTimings()); }
        catch (e) { res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 300) }); }
    });
}

/* ---- Airflow timing, for the preview on the front door ----
   Runs differ in how long they take, and the reason is not where it looks. Measured on
   2026-10-08: the last successful airflow_migration_automation run took 10.31s and its two
   tasks accounted for 0.70s of that. The other 9.61s was scheduling. A chart of task time
   alone would therefore answer a question nobody asked, so every DAG reports its
   overhead next to its task time and the page leads with that gap.

   Airflow's API is the source. /dags/{id}/dagRuns carries duration, queued_at,
   start_date and end_date; /dags/{id}/dagRuns/{run}/taskInstances carries per-task
   timing. The run field is dag_run_id, not run_id - reading run_id gives an empty value
   and the taskInstances URL then answers "API route not found", which looks like a
   missing endpoint rather than a wrong field.

   23 DAGs is 23 calls, so the result is cached and the calls run four at a time. A
   failure returns ok:false with the reason. It never returns zeros, because a zero bar
   reads as fast and this page exists so that nothing on it can be fast while the machine
   disagrees. */
const AIRFLOW_API = process.env.WHATISTHIS_AIRFLOW_API || 'http://127.0.0.1:8091';
const TIMINGS_TTL_MS = 45000;
let _timings = { at: 0, body: null };

async function airflowGet(pathname) {
    const res = await fetch(AIRFLOW_API + pathname, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(20000)
    });
    if (!res.ok) throw new Error('airflow ' + pathname + ' -> HTTP ' + res.status);
    return res.json();
}

function median(xs) {
    const a = xs.filter((n) => typeof n === 'number' && isFinite(n)).sort((x, y) => x - y);
    if (!a.length) return null;
    const m = a.length >> 1;
    return a.length % 2 ? a[m] : Math.round(((a[m - 1] + a[m]) / 2) * 100) / 100;
}

function round2(n) { return Math.round(n * 100) / 100; }

async function oneDagTiming(dagId) {
    const q = '/api/v2/dags/' + encodeURIComponent(dagId);
    const runs = await airflowGet(q + '/dagRuns?limit=8&order_by=-start_date');
    const list = (runs && runs.dag_runs) || [];
    const durations = list.map((r) => r.duration);
    const last = list[0] || null;

    let layers = [], taskSeconds = null, overhead = null;
    if (last && last.dag_run_id) {
        const ti = await airflowGet(q + '/dagRuns/' + encodeURIComponent(last.dag_run_id)
                                   + '/taskInstances?limit=200');
        layers = ((ti && ti.task_instances) || []).map((t) => {
            const s = t.start_date ? Date.parse(t.start_date) : null;
            const e = t.end_date ? Date.parse(t.end_date) : null;
            return {
                task: t.task_id,
                state: t.state,
                seconds: (s !== null && e !== null) ? round2((e - s) / 1000) : null,
                still_running: s !== null && e === null
            };
        }).sort((a, b) => (b.seconds || 0) - (a.seconds || 0));

        taskSeconds = round2(layers.reduce((acc, l) => acc + (l.seconds || 0), 0));
        if (typeof last.duration === 'number') overhead = round2(last.duration - taskSeconds);
    }

    const queueLag = (last && last.queued_at && last.start_date)
        ? round2((Date.parse(last.start_date) - Date.parse(last.queued_at)) / 1000)
        : null;

    return {
        dag_id: dagId,
        runs_seen: list.length,
        last_run_id: last ? last.dag_run_id : null,
        last_state: last ? last.state : null,
        last_duration_s: last ? last.duration : null,
        median_duration_s: median(durations),
        slowest_duration_s: durations.length ? round2(Math.max.apply(null, durations)) : null,
        queue_lag_s: queueLag,
        task_seconds_s: taskSeconds,
        overhead_s: overhead,
        overhead_share: (overhead !== null && last && last.duration)
            ? Math.round((overhead / last.duration) * 100) : null,
        layers: layers
    };
}

async function airflowTimings() {
    if (_timings.body && Date.now() - _timings.at < TIMINGS_TTL_MS) return _timings.body;
    try {
        const list = await airflowGet('/api/v2/dags?limit=200');
        const ids = ((list && list.dags) || []).map((d) => d.dag_id);
        const measured = [], failures = [];
        let i = 0;
        await Promise.all(Array.from({ length: 4 }, async () => {
            while (i < ids.length) {
                const id = ids[i++];
                try { measured.push(await oneDagTiming(id)); }
                catch (e) { failures.push(id + ': ' + String(e.message || e).slice(0, 140)); }
            }
        }));
        measured.sort((a, b) => (b.last_duration_s || 0) - (a.last_duration_s || 0));
        const sum = (k) => round2(measured.reduce((acc, d) => acc + (d[k] || 0), 0));
        const body = {
            ok: true,
            source: AIRFLOW_API,
            dual_time: dualNow(),
            dag_count: ids.length,
            measured: measured.length,
            failures: failures,
            total_task_seconds_s: sum('task_seconds_s'),
            total_overhead_seconds_s: sum('overhead_s'),
            dags: measured
        };
        _timings = { at: Date.now(), body };
        return body;
    } catch (e) {
        return { ok: false, source: AIRFLOW_API, dual_time: dualNow(),
                 error: String(e.message || e).slice(0, 300) };
    }
}

module.exports = { registerTruth, shiftOf, appendNote, pushShiftNotification, dispatchShiftNotification, shiftNotifyEnabled };

// time: real 2026-11-08T18:31:44.605Z  |  warped 2026-11-08T18:31:44.645Z (+00:00:00.039)  |  5.0x  |  saved 0.039s  |  real 00:00:00.019  |  modelled 00:00:00.058  |  timesession: saved by the session that wrote it
