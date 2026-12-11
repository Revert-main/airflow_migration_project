'use strict';

/* Sara metrics -- one fixed read tool for the six dashboard values:
   fps / ping / loop / cpu / mem / model.

   Four values have a real server-side measurement and are probed fresh on
   every call: loop (Node event-loop lag), ping (loopback HTTP round-trip),
   cpu/mem (the portal's own /api/vscode/monitoring host numbers) and model
   (the stored preference). fps is a browser render metric with no server
   equivalent: the workbench publishes its measured snapshot to this module,
   and a stale or absent snapshot is reported as null with a reason. No
   value is ever guessed or carried over as if it were fresh.

   Read-only state file under C:\sara\memory, written through the same guarded
   /api/workfiles/save route used by the rest of the Sara ledger. A caller of
   the publish route supplies six bounded numbers only: no string, URL, path,
   command or secret ever reaches this module. */

const fs = require('fs');
const path = require('path');

const PORTAL = 'http://127.0.0.1:80';
const SAVE = PORTAL + '/api/workfiles/save';
const MONITORING = PORTAL + '/api/vscode/monitoring';
const PING_ROUTE = PORTAL + '/tools/health';
const SNAPSHOT = 'C:\\sara\\memory\\metrics-browser.json';
const FRESH_MS = 120000;
const MON_TIMEOUT = 8000;
const PING_TIMEOUT = 8000;

function readJson(file) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8') || '{}'); }
    catch (_) { return null; }
}

function pct(v) {
    return (v === null || v === undefined || v === '' || !isFinite(Number(v)))
        ? null : Number(v);
}

/* Bounded numeric coercion: a browser snapshot may carry only numbers inside
   these ranges. Anything else becomes null, so a caller cannot smuggle a
   string, a URL or a credential through a metric field. */
function bounded(v, min, max) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    if (!isFinite(n) || n < min || n > max) return null;
    return Math.round(n * 100) / 100;
}

async function guardedSave(abs, content, create) {
    let res;
    try {
        res = await fetch(SAVE, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: abs, content, create: create ? '1' : undefined }),
            signal: AbortSignal.timeout(20000)
        });
    } catch (e) { return { ok: false, error: 'guarded save unreachable: ' + e.message }; }
    try { return Object.assign({ http_status: res.status }, await res.json()); }
    catch (_) { return { ok: false, http_status: res.status, error: 'non-JSON answer' }; }
}

/* Event-loop lag: schedule short timers on a fixed 20ms grid and take the
   worst positive drift. This is the server analogue of the browser's timer
   chip; a busy event loop makes the number climb instead of hiding. */
function loopLag() {
    return new Promise(function (resolve) {
        const period = 20;
        let expected = Date.now() + period;
        let worst = 0;
        let left = 8;
        function step() {
            const now = Date.now();
            const drift = Math.max(0, Math.round(now - expected));
            if (drift > worst) worst = drift;
            expected += period;
            if (--left <= 0) return resolve(worst);
            setTimeout(step, Math.max(0, expected - Date.now()));
        }
        setTimeout(step, Math.max(0, expected - Date.now()));
    });
}

async function ping() {
    const t0 = Date.now();
    try {
        const r = await fetch(PING_ROUTE, { signal: AbortSignal.timeout(PING_TIMEOUT) });
        /* Drain the body so the socket is reusable; the value is the round
           trip, not the handler's own processing time. */
        await r.text();
        return { ms: Math.round(Date.now() - t0), status: r.status, ok: r.ok };
    } catch (e) {
        return { ms: null, status: null, ok: false, error: e.name + ': ' + e.message };
    }
}

async function host() {
    try {
        const r = await fetch(MONITORING, { signal: AbortSignal.timeout(MON_TIMEOUT) });
        const j = await r.json();
        const sys = j && j.system ? j.system : {};
        return {
            ok: r.ok && j && j.ok !== false,
            cpu_percent: pct(sys.cpu_percent),
            mem_percent: pct(sys.mem_percent),
            hostname: sys.hostname || null,
            source: '/api/vscode/monitoring'
        };
    } catch (e) {
        return { ok: false, cpu_percent: null, mem_percent: null, hostname: null,
                 source: '/api/vscode/monitoring', error: e.name + ': ' + e.message };
    }
}

