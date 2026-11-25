'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');

const methods = require('./methods.cjs');
const jobs = require('./jobs.cjs');

const PREFIX = '/api/run';
const AIRFLOW_BASE = { host: '127.0.0.1', port: 8091 }; // measured 2026-10-16: .23 foreign device, relay answers on localhost

function airPost(p, body) {
    return new Promise((resolve) => {
        const payload = JSON.stringify(body || {});
        let done = false;
        const finish = (v) => { if (!done) { done = true; resolve(v); } };
        const req = http.request({
            host: AIRFLOW_BASE.host, port: AIRFLOW_BASE.port, path: p, method: 'POST',
            headers: {
                host: AIRFLOW_BASE.host + ':' + AIRFLOW_BASE.port,
                'content-type': 'application/json',
                'content-length': Buffer.byteLength(payload)
            },
            timeout: 20000
        }, (res) => {
            const cs = [];
            res.on('data', d => cs.push(d));
            res.on('end', () => {
                const raw = Buffer.concat(cs).toString('utf8');
                let json = null;
                try { json = JSON.parse(raw); } catch (e) { /* not json */ }
                finish({ status: res.statusCode || 0, json: json, raw: raw });
            });
        });
        req.on('error', (e) => finish({ status: 0, error: e.message }));
        req.on('timeout', () => { req.destroy(); finish({ status: 0, error: 'airflow timeout' }); });
        req.write(payload);
        req.end();
    });
}

/**
 * Register the run surface: one catalogue, one job history, six methods.
 * @param {object} o
 * @param {object} o.app
 * @param {Function} o.fileAuth
 * @param {Function} o.ledger
 * @param {Function} o.ocFetch    (method, path, body) => Promise<{status,json}>
 * @param {string[]} o.roots     folders a file may be run from
 * @param {string} o.defaultCwd
 */
