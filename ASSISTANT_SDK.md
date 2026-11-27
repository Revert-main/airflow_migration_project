# Assistant SDK — a small contract for /assistant

The assistant page at `http://127.0.0.1/assistant` is served by the portal on port 80. Its
own API is `/api/page/*`; `/api/wt/*` is the original prefix and still answers every
shared route. This document describes a **client-side contract and SDK** that works
against the portal already running — no new server route, no restart, no schema migration.

The code is in:

- `chocolate_server/whatisthis/assistant_contract.cjs` — versioned route table (pure data).
- `chocolate_server/whatisthis/assistant_client.cjs` — dependency-free client.
- `data/assistant_cli.cjs` — shell entry point with fixed commands.
- `data/assistant_contract_test.cjs` — 90 offline assertions.
- `data/assistant_live_check.cjs` — read-only assertions against the live portal.

## Why a contract file instead of an endpoint

`chocolate_server/server.cjs` is a long-running `node` process. A new `/contract` route
would not exist until that process restarted, which would interrupt the portal, the
tunnel and every page depending on it. A published module is available to every caller
immediately and is checked against the *real* Express registration by
`assistant_contract_test.cjs`, so the test fails if the two drift. The contract is
versioned (`1.0.0`) so a client can pin what it expects.

## Connect in one line

```js
const { createAssistantClient } = require('./chocolate_server/whatisthis/assistant_client.cjs');
const assistant = createAssistantClient();          // http://127.0.0.1/api/page

const health = await assistant.health();
const answer = await assistant.ask('where is the ISO built?');
console.log(answer.text || answer.answer || answer);
```

From outside the LAN, pass the base URL and an active web token. The token goes in the
`x-web-token` header, never in the URL, never in an error message:

```js
const assistant = createAssistantClient({
  baseUrl: 'https://your-public-origin',
  token: process.env.ASSISTANT_TOKEN
});
```

The shell does the same without writing code:

```powershell
node data\cd_airflow.cjs assistant_cli.cjs health
node data\cd_airflow.cjs assistant_cli.cjs models
node data\cd_airflow.cjs assistant_cli.cjs ask --q "where is the ISO built?"
node data\cd_airflow.cjs assistant_cli.cjs run --prompt "read RUNBOOK.md" --model ThisAirflow/big-pickle
```

## Route contract (v1.0.0)

Shared routes answer on both `/api/page` and `/api/wt`. The one page-only route is
`GET /web`, which is what makes `/api/page` a real surface rather than a second name for
the old prefix.

| id | verb + path | effect | notes |
|---|---|---|---|
| `health` | GET `/health` | read | index, backends, models, memory health |
| `sources` | GET `/sources` | read | indexed source roots |
| `attach` | POST `/attach` | mutate | `{session, files:[{name,rel,base64\|text}]}` |
| `attachList` | GET `/attach` | read | `?session=` |
| `attachClear` | POST `/attach/clear` | mutate | `{session}` |
| `registry` | GET `/registry` | read | identity, sources, model sets |
| `preference` | POST `/registry/preference` | mutate | `{modelId}` |
| `reindex` | POST `/reindex` | mutate | expensive, never implicit |
| `search` | GET `/search` | read | `q,k,path,line,snippets` |
| `web` | GET `/web` | read | **page-only**; `?q=` |
| `ask` | POST `/ask` | model | `{question\|q,attach,topK,recallK,useMemory}` |
| `askStream` | POST `/ask/stream` | stream | same body, SSE events below |
| `memory` | GET `/memory` | read | `?q=` |
| `memoryForget` | POST `/memory/forget` | destructive | requires an explicit `day` |
| `memoryPrune` | POST `/memory/prune` | destructive | explicit retention pass |
| `reset` | POST `/reset` | none | new turn; keeps memory |
| `studioStages` | GET `/studio/stages` | read | five stages and prerequisites |
| `studioRun` | GET `/studio/run` | read | `?run=` |
| `studioStage` | POST `/studio/:stage` | model | server enforces prerequisites |
| `opencodeModels` | GET `/opencode/models` | read | models, usable subset, aliases |
| `opencodeRun` | POST `/opencode/run` | model | `{prompt,model}`, no shell, no default |

