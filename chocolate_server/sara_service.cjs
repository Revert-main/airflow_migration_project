'use strict';

/* sara_service -- the ask surface's own service identity (owner order 2026-12-24).
 *
 * Before this file, Sara had no pid and no port of its own: the ask routes
 * lived under portal :80 and nothing on the box could answer "where is sara,
 * which pid serves it, which gateway does it ask through". /assistant could
 * not link to the ask surface because the ask surface had not announced
 * itself. This writes a small registration file on every boot and re-reads it
 * on demand, so any caller -- /assistant, duo, the terminal `sys` command --
 * gets one honest, measured answer instead of a hardcoded guess.
 *
 * The file records PID + routes + the live gateway port; it never carries a
 * credential (the same rule as sara settings). */

const fs = require('fs');
const path = require('path');

const MEM_ROOT = (() => {
    try {
        const env = process.env.SARA_MEM_ROOT;
        if (env) { fs.mkdirSync(env, { recursive: true }); fs.accessSync(env, fs.constants.W_OK); return env; }
    } catch (_) { /* fall through */ }
    return 'E:\\sara_memory';
})();
const FILE = path.join(MEM_ROOT, 'sara_service.json');

function announce(info) {
    try {
        const i = info || {};
        const doc = {
            name: 'sara-ask',
            pid: process.pid,
            port: Number(i.port) || 80,
            host: '127.0.0.1',
            page: '/sara',
            routes: {
                ask: '/api/sara/ask',
                stream: '/api/sara/ask/stream',
                command: '/api/sara/command',
                commands: '/api/sara/commands',
                service: '/api/sara/service',
                usage: '/api/sara/usage',
                capabilities: '/api/sara/capabilities',
                plan: '/api/sara/plan',
            },
            gateway: i.gateway ? { port: i.gateway.port || null, source: i.gateway.source || null } : null,
            at: new Date().toISOString(),
        };
        fs.writeFileSync(FILE, JSON.stringify(doc, null, 2), 'utf8');
        return doc;
    } catch (e) { return { ok: false, error: e.message }; }
}

/* What the file says, plus a liveness check: a registration from a dead pid
   must read as dead, not as "sara is here". */
function self() {
    let doc = null;
    try { doc = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (_) { return { ok: false, error: 'not announced yet' }; }
    let alive = false;
    try { process.kill(doc.pid, 0); alive = true; } catch (_) { alive = false; }
    return { ok: true, alive, file: FILE.replace(/\\/g, '/'), service: doc };
}

module.exports = { announce, self, FILE };
