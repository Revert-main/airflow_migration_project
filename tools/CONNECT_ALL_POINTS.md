# Connect all points — 2026-11-25

Rule: every panel reads a real upstream, failure is reported explicitly, and no
catch-all may silently answer a data request. Sources are ordered by cost:
a DB snapshot file for aggregate reads, REST 8091 for writes/control, the
gateway for model/exec/memory, and the portal cookie for identity.

## Point map (measured)

| Point | Served by | Consumer | Verified |
|---|---|---|---|
| `GET /assistant` | portal reads `D:\part2\thiscode_agent\web_ui\index.html` (`chocolate_server/whatisthis/index.cjs:1439-1451`) | browser | 200, 347,317 B, contains the new chips |
| `GET /airflow.json` | DB snapshot file, 0 REST (`chocolate_server/control/index.cjs:183+`) | `index.html:2028` `refreshSystemDots`, `:5656` `loadAirflow`, `pages/whatisthis/photalbridge.py:214-243` | 200 in 0.0028 s, `ok:true`, 66 DAGs |
| `GET /api/control/overview` | same snapshot, 0 REST (`:288+`) | `pages/control.html:235-284`, `chocolate_server/ops/ops.html:357-389`, `wsl_units/whatisthis_status.py:22` | 200 in 0.0057 s, 66 DAGs, 15 paused |
| `GET /api/control/dags` | same snapshot, 0 REST (`:333+`) | `chocolate_server/verify_ops_actions.cjs:71-88`, `tools/airflow_dags_list.py` | 200 in 0.011 s, 66 DAGs, `is_paused` present |
| `GET /airflow-api/*` | relay to `127.0.0.1:8091/api/v2/*` (`chocolate_server/server.cjs:19833-19975`) | `index.html:5854` `loadAirflowUI` | `/airflow-api/version` 200 in 0.043 s, version 3.4.0 |
| `GET /airflow-ui/dags/` | relay to 8091 UI (`server.cjs:19985+`) | DAG grid links | 200 in 1.23 s, `<title>Airflow` |
| `GET /api/user/me` | portal `sara_user` cookie (`server.cjs:16423-16437`) | new `user` chip in the workbench | 200, `logged_in:false`, `lan:true`, 3 users |
| `POST /api/user/login` | portal (`server.cjs:15870`) | `pages/sara-account.js:223`, opened from the chip | present; not exercised without credentials |
| `GET /wtagent/models` | gateway | `index.html` `loadModels` and the context guard | 200, 7 models, `context_window` 1M–2M |
| `POST /wtagent/exec` / `/memory/put` | gateway (`/wtagent/status` reports `can_run_scripts`, `memory_tier=warm`) | `chatRun()` (`index.html:5394`) and `saveLast()` (`:2535`) | endpoints present; socket flapped once, then answered in 0.006 s |
| `GET /api/wt/duo/status` | screensys on `127.0.0.1:8097` via `duoProxy` (`chocolate_server/whatisthis/index.cjs:1346-1390`) | duo panel in `index.html` (`loadDuo`) | 200, 391 B, `ok:true`, frame age 5.63 s |
| `GET /api/wt/duo/whoami` / `/recall` | local files read by `duoWhoami`/`duoRecall` (`index.cjs:1322-1345`) | duo panel buttons | 200, 7,605 B / 16,192 B |
| `GET /vscode0/*` | relay to `127.0.0.1:8098` (`server.cjs:4809`) | VS Code doors / animation UI | 200, 838 B, name `VSCODE0_LOCALHOST_UI` |

## Identity, exec, memory

- The server is the only authority for identity: `OWNER_EMAILS` defaults to
  `whatisthis@sara.com` (`chocolate_server/server.cjs:5454-5467`). The workbench
  now shows `owner` / `member` / `guest` from `/api/user/me` and opens the
  existing account dialog on click. No role is inferred from page state.
- Exec stays a gateway call (`POST /exec`) and memory stays `/memory/put`;
  the owner/member split is enforced by `SERVER_AFFECTING` (`server.cjs:5473`)
  on portal routes, not by hiding buttons in the page.
- No credentials or tokens were written to the knowledge base or to any
  git-tracked file.

## Context warning + auto-reset (new)

- In the workbench (`thiscode_agent/web_ui/index.html`, deployed copy at
  `D:\part2\thiscode_agent\web_ui\index.html`), `contextPaint()` estimates the
  exact wire sent by `send()` at 4 chars/token + 4 tokens per message and
  compares it with the selected model's `context_window`.
- 80% -> visible warning on the `context` chip; 95% -> the old session is
  archived (still selectable) and a fresh session carries the user's current
  message, so the call is not lost to a context-length error. Manual reset is
  one click. Unknown `context_window` shows `?` and never blocks sending.