All routes still pass the portal's `fileAuth` gate. Loopback and LAN are open by default;
the public internet needs an active token.

## Streaming, as code

`/ask/stream` sends `sources`, `stage`, `delta`, `done` and `error` events as
`event: <name>` / `data: <json>` pairs. The SDK parses them across arbitrary TCP chunk
boundaries, joins multi-line `data`, ignores heartbeats, and concatenates `delta.text`:

```js
const result = await assistant.askStream({
  question: 'explain the WSL Airflow units',
  onEvent(event, data) {
    if (event === 'sources') console.error(data.hits.length + ' sources');
    if (event === 'delta') process.stdout.write(data.text);
    if (event === 'stage') console.error('stage: ' + data.text);
    return undefined;                    // return false to stop early
  }
});
console.log(result.done);                // final label and citations, untouched
```

`result` is `{ ok, route, text, events, done, error, stopped }`. An `error` event sets
`ok:false` instead of being discarded. A caller can also use the standalone parser:
`parseSSE(asyncIterable)` yields `{ event, data, raw }`.

## Advanced: explicit models and composed jobs

The terminal route runs `opencode` with a fixed subcommand and a model allowlist. The SDK
does not pick a model for a caller — that is the line between convenience and a silent
substitution that changes which brain answered:

```js
const model = await assistant.resolveModel('ThisAirflow/big-pickle'); // -> opencode/big-pickle
const result = await assistant.run({ prompt: 'summarise RUNBOOK.md', model });
```

An unknown alias, an unlisted id, or a model the gateway does not report as usable raises
`AssistantError` with code `MODEL_NOT_USABLE`. There is no fallback. Pass
`{ requireUsable: false }` only when you deliberately want a listed-but-unusable model.

Steps can be composed with a shared context; a failure names the step that stopped:

```js
const ctx = await assistant.sequence([
  { name: 'index',  call: (c) => c.health() },
  { name: 'attach', call: (c) => c.attach('session-1', [{ name: 'a.txt', text: '...' }]) },
  { name: 'answer', call: (c) => c.ask({ question: 'what does a.txt say?', attach: 'session-1' }) }
]);
console.log(ctx.results.answer);
```

## Error model

Every failure is an `AssistantError` with a stable `code`:

| code | meaning |
|---|---|
| `UNKNOWN_ROUTE` | the client asked for an id the contract does not have |
| `INVALID_ARGUMENT` | required input missing or malformed (including a missing model) |
| `HTTP` | non-2xx; `status` and the server's reason are kept |
| `NOT_OK` | HTTP 200 with `ok:false` — a refusal, not a result |
| `NETWORK` | origin unreachable |
| `TIMEOUT` | per-call deadline exceeded |
| `ABORTED` | caller's signal aborted |
| `BAD_STREAM` | the route answered with an unexpected content type |
| `STEP_FAILED` | a `sequence()` step failed; `step` names it |

Retries are **GET-only** and default to zero. `/ask`, `/run` and `/attach` are never
retried, because a duplicate model call is worse than a failed one. A token is redacted
in `safeHeaders()` and is never interpolated into a URL or an error message.

## Scope and limits

- The contract covers the assistant page API. The workbench's `/wtagent/*` proxy to the
  FastAPI backend is a separate surface and is intentionally out of v1.
- Attachments live only for one session; they never enter the machine index.
- The SDK does not translate the UI, choose a model, remember across processes, or grant
  access. Those remain server responsibilities.
- No route was added and no service was restarted to install this layer.

## Verify

```powershell
node data\cd_airflow.cjs -k -t 120 assistant_contract_test.cjs   # 90/90 offline
node data\cd_airflow.cjs -k -t 120 assistant_live_check.cjs      # live portal, read-only
node data\cd_airflow.cjs -k -t 120 page_api_test.cjs             # 59/59 registration suite
```

After substantive work, log the shift through `data/note.js` and append the same fact to
the local logs, per `AGENTS.md`.
