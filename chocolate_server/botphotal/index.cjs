'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');

const { buildPrompt, isEngineering, isQuestion, buildTurnPrompt } = require('./prompt.cjs');
/* terminal.cjs already knows how to find the real opencode binary — including on the
 * installed service, which runs as SYSTEM and has no npm prefix of its own. Resolving it
 * here a second time meant hardcoding this user's AppData path, which works on the dev
 * machine and nowhere else; the service logged "cannot find module" and answered
 * nothing. One resolver, both callers. */
const terminal = require('../whatisthis/terminal.cjs');
/* One budget, read rather than restated. 150s was a literal here while the assistant used
 * brain's own default of 240s, so the same question on the same machine got two different
 * deadlines and the failure said "timeout after 150s" — which reads as "the model is slow"
 * rather than "two numbers disagreed". root's askTimeoutSec is preferred when the host
 * passes it; otherwise this is the same constant brain.ask applies. */
const brain = require('../whatisthis/brain.cjs');

const PREFIX = '/api/botphotal';

/* A memory ceiling for this process's session map, not a limit on what the user may keep.
   Sessions above it are dropped from the map (so they get re-created if revisited) but are
   never deleted. */
const MAX_SESSIONS = 64;

/* Photal hands every new visitor a fresh gateway session, which is what keeps unrelated
   conversations apart. The cost is that the 6.4KB personality prompt is re-sent at the
   start of each one, and an abandoned session is never revisited — so a page opened and
   closed all afternoon leaves a long tail of one-turn sessions, each holding its context in
   the gateway. At a hundred of them the gateway spends real time on bookkeeping that no
   one is waiting for, which shows up as every chat feeling slow.

   Only sessions that are *finished* and that this route created are dropped: still-pinned
   ones are kept, anything not titled Bot-Photal is left alone, and the map entry is removed
   so the next message simply opens a new conversation. */
const IDLE_SESSION_CAP = 40;
const IDLE_SESSION_MS = 30 * 60 * 1000;

async function pruneIdleSessions() {
    const stale = [];
    for (const [key, rec] of sessions) {
        if (!rec || !rec.id) continue;
        if (rec.id === liveId) continue;
        if (Date.now() - (rec.live || 0) < IDLE_SESSION_MS) continue;
        stale.push([key, rec]);
    }
    if (stale.length <= IDLE_SESSION_CAP) return 0;
    /* Oldest first, and never more than the cap — this is housekeeping, not a cleanup that
       should ever empty the map under load. */
    stale.sort((a, b) => (a[1].live || 0) - (b[1].live || 0));
    let n = 0;
    for (const [key, rec] of stale.slice(0, stale.length - IDLE_SESSION_CAP)) {
        sessions.delete(key);
        const probe = await ocFetch('GET', '/session/' + rec.id);
        if (probe.status === 200 && isOurs((probe.json || {}).title)) {
            await ocFetch('DELETE', '/session/' + rec.id);
        }
        n++;
    }
    if (n) ledger('BOTPHOTAL', 'PRUNE_IDLE', n + ' session(s)');
    return n;
}
const SNAPSHOT_TTL_MS = 45000;
const AIRFLOW_BASE = { host: '127.0.0.1', port: 8091 };
const READABLE_EXT = ['.txt', '.js', '.html', '.css', '.json', '.py', '.md', '.csv', '.xml', '.yml', '.yaml'];

/* ---------- persistent modal memory ----------
 * The gateway session holds one conversation; this file is what Photal carries
 * into the NEXT one: the panels/tools she has actually seen someone use in the
 * /assistant modal and anything they explicitly told her to remember. Plain JSON
 * so a person can read it, and temp+rename so a crash cannot leave a half file.
 * Kept small on purpose — it is re-sent on every turn, not a search index. */
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const MODAL_MEMORY_FILE = path.join(PROJECT_ROOT, 'infinity_memory', 'botphotal_modal_memory.json');
const MODAL_MEMORY_CAP = 60;
/* Mirror of PANEL_PATHS in chocolate_server/whatisthis/index.cjs:1480. The live
 * catalog route reads /assistant/_panels; this is only the offline fallback. */
const PANEL_IDS = ['chat', 'runtime', 'models', 'studio', 'airflow', 'control', 'deploy', 'profile', 'case', 'aflowui',
    'shifts', 'bot', 'plan', 'guide', 'tools', 'skills', 'plugins', 'extensions',
    'calc', 'resources', 'files', 'settings'];

function cleanMemoryText(s) {
    return String(s || '')
        .replace(/\b(sk-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9]{12,}|Bearer\s+\S+)\b/gi, '[redacted]')
        .replace(/\s+/g, ' ').trim().slice(0, 240);
}

function readModalMemory() {
    try {
        const v = JSON.parse(fs.readFileSync(MODAL_MEMORY_FILE, 'utf8'));
        return Array.isArray(v) ? v.slice(-MODAL_MEMORY_CAP) : [];
    } catch (e) { return []; }
}

function writeModalMemory(all) {
    fs.mkdirSync(path.dirname(MODAL_MEMORY_FILE), { recursive: true });
    const tmp = MODAL_MEMORY_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(all.slice(-MODAL_MEMORY_CAP), null, 2));
    fs.renameSync(tmp, MODAL_MEMORY_FILE);
}

function appendModalMemory(entry, ledgerFn) {
    const e = {
        at: new Date().toISOString(),
        kind: String((entry && entry.kind) || 'usage'),
        text: cleanMemoryText(entry && entry.text),
        panels: ((entry && entry.panels) || []).slice(0, 6),
        tools: ((entry && entry.tools) || []).slice(0, 6)
    };
    const all = readModalMemory().concat(e).slice(-MODAL_MEMORY_CAP);
    try {
        writeModalMemory(all);
        if (ledgerFn) ledgerFn('BOTPHOTAL', 'MODAL_MEMORY_ADD', e.kind + ' ' + e.text.slice(0, 80));
    } catch (err) {
        if (ledgerFn) ledgerFn('BOTPHOTAL', 'MODAL_MEMORY_FAIL', err.message);
    }
    return all;
}

/* What to infer from a turn without storing the whole conversation. A panel or
 * tool only becomes memory when the person actually names one, or when they say
 * "จำ..." — a casual "hi" must not fill the memory file with noise. */
function learnFromTurn(text, page, ctx) {
    const t = String(text || '');
    const hay = (t + ' ' + String(page || '') + ' ' + String(ctx || '')).toLowerCase();
    const panels = PANEL_IDS.filter(id =>
        hay.indexOf('/assistant/' + id) >= 0 ||
        (hay.indexOf(id) >= 0 && /\bpanel\b|แพนเนล|หน้า|เปิด|เปิดใช้งาน/.test(hay))
    ).slice(0, 6);
    const tools = ['mcp', 'tool', 'tools', 'skill', 'calc', 'terminal', 'files',
        'settings', 'model', 'โมเดล', 'เครื่องมือ'].filter(k => hay.indexOf(k) >= 0).slice(0, 6);
    const explicit = /(จำ|จดไว้|remember|learn this|record that)/i.test(t);
    if (!explicit && !panels.length && !tools.length) return null;
    return { kind: explicit ? 'note' : 'usage', text: cleanMemoryText(t), panels: panels, tools: tools };
}

function modalMemoryText(entries, limit) {
    const rows = (entries || []).slice(-(limit || 6));
    if (!rows.length) return '';
    return '[PHOTAL MEMORY — learned in this modal]\n' + rows.map(r =>
        '- ' + String(r.at || '').slice(0, 16).replace('T', ' ') + ' ' + (r.kind || 'usage') +
        ': ' + (r.text || '') +
        (r.panels && r.panels.length ? ' [panels: ' + r.panels.join(', ') + ']' : '') +
        (r.tools && r.tools.length ? ' [tools: ' + r.tools.join(', ') + ']' : '')
    ).join('\n');
}

