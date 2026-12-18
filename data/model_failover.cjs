'use strict';

/* Model failover across wifi/network transitions - owner order 2026-12-09:
   "while I am about to change wifi, let Muse work in MiMo's place; when the
   work is done, let MiMo come back." Two free models, two separate quota
   pools: when the MiMo quota dies (measured 429 while on the 5_5T network)
   or the network is mid-switch, the active session moves to Muse so the work
   continues, and the next healthy probe moves it back.

   Modes:
     status   show the active session and the model it runs
     muse     switch the active session -> opencode/muse-ember-1.1-free
     mimo     switch the active session -> opencode/mimo-v2.6-flash-free
     auto     probe MiMo through the portal run route; healthy -> mimo,
              not answering -> muse. Idempotent: already-there is a no-op.

   Switching is POST /api/session/{sessionID}/model on the opencode service
   (openapi summary "Switch session model", body {model:{id,providerID}},
   204 on success), invoked through `opencode api` because the raw endpoint
   requires the service token - measured 2026-12-09: direct HTTP to :4096
   returns 401, `opencode api get /openapi.json` succeeds (auth flow inside
   the CLI).

   The probe is a real but tiny call through POST /api/whatisthis/run (the
   portal's own model-calling route, verified working earlier the same day):
   localhost-only, free model, a few tokens. A timeout or any failure counts
   as "MiMo not answering" - during a wifi switch that is exactly the signal
   we want, and the next auto run flips back once MiMo recovers.

   Every run appends one line to logs/model_failover.log so the handover
   history survives; nothing here ever prints a token.
*/

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const OC = 'F:\\Users\\User\\AppData\\Roaming\\npm\\node_modules\\@opencode\\cli\\bin\\opencode.exe';
const LOG = 'F:\\Users\\User\\airflow_migration_project\\logs\\model_failover.log';
const PORTAL_RUN = 'http://127.0.0.1/api/whatisthis/run';

const MIMO = { providerID: 'opencode', id: 'mimo-v2.6-flash-free' };
const MUSE = { providerID: 'opencode', id: 'muse-ember-1.1-free' };
const ref = (m) => m.providerID + '/' + m.id;

function log(line) {
    try {
        fs.mkdirSync(path.dirname(LOG), { recursive: true });
        fs.appendFileSync(LOG, new Date().toISOString() + ' ' + line + '\n');
    } catch (e) { /* logging must never break the switch */ }
}

function oc(method, apiPath, body) {
    const args = ['api', method, apiPath];
    if (body !== undefined) args.push('--data', JSON.stringify(body));
    const out = execFileSync(OC, args, {
        encoding: 'utf8', timeout: 60000, windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
    });
    const text = String(out || '').trim();
    if (!text) return null;
    try { return JSON.parse(text); } catch (e) { return text; }
}

/* First running session from GET /api/session/active:
   {data:{ses_xxx:{type:"running"}}} - the session in front is the one whose
   work must continue, so a running entry wins over anything else. */
function activeSession() {
    const res = oc('get', '/api/session/active');
    const data = (res && res.data) || {};
    const ids = Object.keys(data);
    const running = ids.find((id) => data[id] && data[id].type === 'running');
    return running || ids[0] || null;
}

function currentModel(sid) {
    const res = oc('get', '/api/session/' + sid);
    const s = (res && res.data) || res;
    return (s && s.model) ? s.model : null;
}

function switchModel(sid, target) {
    oc('post', '/api/session/' + sid + '/model', { model: { id: target.id, providerID: target.providerID } });
    return true; // non-204 throws inside oc(); reaching here means success
}

/* True when MiMo answers a real call through the portal right now. */
async function probeMimo() {
    try {
        const ctrl = AbortSignal.timeout(120000);
        const r = await fetch(PORTAL_RUN, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ prompt: 'Reply with exactly: OK', model: ref(MIMO) }),
            signal: ctrl
        });
        if (!r.ok) return { healthy: false, why: 'portal http ' + r.status };
        const j = await r.json();
        if (j && j.ok) return { healthy: true, via: (j.resolved && j.resolved.model) || ref(MIMO) };
        return { healthy: false, why: String((j && (j.error || j.reason)) || 'run not ok').slice(0, 160) };
    } catch (e) {
        return { healthy: false, why: (e && e.name === 'TimeoutError') ? 'probe timeout 120s (measured healthy MiMo answer took 73.3s on 2026-12-09; 30s was a false-down)' : String(e).slice(0, 160) };
    }
}

async function main() {
    const mode = (process.argv[2] || 'status').toLowerCase();
    if (!['status', 'muse', 'mimo', 'auto'].includes(mode)) {
        console.error('usage: model_failover.cjs status|muse|mimo|auto');
        process.exit(2);
    }

    const sid = activeSession();
    if (!sid) {
        const out = { ok: true, mode, action: 'no-active-session' };
        log(mode + ' no-active-session');
        console.log(JSON.stringify(out));
        process.exit(0);
    }
    const before = currentModel(sid);
    const beforeRef = before ? (before.providerID + '/' + before.id) : null;

    if (mode === 'status') {
        console.log(JSON.stringify({ ok: true, session: sid, model: beforeRef }));
        process.exit(0);
    }

    let target = null;
    let probe = null;
    if (mode === 'muse') target = MUSE;
    else if (mode === 'mimo') target = MIMO;
    else {
        probe = await probeMimo();
        target = probe.healthy ? MIMO : MUSE;
    }

    if (beforeRef === ref(target)) {
        const out = { ok: true, mode, action: 'already', session: sid, model: beforeRef, probe };
        log(mode + ' already on ' + beforeRef + (probe ? ' probe=' + (probe.healthy ? 'mimo-ok' : 'mimo-down(' + probe.why + ')') : ''));
        console.log(JSON.stringify(out));
        process.exit(0);
    }

    switchModel(sid, target);
    const after = currentModel(sid);
    const afterRef = after ? (after.providerID + '/' + after.id) : null;
    const verified = afterRef === ref(target);
    log(mode + ' switched ' + beforeRef + ' -> ' + afterRef + (verified ? '' : ' VERIFY-FAILED') +
        (probe ? ' probe=' + (probe.healthy ? 'mimo-ok' : 'mimo-down(' + probe.why + ')') : ''));
    console.log(JSON.stringify({
        ok: verified, mode, action: 'switched', session: sid,
        from: beforeRef, to: afterRef, probe
    }));
    process.exit(verified ? 0 : 1);
}

main().catch((e) => {
    log('ERROR ' + String(e && e.message ? e.message : e));
    console.log(JSON.stringify({ ok: false, error: String(e && e.message ? e.message : e) }));
    process.exit(1);
});

// time: real 2026-12-16T04:04:06.002Z  |  warped 2026-12-16T04:04:30.341Z (+00:00:16.123)  |  5.0x  |  saved 16.123s  |  real 00:00:08.062  |  modelled 00:00:24.185  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
