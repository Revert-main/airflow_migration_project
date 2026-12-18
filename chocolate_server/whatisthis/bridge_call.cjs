/*
 * bridge_call.cjs -- let the Python thiscode_agent ask the opencode gateway
 * that the portal already runs, instead of POSTing to https://opencode.ai/api.
 *
 * The /assistant page calls POST /models/call on wtagent (:8192). Until now
 * that reached an external host and came back 405. The working answer path is
 * brain.askOpencode(): it talks to the local gateway on OPENCODE_GATEWAY_PORT
 * (4096), falls back to the CLI only when no gateway is listening, and returns
 * {ok, text, model, via}. This script is the JSON-over-stdin adapter between
 * those two worlds so that there is still exactly one place that knows how to
 * ask opencode.
 *
 * Modes:
 *   --list          print the gateway's current model ids as JSON
 *   (default)       read one JSON object from stdin:
 *                   {model, messages, max_tokens, temperature, timeout}
 *                   print {content, model, ok, ...}
 *
 * No credentials are read or printed here; brain owns the gateway password.
 */

'use strict';

// brain reads this at module load. Match the portal's setting (4096); 28894
// was the old gateway and is dead.
if (!process.env.OPENCODE_GATEWAY_PORT) process.env.OPENCODE_GATEWAY_PORT = '4096';

const brain = require('./brain.cjs');

function out(obj) {
    process.stdout.write(JSON.stringify(obj));
}

async function readStdin() {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString('utf8').trim();
    if (!raw) return {};
    try {
        return JSON.parse(raw);
    } catch (e) {
        throw new Error('bridge_call: invalid JSON on stdin: ' + e.message);
    }
}

(async () => {
    if (process.argv.includes('--list')) {
        try {
            const ids = await brain.gatewayModels();
            out({ ok: true, models: Array.isArray(ids) ? ids : [] });
        } catch (e) {
            out({ ok: false, error: String(e && e.message || e), models: [] });
        }
        return;
    }

    /* Fixed auto-connection read. No caller input: no model id, URL, path or
       command is accepted. It reports what the gateway can serve right now,
       proves the fast CLI path is installed, and picks the first model from
       the already-verified fallback chain that the gateway still lists. The
       bridge keeps reporting requested vs actual on every real answer. */
    if (process.argv.includes('--route')) {
        try {
            const served = await brain.gatewayModels();
            const terminal = require('./terminal.cjs');
            const bin = terminal.resolveBin();
            let pref = '';
            try {
                const p = JSON.parse(require('fs').readFileSync(
                    require('path').join(__dirname, '..', '..', 'infinity_memory',
                        'memory', 'model-preference.json'), 'utf8'));
                pref = String(p && (p.model || p.modelId || p.id || p.preferred) || '');
            } catch (_) { /* no preference is a valid state */ }
            const proven = String(process.env.WTASK_CLI_FALLBACK_MODELS ||
                process.env.BOTPHOTAL_RUN_MODELS ||
                'opencode/big-pickle,opencode/deepseek-v4.1-flash-free')
                .split(',').map(s => s.trim()).filter(s => terminal.validModelShape(s));
            const ids = Array.isArray(served)
                ? served.filter(s => /^opencode\//.test(String(s))) : [];
            const candidates = proven.filter(id => ids.indexOf(id) >= 0);
            const chosen = candidates[0] || ids[0] || pref || proven[0] || '';
            out({
                ok: true, model: chosen, requested: pref,
                via: bin ? 'cli' : 'gateway',
                reason: candidates.length
                    ? 'first proven CLI model still served by the gateway'
                    : (ids.length
                        ? 'gateway catalogue; no proven model is currently served'
                        : 'offline fallback; gateway catalogue is empty'),
                gateway_models: ids, proven_models: proven, candidates: candidates,
                cli_available: !!bin, preference: pref,
                at: new Date().toISOString(),
                note: 'Fixed read, no caller input. The CLI path was measured at 6.5s '
                    + 'on this box against 60-120s through the gateway; every answer '
                    + 'still reports the model that actually spoke.'
            });
        } catch (e) {
            out({ ok: false, error: String(e && e.message || e), model: '', via: 'none' });
        }
        return;
    }

    const req = await readStdin();
    const messages = Array.isArray(req.messages) ? req.messages : [];
    if (!messages.length) {
        out({ ok: false, error: 'bridge_call: no messages supplied' });
        return;
    }
    // The composer sends an explicit timeout in seconds converted to ms;
    // opencode is a conversational run, so this is a time budget, not a token
    // cap. The CLI-first path still answers in seconds when a model is healthy.
    const seconds = Math.max(10, Math.min(600,
        Math.round(Number(req.timeout || 120000) / 1000)));
    /* Allowlisted language only. A caller cannot pass a prompt fragment here:
       anything outside th/en/auto becomes auto, and the real instruction text
       is owned by brain.cjs, not by this adapter. */
    const lang = ['th', 'en', 'auto'].indexOf(String(req.language || '').toLowerCase()) >= 0
        ? String(req.language).toLowerCase() : 'auto';
    try {
        const r = await brain.askOpencode(req.model || '', {
            messages: messages,
            totalMs: seconds * 1000,
            language: lang,
            /* Batch caller: it renders one finished reply, never a delta stream, so
             * it takes the path measured at 6.5s instead of the gateway path
             * measured at 60-120s. See the note in brain.askOpencode. */
            first: 'cli',
            /* Owner identity of the turn: the /assistant connection key. Bookkeeping
               only -- the brain records it per owner and never lets it steer the
               prompt, the model choice or a prompt fragment. */
            owner: req.owner ? String(req.owner) : '',
        });
        /* Carry the id that was asked for AND the one that spoke. Without these,
           a fallback answer looks like the requested model replied - the silent
           substitution botphotal already reports and this page must too. */
        const requested = (r && (r.requested || r.askedModel)) || req.model || '';
        const model = (r && r.model) || requested;
        if (r && r.ok) {
            out({
                ok: true,
                content: String(r.text || ''),
                model: model,
                requested: requested,
                fallback: !!(r && (r.fallback || (requested && model && requested !== model))),
                via: r.via || 'opencode',
                partial: r.partial || '',
                tried: (r && r.tried) || [],
            });
        } else {
            out({
                ok: false,
                error: String((r && r.error) || 'opencode did not answer'),
                model: model,
                requested: requested,
                tried: (r && r.tried) || [],
            });
        }
    } catch (e) {
        out({ ok: false, error: 'bridge_call: ' + String(e && e.message || e) });
    }
})();

// time: real 2026-12-16T04:04:03.223Z  |  warped 2026-12-16T04:04:22.007Z (+00:00:10.568)  |  5.0x  |  saved 10.568s  |  real 00:00:05.283  |  modelled 00:00:15.851  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