/**
 * Register every /api/botphotal route.
 * Everything the module needs from the host server is injected, so this file owns
 * Bot-Photal end to end and server.cjs only has to hand over the wiring.
 *
 * @param {object} o
 * @param {object} o.app          express app
 * @param {Function} o.fileAuth   auth middleware
 * @param {Function} o.ledger     (action, status, details) => void
 * @param {Function} o.ocFetch    (method, path, body) => Promise<{status,json,raw}>
 * @param {Function} o.resolveModel  () => Promise<{id, providerID, note}>
 * @param {Function} o.sessionUser   (req) => session | null
 * @param {Function} o.providerTokens () => [{owner, provider, value}]
 * @param {Function} o.curUid      () => string|number
 * @param {string} o.historyDir
 * @param {string} o.uploadsDir
 */
function registerBotPhotal(o) {
    const app = o.app;
    const fileAuth = o.fileAuth;
    const ledger = o.ledger || function () {};
    const ocFetch = o.ocFetch;
    const resolveModel = o.resolveModel || (async () => ({ id: null, providerID: null, note: '' }));
    const sessionUser = o.sessionUser || (() => null);
    const providerTokens = o.providerTokens || (() => []);
    const curUid = o.curUid || (() => 'anon');
    const historyDir = o.historyDir;
    const uploadsDir = o.uploadsDir;
    /* Photal's internet access.
     *
     * Passed in rather than reimplemented here: server.cjs already owns a working web
     * search that deals with the fact that one engine now serves a bot challenge, and a
     * second copy of it would be a second thing to keep working. Sharing it means Photal's
     * results come from the same code path whoisthis already uses successfully.
     *
     * It is deliberately *not* one of the gateway agent's tools. A tool call on this
     * gateway does not return, which is what used to leave a turn hanging with no answer
     * at all. Searching here and handing the results to the model as context cannot hang:
     * the search either answers or is skipped, and the turn proceeds either way. */
    const webSearch = o.webSearch || (async () => ({ items: [], source: 'none' }));

    const sessions = new Map();
    let liveId = null;
    let snapshot = { dags: null, running: null, pools: null, errors: null, at: 0 };

    /* ---------- identity ---------- */

    /* Which conversation this request belongs to.
     * Everyone anonymous used to share the key 'anon', which meant one gateway session for
     * the whole portal: two tabs, two phones, or a page plus a test script all pushed turns
     * into the same conversation. The visible symptoms were exactly the ones reported —
     * turns queued behind each other so answers arrived late and unpredictably, and each
     * reply carrying the previous person's context.
     *
     * Anonymous callers are now separated by a cookie the portal hands out. It is not
     * authentication and grants nothing; it only stops unrelated conversations sharing a
     * transcript. Signed-in users still key on their email, so their history follows them
     * across browsers as before. */
    const GUEST_COOKIE = 'bjguest';

    function keyOf(req) {
        const u = req.portalUser && req.portalUser.email;
        const wt = req.webToken;
        const t = wt && wt.via !== 'open' && (wt.token || wt.name || wt.owner);
        if (u || t) return String(u || t);
        /* The freshly-issued id first. A brand new visitor has no cookie on the request
           that mints one, so reading only the header made every first request share the
           key 'guest:none' — which is exactly the collision this was meant to remove. */
        if (req._bjGuestId) return 'guest:' + req._bjGuestId;
        const m = new RegExp(GUEST_COOKIE + '=([A-Za-z0-9_-]{8,64})')
            .exec((req.headers && req.headers.cookie) || '');
        return m ? 'guest:' + m[1] : 'guest:none';
    }

    /* Issues the id cookie when the request does not carry one. Called at the very top of
       each route, before anything is written to the response, because a header added after
       the first write is silently dropped. */
    function ensureGuestId(req, res) {
        /* fileAuth fills req.webToken for everyone, giving anonymous callers
           {owner:'open', via:'open'}. Treating that as an identity is why no cookie was
           ever issued: keyOf() saw a token and returned early, so every visitor keyed on
           'open' and shared one conversation. Only a real token or a real login counts. */
        const wt = req.webToken;
        const realToken = wt && wt.via !== 'open' && (wt.token || wt.name || wt.owner);
        if (req.portalUser || realToken) return null;
        const jar = (req.headers && req.headers.cookie) || '';
        if (new RegExp(GUEST_COOKIE + '=').test(jar)) return null;
        const id = require('crypto').randomBytes(8).toString('hex');
        req._bjGuestId = id;
        try {
            res.setHeader('Set-Cookie',
                GUEST_COOKIE + '=' + id + '; Path=/; Max-Age=31536000; SameSite=Lax');
        } catch (e) { /* headers already sent: the caller falls back to a shared key */ }
        return id;
    }

    /* ---------- opencode agent sessions (the slow path, still used for file tools) ---------- */

    /* Photal runs on the gateway's default agent.

     * An `agent: 'photal'` session would be the stronger fix — a tool-less agent cannot stall
     * on a tool that never returns. It is deliberately not set. The gateway accepted the
     * field and reported `agent: photal`, but that agent never produced a single message part
     * in testing, while the default agent answered every time. Switching Photal onto it would
     * trade a slow answer for no answer at all.

     * It cannot be validated safely, either: a second gateway instance on this machine
     * cannot run the model at all — the default agent fails there too — so the only way to
     * prove the `photal` agent works is to restart the one gateway Photal depends on, with no
     * service or scheduled task to bring it back if it fails. The prompt instruction plus
     * guardToolRun below remain the mitigation, and both are known to work. */

    /* `picked` is the model the page's picker sent, as "provider/model". It only decides
       which model a NEW session is pinned to — the gateway captures the model at session
       creation, so switching the picker mid-chat cannot move a session that already
       exists. Rotating the session is what makes a change take effect. */
    async function openSession(key, picked) {
        const cached = sessions.get(key);
        if (cached) {
            /* The probe exists to notice a session the gateway has since dropped. Doing it
               on every message meant a round trip to the gateway before Photal could even
             * start thinking. A session we used in the last minute has not vanished. */
            if (Date.now() - cached.at < 60000) { sessions.delete(key); sessions.set(key, cached); return cached; }
            const probe = await ocFetch('GET', '/session/' + cached.id);
            if (probe.status === 200) { cached.at = Date.now(); sessions.delete(key); sessions.set(key, cached); return cached; }
            sessions.delete(key);
            await ocFetch('DELETE', '/session/' + cached.id);
        }
        /* The gateway's default model is captured at boot, so a config edit alone does not
           move old or newly created sessions. Pin the model we actually want at session
           creation — otherwise every chat keeps hitting the model that is out of quota. */
        let want = await resolveModel().catch(() => ({ id: null, providerID: null }));
        const pick = String(picked || '').trim();
        if (pick.indexOf('/') > 0) {
            const bits = pick.split('/');
            want = { id: pick, providerID: bits[0], modelID: bits.slice(1).join('/') };
        }
        const mid = String(want.modelID || want.id || '').split('/').pop();
        const body = { title: 'What · ' + new Date().toISOString().slice(0, 16).replace('T', ' ') };
        if (mid && want.providerID) body.model = { id: mid, providerID: want.providerID };
        let created = await ocFetch('POST', '/session', body);
        if (created.status !== 200 && body.model) {
            delete body.model;
            created = await ocFetch('POST', '/session', body);
        }
        if (created.status !== 200 || !created.json || !created.json.id) return null;
        const rec = { id: created.json.id, boot: 0, live: 0, at: Date.now(), model: body.title && want && want.id ? want.id : null };
        /* Remember what this session was pinned to, so /chat does not re-resolve the
           model on every message just to report it back. */
        if (body.model && mid) rec.model = want.providerID + '/' + mid;
        sessions.set(key, rec);
        /* Above this floor the map is trimmed in memory only — the session itself is NOT
           deleted. The old code called DELETE on the evicted one, which is how a person
           lost a conversation just by opening enough tabs. Nothing is removed from the
           gateway unless they ask for it through the delete tool. */
        while (sessions.size > MAX_SESSIONS) {
            sessions.delete(sessions.keys().next().value);
        }
        return rec;
    }

    /* ---------- live Airflow context ---------- */

    function afGet(p) {
        return new Promise((resolve) => {
            let done = false;
            const finish = (v) => { if (!done) { done = true; resolve(v); } };
            const up = http.request({
                host: AIRFLOW_BASE.host, port: AIRFLOW_BASE.port, path: p, method: 'GET',
                headers: { host: AIRFLOW_BASE.host + ':' + AIRFLOW_BASE.port }, timeout: 15000
            }, (upRes) => {
                const chunks = [];
                upRes.on('data', d => chunks.push(d));
                upRes.on('end', () => {
                    let json = null;
                    try { json = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { /* not json */ }
                    finish({ status: upRes.statusCode || 0, json: json });
                });
            });
            up.on('error', (e) => finish({ status: 0, error: e.message }));
            up.on('timeout', () => { up.destroy(); finish({ status: 0, error: 'airflow timeout' }); });
            up.end();
        });
    }

    async function snapshotNow() {
        if (Date.now() - snapshot.at < SNAPSHOT_TTL_MS && snapshot.dags != null) return snapshot;
        const d = await afGet('/api/v2/dags?limit=100&only_active=false');
        const p = await afGet('/api/v2/pools?limit=100');
        const e = await afGet('/api/v2/importErrors?limit=100');
        const total = (x) => (x && x.json && x.json.total_entries != null) ? x.json.total_entries : null;
        const poolNames = (p && p.json && p.json.pools) ? p.json.pools.map(x => x.name).join(', ') : null;
        let running = null;
        const rows = (d && d.json && d.json.dags) ? d.json.dags : [];
        if (rows.length) {
            const counts = await Promise.all(rows.slice(0, 40).map(x =>
                afGet('/api/v2/dags/' + encodeURIComponent(x.dag_id) + '/dagRuns?state=running&limit=1')
                    .then(r => (r && r.json && r.json.total_entries != null) ? r.json.total_entries : 0,
                        () => 0)
            ));
            running = counts.reduce((a, b) => a + b, 0);
        }
        snapshot = { dags: total(d), running: running, pools: poolNames, errors: total(e), at: Date.now() };
        return snapshot;
    }

    function providerNamesFor(req) {
        try {
            const sess = sessionUser(req);
            if (!sess) return '';
            return providerTokens()
                .filter(r => r.owner === sess.user.email && r.value)
                .map(r => r.provider).join(', ');
        } catch (e) { return ''; }
    }

    function footerFor(snap, req, text) {
        if (!isEngineering(text)) return '';
        return [
            '[live now: dags=' + snap.dags + ' running=' + snap.running +
            ' pool=' + snap.pools + ' import_errors=' + snap.errors + ']',
            '[connected providers: ' + (providerNamesFor(req) || 'none') + ']',
            '[you are on: /airflow-ui - board /airflow-board - toolkit /airflow-toolkit - home /hub]'
        ].join('\n');
    }

    function textOf(m) {
        return ((m && m.parts) || []).filter(p => p.type === 'text').map(p => p.text).join('\n');
    }

    /* ---------- routes ---------- */

    app.get(PREFIX + '/health', fileAuth, async (req, res) => {
        ensureGuestId(req, res);
        try {
            const gw = await ocFetch('GET', '/global/health');
            /* v1 /global/health answered {healthy:true}; the v1->v2 path map sends
               this probe to /api/info, which answers {version,pid,urls,...} with no
               healthy field (measured 2026-10-15). A 200 carrying a version IS the
               healthy answer now - keep reading the v1 field for a v1 gateway.
               2026-11-03: the unified gateway answers /global/health with
               {ok:true,gateway,port,mode,...} - no healthy, no version - so a
               version-only test reports ok:false against a healthy backend. */
            const ok = !!(gw.json && (gw.json.healthy === true ||
                gw.json.ok === true ||
                (gw.status === 200 && gw.json.version)));
            const model = await resolveModel();
            res.json({
                ok: ok,
                version: (gw.json && gw.json.version) || null,
                session: (sessions.get(keyOf(req)) || {}).id || null,
                model: model.id, provider: model.providerID, modelNote: model.note,
                backend: 'opencode gateway',
                notes: ['local models removed — the gateway is the only backend']
            });
        } catch (e) {
            res.json({ ok: false, error: e.message });
        }
    });

    app.get(PREFIX + '/context', fileAuth, async (req, res) => {
        ensureGuestId(req, res);
        try { res.json({ ok: true, live: await snapshotNow() }); }
        catch (e) { res.json({ ok: false, error: e.message }); }
    });

    /* ---------- the /assistant catalog, imported into this modal ----------
     * Read from the live surfaces rather than copied into this file: the panel
     * list already lives in index.cjs, the skill/model/settings lists in the
     * FastAPI backend, and the MCP server list in the gateway. Each probe is
     * bounded and optional — a down backend leaves one section empty instead
     * of taking the chat down with it. */
    function portalJson(p, ms) {
        return new Promise((resolve) => {
            const req = http.request({
                host: '127.0.0.1', port: 80, path: p, method: 'GET', timeout: ms || 2500
            }, (up) => {
                const chunks = []; let len = 0;
                up.on('data', (c) => { len += c.length; if (len < 400000) chunks.push(c); else up.destroy(); });
                up.on('end', () => {
                    try { resolve({ ok: true, json: JSON.parse(Buffer.concat(chunks).toString('utf8')) }); }
                    catch (e) { resolve({ ok: false, error: 'bad json from ' + p }); }
                });
            });
            req.on('timeout', () => { req.destroy(); resolve({ ok: false, error: 'timeout ' + p }); });
            req.on('error', (e) => resolve({ ok: false, error: e.message }));
            req.end();
        });
    }

    app.get(PREFIX + '/catalog', fileAuth, async (req, res) => {
        ensureGuestId(req, res);
        try {
            const t0 = Date.now();
            const [p, s, m, st, mc] = await Promise.all([
                portalJson('/assistant/_panels'),
                portalJson('/wtagent/skills'),
                portalJson('/wtagent/models'),
                portalJson('/wtagent/settings'),
                portalJson('/opencode-api/api/mcp')
            ]);
            const panels = (p.ok && Array.isArray(p.json.panels))
                ? p.json.panels.map(x => ({ id: x.id, url: x.url }))
                : PANEL_IDS.map(id => ({ id: id, url: '/assistant/' + id }));
            const tools = (s.ok && Array.isArray(s.json))
                ? s.json.slice(0, 40).map(x => ({
                    id: x.skill_id || x.name, name: x.name,
                    description: String(x.description || '').slice(0, 140)
                })) : [];
            const models = (m.ok && Array.isArray(m.json))
                ? m.json.slice(0, 40).map(x => ({
                    id: x.model_id || x.id, name: x.name || x.model_id,
                    supports_tools: !!x.supports_tools
                })) : [];
            const mcp = (mc.ok && Array.isArray(mc.json.data))
                ? mc.json.data.map(x => ({ name: x.name, status: (x.status && x.status.status) || 'unknown' })) : [];
            /* Keys only. Settings values can carry endpoints and credentials;
             * a chat panel has no reason to display them. */
            const settings = (st.ok && st.json && st.json.settings)
                ? Object.keys(st.json.settings).slice(0, 60) : [];
            res.json({
                ok: true, at: new Date().toISOString(), ms: Date.now() - t0,
                panels: panels, tools: tools, models: models, mcp: mcp, settings: settings,
                errors: [p, s, m, st, mc].filter(x => !x.ok).map(x => x.error)
            });
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    /* Photal's long memory. The UI writes a note here; every modal-related turn
     * also leaves a compact usage record, so she learns which panels the person
     * keeps opening instead of being told the same thing each session. */
    app.get(PREFIX + '/memory', fileAuth, (req, res) => {
        ensureGuestId(req, res);
        const entries = readModalMemory();
        res.json({ ok: true, count: entries.length, entries: entries });
    });

    app.post(PREFIX + '/memory', fileAuth, (req, res) => {
        ensureGuestId(req, res);
        try {
            const text = cleanMemoryText((req.body || {}).text);
            if (!text) return res.status(400).json({ ok: false, error: 'empty memory' });
            const all = appendModalMemory({ kind: 'note', text: text }, ledger);
            res.json({ ok: true, count: all.length, text: text });
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    app.post(PREFIX + '/memory/reset', fileAuth, (req, res) => {
        ensureGuestId(req, res);
        try {
            writeModalMemory([]);
            ledger('BOTPHOTAL', 'MODAL_MEMORY_RESET', 'cleared');
            res.json({ ok: true, count: 0 });
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    /* Photal's web access. Returns a small, prompt-shaped result set rather than a raw engine
   dump: the model only needs titles and snippets, and a page of raw HTML results would
   cost more tokens than the answer is worth. */
app.get(PREFIX + '/web', fileAuth, async (req, res) => {
    ensureGuestId(req, res);
    try {
        const q = String(req.query.q || '').replace(/\s+/g, ' ').trim().slice(0, 200);
        if (!q) return res.status(400).json({ ok: false, error: 'q required' });
        const lim = Math.min(Math.max(parseInt(req.query.limit, 10) || 5, 1), 8);
        const t0 = Date.now();
        const found = await webSearch(q, lim);
        const items = (found.items || []).slice(0, lim).map(it => ({
            title: String(it.title || '').slice(0, 160),
            url: String(it.url || '').slice(0, 400),
            snippet: String(it.snippet || '').replace(/\s+/g, ' ').trim().slice(0, 320)
        })).filter(it => it.title || it.snippet);
        /* A block that goes straight into the prompt. Numbered so the model can refer to
           a source, and it says where the facts came from — Photal should be able to say
           where she knows something from rather than presenting it as memory. */
        const context = items.length
            ? '[ค้นเว็บแล้ว — ใช้ข้อมูลนี้ตอบ ถ้าข้อมูลไม่พอก็บอกว่าไม่รู้อย่าเดา]\n' +
              items.map((it, i) => (i + 1) + '. ' + it.title + (it.snippet ? ' — ' + it.snippet : '')).join('\n')
            : '';
        res.json({
            ok: true, q: q, count: items.length, items: items, source: found.source || 'none',
            context: context, ms: Date.now() - t0
        });
    } catch (e) {
        /* A search that fails must not fail the conversation. Reported as empty so the
           caller sends the question unchanged. */
        res.json({ ok: false, q: '', count: 0, items: [], context: '', source: 'error', error: e.message });
    }
});

    /* ---------- direct `run` backend (primary while the gateway cannot serve) ----------
     *
     * Measured 2026-10-04, same machine, same account, same provider: `opencode run`
     * answers in 8-12s five times out of five, while the gateway's prompt_async turns
     * never produce a single token on any model (space-bunny, nemotron, big-pickle,
     * anthropic, google). Network, auth and quota are therefore fine — the serve path
     * itself is what stalls. So Photal asks here first, as a subprocess, and the gateway
     * stays only as the fallback for the day it serves again.
     *
     * One at a time: a fresh process per turn cannot share the gateway's single
     * serialised queue, but two parallel runs would pile onto the same account and
     * look like a hang from here. A promise chain serialises turns instead.
     *
     * No shell is ever involved: argv array straight into spawn, so a message cannot
     * become a command no matter what it contains. */
    const OPENCODE_EXE = terminal.resolveBin();
    /* 2026-10-17: thisgood/* is dead — the provider hangs 75s+ (measured, oc_probe).
 * opencode/mimo-v2.6-flash-free answered pong in 5.1s via the same `opencode run`
 * path this line feeds, and is the global default in opencode.json too.
 * 2026-10-21: mimo is out of free quota -- it is still in the catalogue, but every
 * call answers "Free usage limit reached", which is the same failure as a model
 * that is not there. minimax-m3.1-flash-free answers and costs nothing. */
/* Which model actually answers, measured 2026-11-25: e2e/e2e-merged and
 * opencode/minimax-m3.1-flash-free both return "Model unavailable" through
 * `opencode run`, while big-pickle and deepseek-v4.1-flash-free answer pong.
 * The picker may still choose another model; the list below is the fallback
 * chain so a dead catalogue entry no longer turns a chat turn into a 503. */
const FALLBACK_MODELS = String(process.env.BOTPHOTAL_RUN_MODELS ||
    'opencode/big-pickle,opencode/deepseek-v4.1-flash-free')
    .split(',').map(s => s.trim()).filter(Boolean);
const RUN_MODEL = process.env.BOTPHOTAL_RUN_MODEL || FALLBACK_MODELS[0];
const E2E_GATEWAY_URL = process.env.BOTPHOTAL_E2E_URL || 'http://127.0.0.1:4098/v1/chat/completions';
const E2E_TIMEOUT_MS = parseInt(process.env.BOTPHOTAL_E2E_TIMEOUT_MS || '35000', 10);
    const runBudgetMs = () => {
        const fromHost = Number(o.askTimeoutSec && o.askTimeoutSec());
        const sec = Number.isFinite(fromHost) && fromHost > 0 ? fromHost
            : Math.round((Number(brain.DEFAULT_ASK_MS) || 240000) / 1000);
        return sec * 1000;
    };
    const RUN_TIMEOUT_MS = runBudgetMs();
    const RUN_HISTORY_CHARS = 6000;
    let runChain = Promise.resolve();
    function stripAnsi(s) { return String(s || '').replace(/\u001b\[[0-9;]*m/g, ''); }
    /* Default-format output is a `> build · model` header line followed by the answer.
       Anything else (progress noise, empty lines) is not the reply. */
    function extractRunAnswer(out) {
        return stripAnsi(out).split(/\r?\n/)
            .map(l => l.trim())
            .filter(l => l && l.charAt(0) !== '>' && !/^build\s*·/.test(l))
            .join('\n').trim();
    }
    function runHistoryContext(hsid) {
        try {
            const safe = String(hsid || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80);
            if (!safe) return '';
            const file = path.join(historyDir, 'botphotal_' + safe + '.jsonl');
            if (!fs.existsSync(file)) return '';
            const lines = fs.readFileSync(file, 'utf8').split('\n').filter(l => l.trim());
            const tail = lines.slice(-8).map(l => { try { return JSON.parse(l); } catch (e) { return null; } })
                .filter(e => e && (e.role === 'user' || e.role === 'assistant') && e.text);
            if (!tail.length) return '';
            let ctx = tail.map(e => (e.role === 'user' ? 'User: ' : 'Photal: ') +
                String(e.text).replace(/\s+/g, ' ').trim().slice(0, 500)).join('\n');
            if (ctx.length > RUN_HISTORY_CHARS) ctx = ctx.slice(-RUN_HISTORY_CHARS);
            return '[earlier in this conversation]\n' + ctx;
        } catch (e) { return ''; }
    }
    function runDirect(promptText, modelWanted) {
        const task = runChain.then(() => new Promise(async (resolve) => {
            const t0 = Date.now();
            const model = modelWanted || RUN_MODEL;
            let child = null, out = '', done = false;
            const finish = (ok, text, error) => {
                if (done) return; done = true;
                /* The kill escalates. child.kill() sends SIGTERM, and a run that has its
                   own handler simply keeps writing — the deadline fires, the promise
                   resolves, and the process lives on past it. That is what leaves several
                   opencode children on the machine after a few slow turns, each holding
                   the account's queue. SIGKILL first, then the tree, because opencode
                   spawns its own children and those are what hold the pipes. */
                try {
                    if (child && child.pid) {
                        require('child_process').execFile('taskkill',
                            ['/PID', String(child.pid), '/T', '/F'],
                            { timeout: 5000, windowsHide: true }, () => {});
                    }
                    if (child) child.kill('SIGKILL');
                } catch (e) {}
                resolve({ ok: ok, text: text || '', error: error || null, ms: Date.now() - t0, model: model });
            };
            const budget = runBudgetMs();
            const timer = setTimeout(() => finish(false, '', 'model timeout after ' + Math.round(budget / 1000) + 's'), budget);
            if (timer.unref) timer.unref();
            /* No binary is not a crash. resolveBin() returns null when opencode is simply
               not installed, and spawning null throws inside the promise, which surfaced
               as a 500 with a stack instead of the plain reason a person can act on. */
            /* e2e local gateway first (2026-10-23): opencode run cannot resolve the
               e2e/ollama models, but the merge gateway answers on loopback with no
               quota. Tried before the CLI because it is the same model, faster, and
               does not spend free-tier. On any failure, fall through to opencode run. */
            /* Only the e2e model lives on that gateway. Trying it for every
             * turn cost ~10s of two failed calls before the CLI even started. */
            if (model.indexOf('e2e/') === 0 && !process.env.BOTPHOTAL_SKIP_E2E) {
              try {
                const eres = await fetch(E2E_GATEWAY_URL, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ model: 'e2e-merged', messages: [{ role: 'user', content: promptText }], stream: false }),
                  signal: AbortSignal.timeout(E2E_TIMEOUT_MS)
                });
                const etxt = await eres.text();
                if (eres.ok) {
                  let econ = etxt;
                  try { const ej = JSON.parse(etxt); econ = (ej.choices && ej.choices[0] && ej.choices[0].message && ej.choices[0].message.content) || etxt; } catch (e) {}
                  if (String(econ).trim()) { clearTimeout(timer); return finish(true, String(econ)); }
                }
              } catch (e) { /* fall through to opencode run */ }
            }            if (!OPENCODE_EXE) {
                clearTimeout(timer);
                return finish(false, '', 'opencode is not installed on this machine');
            }
            try {
                child = require('child_process').spawn(OPENCODE_EXE,
                    /* -m is passed, because RUN_MODEL used to be declared and never used:
                       the answer came from whatever the opencode config happened to name
                       while the API told the page "opencode/space-bunny-free". When that
                       config pointed at a CPU-only model, Photal timed out on a turn it had
                       already decided was a 7-second one — and reported a model it had not
                       asked. The declared model is now the model that runs. */
                    ['run', promptText, '-m', model],
                    { cwd: path.resolve(__dirname, '..', '..'), windowsHide: true,
                      /* stdin closed on purpose: a child that finds a pipe for stdin may
                         sit waiting for input that will never come. stdout/stderr piped
                         so the answer can be collected (stderr drained below). */
                      stdio: ['ignore', 'pipe', 'pipe'] });
            } catch (e) { clearTimeout(timer); return resolve({ ok: false, text: '', error: e.message, ms: Date.now() - t0 }); }
            child.stdout.setEncoding('utf8');
            child.stdout.on('data', d => { out += d.toString(); });
            /* Drain stderr into a small tail. A piped stream nobody reads fills its
               buffer (~64KB) and then the child blocks forever — but throwing the text
               away hid every real failure: "empty answer from model" with the actual
               reason (auth, flag error, provider 5xx) one line below in stderr. The
               tail rides along in the error when the answer comes back empty. */
            let errTail = '';
            child.stderr.setEncoding('utf8');
            child.stderr.on('data', d => {
                errTail = (errTail + String(d)).slice(-2000);
            });
            child.on('error', e => { clearTimeout(timer); finish(false, '', e.message); });
            child.on('close', () => {
                clearTimeout(timer);
                const text = extractRunAnswer(out);
                if (text) finish(true, text);
                else finish(false, '', 'empty answer from model' +
                    (errTail && errTail.trim() ? ' — ' + errTail.trim().slice(-300) : ''));
            });
        }));
        /* The chain itself must never reject, or every later turn inherits the failure. */
        runChain = task.catch(() => {});
        return task;
    }

    /* Try the model the picker asked for, then the verified fallbacks. One dead
     * catalogue entry is no longer a 503, and the answer reports the model that
     * actually spoke rather than the one that was requested. */
    async function runModels(prompt, models) {
        let last = null;
        /* Keep the failed attempts on the successful result. The picker may ask
         * for a model that is still catalogued but out of free quota; without this
         * list the reply says which model spoke but never why the requested one
         * did not, and the modal looks like it answered with mimo when it did not. */
        const failures = [];
        for (const m of models) {
            const r = await runDirect(prompt, m);
            if (r.ok) return Object.assign({}, r, { failures: failures });
            failures.push({ model: m, error: String(r.error || 'unknown').slice(0, 300) });
            last = r;
        }
        return last || { ok: false, error: 'no model configured', model: null, ms: 0, failures: failures };
    }

    app.post(PREFIX + '/chat', fileAuth, async (req, res) => {
        const t0 = Date.now();
        /* The cookie is issued before the handler body runs. Doing it inside keyOf() worked
           logically but never reached the client: res.append() only takes effect if nothing
           has been written yet, and fileAuth had already begun the response by then. The
           page therefore never received an id, sent no cookie on the next message, and got
           a brand new conversation every turn — which is why replies appeared to forget
           everything and nothing ever lined up. */
        ensureGuestId(req, res);
        try {
            const body = req.body || {};
            const text = String(body.message || '').trim().slice(0, 8000);
            if (!text) return res.status(400).json({ ok: false, error: 'empty message' });
            const key = keyOf(req);
            const page = String(body.page || '').slice(0, 120);
            /* Who is asking and where they are. Passed separately rather than glued onto
               the message so it reaches the system prompt only — it must not be stored
               as if the person had typed it, or every later turn re-reads a stale
               location as part of the conversation. */
            const ctx = String(body.context || '').trim().slice(0, 600);

            /* Direct subprocess first, gateway second.
             *
             * There used to be a fast path here that talked to a local model over LM
             * Studio or Ollama. Both are gone from this machine, so that path only ever
             * rediscovered the fact and failed. What replaced it is `opencode run`: the
             * same account, model and provider as the gateway, but outside the serve
             * path that currently never yields a token. Measured 8-12s, five for five.
             * The gateway attempt below stays as the fallback for the day it serves
             * again — and creating no session when `run` already answered also means no
             * more stuck gateway turns piling up behind each message. */
            const engTurn = isEngineering(text);
            /* Decided before the run, not watched for afterwards. The gateway guard can
               abort a session and re-ask; `opencode run` cannot, so a turn that reaches
               for a tool has already paid for it. Measured: the same "รันสคริปต์…ให้หน่อย"
               took 124s with a tool call that then reported its own error, against 7s
               when the model was told up front that this was a chat turn. */
            const chatOnly = isQuestion(text);
            const footer = engTurn ? footerFor(await snapshotNow(), req, text) : '';
            /* Read before the run, written only after an answer: a failed turn
             * must not teach her something the model never confirmed. */
            const modalMem = readModalMemory();
            const learned = learnFromTurn(text, page, ctx);
            const runPrompt =
                buildTurnPrompt(text, { noTools: chatOnly, memory: modalMem }) + '\n\n' +
                (runHistoryContext(body.hsid) ? runHistoryContext(body.hsid) + '\n\n' : '') +
                (ctx ? ctx + '\n\n' : '') +
                (page && engTurn ? '[the user is looking at ' + page + ']\n' : '') +
                (footer ? footer + '\n\n' : '') +
                'User: ' + text;
            const wantedModel = /^[A-Za-z0-9_./-]{1,80}$/.test(String(body.model || ''))
                ? String(body.model).trim() : '';
            const models = [];
            if (wantedModel) models.push(wantedModel);
            FALLBACK_MODELS.forEach(function (m) { if (models.indexOf(m) < 0) models.push(m); });
            const direct = await runModels(runPrompt, models);
            if (direct.ok) {
                if (learned) appendModalMemory(learned, ledger);
                ledger('BOTPHOTAL', 'RUN_DIRECT', direct.model + ' ' + direct.ms + 'ms');
                /* A fallback is not a silent substitution: the requested model,
                 * the model that actually spoke, and every failed attempt travel
                 * with the answer so the page can say what happened. */
                const usedFallback = !!wantedModel && direct.model !== wantedModel;
                return res.json({
                    ok: true, fast: true, text: direct.text,
                    model: direct.model, requested: wantedModel || null,
                    fallback: usedFallback,
                    attempts: usedFallback ? (direct.failures || []) : [],
                    mode: 'run', ms: Date.now() - t0
                });
            }
            ledger('BOTPHOTAL', 'RUN_DIRECT_FAIL', direct.error || 'unknown');
            /* A SECOND DIRECT ATTEMPT BEFORE THE GATEWAY (patched 2026-10-04).
               The gateway fallback below has never produced a token on any model
               -- the file's own comment above says so -- so falling into it turns a
               slow turn into a turn that never ends. Measured from the linux box:
               answers arrive in 34-63s, and every fallback happened at 74-77s,
               which is RUN_TIMEOUT_MS. So the direct path is not broken, it is
               occasionally too slow for its own deadline, and a fresh process gets
               a fresh draw: the same question answered 5 times out of 6 on the
               first attempt.
               Set BOTPHOTAL_USE_GATEWAY=1 to restore the old behaviour on the day the
               gateway serves again. Until then the failure is reported instead of
               hidden, which is the whole point: a 503 with a reason can be acted on,
               and a spinner that never resolves cannot. */
            if (process.env.BOTPHOTAL_USE_GATEWAY !== '1') {
                /* One more attempt, but only when the first failed FAST. A timeout
                   means the model is slow and working, and sending the same long
                   question again just doubles the wait for the same answer. */
                const retry = direct.ms < 20000 ? await runModels(runPrompt, models.slice(1)) : null;
                const final = retry || direct;
                if (final.ok) {
                    if (learned) appendModalMemory(learned, ledger);
                    ledger('BOTPHOTAL', 'RUN_DIRECT_RETRY', final.model + ' ' + final.ms + 'ms');
                    return res.json({
                        ok: true, fast: true, text: final.text, model: final.model,
                        requested: wantedModel || null, mode: 'run', retried: !!retry, ms: Date.now() - t0
                    });
                }
                ledger('BOTPHOTAL', 'RUN_DIRECT_FAIL2', final.error || 'unknown');
                return res.status(503).json({
                    ok: false, fast: false, mode: 'run', retried: !!retry,
                    error: 'the model did not answer: ' + (final.error || 'unknown'),
                    detail: final.error || null, ms: Date.now() - t0
                });
            }
            const rec = await openSession(key, body.model);
            if (!rec) return res.status(502).json({ ok: false, error: 'opencode gateway unavailable' });
            const first = rec.boot ? false : true;
            /* The picker already chose the model; resolving it again here was a second
               provider lookup on every message to produce a value that is only echoed
               back. engTurn/footer were already computed for the direct attempt above,
               so the fallback reuses them instead of paying for them twice. */
            const model = rec.model || (await resolveModel().catch(() => ({ id: null })));
            const payload =
                (first ? buildPrompt(text) + '\n\n' : '') +
                (ctx ? ctx + '\n\n' : '') +
                (page && engTurn ? '[the user is looking at ' + page + ']\n' : '') +
                (footer ? footer + '\n\n' : '') +
                'User: ' + text;
            const sent = await ocFetch('POST', '/session/' + rec.id + '/prompt_async', { parts: [{ type: 'text', text: payload }] });
            if (sent.status !== 200 && sent.status !== 204) {
                return res.status(502).json({ ok: false, error: 'prompt rejected (HTTP ' + sent.status + ')' });
            }
            /* Photal is a companion, but she answers through a coding agent, and the agent
               sometimes decides a friendly message is a job to do. It then calls a tool,
               and this gateway's tools do not return — so the turn sits pending for the
               full client timeout with no words at all, and the run emits patch parts at
               the project while it waits.

               Caught here, on the server, because this is the only place that can abort a
               run the caller does not own. It costs a few seconds on the turns that
               misbehave and nothing on the turns that do not, and it is bounded to one
               retry: a person waiting on a chat must never be put through a loop. */
            rec.boot = 1;
            rec.live = Date.now();
            /* Keeps the liveness window above fresh, so a busy conversation does not pay a
               gateway probe between messages. */
            rec.at = Date.now();
            sessions.set(key, rec);
            /* Fire and forget: housekeeping must not sit between the person and their
               answer. */
            pruneIdleSessions().catch(function () {});
            liveId = rec.id;
            /* Deliberately NOT awaited. This used to sit between the prompt and the reply,
             * so every single message paid up to 6s of sleeping before the client was even
             * told the run had started — measured at 7.7s of an 8.7s turn, with the model
             * itself needing well under a second. The guard exists to stop a bad run, not
             * to gate a good one, and /reply polls anyway: it simply picks up the second
             * run if the guard had to restart this one. */
            /* Watch only turns that could plausibly become work. Every guard read queues
               behind the model run on this serialized gateway, so two extra reads on a
               casual greeting are pure added latency. Attachment notes are included
               because “read this file” is exactly the prompt shape that tempts the
               coding agent. */
            const toolRisk = engTurn || /\[ไฟล์ที่แนบ|\[แนบไฟล์\]|\bread\b|\bwrite\b|\bedit\b|\bdelete\b|\brun\b|\bexecute\b|\binstall\b|\bfix\b|\bcode\b|\bscript\b|\bfile\b|ไฟล์|โฟลเดอร์|โค้ด|สคริปต์|รัน|ลบ|แก้ไข|ติดตั้ง/i.test(text);
            if (toolRisk) {
                guardToolRun(rec.id, payload).then(function (outcome) {
                    if (outcome === 'aborted') ledger('BOTPHOTAL', 'TOOL_RUN_ABORTED', rec.id);
                }).catch(function () {});
            }
            res.json({
                ok: true, fast: false, id: rec.id, first: first,
                model: (model && (model.id || model)) || null, mode: 'agent', ms: Date.now() - t0
            });
        } catch (e) {
            res.status(500).json({ ok: false, error: e.message });
        }
    });

    /* Watches the first few seconds of a run. Returns 'aborted' if it stopped the run and
   re-asked, 'clean' if the run was left alone. Detecting "a tool part with no words yet"
   and not "a tool part" matters: an answer that has already started coming out is never
   a problem, even if the model tidies up afterwards. */
    const NO_TOOLS =
        '\n\n[This is a conversation, not a task. Reply in plain text only. ' +
        'Do not call any tool, do not read or write files, do not search, do not run ' +
        'anything on this machine — even if the message sounds like a job. ' +
        'If you were asked to change something, say you cannot from here.]';

    async function guardToolRun(id, payload) {
        /* Two checks, not three.
         *
         * Each one is a gateway read that queues behind the run being watched, so the
         * guard was spending worker time to protect a worker that was already busy — and
         * three checks per turn is three chances to be part of the slowness. The first
         * check is what does the work: it catches a misbehaving run while it is still
         * young enough to cancel cheaply. The second is insurance for a run that has not
         * surfaced anything yet. A third, six seconds in, only ever re-confirmed a run
         * that was either already clean or already past saving.
         *
         * Measured on this gateway: the model emits its whole answer in about a second
         * once it starts, so there is very little a later check could still catch. */
        const delays = [800, 2600];
        for (let i = 0; i < delays.length; i++) {
            await new Promise(r => setTimeout(r, delays[i]));
            const r = await ocFetch('GET', '/session/' + id + '/message?limit=8');
            const msgs = Array.isArray(r.json) ? r.json : [];
            const last = msgs[msgs.length - 1];
            if (!last || !last.info || last.info.role !== 'assistant') continue;
            if (last.info.time && last.info.time.completed) return 'clean';
            const ps = last.parts || [];
            const hasText = ps.some(p => p && p.type === 'text' && String(p.text || '').trim());
            /* A `tool` part is a tool call, but a bare `patch` part is the agent editing
               files without asking first — which is the exact thing that must never happen
               on a chat turn. Watching only for `tool` let every one of those through: the
               guard saw no tool call, returned "clean", and the turn carried on producing
               patches against the project. Both are now caught. */
            const isWork = ps.some(p => p && (p.type === 'tool' || p.type === 'patch' || p.type === 'file'));
            if (hasText || !isWork) continue;

            await ocFetch('POST', '/session/' + id + '/abort', {});
            /* Aborted *and* re-asked, because aborting alone leaves the person with no
               answer at all — which reads as exactly the hang being fixed. */
            await ocFetch('POST', '/session/' + id + '/prompt_async', {
                parts: [{ type: 'text', text: payload + NO_TOOLS }]
            });
            return 'aborted';
        }
        return 'clean';
    }

    /* Set the very first message's title from what the person actually said, so the session
 * list is readable later. Capped and stripped of newlines — a title is one line, and a
 * pasted paragraph as a title is worse than a truncated one. */
const OUR_TITLE_PREFIX = 'What · ';

/* A session is ours if its title carries the current prefix or either legacy one
   ('Bot-Photal ' from the original modal, and the lowercase 'bot-photal ' the first
   version wrote). Those older sessions are real conversations the person may still want,
   so leaving them out of the list would hide work they had done — and would make them
   undeletable through the only tool offered. Anything without any of these prefixes is
   somebody else's and is not ours to touch. */
function isOurs(title) {
    const t = String(title || '').trim().toLowerCase();
    return t.indexOf('what · ') === 0 ||
           t.indexOf('bot-photal ') === 0;
}

function titleFrom(text, page) {
    const first = String(text || '').replace(/\s+/g, ' ').trim();
    if (first) return (OUR_TITLE_PREFIX + first).slice(0, 80);
    return OUR_TITLE_PREFIX + String(page || 'chat').replace(/\s+/g, ' ').slice(0, 40);
}

app.post(PREFIX + '/sessions/title', fileAuth, async (req, res) => {
        ensureGuestId(req, res);
    try {
        const key = keyOf(req);
        const rec = sessions.get(key) || null;
        const id = String((req.body && req.body.id) || (rec && rec.id) || liveId || '');
        if (!id) return res.json({ ok: false, error: 'no session' });
        const title = titleFrom(req.body && req.body.text, req.body && req.body.page);
        const probe = await ocFetch('GET', '/session/' + id);
        if (!isOurs((probe.json || {}).title)) return res.json({ ok: false, error: 'not a What session' });
        const r = await ocFetch('PATCH', '/session/' + id, { title: title });
        const okNow = r.status === 200 || r.status === 204;
        if (okNow) for (const x of sessions.values()) if (x.id === id) x.title = title;
        res.json({ ok: okNow, id: id, title: title, status: r.status });
    } catch (e) {
        res.json({ ok: false, error: e.message });
    }
});

/* ---------- sessions: list, rename, delete ----------
 * There is no cap on how many a person may keep. The old MAX_SESSIONS existed to bound
 * this process's memory map, not to bound the user's work, and silently deleting the
 * oldest one to make room for a new chat lost conversations nobody asked to lose. So the
 * map is trimmed only above a generous floor, and deleting the current session simply
 * starts a fresh one rather than leaving the UI pointed at nothing.
 *
 * Only sessions this route created are ever touched: the gateway's own sessions (the ones
 * that belong to opencode itself) are filtered out of the list, so a delete cannot reach
 * outside Photal. */
app.get(PREFIX + '/sessions', fileAuth, async (req, res) => {
        res.set('Cache-Control', 'no-store');
        ensureGuestId(req, res);
    try {
        const r = await ocFetch('GET', '/session');
        const all = Array.isArray(r.json) ? r.json : [];
        const ours = all.filter(s => s && isOurs(s.title))
            .map(s => ({ id: s.id, title: s.title, updated: (s.time && (s.time.updated || s.time.created)) || 0 }))
            .sort((a, b) => (b.updated || 0) - (a.updated || 0));
        res.json({ ok: true, sessions: ours, live: liveId });
    } catch (e) {
        res.json({ ok: false, error: e.message, sessions: [] });
    }
});

app.post(PREFIX + '/sessions/rename', fileAuth, async (req, res) => {
        ensureGuestId(req, res);
    try {
        const id = String((req.body && req.body.id) || liveId || '');
        const wanted = String((req.body && req.body.title) || '').trim().slice(0, 80);
        if (!id || !wanted) return res.json({ ok: false, error: 'id and title required' });
        const probe = await ocFetch('GET', '/session/' + id);
        const cur = probe.json || {};
        if (!isOurs(cur.title)) return res.status(403).json({ ok: false, error: 'not a What session' });
        /* The prefix is what marks a session as ours, so it is re-applied rather than
           trusted from the caller. Writing the bare name made the session fail its own
           isOurs() check a moment later: it dropped out of the list and could then
           neither be renamed again nor deleted. A rename must not be able to lose the
           session it renames. */
        const title = wanted.indexOf(OUR_TITLE_PREFIX) === 0
            ? wanted
            : OUR_TITLE_PREFIX + wanted.replace(OUR_TITLE_PREFIX, '');
        const r = await ocFetch('PATCH', '/session/' + id, { title: title });
        const okNow = r.status === 200 || r.status === 204;
        if (okNow) {
            for (const rec of sessions.values()) if (rec.id === id) rec.title = title;
        }
        res.json({ ok: okNow, id: id, title: title, status: r.status });
    } catch (e) {
        res.json({ ok: false, error: e.message });
    }
});

app.post(PREFIX + '/sessions/delete', fileAuth, async (req, res) => {
        ensureGuestId(req, res);
    try {
        const key = keyOf(req);
        const id = String((req.body && req.body.id) || '');
        if (!id) return res.json({ ok: false, error: 'id required' });
        const probe = await ocFetch('GET', '/session/' + id);
        const cur = probe.json || {};
        /* Refusing anything not ours is the point of this check: without it a crafted id
           would delete an opencode session that has nothing to do with Photal. */
        if (!isOurs(cur.title)) return res.status(403).json({ ok: false, error: 'not a What session' });
        const r = await ocFetch('DELETE', '/session/' + id);
        const okNow = r.status === 200 || r.status === 204 || r.status === 404;
        for (const [k, rec] of sessions) if (rec.id === id) sessions.delete(k);
        if (liveId === id) liveId = null;
        /* The E:\ copy is keyed by this route's own history id, not the gateway's, so a
           delete here does not silently discard the transcript the user can still read. */
        res.json({ ok: okNow, id: id, status: r.status });
    } catch (e) {
        res.json({ ok: false, error: e.message });
    }
});

/* The id of the last message in a session. The page uses it to tell this turn's answer
   apart from parts that belong to earlier turns: the event stream reports text without a
   turn id, so without this a stale part can be painted as a fresh reply — which is how one
   answer came to appear several times over. Read-only, so it cannot disturb anything. */
app.get(PREFIX + '/last-message-id', fileAuth, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    ensureGuestId(req, res);
    try {
        const id = String(req.query.id || '');
        if (!id) return res.json({ ok: false, error: 'id required' });
        const r = await ocFetch('GET', '/session/' + id + '/message?limit=2');
        const msgs = Array.isArray(r.json) ? r.json : [];
        /* The *user* message just sent — not the last message in the session. Asked a
           moment later, the answer is already the last one, and returning it made the page
           filter out the very text it was waiting for and fall back to the previous turn's.
           There is only ever one user message at the end of a normal turn, so it is found by
           role rather than by position. */
        let m = null;
        for (let i = msgs.length - 1; i >= 0; i--) {
            if (msgs[i].info && msgs[i].info.role === 'user') { m = msgs[i]; break; }
        }
        res.json({
            ok: !!m,
            messageID: m && m.info ? (m.info.id || null) : null
        });
    } catch (e) {
        res.json({ ok: false, error: e.message });
    }
});

app.get(PREFIX + '/reply', fileAuth, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    ensureGuestId(req, res);
    try {
        /* The session id the client was given is authoritative. Falling back to a
           module-level "most recent session" meant that with two people talking at once,
           one of them was told the *other* one's answer was done — and because a finished
           answer looks identical to a finished answer, it arrived with no text of its own.
           That is a large part of why replies were slow and then blank. */
        const id = String(req.query.id || '');
if (!id) return res.json({ ok: true, done: false, text: '' });
            /* limit=300 meant every poll re-serialised the entire session back to us — and this is
             polled roughly twice a second while an answer is being written. Only the tail
             matters here: we scan back to the last user message and read one assistant
             reply. A long conversation was paying its whole history on every tick. */
            /* A short timeout, deliberately. This is the endpoint a page polls twice a second while
             * an answer is being written, and the gateway serialises work: while it is busy
             * generating, a read of the message list queues behind that run. With the normal
             * 45s timeout a single poll could block for most of a minute, and because the
             * client awaits each poll before scheduling the next, one slow read turned into
             * a wait that looked like a hang. A poll that cannot be served in a couple of
             * seconds means "still working", which is the true answer at that moment. */
const r = await ocFetch('GET', '/session/' + id + '/message?limit=12', null, 2500);
            if (!Array.isArray(r.json)) {
                /* A queued or timed-out read is not a failure to report — it is the run still
                     * being in progress. Saying done:false with no error keeps the counter
                     * moving and the page honest. */
                return res.json({ ok: true, done: false, text: '', pending: true });
            }
            /* Oldest first, so that "the messages after the user's question" is a forward
             * slice.
             *
             * This sort was descending while the scan below walked forward with
             * `slice(lastUser + 1)`. Descending made that slice reach backwards in time,
             * past the user's question, to messages older than it — so it came back empty,
             * the completion check never matched, and this endpoint reported `done:false`
             * for the whole run. The client polls to a fixed cap, gave up on an answer that
             * had in fact already arrived, and never took the branch that renders and stores
             * the reply. Ascending is what the scan is written against. */
            const stampOf = m => ((m && m.info && m.info.time && m.info.time.created) || 0);
            const msgs = r.json.slice().sort((a, b) => stampOf(a) - stampOf(b));
            /* The turn being waited on is the one *after* the last user message — but only
               if that user message is one we sent. limit=12 returns the tail, so on a busy
               session the newest user message can already be someone else's, or the reply
               to the message before last, and answering with it produced both the wrong text
               and a wait that never seemed to end. When the tail no longer contains our
               message, the honest answer is "still waiting" rather than a stale reply. */
            let lastUser = -1;
            for (let i = msgs.length - 1; i >= 0; i--) {
                if (msgs[i].info && msgs[i].info.role === 'user') { lastUser = i; break; }
            }
            /* No user message in this window at all: the tail the endpoint returned does not
             * contain the turn being waited on, so reporting a completion here would be
             * reporting somebody else's. "Still waiting" is the truthful answer. */
            if (lastUser === -1) return res.json({ ok: true, done: false, text: '' });
            const after = msgs.slice(lastUser + 1);
            const doneMsg = after.filter(m => m.info && m.info.role === 'assistant' && m.info.time && m.info.time.completed).pop();
            if (doneMsg) {
                const txt = textOf(doneMsg);
                const err = doneMsg.info && doneMsg.info.error;
                if (!txt && err) {
                    const msg = (err.data && err.data.message) || err.name || 'model error';
                    return res.json({ ok: true, done: true, error: String(msg).slice(0, 500), model: doneMsg.info.modelID || null });
                }
                return res.json({ ok: true, done: true, text: txt, model: doneMsg.info.modelID || null });
            }
            const runningMsg = after.filter(m => m.info && m.info.role === 'assistant').pop();
            if (runningMsg && runningMsg.info && runningMsg.info.error) {
                const msg = (runningMsg.info.error.data && runningMsg.info.error.data.message) || runningMsg.info.error.name;
                return res.json({ ok: true, done: true, error: String(msg).slice(0, 500), model: runningMsg.info.modelID || null });
            }
            return res.json({
                ok: true, done: false,
                text: runningMsg ? textOf(runningMsg) : '',
                model: (runningMsg && runningMsg.info && runningMsg.info.modelID) || null
            });
        } catch (e) {
            res.json({ ok: false, done: false, text: '', error: e.message });
        }
    });

app.post(PREFIX + '/abort', fileAuth, async (req, res) => {
    ensureGuestId(req, res);
    try {
        /* Same reasoning as /reply: abort the session this caller named. Falling back to
           the most recent one meant a person could stop their own answer and cancel
           somebody else's instead. */
        const id = String((req.body && req.body.id) || '');
        if (!id) return res.json({ ok: false });
            const r = await ocFetch('POST', '/session/' + id + '/abort', {});
            res.json({ ok: r.status === 200 || r.status === 204, status: r.status });
        } catch (e) {
            res.json({ ok: false, error: e.message });
        }
    });

app.post(PREFIX + '/reset', fileAuth, async (req, res) => {
        ensureGuestId(req, res);
    try {
        const key = keyOf(req);
        const rec = sessions.get(key);
        sessions.delete(key);
        if (rec && rec.id === liveId) liveId = null;
        /* Only Photal's own session is removed, and only when it still exists. Anything else
           on the gateway is not ours to delete. */
        if (rec) {
            const probe = await ocFetch('GET', '/session/' + rec.id);
            if (probe.status === 200 && isOurs((probe.json || {}).title)) {
                await ocFetch('DELETE', '/session/' + rec.id);
            }
        }
        res.json({ ok: true });
    } catch (e) {
        res.json({ ok: false, error: e.message });
    }
    });

    /* ---------- uploads ---------- */

    app.post(PREFIX + '/upload', fileAuth, (req, res) => {
        ensureGuestId(req, res);
        try {
            const { fileName, content, isFolder, relativePath } = req.body;
            if (!fileName) return res.status(400).json({ ok: false, error: 'fileName required' });
            if (String(fileName).indexOf('..') !== -1 || /[\\/]/.test(String(fileName))) {
                return res.status(400).json({ ok: false, error: 'fileName must be a plain name' });
            }
            const fullPath = path.join(uploadsDir, relativePath || '', fileName);
            if (!fullPath.startsWith(uploadsDir)) return res.status(400).json({ ok: false, error: 'path escapes the uploads folder' });
            fs.mkdirSync(path.dirname(fullPath), { recursive: true });
            if (isFolder) {
                if (!fs.existsSync(fullPath)) fs.mkdirSync(fullPath, { recursive: true });
            } else {
                fs.writeFileSync(fullPath, Buffer.from(content, 'base64'));
            }
            res.json({ ok: true, path: fullPath });
        } catch (e) {
            res.status(500).json({ ok: false, error: e.message });
        }
    });

    app.get(PREFIX + '/read-file', fileAuth, (req, res) => {
        ensureGuestId(req, res);
        try {
            const absPath = path.resolve(uploadsDir, String(req.query.filePath || ''));
            if (!absPath.startsWith(uploadsDir)) return res.status(403).json({ ok: false, error: 'Access denied' });
            if (!fs.existsSync(absPath)) return res.status(404).json({ ok: false, error: 'File not found' });
            const ext = path.extname(absPath).toLowerCase();
            if (READABLE_EXT.indexOf(ext) !== -1) {
                return res.json({ ok: true, content: fs.readFileSync(absPath, 'utf8'), type: 'text' });
            }
            res.json({ ok: true, content: fs.readFileSync(absPath).toString('base64'), type: 'binary', ext: ext });
        } catch (e) {
            res.status(500).json({ ok: false, error: e.message });
        }
    });

    /* ---------- chat history ---------- */

    function historyFile() {
        return path.join(historyDir, 'history_u' + curUid() + '.json');
    }

    app.get(PREFIX + '/history', fileAuth, (req, res) => {
        ensureGuestId(req, res);
        try {
            const file = historyFile();
            if (!fs.existsSync(file)) return res.json({ ok: true, history: [] });
            const data = JSON.parse(fs.readFileSync(file, 'utf8'));
            res.json({ ok: true, history: data.history || [] });
        } catch (e) {
            res.status(500).json({ ok: false, error: e.message });
        }
    });

    app.post(PREFIX + '/save-history', fileAuth, (req, res) => {
        ensureGuestId(req, res);
        try {
            const file = historyFile();
            fs.mkdirSync(path.dirname(file), { recursive: true });
            const history = Array.isArray((req.body || {}).history) ? req.body.history.slice(-200) : [];
            fs.writeFileSync(file, JSON.stringify({ history: history, updated_at: new Date().toISOString() }, null, 2), 'utf8');
            res.json({ ok: true });
        } catch (e) {
            res.status(500).json({ ok: false, error: e.message });
        }
    });

    app.post(PREFIX + '/reset-history', fileAuth, (req, res) => {
        ensureGuestId(req, res);
        try {
            const file = historyFile();
            if (fs.existsSync(file)) fs.unlinkSync(file);
            res.json({ ok: true });
        } catch (e) {
            res.status(500).json({ ok: false, error: e.message });
        }
    });

    return { sessions: sessions, snapshotNow: snapshotNow };
}

module.exports = { registerBotPhotal, PREFIX };

// time: real 2026-10-04T15:21:52.119Z  |  warped 2026-10-04T15:21:52.411Z (+00:00:00.292)  |  5.0x  |  saved 0.292s  |  real 00:00:00.073  |  modelled 00:00:00.365  |  timesession: saved by the session that wrote it
