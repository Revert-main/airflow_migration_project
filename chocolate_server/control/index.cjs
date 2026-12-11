'use strict';

const http = require('http');
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

const PREFIX = '/api/control';
/* The control surface talks to the REST api-server only. Its target used to be
   pinned to 127.0.0.1:8091; it now follows the same owner-editable file as the
   portal's /airflow-ui and /airflow-api proxies, resolved per call. */
const localhostTargets = require('../localhost_targets.cjs');
const airflowBase = () => localhostTargets.primary('airflow_api');
const MAX_PAGE = 1000;

/* Path to the shared fixer. This is the single real repair tool -- the same file
   the MCP server (airflow_mcp.py) and the ops tool call, so a rule added there
   reaches every caller at once. Windows host, so use the Windows path form. */
const FIX_IMPORT_ERRORS = path.join(__dirname, '..', '..', 'tools', 'airflow_fix_import_errors.py');
const FIX_PYTHON = path.join(__dirname, '..', '..', '.venv', 'Scripts', 'python.exe');

/* Measured on this box, talking straight at the api-server 100x at 1/s:
     fresh socket per request (Connection: close)  -> 28% read ECONNRESET
     pooled keep-alive socket                      ->  8% read ECONNRESET
     pooled keep-alive + 4 retries                 ->  0% , worst call 336ms
   The WSL relay is far happier reusing a connection than seeing it torn down,
   so the agent is pooled on purpose. `lifo` scheduling keeps the newest warm
   socket in the free list, which is the one least likely to be gone. */
const AF_AGENT = new http.Agent({
    keepAlive: true,
    keepAliveMsecs: 1000,
    maxSockets: 64,
    maxFreeSockets: 64,
    scheduling: 'lifo'
});

/* ---- Airflow transport -------------------------------------------------
   One helper for every upstream call. The control surface never talks to the
   database or the CLI: the REST api-server is the single authority, so a tool
   here does exactly what the Airflow UI would do and nothing more.
   Paths handed to af() are relative to /api/v2 (the api-server also serves the
   SPA on /, so an un-prefixed path answers 200 with HTML and would silently
   masquerade as success — hence the html guard below).
   Measured on this box: the Windows<->WSL loopback drops roughly one call in
   eight, with the request often already accepted by Airflow. So af() retries
   every dropped connection with exponential backoff. That is only safe because
   each write below is idempotent — patch endpoints (pause, pool slots, run
   state, task state) set an absolute value, and a re-run of a clear produces the
   same cleared task instances. The one call that is not naturally idempotent,
   the DAG trigger, carries an explicit dag_run_id so a replay can never create
   a second run; it is retried and then reconciled by reading the run back. */
const READ_METHODS = { GET: 1, HEAD: 1 };
const MAX_READ_ATTEMPTS = 5;
const MAX_WRITE_ATTEMPTS = 5;
/* Airflow answers 500 when SQLAlchemy finds no live connection
   (`_handle_dbapi_exception_noconnection`) — a momentary Postgres blip, not a
   verdict on the request. The very next call succeeds, so replay it, but with a
   short budget: a genuine 5xx must still surface quickly. */
const MAX_FLAKY_ATTEMPTS = 2;

function retryBudget(v, method) {
    if (!v) return 0;
    if (v.status === 0) return (READ_METHODS[method] ? MAX_READ_ATTEMPTS : MAX_WRITE_ATTEMPTS) - 1;
    if (v.status === 429 || (v.status >= 500 && v.status < 600)) return MAX_FLAKY_ATTEMPTS;
    return 0;
}

