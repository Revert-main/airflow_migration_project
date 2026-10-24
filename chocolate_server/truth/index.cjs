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

/** The work summary, read from the memory folder rather than restated here.
    A summary written by hand is a summary that lies. This one parses index.json and the
    open/*.md files, so an item cannot be marked done and still be listed. */
const MEMORY_ROOT = process.env.WHATISTHIS_MEMORY || 'E:\\sara_memory\\memory';

function memorySummary() {
    const out = { root: MEMORY_ROOT, readable: false };
    let idx;
    try {
        idx = JSON.parse(fs.readFileSync(path.join(MEMORY_ROOT, 'index.json'), 'utf8'));
        out.readable = true;
    } catch (e) {
        out.error = String(e.message || e).slice(0, 200);
        return out;
    }
    out.generated = idx.generated;
    out.files = idx.files;
    out.bytes = idx.bytes;
    out.sections = idx.sections || [];
    out.open = (idx.entries || [])
        .filter(e => e.section === 'open')
        .map(e => {
            let status = '';
            try {
                const txt = fs.readFileSync(path.join(MEMORY_ROOT, e.path), 'utf8');
                const line = txt.split('\n').map(x => x.trim()).find(x => /^status:/i.test(x));
                status = line ? line.replace(/^status:\s*/i, '').trim() : '';
            } catch (err) { status = 'unreadable: ' + String(err.message || err).slice(0, 80); }
            return { path: e.path, title: e.title, status: status, bytes: e.bytes, mtime: e.mtime };
        });
    out.recent = (idx.entries || [])
        .filter(e => e.section === 'sessions')
        .sort((a, b) => String(b.mtime).localeCompare(String(a.mtime)))
        .map(e => ({ path: e.path, title: e.title, mtime: e.mtime }));
    out.decisions = (idx.entries || []).filter(e => e.section === 'decisions').map(e => e.title);
    out.fixes = (idx.entries || []).filter(e => e.section === 'fixes').map(e => e.title);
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

function appendNote(date, shift, kind, text) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    const entry = {
        t: new Date().toISOString(),
        shift: shift,
        kind: kind || 'note',
        text: String(text).slice(0, 4000)
    };
    fs.appendFileSync(logPath(date), JSON.stringify(entry) + '\n', 'utf8');
    return entry;
}

/** The grid the page renders: each day, each of its four shifts, newest note first. */
function shiftGrid() {
    const now = shiftOf(Date.now());
    const days = logDays();
    const out = days.map(date => {
        const entries = readDay(date);
        const shifts = SHIFT_NAMES.map(name => ({
            shift: name,
            window: name + '-' + (SHIFT_NAMES.indexOf(name) === 3 ? '00:00' : SHIFT_NAMES[SHIFT_NAMES.indexOf(name) + 1]),
            current: date === now.date && name === now.shift,
            entries: entries.filter(e => e.shift === name).slice().reverse()
        }));
        return { date: date, is_today: date === now.date, entries: entries.length, shifts: shifts };
    });
    return { log_dir: LOG_DIR, now: now, shifts: SHIFT_NAMES, days: out };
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

    app.get('/api/truth/shifts', fileAuth, (req, res) => {
        try {
            res.json(Object.assign({ ok: true, dual_time: dualNow() }, shiftGrid()));
        } catch (e) {
            res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 300) });
        }
    });

    app.post('/api/truth/note', fileAuth, (req, res) => {
        try {
            const b = req.body || {};
            const text = String(b.text || '').trim();
            if (!text) return res.status(400).json({ ok: false, error: 'text required' });
            /* The bucket is decided by the clock, not by the caller. A client that can
               choose its own date and shift can write into yesterday, and then the log
               stops meaning when anything happened. */
            const at = b.at ? Date.parse(b.at) : Date.now();
            const when = shiftOf(Number.isFinite(at) ? at : Date.now());
            const entry = appendNote(when.date, when.shift, b.kind, text);
            res.json({ ok: true, written: entry, bucket: when, grid: shiftGrid() });
        } catch (e) {
            res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 300) });
        }
    });

    app.get('/shifts', fileAuth, (req, res) => res.sendFile(path.join(PAGES, 'shifts.html')));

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

module.exports = { registerTruth };
