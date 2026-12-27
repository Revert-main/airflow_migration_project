'use strict';
/* thiscode as an MCP server, so opencode can use it.
 *
 * "Put it into opencode" means this: opencode already runs a model, a tool loop and a
 * session store. Building a parallel one would mean two of everything and a second thing
 * to keep in step. An MCP server puts thiscode's capability behind tools inside the agent
 * that already exists, so the TUI and `opencode run` get the knowledge base, the reference
 * checks and the session history without a second loop.
 *
 * Transport is newline-delimited JSON-RPC 2.0 on stdio, which is what MCP specifies for
 * stdio. NOT the Content-Length framing LSP uses — getting that wrong produces a server
 * that starts and then answers nothing.
 *
 * stdout carries protocol only. Every diagnostic goes to stderr, because one stray console
 * line on stdout corrupts the stream and the symptom is a server that appears to hang
 * rather than one that reports a parse error.
 */
const readline = require('readline');
const path = require('path');
const fs = require('fs');
const knowledge = require('./lib/knowledge.cjs');
const references = require('./lib/references.cjs');
const sessions = require('./lib/sessions.cjs');
const core = require('./lib/core.cjs');
const time = require('./lib/time.cjs');
const binary = require('./lib/binary.cjs');

/* The wtagent gate (api/server.py verify_api_key) compares X-API-Key against
   <project>/config/api_key.json (tools/api_keygen.py writes it). The MCP
   server is a direct caller, not a browser: it attaches the key itself.
   Cached on mtime so a key rotation needs no MCP restart; an absent file
   leaves the header off, which is the pre-keygen behaviour. */
let _keyCache = { mtime: -1, key: '' };
function agentKey() {
    try {
        const kf = path.join(__dirname, '..', '..', '..', 'config', 'api_key.json');
        const st = fs.statSync(kf);
        if (st.mtimeMs !== _keyCache.mtime) {
            let key = '';
            try { key = String((JSON.parse(fs.readFileSync(kf, 'utf8')) || {}).api_key || ''); }
            catch (e) { key = ''; }
            _keyCache = { mtime: st.mtimeMs, key };
        }
        return _keyCache.key;
    } catch (e) { return ''; }
}

const PROTOCOL = '2024-11-05';
const NAME = 'thiscode';
const VERSION = '1.0.0';

const log = (...a) => process.stderr.write('[thiscode-mcp] ' + a.join(' ') + '\n');

/* Every tool returns text. MCP content is text blocks; returning an object makes the model
 * read a JSON blob instead of prose, and prose is what a citation is meant to be read in. */
const text = (s) => ({ content: [{ type: 'text', text: String(s == null ? '' : s) }] });
const fail = (msg) => ({ content: [{ type: 'text', text: 'error: ' + msg }], isError: true });