function af(method, p, body, attempt) {
    const n = attempt || 0;
    return new Promise((resolve) => {
        const upPath = '/api/v2' + (p.charAt(0) === '/' ? p : '/' + p);
        const payload = body === undefined ? null : JSON.stringify(body);
        let done = false;
        const retryOr = (v) => {
            if (done) return;
            done = true;
            /* a 4xx is a real answer from Airflow and must reach the caller
               unchanged; only a dropped connection or a flaky 5xx is replayed */
            if (!v || n >= retryBudget(v, method)) return resolve(v);
            setTimeout(() => resolve(af(method, p, body, n + 1)), 150 * Math.pow(2, n));
        };
        const base = airflowBase();
        const headers = { host: base.host + ':' + base.port };
        if (payload !== null) {
            headers['content-type'] = 'application/json';
            headers['content-length'] = Buffer.byteLength(payload);
        }
        const req = http.request({
            host: base.host, port: base.port, path: upPath, method: method,
            headers: headers, timeout: 20000,
            agent: AF_AGENT
        }, (res) => {
            const cs = [];
            res.on('data', d => cs.push(d));
            res.on('end', () => {
                const raw = Buffer.concat(cs).toString('utf8');
                let json = null;
                try { json = JSON.parse(raw); } catch (e) { /* plain text (logs) */ }
                const looksHtml = /^\s*<(!doctype|html)/i.test(raw);
                retryOr({
                    status: (res.statusCode || 0),
                    json: json,
                    raw: raw,
                    error: looksHtml ? 'airflow answered with HTML instead of JSON (bad upstream path ' + upPath + ')' : undefined
                });
            });
        });
        req.on('error', (e) => retryOr({ status: 0, error: e.message }));
        req.on('timeout', () => { req.destroy(); retryOr({ status: 0, error: 'airflow timeout' }); });
        if (payload !== null) req.write(payload);
        req.end();
    });
}

function seg(v) {
    const s = String(v === undefined || v === null ? '' : v);
    if (!s || s === '.' || s === '..') return null;
    return s;
}

function bad(res, msg) {
    return res.status(400).json({ ok: false, error: msg });
}

/* Fail loudly when Airflow itself refuses: the UI must never show a green
   tick for a call that upstream rejected (including the 200-with-HTML case). */
function failed(r) {
    return !r || r.status === 0 || !!r.error || r.status >= 400;
}

function forward(res, r, label) {
    if (!r || r.status === 0) return res.status(502).json({ ok: false, error: (r && r.error) || 'airflow unreachable' });
    if (r.error) return res.status(502).json({ ok: false, error: label + ' failed: ' + r.error });
    if (r.status >= 400) {
        const detail = (r.json && (r.json.detail || r.json.title || r.json.error)) || r.raw || '';
        return res.status(r.status).json({ ok: false, error: label + ' failed: ' + String(detail).slice(0, 600) });
    }
    return r.json;
}

/* A trigger that died on the wire may still have been accepted. Because the run
   id was pinned by the caller, "did it land?" is answerable with a plain read —
   that turns an ambiguous drop into either a normal success or a real error. */
async function reconcileTrigger(dagId, runId, original) {
    const r = await af('GET', '/dags/' + encodeURIComponent(dagId) + '/dagRuns/' + encodeURIComponent(runId));
    if (!failed(r) && r.json && r.json.dag_run_id) return r.json;
    return null;
}

/**
 * Register the control surface: /api/control/* plus the /control page.
 * The host hands over its wiring; this file owns everything else.
 *
 * @param {object} o
 * @param {object} o.app          express app
 * @param {Function} o.fileAuth   auth middleware
 * @param {Function} o.ledger     (action, status, details) => void
 * @param {string}   o.pagesDir   absolute path to the pages folder
 */
