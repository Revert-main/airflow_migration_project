'use strict';
/* thiscode — the routes.
 *
 * Registered into the portal rather than run as its own listener, because the portal is
 * already the thing that is up, already authenticated, and already restarted by the boot
 * fleet. A second server on a second port is a second thing to forget to start; config.json
 * still carries a `listen` block for the day it is worth standing alone, and nothing reads
 * it yet — recorded rather than implied.
 *
 * Every route reports the tiers separately (listed / candidate / servable). Returning one
 * merged number is how 67 models that cannot answer became a machine that supposedly has 67.
 */
const path = require('path');
const fs = require('fs');
const core = require('./lib/core.cjs');
const knowledge = require('./lib/knowledge.cjs');
const references = require('./lib/references.cjs');
const sessions = require('./lib/sessions.cjs');
const time = require('./lib/time.cjs');
const binary = require('./lib/binary.cjs');
const registry = require('../registry.cjs');
const keys = require('./lib/keys.cjs');
const amd = require('./lib/amd_service.cjs');
const toolsMemory = require('./lib/tools_memory.cjs');
const stimming = require('./lib/stimming_display.cjs');

const ok = (res, body, code = 200) => {
    res.status(code).json(Object.assign({ ok: true }, body));
    return res;
};
const bad = (res, e, code = 500) => res.status(code).json({ ok: false, error: String(e && e.message || e) });

