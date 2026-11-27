'use strict';

/* Sara Modal eyes on the engineer's work. Read-only: git status, the newest
   project logs, the live service/port state and the Sara module manifests.
   This gives the model a factual picture of what is being built right now,
   instead of a claim. No secrets and no mutation live in this module. */

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const LOG_DIR = path.join(ROOT, 'logs');

function gitStatus(done) {
    execFile('git.exe', ['-C', ROOT, 'status', '--short'], { timeout: 15000, windowsHide: true, maxBuffer: 1 << 20 },
        (err, stdout, stderr) => done(
            err ? [] : String(stdout).split(/\r?\n/).filter(Boolean).slice(0, 200),
            err ? String(err.message || stderr || err).slice(0, 300) : null));
}

function recentLogs(limit) {
    let files = [];
    try {
        files = fs.readdirSync(LOG_DIR, { withFileTypes: true })
            .filter(e => e.isFile())
            .map(e => ({ name: e.name, full: path.join(LOG_DIR, e.name), mtime: fs.statSync(path.join(LOG_DIR, e.name)).mtimeMs }))
            .sort((a, b) => b.mtime - a.mtime)
            .slice(0, limit || 8);
    } catch (_) { return []; }
    return files.map(f => {
        let tail = '';
        try { tail = fs.readFileSync(f.full, 'utf8').split(/\r?\n/).filter(Boolean).slice(-6).join('\n').slice(-1200); } catch (_) { /* unreadable log is skipped */ }
        return { name: f.name, modified: new Date(f.mtime).toISOString(), tail };
    });
}

function moduleManifest() {
    /* Read the directory, do not keep a six-name literal: there are more Sara
       modules than that, and a stale list makes an observe snapshot look
       complete while it is blind to most of the code. */
    let names = [];
    try { names = fs.readdirSync(__dirname).filter(n => /^sara_.*\.cjs$/.test(n)).sort(); } catch (_) { /* reported as empty */ }
    const out = [];
    for (const name of names) {
        const f = path.join(__dirname, name);
        try {
            const st = fs.statSync(f);
            out.push({ name, bytes: st.size, modified: st.mtime.toISOString() });
        } catch (_) { out.push({ name, missing: true }); }
    }
    return out;
}

function snapshot(done) {
    gitStatus((changes, gitError) => {
        const saraChanges = changes.filter(l => /sara|vscode\.html|server\.cjs/.test(l));
        const logs = recentLogs();
        let logsError = null;
        try { fs.accessSync(LOG_DIR); } catch (e) { logsError = 'log directory unreadable: ' + e.code; }
        done({
            ok: !gitError && !logsError,
            at: new Date().toISOString(),
            git: { available: !gitError, error: gitError, changed: changes.length, sara: saraChanges },
            modules: moduleManifest(),
            logs,
            logs_error: logsError,
            note: 'Read-only. This is what the engineer is changing on this box right now.'
        });
    });
}

module.exports = { snapshot, gitStatus, recentLogs, moduleManifest };
