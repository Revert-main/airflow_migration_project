# plugin_api scan — 2026-11-20

Every plugin-shaped surface measured against the live services, not read from source.
Raw dump of the plugin list: `data/plugin_api_scan.json`.

## Endpoints

| endpoint | result |
|---|---|
| `GET http://127.0.0.1/opencode-api/api/plugin` (portal proxy) | **200**, 11207 B, 95 plugins |
| `GET http://127.0.0.1:4096/api/plugin` (gateway direct) | **401** — Basic auth, user `opencode`, password in `F:\ProgramData\whatisthis\opencode-gateway.pw` (value never logged) |
| `GET http://127.0.0.1/api/plugin` (portal legacy path, advertised at `pages/opencode.html:465`) | **404** |
| `GET http://127.0.0.1:4095/api/vscode/*` | **404** by design — 8095 proxies code-server; portal API lives on `:80` |

## Inventory (95 total)

- 94 `source.type = builtin` — opencode's own plugins (tools, providers, prompts, config schemas).
- 1 `source.type = local` — **`gk-hooks`** at `C:\Users\This-Project\.config\opencode\plugins\gk-hooks` (`index.js`, 11107 B).
- `state.status != active`: **0**.
- ids matching `warp`: **0** — there is no warptime/timewarp plugin in the gateway.

## API_MAP audit (`pages/opencode.html:453-468`)

The table advertises a portal-side path next to each `/opencode-api/*` path.
Measured 2026-11-20:

| portal path (column 3) | result | `/opencode-api/*` path | result |
|---|---|---|---|
| `/api/info` | 404 | `/opencode-api/global/health` | 200 |
| `/api/agent` | 404 | `/opencode-api/api/agent` | 200 |
| `/api/session` | 404 | `/opencode-api/session` | 200 |
| `/api/mcp` | 404 | `/opencode-api/api/mcp` | 200 (1857 B) |
| `/api/skill` | 404 | `/opencode-api/api/skill` | 200 (842502 B) |
| `/api/plugin` | 404 | `/opencode-api/api/plugin` | 200 (11207 B) |
| `/api/provider` | 404 | `/opencode-api/api/provider` | 200 (674 B) |
| `/api/config` | 200 **but wrong endpoint** (portal's own config, `source: whatisthis-...`) | `/opencode-api/api/config` | 200 (31770 B) |

So seven of eight advertised legacy paths are dead, and the eighth answers with the
wrong document. The working column is the `/opencode-api/*` one.

## Backlog (opencode / plugin_api)

1. **Repoint or drop the dead column in `API_MAP`** (`pages/opencode.html:453-468`).
   Clicking a row copies `r[1]` (the working path), so nothing is broken for the
   caller — the table simply shows a path that 404s.
2. **`LOCAL_MOUNTS` does not publish the plugin endpoint.**
   `chocolate_server/server.cjs:800-844` publishes six `/opencode-api/*` routes
   (lines 822-828) and omits `GET /opencode-api/api/{plugin,skill,mcp,provider,config}`,
   so the `/api` inventory page cannot list the endpoint that works.
3. **`gk-hooks` is profile-bound.** It is the only non-builtin plugin and it lives
   under `C:\Users\This-Project\...` (current profile) while the project, config and
   gateway all live under `F:\Users\User\...`. A profile move drops it silently.
4. **Three names for the served default model**: `opencode.json:4` and the pill at
   `pages/control.html:155` say `space-bunny-free`, while
   `chocolate_server/server.cjs:5852` pins `OPENCODE_MODEL_ID = 'flint-40b-free'`
   for botphotal. One reconciliation pass would end the mismatch.

## Skills (read 2026-11-20)

| source | value |
|---|---|
| `GET /api/skills` (portal) | 200, **36** skills in `F:\Users\User\.gemini\skills`, **0** in `.agents\skills`, 0 stale |
| `F:\Users\User\.config\opencode\skills` (`WT_SKILLS`, what `opencode.json:8` loads) | **77** skill dirs |
| `GET /opencode-api/api/skill` (gateway) | 200, 842502 B |
| `F:\Users\User\airflow_migration_project\.opencode\skills` | 3 local skills (`sara-ops`, `bot-photal-airflow`, `dag-source`) |

<!-- time: real 2026-11-20T02:00:25.297Z  |  warped 2026-11-20T02:00:25.752Z (+00:00:00.280)  |  5.0x  |  saved 0.280s  |  real 00:00:00.140  |  modelled 00:00:00.420  |  plugin_api scan report written -->