function registerThisCode({ pageGet, pagePost, fileAuth }) {
    /* What thiscode knows about itself, the machine and what it has been told: config errors
     * included, because a config that failed to load looks exactly like a machine with
     * nothing on it. */
    pageGet('/thiscode/health', fileAuth, async (req, res) => {
        try {
            const d = await core.discover();
            const fmt = core.messageFormat();
            const k = knowledge.load();
            return ok(res, {
                name: core.config().name || 'thiscode',
                version: core.config().version || null,
                configPath: core.CONFIG_PATH,
                configError: core.configError(),
                messageFormatPath: core.MESSAGE_FORMAT_PATH,
                messageFormatChars: fmt.text.length,
                messageFormatError: fmt.error,
                /* Which clock this machine answers on, and what each zone says. The one thing
                 * worth having on health: a timestamp read somewhere else and here is only
                 * comparable if both ends know which offset they are looking at. */
                time: time.stamp(),
                timeZones: time.zoneList().zones.map(z => z.label),
                timeLocal: time.localZone(),
                sources: d.sources,
                counts: d.counts,
                binary: core.resolveBin(),
                knowledge: {
                    dir: k.kbDir,
                    chunks: k.chunks.length,
                    files: k.sources.length,
                    errors: k.errors
                }
            });
        } catch (e) { return bad(res, e); }
    });

    /* Key/credential status — presence only, never values. Works on both Windows and mint
     * because keys.cjs abstracts the platform-specific fallback file locations. */
    pageGet('/thiscode/keys', fileAuth, async (req, res) => {
        try {
            const cfg = core.config();
            return ok(res, {
                keys: keys.keysStatus(cfg),
                missing: keys.getMissingKeys(cfg),
                present: keys.getPresentKeys(cfg),
                filePath: keys.keysFilePath()
            });
        } catch (e) { return bad(res, e); }
    });

    /* AMD Radeon RX 7600 local LLM service control — single version, RAM-efficient. */
    pageGet('/thiscode/amd/status', fileAuth, async (req, res) => {
        try { return ok(res, await amd.amdStatus()); } catch (e) { return bad(res, e); }
    });
    pagePost('/thiscode/amd/start', fileAuth, async (req, res) => {
        try {
            const b = req.body || {};
            return ok(res, await amd.amdStart({
                model: b.model, port: b.port, ctx: b.ctx,
                threads: b.threads, gpuLayers: b.gpuLayers
            }));
        } catch (e) { return bad(res, e); }
    });
    pagePost('/thiscode/amd/stop', fileAuth, async (req, res) => {
        try { return ok(res, await amd.amdStop()); } catch (e) { return bad(res, e); }
    });
    pagePost('/thiscode/amd/install', fileAuth, async (req, res) => {
        try { return ok(res, await amd.amdInstall()); } catch (e) { return bad(res, e); }
    });

    /* The knowledge, on its own, so what would be said can be seen before it is said. */
    pageGet('/thiscode/knowledge', fileAuth, async (req, res) => {
        try {
            const k = knowledge.load();
            const q = String((req.query || {}).q || '');
            return ok(res, {
                dir: k.kbDir, chunks: k.chunks.length,
                sources: k.sources, errors: k.errors,
                matches: q ? knowledge.search(q, 6).map(c => ({ id: c.id, chars: c.text.length })) : []
            });
        } catch (e) { return bad(res, e); }
    });

    pageGet('/thiscode/models', fileAuth, async (req, res) => {
        try {
            const d = await core.discover();
            /* ?tier=servable|candidate|listed, defaulting to candidate — the models this
             * machine has no reason to refuse. servable is empty until something has been
             * probed, which is honest but useless as a default. */
            const tier = String((req.query || {}).tier || 'candidate');
            const list = tier === 'listed' ? d.models
                : tier === 'servable' ? d.models.filter(m => m.servable)
                    : d.models.filter(m => m.candidate);
            return ok(res, {
                tier, counts: d.counts, at: d.at, fetched: time.stamp(d.at),
                configError: d.configError,
                models: list.map(m => ({
                    id: m.id, name: m.name, provider: m.provider, free: m.free,
                    context: m.context, toolcall: m.toolcall, reasoning: m.reasoning,
                    attachment: m.attachment,
                    needsEnv: m.needsEnv, candidate: m.candidate,
                    servable: m.servable, probed: m.probed, lastMs: m.lastMs
                }))
            });
        } catch (e) { return bad(res, e); }
    });

    /* A real turn with a trivial prompt. The only way to know a model works. Cached, and
     * ?force=1 to re-ask — a cached answer to "can it answer" goes stale the moment the
     * thing that was broken is fixed. */
    pagePost('/thiscode/probe', fileAuth, async (req, res) => {
        try {
            const body = req.body || {};
            const model = String(body.model || (core.config().defaults || {}).model || '').trim();
            if (!model) return bad(res, 'model is required', 400);
            const r = await core.probe(model, { force: !!body.force });
            return ok(res, { model, cached: !!r.cached, ok: !!r.ok, ms: r.ms || (r.lastMs || null), output: r.output || null, error: r.error || null });
        } catch (e) { return bad(res, e); }
    });

    pageGet('/thiscode/latency', fileAuth, async (req, res) => {
        try {
            const l = core.loadLatency();
            const rows = Object.entries(l.samples || {})
                .map(([id, s]) => Object.assign({ id }, s))
                .sort((a, b) => (a.lastMs || 1e9) - (b.lastMs || 1e9));
            return ok(res, { at: l.at, rows });
        } catch (e) { return bad(res, e); }
    });

    /* One turn, thiscode's own budget and kill. Distinct from the terminal tab's run: that
     * one is a bare passthrough to opencode, this one is the path that knows about sets,
     * the message format and the budget. */
    pagePost('/thiscode/run', fileAuth, async (req, res) => {
        try {
            const body = req.body || {};
            const cfg = core.config();
            const message = String(body.message || body.prompt || '').trim();
            if (!message) return bad(res, 'message is required', 400);

            /* A set name resolves here, exactly as it does for the assistant preference —
             * before validation, because a name is not a model and would be dropped as
             * unusable, leaving opencode to pick its own default with nothing to show. */
            let model = String(body.model || '').trim();
            if (model) {
                /* A set name first, then an alias. A set name is not a model and an alias
                 * is not either — both have to become an id before anything checks them,
                 * or they are dropped as unusable and opencode picks its own default with
                 * nothing to show for it. */
                const set = registry.readModelSet(model);
                if (set) {
                    const avail = registry.withAvailability(set, await servedModels());
                    if (!avail.usable) {
                        return bad(res, 'no model in this set is available: ' + (avail.missing || []).join(', '), 400);
                    }
                    model = avail.default;
                } else {
                    model = registry.resolveModelName(model);
                }
            }
            if (!model) model = (cfg.defaults || {}).model;

            const bin = core.resolveBin();
            if (!bin) return bad(res, 'opencode binary not found', 503);

            /* {{MEMORY}} filled from the knowledge base, and reported back so the caller can
             * see what was quoted. Empty when nothing scored: the section is omitted rather
             * than padded, because the model treats anything it is given as relevant and a
             * padded section teaches it that {{MEMORY}} is noise. opt out with noMemory. */
            const memory = body.noMemory ? '' : knowledge.render(message, {
                limit: Number(body.memoryLimit) > 0 ? Number(body.memoryLimit) : 4
            });
            const cited = memory ? (memory.match(/^### (.+)$/gm) || []).map(s => s.replace(/^### /, '')) : [];

            /* What was said earlier in this session, so a turn can refer to it.
             *
             * Without this every turn is standalone: ask "and what about the other one?" and
             * there is no "other one" in the prompt, because the model has no memory of a
             * conversation it is in the middle of. The store already has it — it was written
             * precisely so this could be read back.
             *
             * Budgeted, and the budget is on characters rather than turns: what matters is
             * how much room the transcript takes, and a session of one-word answers and a
             * session of pasted logs are the same number of turns and not remotely the same
             * cost. Trimmed from the oldest, and the truncation is stated in the transcript
             * rather than left to look like the beginning of the conversation. */
            let history = '';
            const sid = String(body.sessionId || body.session || '');
            if (sid && !body.noHistory) {
                const turns = (sessions.read(sid) || []).filter(t => t.role === 'user' || t.role === 'assistant');
                const limit = Number(body.historyChars) > 0 ? Number(body.historyChars) : 4000;
                let picked = [];
                let used = 0;
                for (let i = turns.length - 1; i >= 0; i--) {
                    const t = turns[i];
                    const line = (t.role === 'user' ? 'User: ' : 'Assistant: ') +
                        String(t.text || '').replace(/\s+/g, ' ').slice(0, 600);
                    if (used + line.length > limit) break;
                    picked.unshift(line);
                    used += line.length;
                }
                if (picked.length) {
                    history = [
                        'THIS CONVERSATION SO FAR (older turns may have been trimmed)',
                        '',
                        picked.join('\n'),
                        '',
                        '---'
                    ].join('\n');
                }
            }

            const parts = [];
            if (history) parts.push(history);
            parts.push(message);
            if (memory) parts.push(memory);
            const composed = parts.join('\n\n');

            const r = await core.runOnce({
                bin,
                message: composed,
                model,
                timeoutMs: Number(body.timeoutMs) > 0 ? Number(body.timeoutMs) : ((cfg.defaults || {}).timeoutMs || 240000),
                maxOutputBytes: (cfg.defaults || {}).maxOutputBytes || 2000000,
                workdir: core.PROJECT_ROOT
            });
            core.recordLatency(model, r.ms, !!r.ok);
            return ok(res, Object.assign({
                model,
                memoryChars: memory.length,
                memorySources: cited,
                sessionId: sid || null,
                historyTurns: history ? history.split('\n').filter(l => /^(User|Assistant): /.test(l)).length : 0,
                historyChars: history.length
            }, r));
        } catch (e) { return bad(res, e); }
    });

    pagePost('/thiscode/reload', fileAuth, async (req, res) => {
        try {
            const c = core.reload();
            return ok(res, { configPath: core.CONFIG_PATH, sources: (c.sources || []).length, configError: core.configError() });
        } catch (e) { return bad(res, e); }
    });

    /* Every source thiscode can point at, whether it may be quoted, and — the part that
     * makes a reference worth having — whether a citation in an answer actually resolves.
     * An unresolvable citation is worse than none, because it looks checked.
     *
     * ?citation=<ref> resolves one. ?check=<answer text> checks every citation in it. */
    /* Sessions. One JSONL file each, appended a line at a time, with every citation checked
     * at write time and the verdict kept — because a citation that is re-checked later is
     * being checked against a file that may since have changed, and there is then no way to
     * tell a wrong answer from a changed source. */
    pagePost('/thiscode/sessions', fileAuth, async (req, res) => {
        try {
            const body = req.body || {};
            const c = sessions.create({ first: body.first || body.message, model: body.model });
            return ok(res, { id: c.id, turns: c.turns.length });
        } catch (e) { return bad(res, e); }
    });

    pageGet('/thiscode/sessions', fileAuth, async (req, res) => {
        try {
            const id = String((req.query || {}).id || '');
            /* Epoch ms is kept as it was and the zones added beside it. A caller that stores
             * the epoch keeps working, and a caller reading the list gets times they can
             * compare with the .ps1 logs without converting anything. */
            if (!id) {
                return ok(res, {
                    dir: sessions.dir(), now: time.stamp(),
                    sessions: sessions.list().map(s => Object.assign({}, s, { lastStamps: time.stamp(s.last) }))
                });
            }
            const turns = sessions.read(id);
            /* An id that is not a session is a 404, not an empty session: an id the store
             * would refuse to open must not come back looking like a session with no turns. */
            if (!turns) return res.status(404).json({ ok: false, error: 'no such session: ' + id });
            return ok(res, {
                id, turns: turns.length,
                first: turns[0] ? time.stamp(turns[0].at) : null,
                last: turns[turns.length - 1] ? time.stamp(turns[turns.length - 1].at) : null,
                history: turns
            });
        } catch (e) { return bad(res, e); }
    });

    /* Record a finished turn against a session. Separate from /thiscode/run on purpose:
     * run asks the model, and whether the exchange gets remembered is the caller's choice,
       not a side effect of asking. */
    pagePost('/thiscode/sessions/turn', fileAuth, async (req, res) => {
        try {
            const body = req.body || {};
            const id = String(body.id || '');
            if (!sessions.fileFor(id)) return bad(res, 'no such session: ' + id, 400);
            const rec = sessions.append(id, {
                role: body.role, text: body.text, model: body.model, ms: body.ms
            });
            if (!rec) return bad(res, 'could not append to ' + id, 500);
            return ok(res, {
                id, at: rec.at, stamped: time.stamp(rec.at), role: rec.role, model: rec.model, ms: rec.ms,
                citations: rec.citations, citationErrors: rec.citationErrors, uncited: rec.uncited
            });
        } catch (e) { return bad(res, e); }
    });

    /* The reader for 1 and 0, on the HTTP surface as well as the MCP one. Same lib, so the two
     * cannot disagree: ?bits= takes the digits inline, ?path= takes a file inside the project,
     * ?width= and ?encoding= are the same knobs. A refused path is a 400 with the reason, not
     * a 200 with nothing in it. */
    pageGet('/thiscode/binary', fileAuth, async (req, res) => {
        try {
            const q = req.query || {};
            const d = (core.config().binary || {});
            const r = binary.read({
                bits: q.bits, path: q.path,
                width: Number(q.width) > 0 ? Number(q.width) : (d.width || binary.DEFAULT_WIDTH),
                encoding: String(q.encoding || d.encoding || binary.DEFAULT_ENCODING),
                maxBytes: d.maxBytes
            });
            return ok(res, r);
        } catch (e) { return bad(res, e, 400); }
    });

    pageGet('/thiscode/time', fileAuth, async (req, res) => {
        try {
            const q = req.query || {};
            const at = Number(q.at) || Date.now();
            const zl = time.zoneList();
            const zones = zl.zones.concat(q.zone ? [String(q.zone)] : []);
            return ok(res, {
                now: time.stamp(), at: time.stamp(at), line: time.line(at, zones),
                ago: time.ago(at), local: time.localZone(at),
                zones: zl.zones.map(z => z.label), primary: time.primary(),
                zoneErrors: zl.errors
            });
        } catch (e) { return bad(res, e, 400); }
    });

    pageGet('/thiscode/references', fileAuth, async (req, res) => {
        try {
            const q = req.query || {};
            if (q.citation) {
                const v = references.resolve(q.citation);
                return res.status(v.ok ? 200 : 404).json(Object.assign({ ok: v.ok }, v));
            }
            if (q.check) {
                const c = references.check(q.check);
                return ok(res, {
                    total: c.total, resolved: c.resolved, uncited: c.uncited,
                    broken: c.broken.map(b => ({ citation: b.citation, error: b.error })),
                    citations: c.citations.map(x => ({
                        citation: x.citation, ok: x.ok, file: x.file || null, chars: x.chars || null
                    }))
                });
            }
            return ok(res, references.list());
        } catch (e) { return bad(res, e); }
    });

    /* ---- opencode config sync ---- */
    const opencodeConfig = require('./lib/opencode_config.cjs');

    /* Sync status: compare ThisCode config with opencode.json */
    pageGet('/thiscode/opencode/status', fileAuth, async (req, res) => {
        try { return ok(res, opencodeConfig.getSyncStatus()); } catch (e) { return bad(res, e); }
    });

    /* Sync ThisCode → opencode.json (push) */
    pagePost('/thiscode/opencode/sync/push', fileAuth, async (req, res) => {
        try {
            const opts = req.body || {};
            const result = opencodeConfig.syncThisCodeToOpencode(opts);
            return ok(res, result);
        } catch (e) { return bad(res, e); }
    });

    /* Sync opencode.json → ThisCode (pull model preference) */
    pagePost('/thiscode/opencode/sync/pull', fileAuth, async (req, res) => {
        try { return ok(res, opencodeConfig.syncOpencodeToThisCode()); } catch (e) { return bad(res, e); }
    });

    /* Full bidirectional sync */
    pagePost('/thiscode/opencode/sync/full', fileAuth, async (req, res) => {
        try {
            const opts = req.body || {};
            const result = opencodeConfig.fullSync(opts);
            return ok(res, result);
        } catch (e) { return bad(res, e); }
    });

    /* Read opencode.json raw */
    pageGet('/thiscode/opencode/config', fileAuth, async (req, res) => {
        try { return ok(res, opencodeConfig.readOpencodeConfig()); } catch (e) { return bad(res, e); }
    });

    /* Write opencode.json raw (with validation) */
    pagePost('/thiscode/opencode/config', fileAuth, async (req, res) => {
        try {
            const cfg = req.body;
            if (!cfg || typeof cfg !== 'object') return bad(res, 'config object required', 400);
            const result = opencodeConfig.writeOpencodeConfig(cfg);
            return ok(res, result);
        } catch (e) { return bad(res, e); }
    });

    /* Resolve opencode executable path */
    const OPENCODE_EXE = (() => {
        if (process.platform === 'win32') {
            const npmPath = process.env.APPDATA ? path.join(process.env.APPDATA, 'npm', 'opencode.cmd') : '';
            if (npmPath && fs.existsSync(npmPath)) return npmPath;
            const localNpmPath = process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'npm', 'opencode.cmd') : '';
            if (localNpmPath && fs.existsSync(localNpmPath)) return localNpmPath;
            return 'opencode'; // fallback
        }
        return 'opencode';
    })();

    /* Reload opencode server config */
    pagePost('/thiscode/opencode/cli/reload', fileAuth, async (req, res) => {
        try {
            const { spawn } = require('child_process');
            const proc = spawn(OPENCODE_EXE, ['reload'], { windowsHide: true, shell: true });
            let out = '', err = '';
            proc.stdout.setEncoding('utf8');
            proc.stderr.setEncoding('utf8');
            proc.stdout.on('data', d => out += d);
            proc.stderr.on('data', d => err += d);
            await new Promise((resolve) => proc.on('close', resolve));
            return ok(res, { out, err, code: proc.exitCode });
        } catch (e) { return bad(res, e); }
    });

    /* List opencode models via CLI */
    pageGet('/thiscode/opencode/models', fileAuth, async (req, res) => {
        try {
            const { spawn } = require('child_process');
            const proc = spawn(OPENCODE_EXE, ['models'], { windowsHide: true, shell: true });
            let out = '', err = '';
            proc.stdout.setEncoding('utf8');
            proc.stderr.setEncoding('utf8');
            proc.stdout.on('data', d => out += d);
            proc.stderr.on('data', d => err += d);
            await new Promise((resolve) => proc.on('close', resolve));
            const models = out.trim().split('\n').filter(l => l && l.includes('/'));
            return ok(res, { models, count: models.length, raw: out });
        } catch (e) { return bad(res, e); }
    });

    /* opencode server status */
    pageGet('/thiscode/opencode/server/status', fileAuth, async (req, res) => {
        try {
            const { spawn } = require('child_process');
            const proc = spawn(OPENCODE_EXE, ['service', 'status'], { windowsHide: true, shell: true });
            let out = '', err = '';
            proc.stdout.setEncoding('utf8');
            proc.stderr.setEncoding('utf8');
            proc.stdout.on('data', d => out += d);
            proc.stderr.on('data', d => err += d);
            await new Promise((resolve) => proc.on('close', resolve));
            return ok(res, { out, err, code: proc.exitCode });
        } catch (e) { return bad(res, e); }
    });

    /* ============================================================
       TOOLS MEMORY — Persistent storage for tools, folders, files,
       certification, and intermediate memory. All on E:\ drive.
       ============================================================ */
    const toolsMemory = require('./lib/tools_memory.cjs');

    /* ---- FOLDERS ---- */
    pageGet('/thiscode/tools/folders', fileAuth, async (req, res) => {
        try { return ok(res, toolsMemory.listFolders()); } catch (e) { return bad(res, e); }
    });
    pagePost('/thiscode/tools/folders', fileAuth, async (req, res) => {
        try {
            const { name, parentId, description } = req.body || {};
            if (!name) return bad(res, 'name required', 400);
            return ok(res, toolsMemory.createFolder(name, parentId, description));
        } catch (e) { return bad(res, e); }
    });
    pageGet('/thiscode/tools/folders/:id', fileAuth, async (req, res) => {
        try {
            const folder = toolsMemory.getFolder(req.params.id);
            if (!folder) return bad(res, 'folder not found', 404);
            return ok(res, folder);
        } catch (e) { return bad(res, e); }
    });
    pagePost('/thiscode/tools/folders/:id', fileAuth, async (req, res) => {
        try {
            const updated = toolsMemory.updateFolder(req.params.id, req.body || {});
            if (!updated) return bad(res, 'folder not found', 404);
            return ok(res, updated);
        } catch (e) { return bad(res, e); }
    });
    pagePost('/thiscode/tools/folders/:id/delete', fileAuth, async (req, res) => {
        try {
            toolsMemory.deleteFolder(req.params.id);
            return ok(res, { deleted: true });
        } catch (e) { return bad(res, e); }
    });

    /* ---- FILES ---- */
    pageGet('/thiscode/tools/files', fileAuth, async (req, res) => {
        try {
            const folderId = req.query.folderId || null;
            return ok(res, toolsMemory.listFiles(folderId));
        } catch (e) { return bad(res, e); }
    });
    pagePost('/thiscode/tools/files', fileAuth, async (req, res) => {
        try {
            const { name, content, folderId, mimeType, metadata } = req.body || {};
            if (!name) return bad(res, 'name required', 400);
            return ok(res, toolsMemory.createFile(name, content || '', folderId, mimeType || 'text/plain', metadata || {}));
        } catch (e) { return bad(res, e); }
    });
    pageGet('/thiscode/tools/files/:id', fileAuth, async (req, res) => {
        try {
            const file = toolsMemory.getFile(req.params.id);
            if (!file) return bad(res, 'file not found', 404);
            return ok(res, file);
        } catch (e) { return bad(res, e); }
    });
    pagePost('/thiscode/tools/files/:id', fileAuth, async (req, res) => {
        try {
            const updated = toolsMemory.updateFile(req.params.id, req.body || {});
            if (!updated) return bad(res, 'file not found', 404);
            return ok(res, updated);
        } catch (e) { return bad(res, e); }
    });
    pagePost('/thiscode/tools/files/:id/delete', fileAuth, async (req, res) => {
        try {
            toolsMemory.deleteFile(req.params.id);
            return ok(res, { deleted: true });
        } catch (e) { return bad(res, e); }
    });

    /* ---- CERTIFICATION ---- */
    pageGet('/thiscode/tools/certification', fileAuth, async (req, res) => {
        try { return ok(res, toolsMemory.listCertifications()); } catch (e) { return bad(res, e); }
    });
    pagePost('/thiscode/tools/certification', fileAuth, async (req, res) => {
        try {
            const { toolId, toolName, status, details, evidence } = req.body || {};
            if (!toolId || !toolName || !status) return bad(res, 'toolId, toolName, status required', 400);
            return ok(res, toolsMemory.createCertification(toolId, toolName, status, details || {}, evidence || []));
        } catch (e) { return bad(res, e); }
    });
    pageGet('/thiscode/tools/certification/:id', fileAuth, async (req, res) => {
        try {
            const cert = toolsMemory.getCertification(req.params.id);
            if (!cert) return bad(res, 'certification not found', 404);
            return ok(res, cert);
        } catch (e) { return bad(res, e); }
    });
    pagePost('/thiscode/tools/certification/:id', fileAuth, async (req, res) => {
        try {
            const updated = toolsMemory.updateCertification(req.params.id, req.body || {});
            if (!updated) return bad(res, 'certification not found', 404);
            return ok(res, updated);
        } catch (e) { return bad(res, e); }
    });
    pageGet('/thiscode/tools/certification/tool/:toolId', fileAuth, async (req, res) => {
        try {
            const certs = toolsMemory.getCertificationsByTool(req.params.toolId);
            return ok(res, { certifications: certs });
        } catch (e) { return bad(res, e); }
    });

    /* ---- INTERMEDIATE MEMORY ---- */
    pageGet('/thiscode/tools/intermediate', fileAuth, async (req, res) => {
        try { return ok(res, toolsMemory.listIntermediate()); } catch (e) { return bad(res, e); }
    });
    pagePost('/thiscode/tools/intermediate', fileAuth, async (req, res) => {
        try {
            const { key, value, tags, ttl } = req.body || {};
            if (!key) return bad(res, 'key required', 400);
            return ok(res, toolsMemory.createIntermediate(key, value, tags || [], ttl || null));
        } catch (e) { return bad(res, e); }
    });
    pageGet('/thiscode/tools/intermediate/:key', fileAuth, async (req, res) => {
        try {
            const item = toolsMemory.getIntermediate(req.params.key);
            if (!item) return bad(res, 'not found or expired', 404);
            return ok(res, item);
        } catch (e) { return bad(res, e); }
    });
    pagePost('/thiscode/tools/intermediate/:key', fileAuth, async (req, res) => {
        try {
            const { value, tags } = req.body || {};
            const updated = toolsMemory.updateIntermediate(req.params.key, value, tags || []);
            return ok(res, updated);
        } catch (e) { return bad(res, e); }
    });
    pagePost('/thiscode/tools/intermediate/:key/delete', fileAuth, async (req, res) => {
        try {
            toolsMemory.deleteIntermediate(req.params.key);
            return ok(res, { deleted: true });
        } catch (e) { return bad(res, e); }
    });
    pagePost('/thiscode/tools/intermediate/cleanup', fileAuth, async (req, res) => {
        try {
            const count = toolsMemory.cleanupExpired();
            return ok(res, { cleaned: count });
        } catch (e) { return bad(res, e); }
    });

    /* ---- SUMMARY ---- */
    pageGet('/thiscode/tools/summary', fileAuth, async (req, res) => {
        try {
            const folders = toolsMemory.listFolders();
            const files = toolsMemory.listFiles();
            const certs = toolsMemory.listCertifications();
            const intermediate = toolsMemory.listIntermediate();
            return ok(res, {
                folders: folders.folders.length,
                files: files.files.length,
                certifications: certs.certifications.length,
                intermediate: intermediate.items.length,
                storageRoot: 'E:\\airflow_migration_project\\tools_memory'
            });
        } catch (e) { return bad(res, e); }
    });

    /* ---- STIMMING DISPLAY (non-popup bot output) ---- */
    stimming.registerStimmingRoutes({ pageGet, pagePost, fileAuth });
}

/* The set-availability check needs the same list of served ids the panel uses. Taken from
 * the opencode catalogue rather than from the portal's registry so that a set means the
 * same thing here as it does in /registry — two different definitions of "available" is
 * how a set gets accepted by one and refused by the other. */
async function servedModels() {
    const d = await core.discover();
    return d.models.filter(m => m.candidate || m.servable).map(m => ({ id: m.id }));
}

module.exports = { registerThisCode };

// time: real 2026-12-16T04:04:04.430Z  |  warped 2026-12-16T04:04:25.626Z (+00:00:12.980)  |  5.0x  |  saved 12.980s  |  real 00:00:06.490  |  modelled 00:00:19.470  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