function registerRunner(o) {
    const app = o.app;
    const fileAuth = o.fileAuth;
    const ledger = o.ledger || function () {};
    const ocFetch = o.ocFetch;
    const roots = (o.roots || []).map(r => path.resolve(r));
    const defaultCwd = o.defaultCwd || roots[0];

    function resolveInRoots(rel) {
        const abs = path.resolve(defaultCwd, String(rel || ''));
        const norm = abs.replace(/\\/g, '/');
        const ok = roots.some(r => norm === r.replace(/\\/g, '/') || norm.indexOf(r.replace(/\\/g, '/') + '/') === 0);
        return ok ? abs : null;
    }

    function baseName(p) {
        return path.basename(p).replace(/\.[A-Za-z0-9]+$/, '').replace(/[^A-Za-z0-9_]/g, '_');
    }

    app.get(PREFIX + '/methods', fileAuth, (req, res) => {
        res.json(Object.assign({ ok: true }, methods.catalogue(), {
            roots: roots,
            limits: { timeoutMs: jobs.MAX_TIMEOUT_MS, jobs: 60 }
        }));
    });

    /* What would each method do with this file? Powers the picker in the UI. */
    app.get(PREFIX + '/resolve', fileAuth, (req, res) => {
        const abs = resolveInRoots(req.query.file);
        if (!abs) return res.status(400).json({ ok: false, error: 'file is outside the allowed folders' });
        if (!fs.existsSync(abs)) return res.status(404).json({ ok: false, error: 'no such file' });
        const rows = methods.METHODS.map(m => {
            const p = methods.plan({ file: abs, args: [], method: m.id, interpreter: req.query.interpreter || null });
            return { id: m.id, label: m.label, hint: m.hint, effects: m.effects, async: m.async, runtime: p.runtime, command: p.argv ? p.argv.join(' ') : null, why: p.why };
        });
        res.json({ ok: true, file: abs, runtime: (methods.runtimeFor(abs) || {}).id || null, methods: rows });
    });

    app.post(PREFIX, fileAuth, async (req, res) => {
        const body = req.body || {};
        const method = String(body.method || 'check');
        const abs = resolveInRoots(body.file);
        if (!abs) return res.status(400).json({ ok: false, error: 'file is outside the allowed folders' });
        if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
            return res.status(404).json({ ok: false, error: 'no such file: ' + body.file });
        }
        if (!methods.METHODS.some(m => m.id === method)) {
            return res.status(400).json({ ok: false, error: 'unknown method: ' + method });
        }
        const spec = methods.plan({
            file: abs,
            args: Array.isArray(body.args) ? body.args.slice(0, 40).map(String) : [],
            method: method,
            interpreter: body.interpreter || null
        });

        if (!spec.argv) {
            return res.status(400).json({ ok: false, error: spec.why, runtime: spec.runtime });
        }
        ledger('RUN', method.toUpperCase(), abs);

        /* dry-run never spawns anything. */
        if (method === 'dry-run') {
            return res.json({ ok: true, method: method, file: abs, command: spec.argv.join(' '), argv: spec.argv, ran: false });
        }

        /* Hand the job to the opencode agent, which has file tools. */
        if (method === 'opencode') {
            const created = await ocFetch('POST', '/session', { title: 'Run ' + path.basename(abs) });
            if (created.status !== 200 || !created.json || !created.json.id) {
                return res.status(502).json({ ok: false, error: 'opencode gateway unavailable' });
            }
            const ask = 'Run this file for me and tell me what happened:\n' +
                path.relative(defaultCwd, abs) + '\n\nReport the result, including any error output.';
            const sent = await ocFetch('POST', '/session/' + created.json.id + '/prompt_async', {
                parts: [{ type: 'text', text: ask }]
            });
            if (sent.status !== 200 && sent.status !== 204) {
                return res.status(502).json({ ok: false, error: 'prompt rejected (HTTP ' + sent.status + ')' });
            }
            return res.json({
                ok: true, method: method, file: abs, ran: false, async: true,
                session: created.json.id, poll: '/api/botphotal/reply?id=' + created.json.id
            });
        }

        /* Run it as a DAG instead of locally: only meaningful inside the dags folder. */
        if (method === 'airflow') {
            const dagId = baseName(abs);
            const r = await airPost('/api/v2/dags/' + encodeURIComponent(dagId) + '/dagRuns', {
                dag_run_id: 'manual__' + new Date().toISOString().replace(/[:.]/g, '-'),
                logical_date: new Date().toISOString(),
                note: 'triggered from the portal run surface'
            });
            if (r.status === 200 || r.status === 201) {
                return res.json({ ok: true, method: method, file: abs, ran: true, dag_id: dagId, dag_run: r.json });
            }
            return res.status(r.status || 502).json({
                ok: false, method: method, file: abs, dag_id: dagId,
                error: 'Airflow refused the trigger: HTTP ' + (r.status || 0) + ' ' + String(r.raw || '').slice(0, 300),
                hint: 'the file must live in the Airflow dags folder and its dag_id must be ' + dagId
            });
        }

        const timeoutMs = Math.min(jobs.MAX_TIMEOUT_MS, Math.max(1000, Number(body.timeoutMs) || jobs.DEFAULT_TIMEOUT_MS));
        const opts = {
            argv: spec.argv,
            cwd: (body.cwd && resolveInRoots(body.cwd)) || defaultCwd,
            timeoutMs: timeoutMs,
            meta: { method: method, runtime: spec.runtime, file: abs }
        };

        if (method === 'background') {
            const view = jobs.waitBackground(opts);
            return res.json({ ok: true, method: method, file: abs, ran: true, async: true, job: view, log: '/api/run/jobs/' + view.id });
        }
        const view = await jobs.runToCompletion(opts);
        return res.json({ ok: view.status === 'done', method: method, file: abs, ran: true, job: view, log: '/api/run/jobs/' + view.id });
    });

    app.get(PREFIX + '/jobs', fileAuth, (req, res) => {
        res.json({ ok: true, jobs: jobs.list() });
    });

    app.get(PREFIX + '/jobs/:id', fileAuth, (req, res) => {
        const j = jobs.get(req.params.id);
        if (!j) return res.status(404).json({ ok: false, error: 'no such job' });
        res.json({ ok: true, job: j });
    });

    app.post(PREFIX + '/jobs/:id/stop', fileAuth, async (req, res) => {
        const j = await jobs.stop(req.params.id);
        if (!j) return res.status(404).json({ ok: false, error: 'no such job' });
        res.json({ ok: true, job: j });
    });

    return { jobs: jobs, methods: methods };
}

module.exports = { registerRunner, PREFIX };

// time: real 2026-10-26T15:11:19.073Z  |  warped 2026-10-26T15:13:02.467Z (+00:01:43.395)  |  5.0x  |  saved 103.395s  |  real 00:00:51.697  |  modelled 00:02:35.092  |  timesession: saved by the session that wrote it
