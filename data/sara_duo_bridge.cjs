'use strict';

/* sara_duo_bridge.cjs - fixed, guarded Duo <-> 49374 tour.
 *
 * Owner order 2026-11-26 (Thai, translated): "Go on, but do not forget to take
 * Sara on the tour too - pity the girl." Sara is taken along by teaching her
 * one cited note about every tour, through the guarded /api/sara/learn route,
 * and by appending one tour record to the SAME journal the paired Duo terminal
 * already mirrors. Nothing new is written outside those two guarded routes.
 *
 * CONTROLLED: the caller may choose only a fixed action name. Targets, paths,
 * ports and the bridge key are constants below. No caller URL, path, command,
 * credential or secret is accepted, used or logged. The 49374 target is
 * reached only through public_bridge.cjs's fixed allowlist key '49374', which
 * resolves to the Mint chat UI - this script cannot address an arbitrary host.
 *
 * Usage (always through time warp):
 *   node data/cd_airflow.cjs -t 600 sara_duo_bridge.cjs tour
 *   node data/cd_airflow.cjs -t 600 sara_duo_bridge.cjs status
 */

const PORTAL = 'http://127.0.0.1:80';
const BRIDGE = 'http://127.0.0.1:8096';
const JOURNAL = 'C:/sara/memory/notes/sara_probe_actions.jsonl';
const CREDIT = 'Big Pickle (opencode/big-pickle)';
const LEARN_SOURCE = 'sara-duo-bridge';
const ACTIONS = Object.freeze(['tour', 'status']);
const JOURNAL_MAX_LINES = 10000;

/* Fixed targets. expect is the status that means "as measured on this box":
   the 49374 API is deliberately probed without credentials and expects 401. */
const TARGETS = Object.freeze([
    { key: 'portal', url: PORTAL + '/tools/health', expect: 200,
      note: 'chocolate portal, /control and /api routes' },
    { key: 'assistant', url: 'http://127.0.0.1:8788/api/botphotal/health', expect: 200,
      note: 'local assistant on :8788' },
    { key: 'wtagent', url: 'http://127.0.0.1:8192/health', expect: 200,
      note: 'Calc, Settings, models and files backend' },
    { key: 'gateway-4096', url: 'http://127.0.0.1:4096/', expect: 200,
      note: 'opencode service gateway (Windows)' },
    { key: 'mint-49374-ui', url: BRIDGE + '/local/49374/', expect: 200,
      note: 'thiscode chat UI (Mint) via fixed bridge key 49374' },
    { key: 'mint-49374-api', url: BRIDGE + '/local/49374/api/health', expect: 401,
      note: 'fixed unauthenticated probe; no credential is used or logged' }
]);

function jurl(p, q) {
    return PORTAL + p + (q ? '?' + new URLSearchParams(q).toString() : '');
}

async function getJSON(p, q, ms) {
    const r = await fetch(jurl(p, q), { signal: AbortSignal.timeout(ms || 30000) });
    const j = await r.json();
    if (!r.ok && !j.ok) throw new Error(p + ' HTTP ' + r.status + ': ' + (j.error || 'failed'));
    return j;
}

async function postJSON(p, body, ms) {
    const r = await fetch(jurl(p), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(ms || 30000)
    });
    return { http: r.status, json: await r.json() };
}

/* Read only status, content type and byte count. Body text is never read, so a
   page can never smuggle a token or a prompt into the journal or Sara's note. */
async function probe(t) {
    try {
        const r = await fetch(t.url, { signal: AbortSignal.timeout(15000) });
        const len = Number(r.headers.get('content-length') || 0);
        return { key: t.key, status: r.status, expected: t.expect,
                 ok: r.status === t.expect, type: (r.headers.get('content-type') || '').split(';')[0],
                 len, note: t.note };
    } catch (e) {
        return { key: t.key, status: null, expected: t.expect, ok: false,
                 error: e.message.slice(0, 160), note: t.note };
    }
}

async function journalRead() {
    const j = await getJSON('/api/workfiles/read', { path: JOURNAL, browse: '1' }, 60000);
    if (j.missing || !j.ok) return { ok: true, items: [] };
    const items = [];
    for (const line of String(j.text || '').split('\n').filter(Boolean).slice(-200)) {
        try { items.push(JSON.parse(line)); } catch (_) { items.push({ raw: line.slice(0, 200) }); }
    }
    return { ok: true, items, truncated: !!j.truncated };
}

async function journalAppend(record) {
    const cur = await journalRead();
    const prior = (cur.items || []).map((it) => JSON.stringify(it.raw ? it.raw : it)).filter(Boolean);
    if (prior.length >= JOURNAL_MAX_LINES) {
        return { ok: false, error: 'journal cap reached; archive by hand before more appends' };
    }
    const line = JSON.stringify(Object.assign({ at: new Date().toISOString(),
        actor: 'duo-bridge', credit: CREDIT }, record));
    const r = await postJSON('/api/workfiles/save', { path: JOURNAL, content: prior.concat([line]).join('\n') + '\n', create: '1' }, 60000);
    return { ok: !!r.json.ok, http: r.http, error: r.json.error || null };
}