const TOOLS = [
    {
        name: 'knowledge_search',
        description: 'Search the knowledge base and the project documentation for text that answers a question about this machine or this project. Returns quoted sections with the file each came from. Use before answering anything about how something here works.',
        inputSchema: {
            type: 'object',
            properties: {
                query: { type: 'string', description: 'what to look for' },
                limit: { type: 'integer', description: 'how many sections to return (default 4)' }
            },
            required: ['query']
        },
        handler: (a) => {
            const hits = knowledge.search(a.query || '', Math.max(1, Math.min(8, a.limit || 4)));
            if (!hits.length) return text('Nothing in the knowledge base matches that. Say so rather than filling the gap from memory.');
            return text('KNOWLEDGE — quoted from this machine, cite the file with each fact:\n\n' +
                hits.map(c => '### ' + c.file + '\n' + c.text).join('\n\n'));
        }
    },
    {
        name: 'reference_resolve',
        description: 'Check that a citation resolves to a real section of a real file. Use before repeating a citation you did not just read, and whenever an answer names a file.',
        inputSchema: {
            type: 'object',
            properties: { citation: { type: 'string', description: 'e.g. this-project.md#7 or RUNBOOK.md' } },
            required: ['citation']
        },
        handler: (a) => {
            const v = references.resolve(a.citation || '');
            if (!v.ok) return fail(v.error + ' — do not cite this');
            return text(v.file + ' section ' + String(v.citation).split('#').pop() + ', ' + v.chars + ' chars:\n\n' + v.excerpt);
        }
    },
    {
        name: 'reference_list',
        description: 'Every source thiscode can cite, whether it may be quoted, and why. Use when asked what sources exist or whether something is citable.',
        inputSchema: { type: 'object', properties: {} },
        handler: () => {
            const l = references.list();
            return text(l.counts.total + ' sources, ' + l.counts.quotable + ' quotable, ' + l.counts.skipped + ' skipped\n\n' +
                l.references.map(r => (r.skipped ? 'SKIP  ' : r.quotable ? 'quote ' : 'NO    ') + r.file + '  [' + r.kind + '] ' + r.why).join('\n'));
        }
    },
    {
        name: 'session_history',
        description: 'Read a saved thiscode session. Pass the id, or no id for the most recent sessions. Turn records carry the citations that were checked when the answer was given.',
        inputSchema: {
            type: 'object',
            properties: { id: { type: 'string', description: 'session id; omit for the list' } }
        },
        handler: (a) => {
            if (!a.id) {
                const l = sessions.list().slice(0, 10);
                /* Stamped in the configured zones rather than as toISOString(): an ISO string
                 * with a Z is unambiguous but unreadable against the other logs on this
                 * machine, which are all written UTC-5 / UTC-4 / UTC+7. */
                return text(l.length ? l.map(s => s.id + '  ' + s.turns + ' turns  last ' +
                    time.line(s.last) + '  (' + time.ago(s.last) + ')').join('\n') : 'no sessions');
            }
            const t = sessions.read(a.id);
            if (!t) return fail('no such session: ' + a.id);
            return text(t.map(x => x.role + ': ' + String(x.text).slice(0, 800) +
                '   [' + time.stamp(x.at)[time.primary()] + ', ' + time.ago(x.at) + ']' +
                (x.citationErrors && x.citationErrors.length ? '\n   [unresolvable citations: ' + x.citationErrors.join(', ') + ']' : '')).join('\n\n'));
        }
    },
    {
        name: 'model_discover',
        description: 'Which models this machine can actually answer with, as opposed to which the catalogue lists. Reports listed, candidate, proven-servable and blocked-on-credentials separately, with measured latency where known. Pass fresh:true to refetch the gateway rather than reuse a cached catalogue; the answer states how old the copy is either way.',
        inputSchema: {
            type: 'object',
            properties: {
                tier: { type: 'string', description: 'candidate (default), servable, or listed' },
                fresh: { type: 'boolean', description: 'refetch the gateway instead of reusing the cached catalogue (default false)' }
            }
        },
        handler: async (a) => {
            const d = await core.discover({ fresh: !!a.fresh });
            const tier = a.tier || 'candidate';
            const list = tier === 'listed' ? d.models : tier === 'servable' ? d.models.filter(m => m.servable) : d.models.filter(m => m.candidate);
            /* The age goes in the answer, not only in the transport. This tool exists to keep
             * "listed" and "served" apart, and a count of 67 with no age reads as a fact about
             * right now — the exact shape of claim it is here to prevent. Source states are in
             * the same line for the same reason: "67" from one gateway and zero from a dead
             * one must not look alike.
             *
             * `proven` is the count most likely to be read wrongly, because a zero reads as
             * "nothing has ever answered here" when the far more common truth is "no probe has
             * been run here yet". Where the measurements came from is said out loud, so the two
             * cannot be confused — this file lost 21 real turns to exactly that ambiguity. */
            const lat = core.loadLatency();
            const from = core.latencySource();
            const fromText = (Array.isArray(from) ? from : [from]).filter(Boolean).join(' + ') || 'nowhere';
            const probeNote = d.counts.servable
                ? 'measured in ' + fromText
                : (from.length
                    ? 'none of them answered yet, measured in ' + fromText
                    : 'no probe has ever been recorded on this machine, so proven is 0 because nothing was measured, not because nothing works');
            return text('listed ' + d.counts.listed + '  candidate ' + d.counts.candidate +
                '  proven ' + d.counts.servable + '  blocked ' + d.counts.needsCredentials +
                '  (catalogue ' + (d.cached ? Math.round(d.ageMs / 1000) + 's old' : 'fetched now') +
                '; sources ' + d.sources.map(s => s.id + '=' + s.state).join(' ') + ')\n' +
                'fetched ' + time.line(d.at) + '  (' + time.ago(d.at) + ')\n\n' +
                'proven: ' + probeNote + '\n\n' +
                list.map(m => (m.lastMs ? String(m.lastMs).padStart(6) + 'ms ' : '        ') + m.id +
                    (m.context ? '  ctx ' + m.context : '') + (m.toolcall ? '  tools' : '  NO-TOOLS')).join('\n'));
        }
    },
    {
        name: 'time_now',
        description: 'The current time in every zone this machine prints, as UTC-5 / UTC-4 / UTC+7 by default, plus the machine\'s own offset and the raw ISO value. Use when a timestamp has to be quoted, compared or written down — a bare toISOString is unambiguous but cannot be checked against the other logs here, which are all written in those three zones.',
        inputSchema: {
            type: 'object',
            properties: {
                at: { type: 'integer', description: 'epoch milliseconds to stamp; omit for now' },
                zone: { type: 'string', description: 'one extra zone, e.g. UTC+9 or +0530' }
            }
        },
        handler: (a) => {
            const zl = time.zoneList();
            const extra = a.zone ? [a.zone] : [];
            const s = time.stamp(a.at, zl.zones.concat(extra));
            const loc = time.localZone(s.epochMs);
            return text(time.line(s.epochMs, zl.zones.concat(extra)) + '\n' +
                'this machine: ' + loc.label + '  (' + loc.name + ', ' + loc.offsetMinutes + ' minutes from UTC)  ' + loc.wallClock + '\n' +
                'iso: ' + s.iso + '   epochMs: ' + s.epochMs + '\n' +
                'primary zone: ' + time.primary() +
                (zl.errors.length ? '\nignored zones: ' + zl.errors.join('; ') : ''));
        }
    },
    {
        name: 'binary_read',
        description: 'Read a run of 1s and 0s and say what it says. Pass the bits inline, or a path inside this project to a file of bits or of raw bytes. Reports decimal, hex and decoded text, and names any character that was not a 0 or a 1 — those shift every byte after them, so the report says so instead of returning a plausible wrong answer.',
        inputSchema: {
            type: 'object',
            properties: {
                bits: { type: 'string', description: 'the 1s and 0s; spaces, commas, underscores and newlines are ignored' },
                path: { type: 'string', description: 'file to read instead of inline bits; relative paths resolve inside the project' },
                width: { type: 'integer', description: 'bits per byte (default 8; 16 for UTF-16, 1 for single bits)' },
                encoding: { type: 'string', description: 'utf8 (default), latin1, utf16le, utf16be, or none for hex and decimal only' }
            }
        },
        handler: (a) => {
            const cfg = core.config() || {};
            const d = (cfg.binary || {});
            try {
                const r = binary.read({
                    bits: a.bits, path: a.path,
                    width: Number(a.width) > 0 ? Number(a.width) : (d.width || binary.DEFAULT_WIDTH),
                    encoding: String(a.encoding || d.encoding || binary.DEFAULT_ENCODING),
                    maxBytes: d.maxBytes
                });
                return text(binary.asText(r));
            } catch (e) {
                /* A refused path or an input with no bits in it is an ordinary answer here,
                 * not a dead tool — the tool stays available for the next try. */
                return fail((e && e.message) || String(e));
            }
        }
    },
    {
        name: 'calc',
        description: 'Evaluate a formula the way the calculator panel does: arithmetic, the aggregate functions (AVERAGE, MIN, MAX, MEDIAN, COUNT, COUNTA, COUNTBLANK), CRON_MATCH / CRON_IN / CRON_NEXT, DATESTR and the rest of core/formulas.py. The page never evaluates anything itself and neither does this tool; it sends the text to /calc on the local agent (127.0.0.1:8192), which tokenises and parses it, so a formula is data and cannot reach Python. Returns ok, the result, its type and a display string. Pass formula for one expression (it may reference a grid of cells via A1:C6 when cells is given) or formulas for a batch. A formula that fails comes back HTTP 200 with ok:false and a position, not an error status - read display and error.',
        inputSchema: {
            type: 'object',
            properties: {
                formula: { type: 'string', description: 'one formula, e.g. "2+2*3", "AVERAGE(A1:A5)", "CRON_NEXT(0 9 * * *)"' },
                formulas: { type: 'array', items: { type: 'string' }, description: 'batch of formulas; each result comes back in order' },
                cells: { description: 'grid of cells the formula reads: either an object {"A1":1,"B1":2} or a 2D grid [["A1-value","B1-value"],["A2-value","B2-value"]] (converted to A1, B1, ... here; the /calc API takes an object)' }
            }
        },
        handler: async (a) => {
            const body = {};
            if (a.formula != null) body.formula = String(a.formula);
            if (Array.isArray(a.formulas)) body.formulas = a.formulas.map(String);
            if (a.cells != null) {
                /* The /calc API takes an object {"A1":1}; this tool also accepts
                   a 2D grid. Passing the grid through unchanged is exactly the
                   422 seen in audit: convert here, in one place. */
                if (Array.isArray(a.cells)) {
                    const converted = {};
                    a.cells.forEach((row, r) => {
                        const values = Array.isArray(row) ? row : [row];
                        values.forEach((v, c) => {
                            const n = Number(v);
                            converted[String.fromCharCode(65 + c) + (r + 1)] =
                                (v !== '' && v != null && !Number.isNaN(n)) ? n : v;
                        });
                    });
                    body.cells = converted;
                } else {
                    body.cells = a.cells;
                }
            }
            if (body.formula == null && !Array.isArray(body.formulas)) {
                return fail('give `formula` or `formulas`');
            }
            const url = 'http://127.0.0.1:8192/calc';
            let r;
            try {
                const headers = { 'Content-Type': 'application/json' };
                const key = agentKey();
                if (key) headers['x-api-key'] = key;
                r = await fetch(url, {
                    method: 'POST',
                    headers,
                    body: JSON.stringify(body),
                    signal: AbortSignal.timeout(30000)
                });
            } catch (e) {
                return fail('cannot reach the agent at ' + url + ': ' + ((e && e.message) || e));
            }
            let data;
            try { data = await r.json(); }
            catch (e) { return fail('bad response from /calc: ' + ((e && e.message) || e)); }
            if (!r.ok) return fail('HTTP ' + r.status + ': ' + JSON.stringify(data));
            const results = Array.isArray(data.results) ? data.results : [];
            const lines = results.map((x, i) => {
                const tag = (results.length > 1) ? ('#' + (i + 1) + ' ') : '';
                if (x && x.ok) return tag + (x.display != null ? x.display : JSON.stringify(x.result));
                return tag + (x && x.display ? x.display : ('error: ' + ((x && x.error) || 'unknown')));
            });
            const summary = (data.count != null) ? ('(' + data.count + ' result' + (data.count === 1 ? '' : 's') + ')') : '';
            return text(lines.join('\\n') + (summary ? '  ' + summary : ''));
        }
    }
];

