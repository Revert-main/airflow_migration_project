'use strict';

/**
 * assistant_live_check — prove the SDK works against the portal that is already running.
 *
 * The offline suite checks logic; this one checks the wires. It uses only read-only routes
 * and stops the answer stream as soon as the first `sources` event arrives, so it does not
 * wait for a full model answer. No question or token is written to a log.
 *
 * Run: node data/cd_airflow.cjs -k -t 120 assistant_live_check.cjs
 */

const { createAssistantClient } = require('../chocolate_server/whatisthis/assistant_client.cjs');

let pass = 0, fail = 0;
const ok = (label, condition, detail) => {
    if (condition) { pass++; console.log('  PASS  ' + label); }
    else { fail++; console.log('  FAIL  ' + label + (detail !== undefined ? '  [' + detail + ']' : '')); }
};

(async () => {
    const client = createAssistantClient({
        baseUrl: process.env.ASSISTANT_BASE_URL || 'http://127.0.0.1',
        token: process.env.ASSISTANT_TOKEN || '',
        timeoutMs: 60000
    });
    console.log('target: ' + client.baseUrl + client.prefix);

    const health = await client.health();
    ok('health answers over HTTP', health.ok === true && health.name === 'Bot-Photal', health.name);
    ok('the index has documents', !!(health.index && health.index.documents > 0), health.index && health.index.documents);
    /* /health puts memory.health() itself under `memory`, while /memory nests the same
       object under `health`. Both shapes were measured on the live portal. */
    ok('memory health is visible', !!(health.memory && health.memory.enabled));

    const sources = await client.sources();
    ok('sources answer over HTTP', sources.ok === true && !!(sources.summary && sources.summary.bySource));

    const models = await client.models();
    const aliases = Object.keys(models.aliases || {});
    ok('models answer over HTTP', models.ok === true && (models.usable || []).length > 0);
    ok('aliases are present', aliases.length > 0, aliases.length);
    const alias = aliases.find((a) => (models.usable || []).indexOf(models.aliases[a]) !== -1);
    if (alias) {
        ok('a live alias resolves without contacting another route family',
            await client.resolveModel(alias) === models.aliases[alias], alias);
    } else {
        ok('a usable alias is available for resolution', false, 'no alias mapped to a usable model');
    }

    const memory = await client.memory();
    ok('memory answers over HTTP', memory.ok === true && !!memory.health);

    const seen = [];
    const stream = await client.askStream({
        question: 'reply with one short word',
        timeoutMs: 60000,
        onEvent: (event) => {
            seen.push(event);
            return event === 'sources' ? false : undefined;
        }
    });
    ok('the SSE route opened with sources first', seen[0] === 'sources', seen.join(','));
    ok('the client stopped early as instructed', stream.stopped === true);
    ok('the stream carried events', stream.events.length > 0, stream.events.length);

    /* The 2026-11-28 repair pass changed wiring that only HTTP can prove: the
       strings on the served page, the advertised panel count, and the routes
       added or rescued. All are read-only GETs, including one 2 KB download of
       this project's README, so the check leaves no state behind. */
    const path = require('path');
    const base = client.baseUrl.replace(/\/$/, '');
    const get = async (url, ms) => {
        const r = await fetch(base + url, { signal: AbortSignal.timeout(ms || 20000) });
        const text = await r.text();
        let json = null;
        try { json = JSON.parse(text); } catch (_) {}
        return { status: r.status, text, json, type: r.headers.get('content-type') || '' };
    };

    try {
        const page = await get('/assistant/chat');
        ok('the served chat page answers', page.status === 200, page.status);
        ok('the served download goes through API_BASE', page.text.includes("API_BASE + '/files/download?path='"));
        ok('the served calc reads the engine field', page.text.includes('first.type || first.kind'));
        ok('the served policy text is current', page.text.includes('photal policy active'));
    } catch (e) { ok('the served chat page is reachable', false, e.message); }

    try {
        const panels = await get('/assistant/_panels');
        /* The endpoint sends [{id,url}], not bare ids. Reading it as strings
           made a healthy 24-panel page look like it had lost Sara.
           The count is a contract, not a snapshot: 24 (2026-11-27), 28 when
           workfiles, settingshub, opencode and lsps were added, 29 on 2026-12-04
           with the bot-capability panel. Bump it when a panel is added on
           purpose -- a number nobody updates stops being a guard. */
        const ids = (panels.json && Array.isArray(panels.json.panels))
            ? panels.json.panels.map((p) => (p && p.id) || p) : [];
        ok('the panel list answers', panels.status === 200 && ids.length === 29,
            panels.status + ' panels=' + ids.length);
        ok('the panel list includes the Sara surface', ids.indexOf('sara') !== -1, ids.join(','));
        ok('the panel list includes the capability surface', ids.indexOf('caps') !== -1, ids.join(','));
    } catch (e) { ok('the panel list is reachable', false, e.message); }

    try {
        const route = await get('/wtagent/models/route');
        ok('the models route resolves the preference',
            route.status === 200 && route.json && route.json.ok === true
            && typeof route.json.model === 'string' && route.json.model.length > 0,
            route.status + ' ' + (route.json && route.json.model));
    } catch (e) { ok('the models route is reachable', false, e.message); }

    try {
        const mcp = await get('/api/mcp-status', 40000);
        ok('MCP status is healthy on this box',
            mcp.status === 200 && mcp.json && mcp.json.ok === true && (mcp.json.failed || []).length === 0,
            mcp.status + ' ' + (mcp.json && mcp.json.raw));
    } catch (e) { ok('MCP status is reachable', false, e.message); }

    try {
        const fav = await get('/favicon.ico');
        ok('the single favicon handler still answers', fav.status === 200, fav.status);
    } catch (e) { ok('the favicon route is reachable', false, e.message); }

    try {
        const file = path.join(__dirname, '..', 'README.md');
        /* The portal is a Windows process, so a path built in WSL does not
           exist for it: /mnt/f/... answered 404 "no such file" while the proxy
           itself was forwarding correctly (measured 2026-12-04, F:\...\README.md
           -> 200 application/octet-stream). Translate the mount spelling first. */
        const winPath = (p) => {
            const m = /^\/mnt\/([a-zA-Z])(\/.*)$/.exec(String(p));
            return m ? m[1].toUpperCase() + ':' + m[2].replace(/\//g, '\\') : p;
        };
        const dl = await get('/wtagent/files/download?path=' + encodeURIComponent(winPath(file)));
        ok('download resolves through /wtagent',
            dl.status === 200 && dl.type.indexOf('octet-stream') !== -1 && dl.text.length > 0,
            dl.status + ' ' + dl.type + ' ' + dl.text.length);
    } catch (e) { ok('download is reachable', false, e.message); }

    console.log('');
    console.log('PASS ' + pass + '   FAIL ' + fail);
    process.exit(fail ? 1 : 0);
})().catch((e) => {
    console.error('UNEXPECTED ' + (e && e.code ? e.code + ': ' + e.message : (e && e.stack || e)));
    process.exit(1);
});

// time: real 2026-12-16T04:04:04.468Z  |  warped 2026-12-16T04:04:25.742Z (+00:00:13.058)  |  5.0x  |  saved 13.058s  |  real 00:00:06.528  |  modelled 00:00:19.586  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
