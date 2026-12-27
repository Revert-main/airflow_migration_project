'use strict';

/* Ordered boot chain for this box.
 *
 * The chain is frozen here: a caller can ask for the whole status, or recheck
 * one known step id. It cannot supply a URL, a path, a command, a header or a
 * timeout. Every target below is a fixed local endpoint, every repair hint is
 * fixed text. This is the seam the /assistant/boot console drives.
 *
 * Checks run in dependency order: the portal first (nothing else is reachable
 * without it), then Airflow and its snapshot, then Sara, then the adjunct
 * services, then the page assets. A failed critical step is reported but does
 * not stop the sweep, so one bad service cannot hide the rest.
 */

const BASE = 'http://127.0.0.1';
const DEFAULT_TIMEOUT_MS = 7000;
/* Measured 2026-11-27: /api/sara/status answered in 12838ms once out of six
 * consecutive direct calls and in 52-83ms on the other five. Sara's own
 * probe budget is 20000ms. A 7000ms boot budget therefore reported a healthy
 * Sara module as failed; only this step gets the longer fixed budget. */
const SARA_TIMEOUT_MS = 20000;
const crypto = require('crypto');

/* A repair is a FIXED plan keyed by step id. Bounded recheck is the only
 * automatic action: it re-probes a known local url a fixed number of times and
 * never spawns a shell. Steps whose repair needs a process restart stay
 * operator-only, because a synchronous wsl.exe spawn from this portal was
 * measured to hang. A caller supplies only a step id and a server-issued
 * single-use nonce -- never a url, path, command, script or timeout. */
const REPAIR_ATTEMPTS = 3;
const REPAIR_BACKOFF_MS = 300;
const NONCE_TTL_MS = 10 * 60 * 1000;

const REPAIRS = Object.freeze({
    portal: Object.freeze({ mode: 'operator', auto: false,
        plan: 'No in-process restart: the portal cannot safely restart itself. Verify node server.cjs from chocolate_server.' }),
    'airflow-api': Object.freeze({ mode: 'operator', auto: false,
        plan: 'No spawn from the portal: start the WSL airflow-api-server unit from a shell.' }),
    'airflow-health': Object.freeze({ mode: 'operator', auto: false,
        plan: 'No spawn from the portal: check the WSL Postgres and api-server units.' }),
    'airflow-dags': Object.freeze({ mode: 'operator', auto: false,
        plan: 'No spawn from the portal: check the WSL scheduler and dag-processor units.' }),
    'control-overview': Object.freeze({ mode: 'operator', auto: false,
        plan: 'No spawn from the portal: restart the WSL snapshot loop from a shell; -c works here, -lc was measured to time out.' }),
    'sara-status': Object.freeze({ mode: 'recheck', auto: true,
        plan: 'Re-probe the fixed status url up to three times with a fixed 300ms backoff.' }),
    'sara-toolregistry': Object.freeze({ mode: 'recheck', auto: true,
        plan: 'Re-probe the fixed tool registry url up to three times with a fixed 300ms backoff.' }),
    'duo-screen': Object.freeze({ mode: 'recheck', auto: true,
        plan: 'Re-probe the fixed Duo screen url up to three times with a fixed 300ms backoff.' }),
    whatisthis: Object.freeze({ mode: 'operator', auto: false,
        plan: 'No spawn from the portal: start the whatisthis scheduled task from a shell.' }),
    'mode-chat': Object.freeze({ mode: 'operator', auto: false,
        plan: 'No spawn from the portal: start mode_chat_server.py from the project venv.' }),
    'infinity-api': Object.freeze({ mode: 'operator', auto: false,
        plan: 'No spawn from the portal: start infinity_api/api_server.py from the project venv.' }),
    gateway: Object.freeze({ mode: 'operator', auto: false,
        plan: 'No spawn from the portal: start opencode serve on port 4096 from a shell.' }),
    'page-assets': Object.freeze({ mode: 'recheck', auto: true,
        plan: 'Re-probe the fixed page asset url up to three times with a fixed 300ms backoff.' })
});

let repairNonce = null;

