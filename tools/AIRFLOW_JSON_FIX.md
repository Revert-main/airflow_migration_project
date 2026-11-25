# `/airflow.json` — final fix (2026-11-25)

## Symptom

The assistant panels (`loadAirflow`, `loadAirflowUI`, `refreshSystemDots`) and
the grounding bridge (`photalbridge.py:214-243`) read `GET /airflow.json`.
The portal had no handler, so the request fell into `registerMint`'s catch-all
and answered 503 `mint circuit open` or a 200 `{ok:false}` "no answer in 8s".

## Root causes measured, in order

1. **No handler** — added `app.get('/airflow.json', ...)` in
   `chocolate_server/control/index.cjs` (registered at `server.cjs:7209`,
   before `express.static` and `registerMint`, so it wins over catch-alls).
2. **REST fan-out killed the api-server** — the first handler made 5 parallel
   calls plus 65 per-DAG `dagRuns` calls. Measured api-server RSS climbed
   143 MB -> 390 MB and it stopped answering entirely (curl `000`); even a
   6-wide fan-out killed it. The 5 s in-memory cache alone did not help.
3. **Nested `wsl.exe` is unreliable under load** — calling the DB helper via
   `execFileSync('wsl.exe', ...)` from the Node portal timed out from both WSL
   and Windows (the MCP `ps1_run` native call timed out too). The DB listens on
   a WSL Unix socket (`/tmp/.s.PGSQL.5433`), so the Windows Python cannot reach
   it directly.
4. **Postgres itself is fast** — a `DISTINCT ON (dag_id)` query over `dag` +
   `dag_run` returns all 66 DAGs with their newest run in well under a second.

## Final design

- `tools/airflow_snapshot.py` (WSL venv python): reads `airflow.cfg` for the DSN,
  queries `dag` LEFT JOIN `DISTINCT ON (dag_id) dag_run`, plus `import_error`,
  the `job` heartbeats (component health), `slot_pool` + `task_instance`
  (pool occupancy) and the installed Airflow version. Prints one JSON object.
  Never prints the DSN.
- `tools/airflow_snapshot_loop.sh`: runs the helper every 10 s and atomically
  renames the result to `data/airflow_snapshot.json`. Started detached with
  `tools/wshell.sh run snapl2 86400 bash tools/airflow_snapshot_loop.sh` so an
  opencode server restart cannot cancel it (the earlier `snapl` used a 600 s
  timeout and was replaced before it expired).
- `chocolate_server/control/index.cjs` `/airflow.json`: reads that file only
  (stale after 120 s -> `ok:false`) and caches a successful answer for 5 s.
  **Zero REST calls.** Failure is always HTTP 200 with `{ok:false,error}`, per
  the UI contract. The three remaining REST calls (/monitor/health, /version,
  /pools) were removed after measurement showed even they killed a degraded
  api-server.

## Verified 2026-11-25 ~06:15 (final)

- `GET /airflow.json` -> `code=200 t=0.028s`, 33,776-byte payload, `ok:true`.
  Earlier stages: 45 s timeout (no handler), 4.69 s (file + 3 REST calls),
  30 s timeout / api-server death (3 REST calls under load).
- Payload: `version=3.4.0`; `health.components` has
  `metadatabase/scheduler/triggerer/dag_processor` with `status`, `heartbeat`,
  `age_seconds` (from the `job` table); `summary` total 66 (active 51, paused
  15, failing 5, never 14, states success/running/never/failed/queued);
  `extras.pools` 4, `import_errors` 0; `dags` 66 with `dag_id/paused/
  last_state/last_run/schedule/file` (ISO timestamps, `renderAirflow` slices
  them to 19 chars).
- api-server after the request -> `version=200 t=0.011s`: untouched, no thrash.
- `node --check chocolate_server/control/index.cjs` passes; no `af()` reference
  remains inside the route block.

## Operating notes

- The portal takes ~45 s to become ready after a restart. Use
  `tools/restart_portal_retry.sh` (uses the full `powershell.exe` path) via
  `wshell.sh run`, then poll `/tools/health` for 200.
