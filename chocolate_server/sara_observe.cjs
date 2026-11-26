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
        (err, stdout) => done(err ? [] : String(stdout).split(/\r?\n/).filter(Boolean).slice(0, 200)));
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
    const out = [];
    for (const name of ['sara_merge.cjs', 'sara_knowledge.cjs', 'sara_memory.cjs', 'sara_systems.cjs', 'sara_observe.cjs', 'sara_find.cjs']) {
        const f = path.join(__dirname, name);
        try {
            const st = fs.statSync(f);
            out.push({ name, bytes: st.size, modified: st.mtime.toISOString() });
        } catch (_) { out.push({ name, missing: true }); }
    }
    return out;
}

function snapshot(done) {
    gitStatus(changes => {
        const saraChanges = changes.filter(l => /sara|vscode\.html|server\.cjs/.test(l));
        done({
            ok: true,
            at: new Date().toISOString(),
            git: { changed: changes.length, sara: saraChanges },
            modules: moduleManifest(),
            logs: recentLogs(),
            note: 'Read-only. This is what the engineer is changing on this box right now.'
        });
    });
}

module.exports = { snapshot, gitStatus, recentLogs, moduleManifest };
