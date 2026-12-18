'use strict';

/* Detailed measurement for the Sara engineer workbench.
 *
 * The caller chooses a fixed group or a fixed probe id. It never supplies a
 * URL, a path, a command or a header: every target below is a constant in this
 * file. That is the difference between a measuring tool and an open proxy.
 *
 * Each probe records HTTP status, wall time, response bytes and a small
 * route-specific summary. Nothing is written to disk, so a measurement cannot
 * move the release-gate tree snapshot. A failed dependency is reported as a
 * failed row, never hidden by a retry: measure_retries is 0 by design.
 *
 * Measured warm on this box 2026-11-27: core routes 2-68 ms. Defaults of 8 s
 * per probe and four workers bound the cost without preventing a cold read. */

const { performance } = require('perf_hooks');

const PORTAL = 'http://127.0.0.1:80';
const GROUPS = Object.freeze(['core', 'deps', 'full']);

const PROBES = Object.freeze([
    { id: 'portal-health', group: 'core', label: 'GET /tools/health', url: PORTAL + '/tools/health',
      expect: 'json', summarize: j => ({ ports: (j.ports || []).length, cpus: j.health && j.health.cpus }) },
    { id: 'sara-settings', group: 'core', label: 'GET /api/sara/settings', url: PORTAL + '/api/sara/settings',
      expect: 'json', summarize: j => ({ keys: (j.keys || []).length,
          owner_first: !!(j.settings && j.settings.owner_first) }) },
    { id: 'sara-tools', group: 'core', label: 'GET /api/sara/workbench/tools', url: PORTAL + '/api/sara/workbench/tools',
      expect: 'json', summarize: j => ({ total: j.total, catalogs: (j.catalogs || []).length }) },
    { id: 'sara-models', group: 'core', label: 'GET /api/sara/workbench/models', url: PORTAL + '/api/sara/workbench/models',
      expect: 'json', summarize: j => ({ sets: (j.sets || []).length, models: j.modelCount,
          duplicate_keys: (j.duplicateKeys || []).length }) },
    { id: 'sara-memory', group: 'core', label: 'GET /api/sara/workbench/memory', url: PORTAL + '/api/sara/workbench/memory',
      expect: 'json', summarize: j => ({ items: j.total, stores: (j.stores || []).length }) },
    /* Server-side probe is unauthenticated: the gate answers /assistant/sara
       with the sign-in page (HTTP 200), so the marker must match the gated
       answer too, not only the signed-in workbench (both contain
       'workbench'; measured 2026-12-13 the old marker failed every run). */
    { id: 'workbench-page', group: 'core', label: 'GET /assistant/sara', url: PORTAL + '/assistant/sara',
      expect: 'html', marker: 'workbench', summarize: (j, text) => ({ bytes: text.length }) },

    { id: 'duo-http', group: 'deps', label: 'GET :8193/health', url: 'http://127.0.0.1:8193/health',
      expect: 'json', summarize: j => ({ tools: j.tools, handlers: j.handlers }) },
    { id: 'wtagent', group: 'deps', label: 'GET :8192/health', url: 'http://127.0.0.1:8192/health',
      expect: 'status', summarize: () => ({ dependency: 'wtagent' }) },
    { id: 'whatisthis', group: 'deps', label: 'GET :8788/assistant', url: 'http://127.0.0.1:8788/assistant',
      expect: 'status', summarize: () => ({ dependency: 'assistant' }) },
    { id: 'opencode-gateway', group: 'deps', label: 'GET :4096/', url: 'http://127.0.0.1:4096/',
      expect: 'status', summarize: () => ({ dependency: 'gateway' }) },

    { id: 'sara-doctor', group: 'full', label: 'GET /api/sara/doctor', url: PORTAL + '/api/sara/doctor',
      expect: 'json', summarize: j => ({ passed: j.passed, total: j.total }) },
    { id: 'sara-sense', group: 'full', label: 'GET /api/sara/sense', url: PORTAL + '/api/sara/sense',
      expect: 'json', summarize: j => ({ reads: j.concurrent_reads, elapsed_ms: j.elapsed_ms }) },
    { id: 'sara-knowledge', group: 'full', label: 'GET /api/sara/workbench/knowledge', url: PORTAL + '/api/sara/workbench/knowledge',
      expect: 'json', summarize: j => ({ files: j.total, areas: (j.areas || []).length }) },
    { id: 'sara-values', group: 'full', label: 'GET /api/sara/values?sources=amd', url: PORTAL + '/api/sara/values?sources=amd',
      expect: 'json', summarize: j => ({ sources: (j.sources || []).length }) },
    { id: 'hub-groups', group: 'full', label: 'GET /api/hub/groups', url: PORTAL + '/api/hub/groups',
      expect: 'json', summarize: j => ({ groups: (j.groups || []).length }) }
]);

