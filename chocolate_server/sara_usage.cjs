'use strict';

/* sara_usage -- the ask surface's OWN usage meter (owner order 2026-12-24).
 *
 * Why this exists: every Sara ask turn runs through the same opencode account
 * the duo tools use, and the free-tier 429 quota is shared with no per-source
 * split -- measured 2026-12-24, mimo-free died for BOTH surfaces on the same
 * wall-clock minute. Without a meter nobody can answer "how much of the quota
 * did ask sara actually take". This records one JSONL line per turn with its
 * source, so /api/sara/usage and the terminal `usage` command can show calls,
 * failures and quota errors per source.
 *
 * Append-only with a size guard: the file rolls to a dated sibling past
 * 4 MB rather than growing forever, and nothing is ever deleted in place. */

const fs = require('fs');
const path = require('path');

const MEM_ROOT = (() => {
    try {
        const env = process.env.SARA_MEM_ROOT;
        if (env) { fs.mkdirSync(env, { recursive: true }); fs.accessSync(env, fs.constants.W_OK); return env; }
    } catch (_) { /* fall through */ }
    return 'E:\\sara_memory';
})();
const FILE = path.join(MEM_ROOT, 'sara_usage.jsonl');
const MAX_BYTES = 4 * 1024 * 1024;
const SECRET = /(?:password|passwd|api[_-]?key|secret|credential|bearer|token)\b.{0,45}[=:`]\s*\*{0,2}[A-Za-z0-9_+\-\/]{6,}|\bsk-[A-Za-z0-9_\-]{8,}/i;
const QUOTA = /429|too many requests|rate limit|quota|tool call delta|missing id or name/i;

function rotateIfNeeded() {
    try {
        const st = fs.statSync(FILE);
        if (st.size < MAX_BYTES) return;
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        fs.renameSync(FILE, FILE.replace(/\.jsonl$/, '-' + stamp + '.jsonl'));
    } catch (_) { /* first write, or a locked file: keep appending */ }
}

/* One turn. Never throws: a meter that can crash the route it measures would
   be worse than no meter. `text` is metered by length only -- never stored. */
function record(entry) {
    try {
        const e = entry || {};
        const line = JSON.stringify({
            at: e.at || new Date().toISOString(),
            source: String(e.source || 'unknown').slice(0, 24),   // ask | stream | forum | duo | assistant
            model: String(e.model || '').slice(0, 80) || null,
            ok: !!e.ok,
            ms: Math.max(0, Math.round(Number(e.ms) || 0)),
            chars: Math.max(0, Math.round(Number(e.chars) || 0)),
            quota: QUOTA.test(String(e.error || '')),
            error: e.error ? String(e.error).slice(0, 200).replace(SECRET, '[redacted]') : null,
        });
        rotateIfNeeded();
        fs.appendFileSync(FILE, line + '\n', 'utf8');
        return true;
    } catch (_) { return false; }
}

function readAll() {
    try {
        return fs.readFileSync(FILE, 'utf8')
            .split(/\r?\n/)
            .filter(l => l.trim())
            .map(l => { try { return JSON.parse(l); } catch (_) { return null; } })
            .filter(Boolean);
    } catch (_) { return []; }
}

/* Summary per source (or one source when asked). `sinceMs` defaults to the
   last 7 days so the answer is about the current quota window. */
function summarize(opts) {
    const o = opts || {};
    const since = Date.now() - (Number(o.sinceMs) > 0 ? Number(o.sinceMs) : 7 * 24 * 3600 * 1000);
    const want = o.source ? String(o.source).toLowerCase() : null;
    const rows = readAll().filter(r => want ? String(r.source).toLowerCase() === want : true)
        .filter(r => Date.parse(r.at) >= since);
    const by = {};
    for (const r of rows) {
        const k = r.source || 'unknown';
        const b = by[k] || (by[k] = { calls: 0, ok: 0, fail: 0, quota: 0, msTotal: 0, chars: 0, errors: {} });
        b.calls++;
        if (r.ok) b.ok++; else b.fail++;
        if (r.quota) b.quota++;
        b.msTotal += r.ms || 0;
        b.chars += r.chars || 0;
        if (r.error) b.errors[r.error] = (b.errors[r.error] || 0) + 1;
    }
    for (const b of Object.values(by)) {
        b.avgMs = b.calls ? Math.round(b.msTotal / b.calls) : 0;
        delete b.msTotal;
        b.topErrors = Object.entries(b.errors || {}).sort((a, z) => z[1] - a[1]).slice(0, 3)
            .map(([error, count]) => ({ error, count }));
        delete b.errors;
    }
    return { ok: true, file: FILE.replace(/\\/g, '/'), windowDays: Math.round((Number(o.sinceMs) > 0 ? Number(o.sinceMs) : 7 * 24 * 3600 * 1000) / 86400000),
             total: rows.length, sources: by };
}

module.exports = { record, summarize, FILE };
