'use strict';

/* UP-0008: the persistent duo HTTP front must expose the SAME 20 tools the
   stdio MCP server carries, without duplicating any tool logic. All calls here
   are read-only; eyes/hands and every write path stay untouched. Run through
   cd_airflow like every other test in this project. */

const assert = require('assert');
const http = require('http');

const HOST = '127.0.0.1';
const PORT = Number(process.env.DUO_HTTP_PORT || 8193);

let pass = 0;
function ok(label, cond) {
    assert.ok(cond, label);
    pass++;
    console.log('  ok    ' + label);
}

function request(method, route, body, headers) {
    return new Promise((resolve, reject) => {
        const data = body === undefined ? null : Buffer.from(
            typeof body === 'string' ? body : JSON.stringify(body), 'utf8');
        const req = http.request({
            host: HOST,
            port: PORT,
            method,
            path: route,
            headers: Object.assign({}, data
                ? { 'content-type': 'application/json', 'content-length': data.length }
                : {}, headers || {})
        }, res => {
            let raw = '';
            res.setEncoding('utf8');
            res.on('data', chunk => { raw += chunk; });
            res.on('end', () => {
                let json = null;
                try { json = JSON.parse(raw); } catch (e) { /* raw error below */ }
                resolve({ status: res.statusCode, raw, json });
            });
        });
        req.on('error', reject);
        if (data) req.write(data);
        req.end();
    });
}

async function main() {
    const health = await request('GET', '/health');
    ok('health answers 200', health.status === 200);
    ok('health reports the duo-http service', health.json && health.json.service === 'duo-http');
    ok('health has a live pid', !!health.json && Number.isInteger(health.json.pid) && health.json.pid > 0);
    ok('health loads 20 tools and 20 handlers',
        !!health.json && health.json.tools === 20 && health.json.handlers === 20);
    ok('health does not require a token on this loopback install',
        !!health.json && health.json.token_required === false);

    const index = await request('GET', '/');
    ok('route index answers 200', index.status === 200 && index.json.routes.includes('POST /tool'));

    const tools = await request('GET', '/tools');
    ok('tools answers 200', tools.status === 200 && tools.json.ok === true);
    ok('tool catalog has 20 entries', !!tools.json && tools.json.tools.length === 20);
    const names = tools.json.tools.map(t => t.name);
    ok('tool names are unique', new Set(names).size === 20);
    for (const required of ['whoami', 'recall', 'remember', 'knowledge_read',
                            'knowledge_write', 'devices', 'look', 'click',
                            'launch', 'session', 'sara', 'status']) {
        ok('catalog carries ' + required, names.includes(required));
    }

    const whoami = await request('POST', '/tool', { name: 'whoami', arguments: {} });
    ok('whoami answers 200', whoami.status === 200 && whoami.json.ok === true);
    ok('whoami is tagged with its name', whoami.json && whoami.json.name === 'whoami');
    ok('whoami returns MCP content from the original handler',
        !!whoami.json && Array.isArray(whoami.json.result.content)
        && whoami.json.result.content[0].type === 'text');
    ok('whoami text is the real identity record',
        /wake_word/.test(whoami.json.result.content[0].text)
        && /photal/.test(whoami.json.result.content[0].text));

    const status = await request('POST', '/call', { name: 'status', arguments: {} });
    ok('/call alias answers 200', status.status === 200 && status.json.ok === true);
    ok('status returns the live screensys record',
        /in_use/.test(status.json.result.content[0].text));

    const devices = await request('POST', '/tool', { name: 'devices', arguments: {} });
    ok('devices answers 200', devices.status === 200 && devices.json.ok === true);
    ok('devices reads this host', /THIS-PC/.test(devices.json.result.content[0].text));

    const unknown = await request('POST', '/tool', { name: 'not_a_duo_tool', arguments: {} });
    ok('unknown tool is a 404, not a crash', unknown.status === 404 && unknown.json.ok === false);
    ok('unknown tool names the bad request', /not_a_duo_tool/.test(unknown.json.error));

    const badJson = await request('POST', '/tool', '{not json');
    ok('malformed JSON is a 400', badJson.status === 400 && badJson.json.ok === false);

    const badShape = await request('POST', '/tool', { name: 42 });
    ok('non-string tool name is a 400', badShape.status === 400 && badShape.json.ok === false);

    const missing = await request('GET', '/no-such-route');
    ok('unknown GET route is a 404', missing.status === 404 && missing.json.ok === false);

    const postWrongRoute = await request('POST', '/health', { name: 'status' });
    ok('POST is not accepted on /health', postWrongRoute.status === 404);

    console.log('duo_http_test: ' + pass + ' assertions passed');
}

main().catch(err => {
    console.error('duo_http_test FAILED: ' + (err && err.stack || err));
    process.exit(1);
});

// time: real 2026-12-16T04:04:05.205Z  |  warped 2026-12-16T04:04:27.951Z (+00:00:14.530)  |  5.0x  |  saved 14.530s  |  real 00:00:07.265  |  modelled 00:00:21.795  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