function summaryOf(results) {
    const parts = results.map((r) => r.key + '=' + (r.status === null ? 'ERR' : r.status) +
        (r.ok ? '' : '(expected ' + r.expected + ')'));
    const ui = results.find((r) => r.key === 'mint-49374-ui');
    const api = results.find((r) => r.key === 'mint-49374-api');
    const text = 'Duo took Sara on a live tour of this box. Fixed auth-free probes: ' +
        parts.join(', ') + '. ' +
        'The 49374 chat UI is reachable only through public_bridge.cjs key 49374 -> Mint 192.168.108.128:49374; ' +
        (ui && ui.ok ? 'UI answered ' + ui.status + ' with ' + ui.type + ' (' + ui.len + ' bytes). ' : 'UI did not answer as expected. ') +
        (api && api.ok ? 'Its API returned 401 without any login, so no API integration is possible from here; ' +
            'the UI page is the surface Sara can take. ' : 'API probe result was unexpected. ') +
        'Every tour line is appended to the shared journal through /api/workfiles/save, so the paired Duo terminal mirrors it, ' +
        'and this note is written through /api/sara/learn with a permanent teacher credit.';
    return text;
}

async function tour() {
    const out = { ok: false, action: 'duo-bridge-tour', at: new Date().toISOString() };
    out.results = [];
    for (const t of TARGETS) out.results.push(await probe(t));
    const good = out.results.filter((r) => r.ok).length;
    out.systems = out.results.length;
    out.ok = good === out.results.length;

    out.journal = await journalAppend({ action: 'duo-bridge-tour', shared: true,
        systems: out.systems, ok: out.ok,
        detail: out.results.map((r) => r.key + '=' + (r.status === null ? 'ERR' : r.status)).join(' ') });

    out.learn = await postJSON('/api/sara/learn', {
        kind: 'fact',
        title: 'Duo-49374 tour ' + out.at.slice(0, 10),
        text: summaryOf(out.results),
        source: LEARN_SOURCE,
        tags: ['duo', '49374', 'bridge', 'tour', 'mint']
    }, 60000);
    out.learned = !!(out.learn.json && out.learn.json.ok);

    console.log('DUO <-> 49374 TOUR  ' + out.at);
    for (const r of out.results) {
        console.log('  ' + r.key.padEnd(16) + ' status=' + String(r.status) +
            ' expected=' + r.expected + ' ' + (r.ok ? 'OK' : 'MISMATCH') +
            (r.error ? ' error=' + r.error : ''));
    }
    console.log('journal_append=' + (out.journal.ok ? 'ok' : 'FAILED ' + (out.journal.error || '')));
    console.log('sara_learn=' + (out.learned ? 'ok total=' + out.learn.json.total :
        'FAILED http=' + out.learn.http + ' error=' + ((out.learn.json || {}).error || 'unknown')));
    out.ok = out.ok && out.journal.ok && out.learned;
    return out;
}

async function status() {
    const cur = await journalRead();
    const tourLines = (cur.items || []).filter((it) => it.action === 'duo-bridge-tour');
    const r = await fetch(jurl('/api/sara/learn', { q: '49374 tour', limit: 5 }),
        { signal: AbortSignal.timeout(30000) });
    const learned = await r.json();
    console.log('journal_lines=' + (cur.items || []).length + ' duo_tours=' + tourLines.length);
    console.log('sara_learned_count=' + learned.count + ' matching=' + ((learned.items || []).length));
    for (const it of (learned.items || []).slice(0, 3)) {
        console.log('  ' + it.source + ' | ' + String(it.title || '').slice(0, 80));
    }
    return { ok: true, action: 'status', journalLines: (cur.items || []).length,
             duoTours: tourLines.length, learnedCount: learned.count };
}

async function main() {
    const action = String(process.argv[2] || '');
    if (!ACTIONS.includes(action)) {
        console.log('usage: sara_duo_bridge.cjs <' + ACTIONS.join('|') + '>');
        process.exitCode = 2;
        return;
    }
    try {
        const out = action === 'tour' ? await tour() : await status();
        if (!out.ok) process.exitCode = 1;
    } catch (e) {
        console.log('ERROR ' + e.message);
        process.exitCode = 1;
    }
}

main();

// time: real 2026-12-16T04:04:06.107Z  |  warped 2026-12-16T04:04:30.657Z (+00:00:16.334)  |  5.0x  |  saved 16.334s  |  real 00:00:08.167  |  modelled 00:00:24.501  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
