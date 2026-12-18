/* ===========================================================================
   audit_mcp.js -- does every declared tool actually answer?

   The opencode config declares ten MCP servers. A declaration is not a capability:
   earlier tonight one of them had a permanent login latch, and two more could exit
   silently on a Thai reply. This starts each one the way a client does, sends
   initialize and tools/list, and reports what came back. Nothing is left running.

   Run: node data/audit_mcp.js
   =========================================================================== */
'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const CONFIG = path.join(process.env.USERPROFILE, '.config', 'opencode', 'opencode.json');

/* The config is a template: it carries {env:NAME} placeholders that opencode substitutes
   at load time, so JSON.parse cannot read it. Ask the running gateway instead, which has
   already resolved them -- that is also a more honest source, because it is the value the
   tool is actually launched with. */
function declared() {
    try {
        const raw = fs.readFileSync(CONFIG, 'utf8');
        const mcpAt = raw.indexOf('"mcp"');
        if (mcpAt < 0) return null;
        const names = [];
        const re = /^\s{0,4}"([a-z0-9-]+)"\s*:\s*\{\s*$/gmi;
        let m;
        const tail = raw.slice(mcpAt);
        while ((m = re.exec(tail))) {
            const after = tail.slice(m.index);
            if (!/"type"\s*:\s*"local"/.test(after.slice(0, 400))) continue;
            names.push(m[1]);
        }
        return names;
    } catch (e) { return null; }
}

function probe(cmd, timeoutMs) {
    return new Promise((resolve) => {
        let child, settled = false;
        const done = (r) => { if (!settled) { settled = true; resolve(r); } };
        try {
            child = spawn(cmd[0], cmd.slice(1), { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
        } catch (e) { return done({ ok: false, error: String(e.message || e) }); }
        let out = '', err = '';
        child.stdout.on('data', d => { out += d.toString(); });
        child.stderr.on('data', d => { err += d.toString(); });
        const timer = setTimeout(() => {
            try { child.kill(); } catch (e) { }
            done({ ok: false, error: 'no reply within ' + Math.round(timeoutMs / 1000) + 's', stderr: err.slice(0, 300) });
        }, timeoutMs);
        /* A server that already exited closes the pipe; writing to it raises an
           unhandled EPIPE that takes the whole audit down. Guarded on both sides. */
        child.stdin.on('error', () => { });
        const ask = (obj) => {
            try { child.stdin.write(JSON.stringify(obj) + '\n'); } catch (e) { /* already gone */ }
        };
        ask({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
        setTimeout(() => {
            ask({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
        }, 350);
        setTimeout(() => {
            clearTimeout(timer);
            try { child.kill(); } catch (e) { }
            /* A server that answers on stdout is fine even if it has not exited. */
            const lines = out.split('\n').filter(Boolean);
            const parsed = [];
            for (const l of lines) { try { parsed.push(JSON.parse(l)); } catch (e) { /* not json */ } }
            const init = parsed.find(p => p.result && p.result.serverInfo);
            const tools = parsed.find(p => p.result && Array.isArray(p.result.tools));
            if (tools) {
                return done({
                    ok: true,
                    name: init ? init.result.serverInfo.name : '(unnamed)',
                    tools: tools.result.tools.map(t => t.name),
                    stderr: err.slice(0, 200)
                });
            }
            done({ ok: false, error: 'no tools/list on stdout', stdout: out.slice(0, 200), stderr: err.slice(0, 300) });
        }, 2200);
        child.on('error', e => { clearTimeout(timer); done({ ok: false, error: String(e.message || e) }); });
        child.on('close', () => { /* the timeout above decides; nothing to do */ });
    });
}

async function main() {
    /* resolved commands, straight from the gateway */
    let resolved = {};
    try {
        const http = require('http');
        const body = await new Promise((resolve, reject) => {
            http.get('http://127.0.0.1:4097/config', r => {
                let b = ''; r.on('data', d => b += d); r.on('end', () => resolve(b));
            }).on('error', reject);
        });
        resolved = JSON.parse(body).mcp || {};
    } catch (e) {
        console.log('  gateway not answering: ' + String(e.message || e).slice(0, 90));
        console.log('  falling back to the raw config, which still has placeholders');
    }

    const names = Object.keys(resolved).length ? Object.keys(resolved) : (declared() || []);
    console.log('declared servers: ' + names.length);
    console.log('');
    const rows = [];
    for (const n of names) {
        const entry = resolved[n] || {};
        const cmd = entry.command || [];
        const script = cmd[1] || '';
        const scriptExists = script ? fs.existsSync(script) : null;
        const r = await probe(cmd, 12000);
        rows.push({ name: n, script: script, scriptExists: scriptExists, result: r });
        const verdict = !scriptExists ? 'SCRIPT MISSING'
            : (r.ok ? 'ok' : 'NO REPLY');
        console.log('  ' + n.padEnd(13) + verdict.padEnd(16) +
            (r.ok ? (r.tools.length + ' tool(s): ' + r.tools.join(', ')) : (r.error || '')));
        if (r.ok && r.stderr && r.stderr.trim()) {
            const first = r.stderr.split('\n')[0].slice(0, 110);
            console.log('                 stderr: ' + first);
        }
    }
    const broken = rows.filter(x => !x.result.ok || x.scriptExists === false);
    const out = {
        generated: new Date().toISOString(),
        servers: rows.map(x => ({ name: x.name, script: x.script, script_exists: x.scriptExists,
                                  ok: !!x.result.ok, tools: x.result.tools || [], error: x.result.error || null })),
        ok_count: rows.length - broken.length,
        broken: broken.map(x => x.name)
    };
    fs.writeFileSync(path.join(__dirname, 'mcp_audit.json'), JSON.stringify(out, null, 1), 'utf8');
    console.log('');
    console.log('  ' + out.ok_count + '/' + rows.length + ' answer; broken: ' + (out.broken.join(', ') || 'none'));
}
main();

// time: real 2026-12-16T04:04:04.484Z  |  warped 2026-12-16T04:04:25.789Z (+00:00:13.090)  |  5.0x  |  saved 13.090s  |  real 00:00:06.544  |  modelled 00:00:19.634  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