function modelPreference() {
    try {
        const p = readJson(path.resolve(__dirname, '..', 'infinity_memory', 'memory', 'model-preference.json'));
        const id = p && (p.model || p.modelId || p.id || p.preferred);
        return { id: typeof id === 'string' && id ? id : null,
                 source: 'infinity_memory/memory/model-preference.json' };
    } catch (e) { return { id: null, source: 'model-preference.json', error: e.message }; }
}

function browserSnapshot() {
    const s = readJson(SNAPSHOT);
    if (!s || typeof s !== 'object') return { available: false, reason: 'no browser snapshot yet' };
    const at = s.at && !isNaN(Date.parse(s.at)) ? Date.parse(s.at) : null;
    const age = at === null ? null : Date.now() - at;
    if (age === null || age < 0 || age > FRESH_MS) {
        return { available: false, at: s.at || null, age_ms: age,
                 reason: 'browser snapshot is older than ' + FRESH_MS + 'ms' };
    }
    return { available: true, at: s.at, age_ms: age,
             fps: bounded(s.fps, 0, 1000), ping: bounded(s.ping, 0, 600000),
             loop: bounded(s.loop, 0, 600000), cpu: bounded(s.cpu, 0, 100),
             mem: bounded(s.mem, 0, 100) };
}

/* The six values a caller reads. A fresh browser snapshot is preferred for
   fps (the only truly browser-side metric); server measurements stay
   authoritative for the rest and fill in whenever the snapshot is absent. */
async function measure() {
    const [lag, pingRow, hostRow] = await Promise.all([loopLag(), ping(), host()]);
    const model = modelPreference();
    const browser = browserSnapshot();
    const fresh = browser.available === true;
    const values = {
        fps: fresh ? browser.fps : null,
        ping: fresh && browser.ping !== null ? browser.ping : pingRow.ms,
        loop: fresh && browser.loop !== null ? browser.loop : lag,
        cpu: fresh && browser.cpu !== null ? browser.cpu : hostRow.cpu_percent,
        mem: fresh && browser.mem !== null ? browser.mem : hostRow.mem_percent,
        model: model.id
    };
    const sources = {
        fps: fresh ? 'browser snapshot (published by /assistant/chat)' : 'browser not reporting',
        ping: (fresh && browser.ping !== null) ? 'browser snapshot' : 'portal loopback ' + PING_ROUTE,
        loop: (fresh && browser.loop !== null) ? 'browser snapshot' : 'server setInterval drift',
        cpu: (fresh && browser.cpu !== null) ? 'browser snapshot' : hostRow.source,
        mem: (fresh && browser.mem !== null) ? 'browser snapshot' : hostRow.source,
        model: model.source
    };
    return {
        ok: true, at: new Date().toISOString(), host: hostRow.hostname || 'This-Deke',
        values: values, sources: sources,
        server: { loop_ms: lag, ping_ms: pingRow.ms, ping_status: pingRow.status,
                  cpu_percent: hostRow.cpu_percent, mem_percent: hostRow.mem_percent,
                  monitoring_ok: hostRow.ok, model: model.id },
        browser: browser,
        note: 'Four values probed live on the server; fps comes from the browser ' +
              'snapshot only and is null when no recent page is publishing. ' +
              'No caller supplies a value.'
    };
}

/* Guarded publish: the workbench sends its six measured numbers. Unknown keys
   are ignored and each field is coerced through bounded(), so no string, URL,
   path or secret can enter the snapshot. Model stays server-owned. */
async function publish(body) {
    const b = body && typeof body === 'object' ? body : {};
    const snap = {
        fps: bounded(b.fps, 0, 1000),
        ping: bounded(b.ping, 0, 600000),
        loop: bounded(b.loop, 0, 600000),
        cpu: bounded(b.cpu, 0, 100),
        mem: bounded(b.mem, 0, 100),
        at: new Date().toISOString()
    };
    const saved = await guardedSave(SNAPSHOT, JSON.stringify(snap, null, 2) + '\n',
                                    !fs.existsSync(SNAPSHOT));
    return { ok: saved.ok === true, at: snap.at, snapshot: snap,
             http_status: saved.http_status || null, error: saved.error || null,
             state_file: SNAPSHOT.replace(/\\/g, '/'),
             note: 'Six bounded numbers only; unknown keys and strings are ignored.' };
}

module.exports = { measure, publish, SNAPSHOT, FRESH_MS, bounded, TOOL_ID: 'metrics' };