const STEPS = Object.freeze([
    Object.freeze({
        id: 'portal', label: 'Portal', group: 'core', critical: true,
        url: BASE + '/tools/health', expect: 'ok',
        fix: 'Start the portal from chocolate_server with node server.cjs, then verify GET /tools/health answers 200.'
    }),
    Object.freeze({
        id: 'airflow-api', label: 'Airflow API', group: 'airflow', critical: true,
        url: BASE + '/airflow-api/version', expect: 'json',
        fix: 'Start the WSL unit: wsl -d Ubuntu-26.04 -e bash -lc "sudo systemctl start airflow-api-server".'
    }),
    Object.freeze({
        id: 'airflow-health', label: 'Airflow health', group: 'airflow', critical: true,
        url: BASE + '/airflow-api/monitor/health', expect: 'json',
        fix: 'Check the WSL Postgres and api-server units; HTTP 8091 must answer /ok and /api/v2/monitor/health.'
    }),
    Object.freeze({
        id: 'airflow-dags', label: 'Airflow DAG list', group: 'airflow', critical: true,
        url: BASE + '/airflow-api/dags?limit=1', expect: 'json',
        fix: 'The api-server answers but the DAG query failed; inspect the WSL airflow-scheduler and dag-processor units.'
    }),
    Object.freeze({
        id: 'control-overview', label: 'Control snapshot', group: 'airflow', critical: true,
        url: BASE + '/api/control/overview', expect: 'ok',
        fix: 'Restart the snapshot loop from a shell with -c (not -lc): wsl -d Ubuntu-26.04 -e bash -c "cd /mnt/c/Users/User/airflow_migration_project && bash tools/wshell.sh run snap 86400 bash tools/airflow_snapshot_loop.sh". data/airflow_snapshot.json must be younger than 120s.'
    }),
    Object.freeze({
        id: 'sara-status', label: 'Sara status', group: 'sara', critical: true,
        url: BASE + '/api/sara/status', expect: 'ok', timeoutMs: SARA_TIMEOUT_MS,
        fix: 'The Sara module is loaded but status failed; check the portal log and the Sara route registration in server.cjs.'
    }),
    Object.freeze({
        id: 'sara-toolregistry', label: 'Sara tool registry', group: 'sara', critical: true,
        url: BASE + '/api/sara/toolregistry', expect: 'ok',
        fix: 'Restart the portal so chocolate_server/sara_toolregistry.cjs is loaded; editing server.cjs alone does not affect a running process.'
    }),
    Object.freeze({
        id: 'duo-screen', label: 'Duo screen', group: 'sara', critical: false,
        url: BASE + '/api/duo/screen', expect: 'ok',
        fix: 'Optional: restore the split screen from /assistant/chat; bot presses are refused while owner hands are active.'
    }),
    Object.freeze({
        id: 'whatisthis', label: 'whatisthis 8788', group: 'services', critical: false,
        url: BASE + ':8788/assistant', expect: 'html',
        fix: 'Start the scheduled task whatisthis, or run data/run_whatisthis.cmd. LAN callers must present the fixed token from the wt_index folder.'
    }),
    Object.freeze({
        id: 'mode-chat', label: 'mode-chat 8022', group: 'services', critical: false,
        url: BASE + ':8022/api/status', expect: 'json',
        fix: 'Start mode_chat_server.py from the project virtual environment.'
    }),
    Object.freeze({
        id: 'infinity-api', label: 'infinity-api 5000', group: 'services', critical: false,
        url: BASE + ':5000/status', expect: 'json',
        fix: 'Start infinity_api/api_server.py from the project virtual environment.'
    }),
    Object.freeze({
        id: 'gateway', label: 'OpenCode gateway 4096', group: 'services', critical: false,
        url: BASE + ':4096/', expect: 'html',
        fix: 'Start opencode serve on port 4096 when model routing or code runs are needed.'
    }),
    Object.freeze({
        id: 'page-assets', label: 'Page assets', group: 'ui', critical: true,
        url: BASE + '/pages/sara-tool-status.js', expect: 'http',
        fix: 'Restart the portal so /pages/sara-tool-status.js is served; check that pages/sara-tool-status.js exists in the project folder.'
    })
]);

const IDS = Object.freeze(STEPS.map(function (s) { return s.id; }));

function stepRow(step) {
    return {
        id: step.id, label: step.label, group: step.group,
        critical: step.critical, url: step.url, expect: step.expect,
        timeout_ms: step.timeoutMs || DEFAULT_TIMEOUT_MS,
        status: 'pending', ms: null, detail: null, fix: step.fix
    };
}

async function probe(step) {
    const row = stepRow(step);
    const started = Date.now();
    const controller = new AbortController();
    const timeoutMs = step.timeoutMs || DEFAULT_TIMEOUT_MS;
    const timer = setTimeout(function () { controller.abort(); }, timeoutMs);
    try {
        const response = await fetch(step.url, { signal: controller.signal, redirect: 'manual' });
        const body = await response.text();
        row.ms = Date.now() - started;
        if (response.status !== 200) {
            row.status = 'fail';
            row.detail = 'HTTP ' + response.status;
            return row;
        }
        if (step.expect === 'http') {
            row.status = 'ok';
            row.detail = 'HTTP 200';
            return row;
        }
        if (step.expect === 'html') {
            if (!/<(html|!doctype)/i.test(body)) {
                row.status = 'fail';
                row.detail = '200 but the body was not HTML';
                return row;
            }
            row.status = 'ok';
            row.detail = 'HTTP 200 ' + body.length + ' bytes';
            return row;
        }
        let json;
        try { json = JSON.parse(body); }
        catch (e) {
            row.status = 'fail';
            row.detail = '200 but the body was not JSON';
            return row;
        }
        if (step.expect === 'ok' && json && json.ok !== true) {
            row.status = 'fail';
            row.detail = String(json.error || 'ok=false');
            return row;
        }
        row.status = 'ok';
        row.detail = 'HTTP 200' + (json && json.version ? ' version ' + json.version : '');
        return row;
    } catch (e) {
        row.ms = Date.now() - started;
        row.status = 'fail';
        row.detail = e && e.name === 'AbortError' ? 'timeout after ' + timeoutMs + 'ms' : String(e && e.message || e);
        return row;
    } finally {
        clearTimeout(timer);
    }
}

