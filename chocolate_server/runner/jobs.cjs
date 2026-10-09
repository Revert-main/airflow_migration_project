'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

/* ================= Job registry =================
   Every "run" in the portal becomes a job: an id, the exact argv, a status, and a
   capped slice of its output. Foreground runs are jobs too — they just block the caller
   until they finish, so background and direct share one code path and one history. */

const MAX_JOBS = 60;
const MAX_OUTPUT_BYTES = 200000;
const DEFAULT_TIMEOUT_MS = 120000;
const MAX_TIMEOUT_MS = 900000;

const jobs = new Map();
const order = [];

function outDir() {
    const d = path.join(os.tmpdir(), 'portal-run-jobs');
    try { fs.mkdirSync(d, { recursive: true }); } catch (e) { /* read-only tmp */ }
    return d;
}

function newId() {
    return 'job_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}

function publicView(j, withOutput) {
    const v = {
        id: j.id,
        method: j.method,
        runtime: j.runtime,
        file: j.file,
        argv: j.argv,
        cwd: j.cwd,
        status: j.status,
        exitCode: j.exitCode,
        startedAt: j.startedAt,
        endedAt: j.endedAt,
        ms: j.endedAt ? j.endedAt - j.startedAt : Date.now() - j.startedAt,
        bytes: j.bytes,
        truncated: j.truncated
    };
    if (withOutput) {
        v.output = j.logPath && fs.existsSync(j.logPath) ? fs.readFileSync(j.logPath, 'utf8') : j.tail;
    }
    return v;
}

function append(job, text) {
    if (!text) return;
    const chunk = Buffer.from(text, 'utf8');
    job.bytes += chunk.length;
    if (job.bytes <= MAX_OUTPUT_BYTES) {
        job.tail = (job.tail + text).slice(-MAX_OUTPUT_BYTES);
    } else {
        if (!job.truncated) job.tail = (job.tail || '') + '\n...[output truncated]...\n';
        job.truncated = true;
    }
    if (job.logPath) {
        try { fs.appendFileSync(job.logPath, text); } catch (e) { /* log is best effort */ }
    }
}

/**
 * Start a job.
 * @param {object} o
 * @param {string} o.argv     command + args, already built by methods.plan()
 * @param {string} o.cwd
 * @param {number} o.timeoutMs
 * @param {object} o.meta     {method, runtime, file}
 * @returns {Promise<object>} the job view
 */
function start(o) {
    const id = newId();
    const job = {
        id: id,
        method: o.meta.method,
        runtime: o.meta.runtime,
        file: o.meta.file,
        argv: o.argv,
        cwd: o.cwd,
        status: 'running',
        exitCode: null,
        startedAt: Date.now(),
        endedAt: null,
        bytes: 0,
        truncated: false,
        tail: '',
        logPath: path.join(outDir(), id + '.log'),
        child: null,
        timer: null
    };
    jobs.set(id, job);
    order.push(id);
    while (order.length > MAX_JOBS) {
        const old = jobs.get(order.shift());
        if (old && old.status === 'running' && old.child) { try { old.child.kill(); } catch (e) { /* gone */ } }
        jobs.delete(old ? old.id : '');
    }

    const done = new Promise((resolve) => {
        let child;
        try {
            child = spawn(o.argv[0], o.argv.slice(1), {
                cwd: o.cwd,
                windowsHide: true,
                env: Object.assign({}, process.env, o.env || {}),
                stdio: ['ignore', 'pipe', 'pipe']
            });
        } catch (e) {
            job.status = 'failed';
            job.endedAt = Date.now();
            job.exitCode = -1;
            append(job, 'spawn failed: ' + e.message + '\n');
            return resolve(job);
        }
        job.child = child;
        child.stdout.on('data', d => append(job, d.toString('utf8')));
        child.stderr.on('data', d => append(job, d.toString('utf8')));
        child.on('error', (e) => {
            job.status = 'failed';
            job.exitCode = -1;
            job.endedAt = Date.now();
            append(job, 'process error: ' + e.message + '\n');
            resolve(job);
        });
        child.on('close', (code, sig) => {
            if (job.timer) { clearTimeout(job.timer); job.timer = null; }
            job.endedAt = Date.now();
            job.exitCode = code == null ? null : code;
            job.status = code === 0 ? 'done' : (sig ? 'stopped' : 'failed');
            job.signal = sig || null;
            resolve(job);
        });

        const cap = Math.min(MAX_TIMEOUT_MS, Math.max(1000, o.timeoutMs || DEFAULT_TIMEOUT_MS));
        job.timer = setTimeout(() => {
            if (job.status === 'running') {
                append(job, '\n[timeout after ' + Math.round(cap / 1000) + 's - killed]\n');
                try { child.kill(); } catch (e) { /* gone */ }
            }
        }, cap);
    });

    job.done = done;
    return { job: job, done: done };
}

async function runToCompletion(o) {
    const started = start(o);
    await started.done;
    return publicView(started.job, true);
}

function waitBackground(o) {
    const started = start(o);
    return publicView(started.job, false);
}

/* Stop a job and wait briefly for the process to actually go away, so the caller is
   never told "stopped" while it is still running, or "running" after it has died. */
async function stop(id) {
    const job = jobs.get(String(id || ''));
    if (!job) return null;
    if (job.status !== 'running') return publicView(job, true);
    append(job, '\n[stopped by request]\n');
    job.status = 'stopping';
    try { job.child.kill(); } catch (e) { /* already gone */ }
    await Promise.race([
        job.done,
        new Promise(r => setTimeout(r, 3000))
    ]);
    if (job.status === 'stopping') job.status = 'stopped';
    return publicView(job, true);
}

function get(id) {
    const job = jobs.get(String(id || ''));
    return job ? publicView(job, true) : null;
}

function list() {
    return order.map(id => jobs.get(id)).filter(Boolean).map(j => publicView(j, false)).reverse();
}

module.exports = {
    start, runToCompletion, waitBackground, stop, get, list,
    publicView, DEFAULT_TIMEOUT_MS, MAX_TIMEOUT_MS
};
