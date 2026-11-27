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

    const req = await readStdin();
    const messages = Array.isArray(req.messages) ? req.messages : [];
    if (!messages.length) {
        out({ ok: false, error: 'bridge_call: no messages supplied' });
        return;
    }
    // 1024 is what the /assistant composer sends as max_tokens; opencode is a
    // conversational run, so treat it as a time budget rather than a token cap.
    const seconds = Math.max(10, Math.min(180,
        Math.round(Number(req.timeout || 90000) / 1000)));
    try {
        const r = await brain.askOpencode(req.model || '', {
            messages: messages,
            totalMs: seconds * 1000,
            /* Batch caller: it renders one finished reply, never a delta stream, so
             * it takes the path measured at 6.5s instead of the gateway path
             * measured at 60-120s. See the note in brain.askOpencode. */
            first: 'cli',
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


