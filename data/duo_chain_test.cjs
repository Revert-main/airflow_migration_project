'use strict';

/* End-to-end check of the whole duo tool chain after UP-0023:
 *   OpenCode config -> stdio bridge -> HTTP service -> MCP HANDLERS.
 * It is read-only except for spawning the bridge child. Nothing is written,
 * no service is restarted, and the shared owner-first rules stay in the one
 * source module (C:/duo/mcp/server.py).
 *
 * Run: node data/cd_airflow.cjs -k -t 180 duo_chain_test.cjs */

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');

const PROJECT = path.resolve(__dirname, '..');
const CONFIGS = [
    'C:\\Users\\This-Project\\.config\\opencode\\opencode.json',
    'F:\\Users\\User\\.config\\opencode\\opencode.json'
];
const PY = 'F:\\Python314\\python.exe';
const BRIDGE = 'C:\\duo\\http_bridge.py';
const HEALTH = 'http://127.0.0.1:8193/health';
const TOOLS = 'http://127.0.0.1:8193/tools';
let pass = 0, fail = 0;

function ok(label, fn) {
    try { fn(); pass++; console.log('  PASS  ' + label); }
    catch (e) { fail++; console.log('  FAIL  ' + label + '  [' + e.message + ']'); }
}

function getJSON(url) {
    return new Promise((resolve, reject) => {
        http.get(url, r => {
            let body = '';
            r.setEncoding('utf8');
            r.on('data', d => { body += d; });
            r.on('end', () => {
                try { resolve({ status: r.statusCode, body: JSON.parse(body) }); }
                catch (e) { reject(e); }
            });
        }).on('error', reject);
    });
}

function bridgeRPC(messages) {
    return new Promise(resolve => {
        const child = spawn(PY, ['-u', BRIDGE], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
        let out = '';
        child.stdout.setEncoding('utf8');
        child.stdout.on('data', d => { out += d; });
        child.on('error', e => resolve({ code: -1, lines: [], err: e.message }));
        child.on('close', code => resolve({
            code,
            lines: out.split(/\r?\n/).filter(Boolean).map(JSON.parse),
            err: ''
        }));
        child.stdin.write(messages.map(m => JSON.stringify(m)).join('\n') + '\n');
        child.stdin.end();
    });
}

(async () => {
    for (const cfg of CONFIGS) {
        ok('config exists: ' + cfg.slice(0, 2) + '/' + path.basename(cfg), () => {
            assert(fs.existsSync(cfg), cfg);
        });
        if (!fs.existsSync(cfg)) continue;
        ok('duo points at the bridge, not raw stdio: ' + cfg.slice(0, 2), () => {
            const d = JSON.parse(fs.readFileSync(cfg, 'utf8'));
            const srv = d.mcp.servers.duo;
            const command = (srv.command || []).join(' ');
            assert(command.includes('http_bridge.py'), command);
            assert(!command.includes('mcp\\server.py') && !command.includes('mcp/server.py'), command);
            assert.strictEqual(srv.cwd, 'C:\\duo');
        });
    }

    ok('bridge source carries both stdio and HTTP method names', () => {
        const s = fs.readFileSync(BRIDGE, 'utf8');
        assert(s.includes('tools/call'));
        assert(s.includes('"/call"'));
        assert(s.includes('DUO.INSTRUCTIONS'));
    });

    ok('start_all registers duo-http on 8193', () => {
        const s = fs.readFileSync(path.join(PROJECT, 'start_all.ps1'), 'utf8');
        assert(s.includes("Name    = 'duo-http'"));
        assert(s.includes("Url     = 'http://127.0.0.1:8193/health'"));
    });

    ok('watchdog watches duo-http', () => {
        const s = fs.readFileSync(path.join(PROJECT, 'watch_services.ps1'), 'utf8');
        assert(s.includes("Name = 'duo-http'"));
    });

    ok('release gate evidence is green', () => {
        const s = fs.readFileSync('C:\\ProgramData\\whatisthis\\release_gate9.txt', 'utf8');
        assert(s.includes('GATE_EXIT=0'));
        assert(s.includes('release steps all passed'));
    });

    let health, tools;
    try {
        health = await getJSON(HEALTH);
        tools = await getJSON(TOOLS);
    } catch (e) {
        fail += 2;
        console.log('  FAIL  duo-http answered health and tools  [' + e.message + ']');
    }
    if (health) {
        ok('duo-http health answers 20 tools / 20 handlers', () => {
            assert.strictEqual(health.status, 200);
            assert(health.body.ok);
            assert.strictEqual(health.body.tools, 20);
            assert.strictEqual(health.body.handlers, 20);
        });
        ok('duo-http tools list has 20 unique names', () => {
            assert.strictEqual(tools.status, 200);
            const names = tools.body.tools.map(t => t.name);
            assert.strictEqual(names.length, 20);
            assert.strictEqual(new Set(names).size, 20);
        });
    }

    const rpc = await bridgeRPC([
        { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
        { jsonrpc: '2.0', id: 2, method: 'tools/list' },
        { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'whoami', arguments: {} } }
    ]);
    const byId = {};
    for (const line of rpc.lines) byId[line.id] = line;
    ok('bridge exits zero with one reply per request', () => {
        assert.strictEqual(rpc.code, 0, rpc.err);
        assert.strictEqual(rpc.lines.length, 3);
    });
    ok('bridge initialize carries the source instructions', () => {
        assert.strictEqual(byId[1].result.protocolVersion, '2025-06-18');
        assert(/duo/.test(byId[1].result.instructions));
    });
    ok('bridge tools/list returns 20 tools', () => {
        assert.strictEqual(byId[2].result.tools.length, 20);
    });
    ok('bridge whoami returns a real answer', () => {
        const result = byId[3].result;
        assert.strictEqual(result.isError, false);
        const text = (result.content || []).map(p => p.text || '').join(' ');
        assert(text.length > 20, text.slice(0, 60));
    });

    console.log('');
    console.log('  ' + pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})().catch(e => {
    console.log('  harness failed: ' + e.message);
    process.exit(1);
});

// time: real 2026-12-16T04:04:05.204Z  |  warped 2026-12-16T04:04:27.949Z (+00:00:14.529)  |  5.0x  |  saved 14.529s  |  real 00:00:07.264  |  modelled 00:00:21.793  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