- If `/airflow.json` reports `snapshot stale`, restart the loop with
  `wshell.sh run snapl4 86400 bash tools/airflow_snapshot_loop.sh`.
  Check freshness with `stat -c %y data/airflow_snapshot.json` and helper
  failures with `tail data/airflow_snapshot_loop.err.log`.
- Do not restore a per-DAG `dagRuns` fan-out. Do not kill the current
  `opencode serve --service` PID; each server restart spawns ~59 MCP children
  (~540 MB) that are the real source of the load spikes.

## UI consumer + relay sweep (verified 2026-11-25 ~06:30)

- `thiscode_agent/web_ui/index.html:2028` `refreshSystemDots` reads only
  `d.health.healthy`; `:5656` `loadAirflow` accepts `ok:true` and renders via
  `:5675` `renderAirflow`, which uses `health.components`, `summary`,
  `extras.pools`, `extras.import_errors` and `dags[].dag_id/paused/last_state/
  schedule/last_run/file`. All are present in the verified payload.
- `GET /airflow-api/version` (relay registered at `server.cjs:19975`) ->
  `200` in `0.043s`, body `version 3.4.0`. Two earlier `000` probes were a
  transient relay flap; the api-server itself stayed `200` throughout.
- `GET /airflow-ui/dags/` -> `200` in `1.23s`, 18,280 bytes, `<title>Airflow`.
- api-server after both -> `version=200 t=0.005s`.
- Real health finding, not a helper bug: `job` table's newest SchedulerJob row
  is `state=failed` (age ~376 s) even though `airflow-scheduler.service` is
  `active` with `NRestarts=0` (started 03:21:47). This agrees with what REST
  `/monitor/health` reported earlier, so `health.healthy=false` is truthful.
  `dag_processor` is unhealthy because its user unit was deliberately stopped.
## Control API de-fan-out (verified 2026-11-25 ~07:03)

The remaining two read surfaces were converted to the same snapshot source:

- `/api/control/overview`: was six REST calls (including two all-DAG `dagRuns`
  reads), now **zero**. Returns the same shape the pages consume:
  `dags[].dag_id/is_paused/dag_display_name/fileloc/timetable_summary`,
  `last_run` map, `running_by_dag`, pools with `open_slots/occupied_slots`,
  `health.<component>.status`, and the original summary/upstream keys.
- `/api/control/dags`: was 67 REST calls (one `/dags` plus one `dagRuns` per
  DAG). A single `/dags?limit=1000` was tried first and measured `t=4.0s` with
  api-server answer time degrading from 5 ms to 3.5 s and RSS 279 MB, so that
  call was removed too. Now zero REST.
- `tools/airflow_snapshot.py` now emits the REST aliases (`is_paused`,
  `dag_display_name`, `timetable_summary`, `relative_fileloc`,
  `has_import_errors`, `last_run` map, `running_by_dag`, REST-style pool slot
  names). `tools/airflow_snapshot_loop.sh` refreshes every **3 s** on success,
  retries after 1 s and logs helper failures to
  `data/airflow_snapshot_loop.err.log`. Per-query profile: `dag_runs` 493 ms,
  `pools` 206 ms, `job` 2 ms, others 0 ms; an 18.5 s run happened once under
  high load with a manual probe overlapping the loop. The 4-second pause test
  in `verify_ops_actions.cjs` therefore reads a fresh `is_paused` in the normal
  case.
- Verified after a portal restart: `GET /tools/health` 200; `/airflow.json`
  `200 t=0.0028s`; `/api/control/overview` `200 t=0.0057s`; `/api/control/dags`
  `200 t=0.011s`; all `ok:true`, 66 DAGs, `upstream.via=postgres`, 15 paused.
  Five back-to-back rounds settled at 0.002–0.18 s; api-server after = `200
  t=0.085s` (it had restarted once at 07:01, `NRestarts=1`, from the earlier
  heavy `/dags` call, not from these routes).
- Operating note: `pkill -f airflow_snapshot_loop.sh` also matches the shell
  command that contains the string and kills itself. Stop by PID from
  `ps -eo pid,args | grep airflow_snapshot_loop` instead.
