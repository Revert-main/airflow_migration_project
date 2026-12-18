'use strict';

/**
 * assistant_cli — call the assistant page API from a shell with no setup.
 *
 * The command set is fixed: health, sources, models, memory, contract, search, ask,
 * stream, run. There is no "send arbitrary path" or "run arbitrary command" mode, so a
 * typo cannot turn into a request somewhere the operator did not intend. The origin and
 * token come from the environment, never from a positional argument that could be logged.
 *
 *   node data/cd_airflow.cjs assistant_cli.cjs health
 *   node data/cd_airflow.cjs assistant_cli.cjs ask --q "where is the iso built?"
 *   node data/cd_airflow.cjs assistant_cli.cjs run --prompt "summarise RUNBOOK.md" --model ThisAirflow/big-pickle
 *
 * Environment: ASSISTANT_BASE_URL (default http://127.0.0.1), ASSISTANT_TOKEN (optional),
 * ASSISTANT_TIMEOUT_MS (optional). The token is never printed.
 */

const { createAssistantClient } = require('../chocolate_server/whatisthis/assistant_client.cjs');

const HELP = [
    'assistant_cli — fixed commands for the assistant page API',
    '',
    '  health                    index, backends and memory health',
    '  sources                   indexed source roots',
    '  models                    gateway models, usable models and aliases',
    '  memory [--q TEXT]         stored turns and memory health',
    '  contract                  the published route contract',
    '  search --q TEXT [--k N]   ranked local search',
    '  ask --q TEXT              one answer with citations',
    '  stream --q TEXT           one answer as it is produced',
    '  run --prompt TEXT --model NAME   one opencode prompt, explicit model',
    '',
    'Environment: ASSISTANT_BASE_URL, ASSISTANT_TOKEN, ASSISTANT_TIMEOUT_MS'
].join('\n');

const ALLOWED = {
    health: [], sources: [], models: [], contract: [],
    memory: ['q'], search: ['q', 'k'], ask: ['q'], stream: ['q'],
    run: ['prompt', 'model']
};

function parse(args, allowed) {
    const out = {};
    for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (!a.startsWith('--')) throw new Error('unexpected argument: ' + a);
        const eq = a.indexOf('=');
        const key = (eq === -1 ? a.slice(2) : a.slice(2, eq)).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        if (allowed.indexOf(key) === -1) throw new Error('unknown option for this command: ' + key);
        const value = eq === -1 ? args[++i] : a.slice(eq + 1);
        if (value == null || value === '') throw new Error('missing value for --' + key);
        out[key] = value;
    }
    return out;
}

function need(opt, key) {
    if (!opt[key]) throw new Error('--' + key + ' is required');
    return opt[key];
}

(async () => {
    const argv = process.argv.slice(2);
    const command = argv[0];
    if (!command || command === '--help' || command === '-h') {
        console.log(HELP);
        return;
    }
    if (!Object.prototype.hasOwnProperty.call(ALLOWED, command)) {
        throw new Error('unknown command: ' + command + '\n' + HELP);
    }
    const opt = parse(argv.slice(1), ALLOWED[command]);
    const timeoutMs = Number(process.env.ASSISTANT_TIMEOUT_MS) || 180000;
    const client = createAssistantClient({
        baseUrl: process.env.ASSISTANT_BASE_URL || 'http://127.0.0.1',
        token: process.env.ASSISTANT_TOKEN || '',
        timeoutMs
    });
    let result;
    switch (command) {
        case 'health': result = await client.health(); break;
        case 'sources': result = await client.sources(); break;
        case 'models': result = await client.models(); break;
        case 'contract': result = client.describe(); break;
        case 'memory': result = await client.memory(opt.q); break;
        case 'search': result = await client.search(need(opt, 'q'), { params: { k: opt.k || 5 } }); break;
        case 'ask': result = await client.ask(need(opt, 'q')); break;
        case 'stream': {
            const seen = await client.askStream({
                question: need(opt, 'q'),
                onEvent: (event, data) => { if (event === 'delta') process.stdout.write(String(data.text || '')); }
            });
            process.stdout.write('\n');
            result = { ok: seen.ok, events: seen.events.length, done: seen.done, error: seen.error };
            break;
        }
        case 'run': {
            const model = need(opt, 'model');
            /* Accept a bare name as a convenience, but never guess which provider meant
               it: a name with a slash is used as-is, anything else must be an alias the
               live gateway can resolve. */
            result = await client.run({ prompt: need(opt, 'prompt'), model });
            break;
        }
    }
    console.log(JSON.stringify(result, null, 2));
})().catch((e) => {
    console.error(e && e.code ? e.code + ': ' + e.message : (e && e.message || e));
    process.exit(1);
});

// time: real 2026-12-16T04:04:04.467Z  |  warped 2026-12-16T04:04:25.736Z (+00:00:13.053)  |  5.0x  |  saved 13.053s  |  real 00:00:06.527  |  modelled 00:00:19.580  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