- Verified: inline JS compiles (6 scripts, 0 errors) in both the project and
  the deployed copy; pure-function test `warn=0.8 reset=0.95 limit=1000
  tokens=13`; served `/assistant` contains 4 new markers.

## Port ownership and the duo panel (2026-11-25)

- screensys (duo's eyes/hands transport) owns `127.0.0.1:8097`; VSCODE0
  (storage/animation UI) moved to `127.0.0.1:8098`. Both ends were changed
  together: `J:\VSCODE0_LOCALHOST_UI\config.json:6`, the portal relay at
  `chocolate_server/server.cjs:4802-4849`, and the port list at `:10903`.
  This resolves the old mismatch where duo MCP expected `/status` on 8097 but
  VSCODE0 only served `/api/status`.
- The workbench duo panel reads `/api/wt/duo/status`, `/whoami` and `/recall`
  (`thiscode_agent/web_ui/index.html`, deployed at
  `D:\part2\thiscode_agent\web_ui\index.html`). Both `/wtagent/duo/*` on the
  standalone service and `/api/wt/duo/*` on the portal reach the same proxy
  (`index.cjs:1387-1390`).
- A hung `:8788` duo `/status` was not an upstream or authentication fault:
  `upRes.pipe(res)` needs `dest.once()`, which the standalone response shim
  lacked (`standalone.cjs:188-195`). Express supplies it, so the same code
  worked on port 80 but hung on 8788. After adding `once()` both endpoints
  return the same 391 B screensys status.
- The snapshot loop had stopped; `data/airflow_snapshot.json` was four hours
  old and `/airflow.json` correctly answered `ok:false`. It is detached again
  with `wshell.sh run snap 86400 bash tools/airflow_snapshot_loop.sh`; the
  next write was measured at 14:51:58 and `/airflow.json` returned `ok:true`
  through the WSL Airflow API on 8091.

## Failure matrix

| Failure | Present behaviour |
|---|---|
| Snapshot older than 120 s or `ok:false` | Both data routes answer `{ok:false,error}` (HTTP 200), never stale rows |
| api-server slow/dead | Data panels still render from snapshot; only writes/UI relay depend on 8091 |
| Relay socket flap | Retry loop hops `127.0.0.1` -> LAN IP (`server.cjs:19857-19972`); a 10 s probe timed out once, the next was 200 in 0.043 s |
| Gateway `/wtagent/models` flap | UI keeps the cached model list; one 20 s probe timed out, the next was 200 in 0.006 s |
| Unknown model context | Chip shows `?`, guard is inert, chat keeps working |
| Mint circuit open | Unrelated to these panels; `/airflow.json` is registered before the catch-all |

## Verify after a change

```bash
# WSL side
curl -s --noproxy '*' -o /dev/null -w '%{http_code} %{time_total}\n' \
  http://127.0.0.1/airflow.json
curl -s --noproxy '*' -o /dev/null -w '%{http_code} %{time_total}\n' \
  http://127.0.0.1/api/control/overview
python3 -c "import os,time;print('snapshot_age',round(time.time()-os.path.getmtime('/mnt/f/Users/User/airflow_migration_project/data/airflow_snapshot.json')))"
```

The snapshot loop is detached with `wshell.sh run snapl4 86400 bash
tools/airflow_snapshot_loop.sh`; if it dies, all three data routes fail loudly
rather than showing old data. `airflow_snapshot_loop.sh` now appends helper
errors to `data/airflow_snapshot_loop.err.log` and retries after 1 s on failure
(3 s on success) instead of hiding stderr — a silent failure had let the file
reach 96 s of age. The workbench file is read on every request, so no portal
restart is needed after editing it.

## Final live sweep (measured after the portal restarted)
| Endpoint | Result |
|---|---|
| `/tools/health` | 200 in 0.082 s |
| `/assistant` | 200 in 0.022 s, 347,317 B, 4 new markers |
| `/airflow.json` | 200 in 0.0018 s, `ok:true`, 66 DAGs |
| `/api/control/overview` | 200 in 0.0073 s, `ok:true`, `via=postgres` |
| `/api/control/dags` | 200 in 0.0028 s, `ok:true`, `is_paused` present |
| `/api/user/me` | 200 in 0.0027 s, `lan:true`, 3 users |
| `/wtagent/status` | 200 in 0.006 s |
| `/wtagent/models` | 200 in 1.81 s, 7 models, `context_window` 1M–2M |
| `/airflow-api/version` | 200 in 1.09 s, version 3.4.0 |
| `127.0.0.1:8091/api/v2/version` | 200 in 0.28 s |
| `/wtagent/health` | 200, 78 B, 0.003 s (thiscode API back on 8192) |
| `/api/wt/duo/status` | 200, 393 B, 0.070 s, `ok:true` |
| `/api/wt/duo/whoami` / `/recall` | 200, 7,605 B / 16,192 B |
| `:8788/wtagent/duo/status` | 200, 393 B, 0.069 s (shim `once()` fix) |
| `:8097/status` / `:8098/api/status` | 200, 393 B / 839 B |
| `/assistant` UI markers | `navDuo`, `duoChip`, `duoApi('/status')`, `/api/wt/duo/status`, `screensys console` each present once |

Snapshot age after the loop restart: 4 s; query profile inside the helper:
`dag_runs` 493 ms, `pools` 206 ms, `job` 2 ms, `running` 0 ms, `import_error`
0 ms. An 18.5 s helper run happened once while a manual probe overlapped the
loop under high load; no query itself is that slow.

## Known gaps, not fixed here

- `airflow-scheduler.service` is active with `NRestarts=0`, but the newest
  `SchedulerJob` row in Postgres is `failed`; `dag_processor` is deliberately
  stopped. Both are reported truthfully as unhealthy.
- The token estimate is a heuristic, not tokenizer output; it errs high with
  code-heavy text and low with Thai. Thresholds are visible constants.
- Restarting the portal still takes ~45 s and sometimes hits a
  `UtilAcceptVsock` error; `restart_portal_retry.sh` retries.
- Real owner login was not exercised (no credentials provided), so the
  end-to-end owner/member permission path remains untested here.

## Modal interaction and background load (2026-11-25)

The workbench file (`thiscode_agent/web_ui/index.html`, served from
`D:\part2\thiscode_agent\web_ui\index.html`) had three faults that all looked
like a slow or dead bot:

- The Tools modal probed all ten endpoints with GET. Five are POST-only and
  answered `405 Method Not Allowed` (measured: `files/list`, `exec`, `scan`,
  `memory/search`, `models/call`), so the tile painted "no answer" over a
  healthy route. It now reads `/openapi.json` once, probes only safe routes
  with the correct method and body, and labels code-running routes
  "registered" instead of executing them.
- Six tile clicks called `show('files/list')`, `show('exec')`, `show('scan')`,
  `show('memory/search')`, `show('status')` and `show('machines')` — names no
  panel owns, so every panel switched off. Each tile now carries a real
  `PANELS` name (`files`, `tools`, `runtime`, `skills`, `models`, `plan`,
  `settings`).
- `Re-read` called the async `refreshStatus(true)` beside `openModal()`, so
  the modal was built from the previous status object. It is now one awaited
  `rereadModal(kind)` helper. `wtPid()` also walked the process table every
  15 s (measured 2.1 s a call); the chip is reused until an explicit forced
  read. `/localhtml` is now a HEAD probe (0.011 s, no 56 KB body).
- `refreshConnectedData()` fetched `/models` and then called `loadModels()`,
  which fetched it again. The already fetched list is passed in.
- `data/modal_interaction_test.cjs` encodes these invariants, compiles every
  inline script and checks that the project copy equals the served copy. It
  is step "check the assistant modal wiring" in `data/release.cjs` and passes
  15/15.

VSCODE0 status (`J:\VSCODE0_LOCALHOST_UI\server.js:194`) was another source of
slowness: `/api/status` walked the storage tree and spawned `ffmpeg -version`
on every call, including the page's 15 s poll. One request took 33.75 s and
the next 0.13 s (measured). The payload is now cached for 5 s, refreshed in
the background, prewarmed at listen, and uptime is still computed per reply.
The process must be restarted to load the change; before that restart the
old behaviour can still appear on the first request after a long idle.

Port recovery after the host restart: `:80`, `:8097`, `:8192` and `:8091`
came back; `:8788` and `:8098` did not. The `whatisthis` Scheduled Task
reported `Running` / `267009` with no listener, so `:8788` was started from
`data/run_whatisthis.cmd`'s command directly. `:8098` was started with
`node server.js` in `J:\VSCODE0_LOCALHOST_UI`. `win_pwsh` then began timing
out on `UtilAcceptVsock`; use a short direct `Start-Process` when that
happens, and verify with HTTP, not with the task state.

A later host restart took the Windows listeners down again: a final sweep
found only WSL `:8091` listening, while `:80`, `:8788`, `:8097`, `:8098` and
`:8192` refused connections. Every Windows launch channel available here
(`win_pwsh`, absolute `pwsh.exe`, `cmd.exe /c start`, the gateway `/exec` POST)
failed with `UtilAcceptVsock:281: accept4 failed 110` or a timeout. The
VSCODE0 status fix is on disk at `J:\VSCODE0_LOCALHOST_UI\server.js` but the
process still running the old code has to be restarted once that channel is
healthy again. No success is claimed for those ports in this state.