async function status() {
    const steps = [];
    for (const step of STEPS) steps.push(await probe(step));
    const critical = steps.filter(function (s) { return s.critical; });
    const failed = steps.filter(function (s) { return s.status !== 'ok'; });
    return {
        ok: failed.length === 0,
        at: new Date().toISOString(),
        order: 'portal -> airflow -> control snapshot -> sara -> services -> page assets',
        steps: steps,
        summary: {
            total: steps.length,
            ok: steps.length - failed.length,
            failed: failed.length,
            criticalTotal: critical.length,
            criticalFailed: critical.filter(function (s) { return s.status !== 'ok'; }).length,
            ready: critical.every(function (s) { return s.status === 'ok'; })
        }
    };
}

async function recheck(id) {
    const step = STEPS.find(function (s) { return s.id === id; });
    if (!step) return { ok: false, error: 'unknown step id', ids: IDS.slice() };
    const result = await probe(step);
    return {
        ok: result.status === 'ok',
        id: result.id,
        result: result,
        hint: result.status === 'ok' ? null : result.fix
    };
}

function repairPreview(id) {
    const step = STEPS.find(function (s) { return s.id === id; });
    if (!step) return { ok: false, error: 'unknown step id', ids: IDS.slice() };
    const plan = REPAIRS[step.id];
    const nonce = crypto.randomBytes(16).toString('hex');
    const now = Date.now();
    repairNonce = { nonce: nonce, id: step.id, at: now };
    return {
        ok: true, dry_run: true, id: step.id, label: step.label,
        mode: plan.mode, automatic: plan.auto, plan: plan.plan, hint: step.fix,
        attempts: plan.auto ? REPAIR_ATTEMPTS : 0,
        backoff_ms: plan.auto ? REPAIR_BACKOFF_MS : 0,
        confirmation_nonce: nonce,
        nonce_expires_at: new Date(now + NONCE_TTL_MS).toISOString(),
        note: 'the caller supplies only a fixed step id and the server nonce; no url, path, command or timeout'
    };
}

async function repairApply(body) {
    const b = body || {};
    const id = String(b.id || '');
    const step = STEPS.find(function (s) { return s.id === id; });
    if (!step) return { ok: false, error: 'unknown step id', ids: IDS.slice() };
    if (b.apply !== true && b.apply !== 'true') return repairPreview(id);
    if (!repairNonce || String(b.confirmation_nonce || '') !== repairNonce.nonce ||
        repairNonce.id !== id || Date.now() - repairNonce.at > NONCE_TTL_MS) {
        /* A wrong guess must not burn the nonce a legitimate preview issued. */
        return { ok: false, id: id, error: 'confirmation nonce missing or expired' };
    }
    repairNonce = null; /* single use */
    const plan = REPAIRS[id];
    if (!plan.auto) {
        return { ok: false, id: id, mode: 'operator', applied: false,
                 plan: plan.plan, hint: step.fix,
                 note: 'no process was spawned; an operator must act from a shell' };
    }
    const tries = [];
    for (let i = 0; i < REPAIR_ATTEMPTS; i++) {
        const r = await probe(step);
        tries.push({ attempt: i + 1, status: r.status, detail: r.detail, ms: r.ms });
        if (r.status === 'ok') {
            return { ok: true, id: id, mode: 'recheck', applied: true,
                     attempts: tries, result: r, hint: null };
        }
        if (i < REPAIR_ATTEMPTS - 1) {
            await new Promise(function (resolve) { setTimeout(resolve, REPAIR_BACKOFF_MS); });
        }
    }
    return { ok: false, id: id, mode: 'recheck', applied: true,
             attempts: tries, result: tries[tries.length - 1], hint: step.fix,
             note: 'recheck exhausted; the failure is real, not a transient timeout' };
}

function registerBootApi(o) {
    const app = o.app;
    const fileAuth = o.fileAuth;
    const ownerOnly = o.ownerOnly || function (req, res, next) { next(); };

    app.get('/api/boot/status', fileAuth, async function (req, res) {
        try { res.json(await status()); }
        catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    app.post('/api/boot/recheck', fileAuth, ownerOnly, async function (req, res) {
        try {
            const id = String((req.body && req.body.id) || '');
            res.json(await recheck(id));
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });

    /* Preview is the default: a caller sends only an id. Apply needs the
       single-use nonce from that preview and stays behind the owner guard. */
    app.post('/api/boot/repair', fileAuth, ownerOnly, async function (req, res) {
        try {
            const id = String((req.body && req.body.id) || '');
            res.json(await repairApply({
                id: id,
                apply: req.body && req.body.apply,
                confirmation_nonce: req.body && req.body.confirmation_nonce
            }));
        } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
    });
}

module.exports = { registerBootApi, status, recheck, repairPreview, repairApply,
                   REPAIRS, REPAIR_ATTEMPTS, REPAIR_BACKOFF_MS, STEPS, IDS };
