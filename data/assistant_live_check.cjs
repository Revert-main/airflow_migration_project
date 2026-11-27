'use strict';

/**
 * assistant_live_check — prove the SDK works against the portal that is already running.
 *
 * The offline suite checks logic; this one checks the wires. It uses only read-only routes
 * and stops the answer stream as soon as the first `sources` event arrives, so it does not
 * wait for a full model answer. No question or token is written to a log.
 *
 * Run: node data/cd_airflow.cjs -k -t 120 assistant_live_check.cjs
 */

const { createAssistantClient } = require('../chocolate_server/whatisthis/assistant_client.cjs');

let pass = 0, fail = 0;
const ok = (label, condition, detail) => {
    if (condition) { pass++; console.log('  PASS  ' + label); }
    else { fail++; console.log('  FAIL  ' + label + (detail !== undefined ? '  [' + detail + ']' : '')); }
};

(async () => {
    const client = createAssistantClient({
        baseUrl: process.env.ASSISTANT_BASE_URL || 'http://127.0.0.1',
        token: process.env.ASSISTANT_TOKEN || '',
        timeoutMs: 60000
    });
    console.log('target: ' + client.baseUrl + client.prefix);

    const health = await client.health();
    ok('health answers over HTTP', health.ok === true && health.name === 'Bot-Photal', health.name);
    ok('the index has documents', !!(health.index && health.index.documents > 0), health.index && health.index.documents);
    /* /health puts memory.health() itself under `memory`, while /memory nests the same
       object under `health`. Both shapes were measured on the live portal. */
    ok('memory health is visible', !!(health.memory && health.memory.enabled));

    const sources = await client.sources();
    ok('sources answer over HTTP', sources.ok === true && !!(sources.summary && sources.summary.bySource));

    const models = await client.models();
    const aliases = Object.keys(models.aliases || {});
    ok('models answer over HTTP', models.ok === true && (models.usable || []).length > 0);
    ok('aliases are present', aliases.length > 0, aliases.length);
    const alias = aliases.find((a) => (models.usable || []).indexOf(models.aliases[a]) !== -1);
    if (alias) {
        ok('a live alias resolves without contacting another route family',
            await client.resolveModel(alias) === models.aliases[alias], alias);
    } else {
        ok('a usable alias is available for resolution', false, 'no alias mapped to a usable model');
    }

    const memory = await client.memory();
    ok('memory answers over HTTP', memory.ok === true && !!memory.health);

    const seen = [];
    const stream = await client.askStream({
        question: 'reply with one short word',
        timeoutMs: 60000,
        onEvent: (event) => {
            seen.push(event);
            return event === 'sources' ? false : undefined;
        }
    });
    ok('the SSE route opened with sources first', seen[0] === 'sources', seen.join(','));
    ok('the client stopped early as instructed', stream.stopped === true);
    ok('the stream carried events', stream.events.length > 0, stream.events.length);

    console.log('');
    console.log('PASS ' + pass + '   FAIL ' + fail);
    process.exit(fail ? 1 : 0);
})().catch((e) => {
    console.error('UNEXPECTED ' + (e && e.code ? e.code + ': ' + e.message : (e && e.stack || e)));
    process.exit(1);
});
