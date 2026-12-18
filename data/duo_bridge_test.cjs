'use strict';

/* UP-0008 phase 2: the stdio MCP front is now a thin bridge to the persistent
 * duo-http service. OpenCode still launches a child, but the child holds no
 * tool state: a dead session costs nothing, and the 20 tools stay up on :8193.
 *
 * This drives the real bridge over real stdio JSON-RPC, including the failure
 * path for an unknown tool. No handler is mocked -- the answers come from the
 * same HANDLERS table the MCP server and the HTTP adapter use.
 *
 * Run: node data/cd_airflow.cjs -k -t 180 duo_bridge_test.cjs */

const { spawn } = require('child_process');

const PY = process.env.DUO_TEST_PY || 'F:\\Python314\\python.exe';
const BRIDGE = process.env.DUO_TEST_BRIDGE || 'C:\\duo\\http_bridge.py';

let pass = 0, fail = 0;
const ok = (label, condition, detail) => {
    if (condition) { pass++; console.log('  PASS  ' + label); }
    else { fail++; console.log('  FAIL  ' + label + (detail !== undefined ? '  [' + detail + ']' : '')); }
};

const requests = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
    { jsonrpc: '2.0', id: 2, method: 'ping' },
    { jsonrpc: '2.0', id: 3, method: 'tools/list' },
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'whoami', arguments: {} } },
    { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'no_such_tool_zz', arguments: {} } },
    { jsonrpc: '2.0', id: 6, method: 'resources/list' },
    { jsonrpc: '2.0', id: 7, method: 'prompts/list' },
    { jsonrpc: '2.0', id: 8, method: 'nope' }
];

const run = () => new Promise((resolve) => {
    const child = spawn(PY, ['-u', BRIDGE], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let out = '', err = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { err += d; });
    child.on('error', e => resolve({ code: -1, out, err: err + e.message }));
    child.on('close', code => resolve({ code, out, err }));
    child.stdin.write(requests.map(r => JSON.stringify(r)).join('\n') + '\n');
    child.stdin.end();
});

(async () => {
    const r = await run();
    const lines = r.out.split(/\r?\n/).filter(Boolean).map(l => JSON.parse(l));
    const byId = {};
    for (const line of lines) byId[line.id] = line;

    ok('bridge exits zero', r.code === 0, r.code + ' ' + r.err.slice(0, 160));
    ok('one reply per request', lines.length === requests.length, lines.length);
    const init = (byId[1] || {}).result || {};
    ok('initialize protocol is 2025-06-18', init.protocolVersion === '2025-06-18', init.protocolVersion);
    ok('initialize advertises tools', !!(init.capabilities || {}).tools);
    ok('instructions are carried from the source module', /duo/.test(init.instructions || ''));
    ok('ping returns an empty object', JSON.stringify((byId[2] || {}).result) === '{}');
    const tools = ((byId[3] || {}).result || {}).tools || [];
    ok('tools/list returns 20 tools', tools.length === 20, tools.length);
    ok('tool names are unique', new Set(tools.map(t => t.name)).size === tools.length);
    const who = (byId[4] || {}).result || {};
    const text = (who.content || []).map(p => p.text || '').join(' ');
    ok('whoami returns a real answer', who.isError === false && text.length > 20, text.slice(0, 80));
    ok('unknown tool is -32602', ((byId[5] || {}).error || {}).code === -32602,
        JSON.stringify((byId[5] || {}).error));
    ok('resources/list is empty', JSON.stringify((byId[6] || {}).result) === '{"resources":[]}');
    ok('prompts/list is empty', JSON.stringify((byId[7] || {}).result) === '{"prompts":[]}');
    ok('unknown method is -32601', ((byId[8] || {}).error || {}).code === -32601,
        JSON.stringify((byId[8] || {}).error));

    console.log('');
    console.log('  ' + pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})().catch(e => {
    console.log('  harness failed: ' + e.message);
    process.exit(1);
});

// time: real 2026-12-16T04:04:05.204Z  |  warped 2026-12-16T04:04:27.947Z (+00:00:14.527)  |  5.0x  |  saved 14.527s  |  real 00:00:07.264  |  modelled 00:00:21.791  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