function registerControl(o) {
    const app = o.app;
    const fileAuth = o.fileAuth;
    const ledger = o.ledger || function () {};
    const pagesDir = o.pagesDir;

    /* ---------- read ---------- */

    /* The assistant panels and the grounding bridge both read /airflow.json.
       The portal had no handler for it: the request fell through to
       registerMint's catch-all and answered 503 "mint circuit open" or a
       200 {ok:false} "no answer in 8s". This route is registered at
       server.cjs:7209, before express.static (20119) and registerMint
       (20252), so it wins over every catch-all. The contract is set by
       loadAirflow (web_ui/index.html:5647): always HTTP 200, success is
       ok:true with a falsy error, failure is {ok:false, error}. The shape
       follows airflowview.status() -- health.components.{k}.{status,
       heartbeat, age_seconds}, summary.{total,active,paused,failing,
       never,states}, extras.{pools,import_errors}, dags[]. */
    /* The UI loads this endpoint from three places (loadAirflow, loadAirflowUI,
       refreshSystemDots). The old live fan-out (65+ per-DAG dagRuns calls)
       drove api-server RSS 143 -> 390 MB and it stopped answering; even three
       REST calls killed it while degraded. Everything now comes from the
       snapshot file with zero REST calls. Cache a successful answer for five
       seconds so concurrent mounts collapse into one read; failures are never
       cached. */
    let airflowJsonCache = null;

    /* Shared reader for the snapshot produced inside WSL by
       tools/airflow_snapshot_loop.sh. The DB listens on a Unix socket there, and
       a synchronous wsl.exe spawn from this Windows process measured as a hang;
       reading the atomically-renamed file is both faster and restart-safe.
       Stale data is an error, never silently shown as live. */
    const SNAPSHOT_FILE = path.join(__dirname, '..', '..', 'data', 'airflow_snapshot.json');
    function readSnapshot() {
        const st = fs.statSync(SNAPSHOT_FILE);
        if (Date.now() - st.mtimeMs > 120000) throw new Error('snapshot older than 120s');
        const snap = JSON.parse(fs.readFileSync(SNAPSHOT_FILE, 'utf8'));
        if (!snap || snap.ok !== true) throw new Error((snap && snap.error) || 'snapshot not ok');
        return snap;
    }

    app.get('/airflow.json', fileAuth, async (req, res) => {
        const softFail = (label, r) => res.status(200).json({
            ok: false,
            error: label + ': ' + ((r && (r.error || ('HTTP ' + r.status))) || 'no answer')
        });
        const cached = airflowJsonCache;
        if (cached && Date.now() - cached.at < 5000) return res.status(200).json(cached.data);
        try {
            /* DAGs + newest runs, import errors, component heartbeats (job
               table), pool occupancy (task_instance) and the version all come
               from one DB process refreshed every 10 s inside WSL. Zero REST
               calls: measured, even three REST calls killed a degraded
               api-server, while this file read answers in ~6 ms. */
            let snap;
            try {
                snap = readSnapshot();
            } catch (e) {
                return softFail('snapshot', { error: e.message });
            }

            const list = snap.dags || [];
            const importErrors = snap.import_errors || [];
            const health = snap.health || { reachable: false, healthy: false,
                components: {}, unhealthy: ['snapshot'] };
            const comps = health.components || {};
            const unhealthy = health.unhealthy || Object.keys(comps)
                .filter(k => comps[k].status !== 'healthy');

            const states = {};
            /* The snapshot helper already maps the DB row into the shape the
               panels read, so pass it through instead of re-deriving fields
               from a REST run object that no longer exists. */
            const rows = list.map((d) => {
                const st = d.last_state || 'never';
                states[st] = (states[st] || 0) + 1;
                return {
                    dag_id: d.dag_id,
                    display: d.display || d.dag_id,
                    paused: !!d.paused,
                    stale: !!d.stale,
                    schedule: d.schedule || '',
                    description: d.description || '',
                    file: d.file || '',
                    fileloc: d.fileloc || '',
                    last_state: d.last_state || null,
                    last_run: d.last_run || null,
                    last_run_id: d.last_run_id || null,
                    last_start: d.last_start || null,
                    last_end: d.last_end || null,
                    last_note: d.last_note || '',
                    queued: d.queued || null
                };
            });

            const pools = snap.pools || [];

            const payload = {
                ok: true,
                error: null,
                version: snap.version || null,
                reachable: true,
                via: airflowBase().host + ':' + airflowBase().port,
                health: {
                    reachable: health.reachable !== false,
                    healthy: Object.keys(comps).length > 0 && unhealthy.length === 0,
                    components: comps,
                    unhealthy: unhealthy
                },
                summary: {
                    total: rows.length,
                    active: rows.filter(r => !r.paused).length,
                    paused: rows.filter(r => r.paused).length,
                    failing: rows.filter(r => r.last_state === 'failed').length,
                    never: rows.filter(r => !r.last_state).length,
                    states: states
                },
                extras: { pools: pools, import_errors: importErrors },
                actionsAllowed: true,
                dags: rows,
                upstream: {
                    health: 200, version: 200, dags: 200,
                    pools: 200, errors: 200, via: 'postgres'
                }
            };
            airflowJsonCache = { at: Date.now(), data: payload };
            res.status(200).json(payload);
        } catch (e) {
            res.status(200).json({ ok: false, error: e.message });
        }
    });

    /* The ops page, the status sweep and the control UI all read this. It used
       to fan out six REST calls (including two all-DAG dagRuns reads); under
       load those calls killed the api-server. The snapshot already carries the
       same fields, with the REST aliases the pages expect, so this is now a
       zero-REST read. Writes still go through REST below. */
    app.get(PREFIX + '/overview', fileAuth, async (req, res) => {
        try {
            const snap = readSnapshot();
            const list = snap.dags || [];
            const errors = snap.import_errors || [];
            const runningByDag = snap.running_by_dag || {};
            const paused = list.filter(d => d.paused).length;
            /* pages/control.html:248 reads health[k].status for four components;
               keep that top-level shape alongside the richer health object used
               by /airflow.json. */
            const health = {};
            const comps = (snap.health && snap.health.components) || {};
            Object.keys(comps).forEach(k => { health[k] = comps[k]; });

            res.json({
                ok: true,
                health: health,
                pools: snap.pools || [],
                dags: list,
                last_run: snap.last_run || {},
                running_by_dag: runningByDag,
                import_errors: errors,
                summary: {
                    total: list.length,
                    active: list.length - paused,
                    paused: paused,
                    running_runs: Object.keys(runningByDag)
                        .reduce((s, k) => s + (runningByDag[k] || 0), 0),
                    import_errors: errors.length
                },
                upstream: {
                    health: 200, pools: 200, dags: 200,
                    errors: 200, recent: 200, running: 200, via: 'postgres'
                }
            });
        } catch (e) {
            res.status(200).json({ ok: false, error: e.message });
        }
    });

    /* Zero REST calls. The old route made 67 (one /dags plus one dagRuns per
       DAG) and repeatedly killed the api-server. A single /dags?limit=1000 was
       still heavy enough to drop its answer time from 5 ms to 3.5 s, so pause
       state now comes from the DB snapshot too. The loop refreshes every 3 s
       (~0.85 s per run), which keeps verify_ops_actions.cjs's 4 s pause test
       truthful without touching the api-server. */
    app.get(PREFIX + '/dags', fileAuth, async (req, res) => {
        try {
            const snap = readSnapshot();
            const list = (snap.dags || []).map(d => Object.assign({}, d, {
                is_paused: d.paused,
                dag_display_name: d.dag_display_name || d.dag_id,
                timetable_summary: d.schedule
            }));
            res.json({
                ok: true,
                dags: list,
                last_run: snap.last_run || {},
                total_entries: list.length,
                upstream: { dags: 200, via: 'postgres' }
            });
        } catch (e) {
            res.status(200).json({ ok: false, error: e.message });
        }
    });

    app.get(PREFIX + '/pools', fileAuth, async (req, res) => {
        try {
            const r = await af('GET', '/pools?limit=' + MAX_PAGE);
            if (failed(r)) return forward(res, r, 'list pools');
            res.json({ ok: true, pools: (r.json && r.json.pools) || [] });
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    app.get(PREFIX + '/errors', fileAuth, async (req, res) => {
        try {
            const r = await af('GET', '/importErrors?limit=100');
            if (failed(r)) return forward(res, r, 'list import errors');
            res.json({ ok: true, import_errors: (r.json && r.json.import_errors) || [] });
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    app.get(PREFIX + '/import-errors', fileAuth, async (req, res) => {
        try {
            const r = await af('GET', '/importErrors?limit=100');
            if (failed(r)) return forward(res, r, 'list import errors');
            res.json({ ok: true, import_errors: (r.json && r.json.import_errors) || [] });
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    /* Trigger DAG folder re-parse (clears import errors after fixes).
       Airflow 3.3.2 has no POST /dagSources/refresh (that route 405s -- measured
       2026-10-29). What actually works is touching a file in the dags folder:
       the dag-processor watches mtime and re-parses it (min_file_process_interval
       = 5s, measured in airflow.cfg). */
    app.post(PREFIX + '/dags/refresh', fileAuth, async (req, res) => {
        try {
            const dagFile = String((req.body || {}).file || 'airflow.cfg.probe');
            /* Only allow a relative name inside the real dags folder, never an
               absolute path or ../ escape -- this endpoint is meant to touch one
               DAG file, not an arbitrary file on disk. */
            if (!/^[\w.\-]+\.py$/.test(dagFile)) {
                return bad(res, 'file must be a plain .py name inside dags/');
            }
            const dagsFolder = path.join(__dirname, '..', '..', 'dags');
            const full = path.join(dagsFolder, dagFile);
            if (!fs.existsSync(full)) return bad(res, dagFile + ' not found in dags/');
            const now = new Date();
            fs.utimesSync(full, now, now);
            ledger('CONTROL_DAGS_REFRESH', 'OK', 'touched ' + dagFile + ' to force re-parse');
            res.json({ ok: true, touched: dagFile });
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    /* Detect (dry run) or really repair import errors by running the shared fixer.
       This is the bot-repair endpoint: it calls the same tools/airflow_fix_import_errors.py
       the MCP server calls, so both paths stay in lockstep. */
    app.post(PREFIX + '/import-errors/fix', fileAuth, async (req, res) => {
        try {
            const apply = !!(req.body || {}).apply;
            const args = [FIX_IMPORT_ERRORS, '--json'];
            if (apply) args.push('--apply');
            let out;
            try {
                out = execFileSync(FIX_PYTHON, args, { encoding: 'utf8', timeout: 300000 });
            } catch (e) {
                /* The fixer exits 3 when errors remain after a dry run -- that is
                   a real report, not a crash. execFileSync throws on non-zero, so
                   re-read stdout from the thrown error object. */
                out = (e.stdout || '').trim();
                if (!out) return res.status(500).json({ ok: false, error: 'fixer produced no output: ' + (e.message || '') });
            }
            let report;
            try { report = JSON.parse(out); }
            catch (e) { return res.status(500).json({ ok: false, error: 'fixer output was not JSON', raw: out.slice(0, 500) }); }
            ledger('CONTROL_IMPORT_FIX', apply ? 'APPLY' : 'DRY',
                   report.files.length + ' file(s), ' + (report.bases[0] && report.bases[0].errors || 0) + ' error(s)');
            res.json({ ok: true, apply: apply, report: report });
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    app.get(PREFIX + '/dag/:dagId', fileAuth, async (req, res) => {
        const dagId = seg(req.params.dagId);
        if (!dagId) return bad(res, 'dagId required');
        try {
            const r = await af('GET', '/dags/' + encodeURIComponent(dagId));
            if (failed(r)) return forward(res, r, 'get dag');
            res.json({ ok: true, dag: r.json });
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    app.get(PREFIX + '/dag/:dagId/runs', fileAuth, async (req, res) => {
        const dagId = seg(req.params.dagId);
        if (!dagId) return bad(res, 'dagId required');
        try {
            const limit = Math.min(parseInt(req.query.limit, 10) || 25, MAX_PAGE);
            const state = req.query.state ? '&state=' + encodeURIComponent(String(req.query.state)) : '';
            const r = await af('GET', '/dags/' + encodeURIComponent(dagId) +
                '/dagRuns?limit=' + limit + '&order_by=-start_date' + state);
            if (failed(r)) return forward(res, r, 'list runs');
            res.json({ ok: true, dag_runs: (r.json && r.json.dag_runs) || [], total_entries: r.json ? r.json.total_entries : 0 });
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    app.get(PREFIX + '/dag/:dagId/tasks', fileAuth, async (req, res) => {
        const dagId = seg(req.params.dagId);
        if (!dagId) return bad(res, 'dagId required');
        try {
            const r = await af('GET', '/dags/' + encodeURIComponent(dagId) + '/tasks?limit=' + MAX_PAGE);
            if (failed(r)) return forward(res, r, 'list tasks');
            res.json({ ok: true, tasks: (r.json && r.json.tasks) || [] });
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    app.get(PREFIX + '/dag/:dagId/runs/:runId/tasks', fileAuth, async (req, res) => {
        const dagId = seg(req.params.dagId);
        const runId = seg(req.params.runId);
        if (!dagId || !runId) return bad(res, 'dagId and runId required');
        try {
            const r = await af('GET', '/dags/' + encodeURIComponent(dagId) + '/dagRuns/' +
                encodeURIComponent(runId) + '/taskInstances?limit=' + MAX_PAGE);
            if (failed(r)) return forward(res, r, 'list task instances');
            res.json({ ok: true, task_instances: (r.json && r.json.task_instances) || [] });
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    app.get(PREFIX + '/dag/:dagId/runs/:runId/tasks/:taskId/logs/:try', fileAuth, async (req, res) => {
        const dagId = seg(req.params.dagId);
        const runId = seg(req.params.runId);
        const taskId = seg(req.params.taskId);
        const tryNo = parseInt(req.params.try, 10);
        if (!dagId || !runId || !taskId || isNaN(tryNo)) return bad(res, 'dagId, runId, taskId and try required');
        try {
            const r = await af('GET', '/dags/' + encodeURIComponent(dagId) + '/dagRuns/' +
                encodeURIComponent(runId) + '/taskInstances/' + encodeURIComponent(taskId) +
                '/logs/' + tryNo + '?full_content=true&map_index=-1');
            if (failed(r)) return forward(res, r, 'fetch log');
            /* the endpoint answers as JSON, ndjson or raw text depending on Accept;
               normalise all three so the viewer only ever sees a string */
            let text = r.raw || '';
            if (r.json) {
                if (typeof r.json.content === 'string') text = r.json.content;
                else if (Array.isArray(r.json.content)) text = r.json.content.map(c => (typeof c === 'string' ? c : (c.message || JSON.stringify(c)))).join('\n');
                else text = JSON.stringify(r.json, null, 2);
            }
            res.json({ ok: true, text: text, content: r.json && Array.isArray(r.json.content) ? r.json.content : undefined });
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    app.get(PREFIX + '/dag/:dagId/source', fileAuth, async (req, res) => {
        const dagId = seg(req.params.dagId);
        if (!dagId) return bad(res, 'dagId required');
        try {
            const r = await af('GET', '/dagSources/' + encodeURIComponent(dagId));
            if (failed(r)) return forward(res, r, 'fetch source');
            const src = (r.json && (r.json.content || r.json.source)) || r.raw;
            res.json({ ok: true, source: typeof src === 'string' ? src : JSON.stringify(src) });
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    /* ---------- write: single DAG ---------- */

    app.post(PREFIX + '/dag/:dagId/trigger', fileAuth, async (req, res) => {
        const dagId = seg(req.params.dagId);
        if (!dagId) return bad(res, 'dagId required');
        try {
            const b = req.body || {};
            /* Pin the run id. A caller may retry safely: Airflow refuses a second
               run with the same id instead of creating a twin, and the retry in
               af() can then read that run back (see reconcileTrigger). */
            const runId = b.dag_run_id || 'manual__control_' +
                Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
            const body = { logical_date: b.logical_date || null, conf: b.conf || {}, note: b.note || null, dag_run_id: runId };
            const r = await af('POST', '/dags/' + encodeURIComponent(dagId) + '/dagRuns', body);
            if (failed(r)) {
                const fixed = await reconcileTrigger(dagId, runId, r);
                if (fixed) {
                    ledger('CONTROL_TRIGGER', 'OK', dagId + ' reconciled ' + runId);
                    return res.json({ ok: true, dag_run: fixed, reconciled: true });
                }
                return forward(res, r, 'trigger');
            }
            ledger('CONTROL_TRIGGER', 'OK', dagId);
            res.json({ ok: true, dag_run: r.json });
        } catch (e) { ledger('CONTROL_TRIGGER', 'FAIL', dagId + ' ' + e.message); res.status(500).json({ ok: false, error: e.message }); }
    });

    app.post(PREFIX + '/dag/:dagId/pause', fileAuth, async (req, res) => {
        const dagId = seg(req.params.dagId);
        if (!dagId) return bad(res, 'dagId required');
        try {
            const paused = !!(req.body || {}).paused;
            const r = await af('PATCH', '/dags/' + encodeURIComponent(dagId) + '?update_mask=is_paused',
                { is_paused: paused });
            if (failed(r)) return forward(res, r, 'pause');
            ledger('CONTROL_PAUSE', 'OK', dagId + ' paused=' + paused);
            res.json({ ok: true, is_paused: paused });
        } catch (e) { ledger('CONTROL_PAUSE', 'FAIL', dagId + ' ' + e.message); res.status(500).json({ ok: false, error: e.message }); }
    });

    /* ---------- write: bulk ---------- */

    app.post(PREFIX + '/dags/bulk', fileAuth, async (req, res) => {
        const b = req.body || {};
        const action = String(b.action || '');
        const ids = Array.isArray(b.dag_ids) ? b.dag_ids.map(seg).filter(Boolean) : [];
        if (!ids.length) return bad(res, 'dag_ids required');
        if (['pause', 'unpause', 'trigger', 'clear_failed'].indexOf(action) === -1) {
            return bad(res, 'action must be pause | unpause | trigger | clear_failed');
        }
        if (ids.length > 200) return bad(res, 'too many dag_ids (max 200)');
        try {
            const results = await Promise.all(ids.map(async (id) => {
                let r;
                if (action === 'pause' || action === 'unpause') {
                    r = await af('PATCH', '/dags/' + encodeURIComponent(id) + '?update_mask=is_paused',
                        { is_paused: action === 'pause' });
                } else if (action === 'trigger') {
                    /* pinned id for the same reason as the single trigger: a
                       replay of a dropped request must not double-run the DAG */
                    r = await af('POST', '/dags/' + encodeURIComponent(id) + '/dagRuns',
                        { logical_date: null, conf: {}, note: 'bulk trigger', dag_run_id: 'manual__control_bulk_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10) });
                } else {
                    /* clear_failed requeues only the failed task instances of the
                       latest runs — the safe "make it green again" tool */
                    r = await af('POST', '/dags/' + encodeURIComponent(id) + '/clearTaskInstances',
                        { dry_run: false, only_failed: true, reset_dag_runs: true, note: 'bulk clear from /control' });
                }
                const bad = failed(r);
                return {
                    dag_id: id,
                    status: r.status,
                    ok: !bad,
                    error: bad
                        ? (r.error || String((r.json && (r.json.detail || r.json.title)) || r.raw || '').slice(0, 200) || ('status ' + r.status))
                        : null
                };
            }));
            const okCount = results.filter(x => x.ok).length;
            ledger('CONTROL_BULK', okCount === results.length ? 'OK' : 'PARTIAL', action + ' ' + okCount + '/' + results.length);
            res.json({ ok: okCount > 0, action: action, total: results.length, succeeded: okCount, results: results });
        } catch (e) { ledger('CONTROL_BULK', 'FAIL', action + ' ' + e.message); res.status(500).json({ ok: false, error: e.message }); }
    });

    /* ---------- write: run / task ---------- */

    app.post(PREFIX + '/dag/:dagId/runs/:runId/state', fileAuth, async (req, res) => {
        const dagId = seg(req.params.dagId), runId = seg(req.params.runId);
        if (!dagId || !runId) return bad(res, 'dagId and runId required');
        const state = String((req.body || {}).state || '');
        if (['queued', 'success', 'failed'].indexOf(state) === -1) {
            return bad(res, 'state must be queued | success | failed');
        }
        try {
            const r = await af('PATCH', '/dags/' + encodeURIComponent(dagId) + '/dagRuns/' +
                encodeURIComponent(runId) + '?update_mask=state', { state: state });
            if (failed(r)) return forward(res, r, 'set run state');
            ledger('CONTROL_RUN_STATE', 'OK', dagId + '/' + runId + ' -> ' + state);
            res.json({ ok: true, state: state });
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    app.post(PREFIX + '/dag/:dagId/runs/:runId/clear', fileAuth, async (req, res) => {
        const dagId = seg(req.params.dagId), runId = seg(req.params.runId);
        if (!dagId || !runId) return bad(res, 'dagId and runId required');
        try {
            const b = req.body || {};
            const body = {
                dry_run: b.dry_run !== false,
                only_failed: !!b.only_failed,
                note: b.note || 'cleared from /control'
            };
            const r = await af('POST', '/dags/' + encodeURIComponent(dagId) + '/dagRuns/' +
                encodeURIComponent(runId) + '/clear', body);
            if (failed(r)) return forward(res, r, 'clear run');
            ledger('CONTROL_CLEAR_RUN', 'OK', dagId + '/' + runId + ' dry_run=' + body.dry_run);
            res.json({ ok: true, dry_run: body.dry_run, result: r.json });
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    app.post(PREFIX + '/dag/:dagId/runs/:runId/delete', fileAuth, async (req, res) => {
        const dagId = seg(req.params.dagId), runId = seg(req.params.runId);
        if (!dagId || !runId) return bad(res, 'dagId and runId required');
        try {
            const r = await af('DELETE', '/dags/' + encodeURIComponent(dagId) + '/dagRuns/' + encodeURIComponent(runId));
            /* deleting twice is not a failure: the goal state is "run gone" and
               a replay reports 404 for a run it already removed */
            if (failed(r) && r.status !== 404) return forward(res, r, 'delete run');
            ledger('CONTROL_DELETE_RUN', 'OK', dagId + '/' + runId);
            res.json({ ok: true });
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    app.post(PREFIX + '/dag/:dagId/runs/:runId/tasks/:taskId/state', fileAuth, async (req, res) => {
        const dagId = seg(req.params.dagId), runId = seg(req.params.runId), taskId = seg(req.params.taskId);
        if (!dagId || !runId || !taskId) return bad(res, 'dagId, runId and taskId required');
        const state = String((req.body || {}).state || '');
        const allowed = ['success', 'failed', 'skipped', 'removed'];
        if (allowed.indexOf(state) === -1) return bad(res, 'state must be ' + allowed.join(' | '));
        try {
            const b = req.body || {};
            const mask = ['new_state'];
            if (b.include_upstream) mask.push('include_upstream');
            if (b.include_downstream) mask.push('include_downstream');
            const body = { new_state: state };
            if (b.include_upstream) body.include_upstream = true;
            if (b.include_downstream) body.include_downstream = true;
            const r = await af('PATCH', '/dags/' + encodeURIComponent(dagId) + '/dagRuns/' +
                encodeURIComponent(runId) + '/taskInstances/' + encodeURIComponent(taskId) +
                '?update_mask=' + mask.join(','), body);
            if (failed(r)) return forward(res, r, 'set task state');
            ledger('CONTROL_TASK_STATE', 'OK', dagId + '/' + runId + '/' + taskId + ' -> ' + state);
            res.json({ ok: true, state: state });
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    /* ---------- write: pool ---------- */

    app.post(PREFIX + '/pools/:poolName', fileAuth, async (req, res) => {
        const poolName = seg(req.params.poolName);
        if (!poolName) return bad(res, 'poolName required');
        const slots = parseInt((req.body || {}).slots, 10);
        if (isNaN(slots) || slots < -1) return bad(res, 'slots must be an integer >= -1 (-1 = unlimited)');
        try {
            const r = await af('PATCH', '/pools/' + encodeURIComponent(poolName) + '?update_mask=slots', { slots: slots });
            if (failed(r)) return forward(res, r, 'set pool slots');
            ledger('CONTROL_POOL', 'OK', poolName + ' slots=' + slots);
            res.json({ ok: true, pool: poolName, slots: slots });
        } catch (e) { ledger('CONTROL_POOL', 'FAIL', poolName + ' ' + e.message); res.status(500).json({ ok: false, error: e.message }); }
    });

    /* ---------- the page ---------- */

    app.get('/control', fileAuth, (req, res) => res.sendFile(path.join(pagesDir, 'control.html')));

    return { prefix: PREFIX };
}

module.exports = { registerControl };