function reply(id, result) {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');
}
function failReply(id, code, message) {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } }) + '\n');
}

async function handle(msg) {
    const { id, method, params } = msg;
    /* Notifications carry no id and expect no answer. Answering one is how a stdio server
     * ends up talking to itself. */
    const isNotification = id === undefined || id === null;

    switch (method) {
        case 'initialize':
            return reply(id, {
                protocolVersion: PROTOCOL,
                capabilities: { tools: { listChanged: false } },
                serverInfo: { name: NAME, version: VERSION }
            });
        case 'notifications/initialized':
        case 'notifications/cancelled':
            return;
        case 'ping':
            return reply(id, {});
        case 'tools/list':
            return reply(id, {
                tools: TOOLS.map(t => ({
                    name: t.name, description: t.description, inputSchema: t.inputSchema
                }))
            });
        case 'tools/call': {
            const tool = TOOLS.find(t => t.name === (params && params.name));
            if (!tool) return reply(id, fail('no such tool: ' + ((params && params.name) || '')));
            try {
                const out = await tool.handler((params && params.arguments) || {});
                return reply(id, out);
            } catch (e) {
                /* Throwing here takes the server down and the agent sees a dead tool rather
                 * than a failed one. A tool that fails says why and stays available. */
                log('tool ' + tool.name + ' failed: ' + (e && e.message));
                return reply(id, fail(e && e.message ? e.message : String(e)));
            }
        }
        default:
            if (isNotification) return;
            return failReply(id, -32601, 'method not found: ' + method);
    }
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });
rl.on('line', (line) => {
    const t = line.trim();
    if (!t) return;
    let msg;
    try { msg = JSON.parse(t); }
    catch (e) { log('bad json: ' + e.message); return; }
    Promise.resolve(handle(msg)).catch(e => log('handler failed: ' + (e && e.message)));
});
rl.on('close', () => process.exit(0));
log('ready, ' + TOOLS.length + ' tools');

// time: real 2026-12-26T13:03:20.101Z  |  warped 2026-12-26T13:03:20.587Z (+00:00:00.307)  |  5.0x  |  saved 0.307s  |  real 00:00:00.153  |  modelled 00:00:00.460  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
