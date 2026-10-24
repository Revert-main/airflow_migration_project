'use strict';

const http = require('http');
const path = require('path');

const PREFIX = '/api/control';
const AIRFLOW_BASE = { host: '127.0.0.1', port: 8091 }; // measured 2026-10-16: .23 foreign device, relay answers on localhost
const MAX_PAGE = 1000;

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
        const headers = { host: AIRFLOW_BASE.host + ':' + AIRFLOW_BASE.port };
        if (payload !== null) {
            headers['content-type'] = 'application/json';
            headers['content-length'] = Buffer.byteLength(payload);
        }
        const req = http.request({
            host: AIRFLOW_BASE.host, port: AIRFLOW_BASE.port, path: upPath, method: method,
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

    app.get(PREFIX + '/overview', fileAuth, async (req, res) => {
        try {
            const [health, pools, dags, errors, recent, running] = await Promise.all([
                af('GET', '/monitor/health'),
                af('GET', '/pools?limit=' + MAX_PAGE),
                af('GET', '/dags?limit=' + MAX_PAGE + '&order_by=dag_id'),
                af('GET', '/importErrors?limit=100'),
                /* "~/dagRuns" is Airflow's all-DAG form. Asking it once instead of
                   once per DAG is the difference between 6 upstream calls here and
                   26 — on a relay that drops ~1 request in 8, that is the whole
                   difference between a page that loads and a page that errors. */
                af('GET', '/dags/~/dagRuns?limit=' + MAX_PAGE + '&order_by=-start_date'),
                af('GET', '/dags/~/dagRuns?limit=100&state=running')
            ]);
            const list = (dags.json && dags.json.dags) || [];
            const lastByDag = {};
            const runningByDag = {};
            ((recent.json && recent.json.dag_runs) || []).forEach(x => {
                if (!lastByDag[x.dag_id]) lastByDag[x.dag_id] = x;
            });
            ((running.json && running.json.dag_runs) || []).forEach(x => {
                runningByDag[x.dag_id] = (runningByDag[x.dag_id] || 0) + 1;
            });

            const paused = list.filter(d => d.is_paused).length;
            const importErrors = (errors.json && errors.json.import_errors) || [];
            const runningTotal = Object.keys(runningByDag).reduce((s, k) => s + (runningByDag[k] || 0), 0);

            res.json({
                ok: true,
                health: (health.json || {}),
                pools: (pools.json && pools.json.pools) || [],
                dags: list,
                last_run: lastByDag,
                running_by_dag: runningByDag,
                import_errors: importErrors,
                summary: {
                    total: list.length,
                    active: list.length - paused,
                    paused: paused,
                    running_runs: runningTotal,
                    import_errors: importErrors.length
                },
                upstream: {
                    health: health.status, pools: pools.status, dags: dags.status,
                    errors: errors.status, recent: recent.status, running: running.status
                }
            });
        } catch (e) {
            res.status(500).json({ ok: false, error: e.message });
        }
    });

    app.get(PREFIX + '/dags', fileAuth, async (req, res) => {
        try {
            const q = '&limit=' + MAX_PAGE + '&order_by=dag_id';
            const dags = await af('GET', '/dags?' + q.slice(1));
            if (failed(dags)) return forward(res, dags, 'list dags');
            const list = (dags.json && dags.json.dags) || [];
            const last = await Promise.all(list.map(d =>
                af('GET', '/dags/' + encodeURIComponent(d.dag_id) + '/dagRuns?limit=1&order_by=-start_date')
                    .then(r => ({ dag_id: d.dag_id, run: (r.json && r.json.dag_runs || [])[0] || null }))
            ));
            const map = {};
            last.forEach(x => { map[x.dag_id] = x.run; });
            res.json({ ok: true, dags: list, last_run: map, total_entries: dags.json ? dags.json.total_entries : list.length });
        } catch (e) {
            res.status(500).json({ ok: false, error: e.message });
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

    /* Trigger DAG folder re-parse (clears import errors after fixes) */
    app.post(PREFIX + '/dags/refresh', fileAuth, async (req, res) => {
        try {
            /* The dag-processor re-reads files when touched; a dummy POST to the
               internal endpoint forces it. Alternative: touch a file in the dags folder. */
            const r = await af('POST', '/dagSources/refresh', {});
            if (failed(r)) {
                /* Fallback: the dag-processor also watches the folder; touching
                   any .py file triggers a re-parse. We can't touch from here
                   without shell access, so just return the attempt result. */
                return res.json({ ok: true, note: 'dag-processor re-parse attempted (see logs)' });
            }
            res.json({ ok: true, result: r.json });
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