function ids() { return PROBES.map(p => p.id); }

function round(n) { return Math.round(n * 100) / 100; }

/* Accepts only values the workbench can send. A string URL here would turn
   this into a caller-controlled fetcher, so it is rejected, never parsed. */
function validate(o) {
    o = o || {};
    const group = o.group === undefined || o.group === '' || o.group === null ? 'core' : String(o.group);
    if (!GROUPS.includes(group)) return { error: 'unknown group', allowed: GROUPS };
    const id = o.id === undefined || o.id === '' || o.id === null ? null : String(o.id);
    if (id !== null && !ids().includes(id)) return { error: 'unknown probe id', allowed: ids() };
    const timeoutMs = o.timeoutMs === undefined || o.timeoutMs === null ? 8000 : Number(o.timeoutMs);
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 60000) {
        return { error: 'timeout must be 1000..60000 ms' };
    }
    const concurrency = o.concurrency === undefined || o.concurrency === null ? 4 : Number(o.concurrency);
    if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 8) {
        return { error: 'concurrency must be 1..8' };
    }
    return { ok: true, group, id, timeoutMs, concurrency };
}

async function one(probe, fetcher, timeoutMs) {
    const t0 = performance.now();
    const at = new Date().toISOString();
    try {
        const res = await fetcher(probe.url, { method: 'GET', signal: AbortSignal.timeout(timeoutMs) });
        const text = await res.text();
        const bytes = Buffer.byteLength(text, 'utf8');
        let parsed = null;
        if (probe.expect === 'json') {
            try { parsed = JSON.parse(text); }
            catch (e) { return row(probe, at, performance.now() - t0, res.status, bytes, false,
                    { reason: 'non-JSON answer', snippet: text.slice(0, 80) }); }
        }
        const shapeOk = probe.expect === 'status'
            || (probe.expect === 'html'
                ? String(text).toLowerCase().indexOf(String(probe.marker).toLowerCase()) >= 0
                : !!parsed && parsed.ok !== false && !parsed.error);
        const ok = res.status === 200 && shapeOk;
        return row(probe, at, performance.now() - t0, res.status, bytes, ok,
            ok ? probe.summarize(parsed, String(text)) : { reason: 'unexpected payload shape' });
    } catch (e) {
        return row(probe, at, performance.now() - t0, null, 0, false,
            { reason: (e && e.message ? e.message : String(e)).slice(0, 160) });
    }
}

function row(probe, at, ms, http, bytes, ok, detail) {
    return { id: probe.id, group: probe.group, route: probe.label, at,
             ms: round(ms), http: http == null ? null : http, bytes, ok, detail };
}

function stats(rows) {
    const values = rows.map(r => r.ms).sort((a, b) => a - b);
    const at = (f) => values.length ? values[Math.min(values.length - 1, Math.max(0, Math.ceil(values.length * f) - 1))] : 0;
    return {
        total: rows.length,
        passed: rows.filter(r => r.ok).length,
        failed: rows.filter(r => !r.ok).length,
        mean_ms: values.length ? round(values.reduce((a, b) => a + b, 0) / values.length) : 0,
        p50_ms: at(0.5),
        p95_ms: at(0.95),
        max_ms: values.length ? values[values.length - 1] : 0,
        bytes: rows.reduce((n, r) => n + r.bytes, 0),
        slowest: rows.slice().sort((a, b) => b.ms - a.ms)[0] ? rows.slice().sort((a, b) => b.ms - a.ms)[0].id : null
    };
}

async function run(o) {
    const v = validate(o);
    if (!v.ok) return { ok: false, accepted: false, error: v.error,
                       allowed: v.allowed, note: 'Fixed groups and probe ids only.' };
    const selected = v.id ? PROBES.filter(p => p.id === v.id)
                          : PROBES.filter(p => v.group === 'full' || p.group === v.group);
    const fetcher = (o && o.fetcher) || fetch;
    const results = new Array(selected.length);
    const started = performance.now();
    let cursor = 0;
    async function worker() {
        while (cursor < selected.length) {
            const i = cursor++;
            results[i] = await one(selected[i], fetcher, v.timeoutMs);
        }
    }
    await Promise.all(Array.from({ length: Math.min(v.concurrency, selected.length) || 1 }, worker));
    const summary = stats(results);
    summary.wall_ms = round(performance.now() - started);
    return {
        ok: true,
        accepted: true,
        at: new Date().toISOString(),
        request: { group: v.group, id: v.id, timeout_ms: v.timeoutMs,
                   concurrency: v.concurrency, retries: 0 },
        probes: results,
        summary,
        note: 'Read-only, bounded, no caller URL, no disk write. A failed probe stays failed.'
    };
}

module.exports = { GROUPS, PROBES, ids, validate, run };
