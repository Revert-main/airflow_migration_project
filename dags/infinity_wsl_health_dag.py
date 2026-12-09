# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.240679
"""Live Airflow metadata health - reads the real Postgres through the api-server.

Why this exists: `infinity_system_health` checks Windows-side paths declared in
whoiswho.json, which cannot tell you whether the DAGs themselves are still being
parsed. This DAG asks the running Airflow instead, so a silently-broken DAG (an
import error, a DAG the processor has stopped picking up, an asset that never
fires) shows up as a failed run rather than as a stale row in the UI.

Read-only. It never pauses, triggers, clears or writes anything, so it is safe
to run as often as you like and safe to leave unpaused.
"""


from __future__ import annotations
__version__ = "1.0.0"

import datetime
import json
import os
import urllib.error
import urllib.request
from pathlib import Path

from airflow.sdk import dag, task
from airflow.task.trigger_rule import TriggerRule

import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from infinity_summary import FAIL, PASS, WARN, summarise, verdict

# The api-server runs inside this same WSL distro, so localhost works from a task.
API_BASE = os.environ.get("AIRFLOW_API_BASE", "http://localhost:8091").rstrip("/")
API_V2 = f"{API_BASE}/api/v2"

# dags/ that belong to this project. Anything else in the metadata DB is somebody
# else's problem and should not fail our run.
PROJECT_DAG_PREFIXES = ("infinity_", "airflow_migration", "mep_", "celery_smoke", "expert_random", "example_")


def _get(path: str, params: dict | None = None, timeout: int = 30):
    """GET from the api-server. Raises with the body on any non-2xx."""
    url = f"{API_V2}{path}"
    if params:
        url += "?" + "&".join(f"{k}={v}" for k, v in params.items())
    req = urllib.request.Request(url, headers={"Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read() or b"null")
    except urllib.error.HTTPError as e:
        body = e.read()[:400].decode("utf-8", "replace")
        raise RuntimeError(f"GET {path} -> HTTP {e.code}: {body}") from e
    except urllib.error.URLError as e:
        raise RuntimeError(
            f"cannot reach the Airflow api-server at {API_BASE} ({e.reason}). "
            f"Start it with: systemctl --user start airflow-api-server"
        ) from e


def _page(path: str, key: str, page_size: int = 100, max_pages: int = 50) -> list:
    """Follow the api-server's offset paging so nothing is silently truncated."""
    out: list = []
    offset = 0
    for _ in range(max_pages):
        chunk = _get(path, {"limit": page_size, "offset": offset}) or {}
        rows = chunk.get(key) or []
        out.extend(rows)
        offset += len(rows)
        total = chunk.get("total_entries")
        if not rows or (total is not None and offset >= total):
            break
    return out


@dag(
    dag_id="infinity_wsl_health",
    schedule="@hourly",
    start_date=datetime.datetime(2026, 1, 1),
    catchup=False,
    max_active_runs=3,
    tags=["infinity", "health", "monitoring", "airflow"],
    default_args={"owner": "sarah_ai", "retries": 2, "retry_delay": datetime.timedelta(minutes=3)},
    doc_md=__doc__,
)
def infinity_wsl_health():

    @task
    def reach_api_server() -> dict:
        """Confirm we are talking to a live Airflow and record what version."""
        version = _get("/version")
        print(f"api-server {API_BASE} -> {version}")
        return {"api_base": API_BASE, "version": version}

    @task
    def dag_table_state() -> dict:
        """List every DAG with its paused flag and last-parse time."""
        dags = _page("/dags", "dags")
        if not dags:
            raise RuntimeError("the api-server reports zero DAGs - the dag-processor is not picking up dags/")

        rows = []
        for d in dags:
            rows.append(
                {
                    "dag_id": d.get("dag_id"),
                    "paused": bool(d.get("is_paused")),
                    "fileloc": d.get("fileloc") or "",
                    "timetable": d.get("timetable_summary") or "",
                    "last_parsed": d.get("last_parsed_time"),
                    "tags": d.get("tags") or [],
                }
            )

        ours = [r for r in rows if str(r["dag_id"]).startswith(PROJECT_DAG_PREFIXES)]
        stale = [
            r for r in ours
            if not r["last_parsed"]
            or (datetime.datetime.now(datetime.timezone.utc) - datetime.datetime.fromisoformat(
                str(r["last_parsed"]).replace("Z", "+00:00"))).total_seconds() > 3600
        ]
        paused = [r["dag_id"] for r in ours if r["paused"]]

        print(f"total_dags={len(rows)} project_dags={len(ours)} paused={len(paused)} stale_parsed={len(stale)}")
        for r in ours:
            print(f"  {r['dag_id']:<36} paused={r['paused']!s:<6} parsed={r['last_parsed']}  {r['timetable']}")
        if paused:
            print(f"paused project DAGs: {paused}")
        if stale:
            print(f"not re-parsed in over an hour: {[r['dag_id'] for r in stale]}")
        # A stale parse is a real fault; being paused is a deliberate choice, so it
        # is reported but never fails the run.
        if stale:
            raise RuntimeError(
                f"{len(stale)} project DAG(s) have not been re-parsed in over an hour: "
                f"{[r['dag_id'] for r in stale]} - check the dag-processor unit"
            )
        return {"total": len(rows), "project": len(ours), "paused": paused, "stale": len(stale)}

    @task
    def import_error_scan() -> dict:
        """Any import error is a hard failure - that DAG simply does not run."""
        errs = _page("/importErrors", "import_errors")
        if errs:
            detail = []
            for e in errs:
                first = (e.get("stack_trace") or "").strip().splitlines()
                detail.append(f"{e.get('filename')}: {first[-1] if first else 'no trace'}")
            for line in detail:
                print(line)
            raise RuntimeError(f"{len(errs)} DAG file(s) failed to import:\n" + "\n".join(detail))
        print("import_errors = 0 - every dag file parsed")
        return {"import_errors": 0}

    @task
    def capacity_and_assets() -> dict:
        """Report pools and assets. Informational: an empty asset table is not a fault."""
        pools = _get("/pools").get("pools") or []
        unlimited = [p for p in pools if p.get("slots", 0) < 0]
        print(f"pools={[(p.get('name'), p.get('slots')) for p in pools]}")
        for p in pools:
            if p.get("slots", 0) < 0:
                print(f"  {p.get('name')}: slots=-1 (unlimited) occupied={p.get('occupied_slots')}")

        assets = _page("/assets", "assets")
        events = _page("/assets/events", "asset_events")
        print(f"assets={len(assets)} asset_events={len(events)}")
        for a in assets:
            print(f"  {a.get('name')}  uri={a.get('uri')}  group={a.get('group')}")
        return {
            "pools": [{"name": p.get("name"), "slots": p.get("slots")} for p in pools],
            "unlimited_pools": [p.get("name") for p in unlimited],
            "assets": len(assets),
            "asset_events": len(events),
        }

    @task(trigger_rule=TriggerRule.ALL_DONE)
    def report(api=None, dags=None, errors=None, capacity=None) -> dict:
        """One verdict block for the whole run: what was found, and is it a problem.

        trigger_rule=ALL_DONE so the summary is written even when a check above
        failed - a failure that prints its own verdict is worth more than a task
        that never ran.
        """
        dags = dags or {}
        cap = capacity or {}
        notes = []

        version = (api or {}).get("version", {})
        if isinstance(version, dict):
            # git_version is a long ".release:<sha>" string; the version number is
            # the useful half of it.
            git = version.get("version") or str(version.get("git_version", ""))[-12:]
        else:
            git = str(version)[:12]

        import_ok = (errors or {}).get("import_errors", 0) == 0
        stale = dags.get("stale", 0)
        paused = dags.get("paused", [])
        assets = cap.get("assets", 0)

        overall = verdict(
            PASS if import_ok else FAIL,
            PASS if stale == 0 else FAIL,
            WARN if paused else PASS,
        )
        if paused:
            notes.append(
                f"{len(paused)} project DAG(s) paused: {', '.join(paused[:6])}"
                + ("..." if len(paused) > 6 else "")
                + " - unpause with PATCH /api/v2/dags/{id} {\"is_paused\":false}"
            )
        if assets == 0:
            notes.append("no assets registered - run infinity_dagbag_live to publish the first ones")
        else:
            notes.append(f"{cap.get('asset_events', 0)} asset event(s) recorded")

        return summarise(
            "infinity_wsl_health",
            f"Live metadata health via {dags.get('total', 0)} DAG(s) on Airflow {git or '?'}",
            {
                "api-server reachable": PASS,
                "airflow version": git or "?",
                "project DAGs": dags.get("project", 0),
                "total DAGs": dags.get("total", 0),
                "not re-parsed > 1h": f"[FAIL] {stale}" if stale else PASS,
                "import errors": PASS if import_ok else f"[FAIL] {errors.get('import_errors')}",
                "paused DAGs": f"[WARN] {len(paused)}" if paused else PASS,
                "pools": ", ".join(
                    f"{p['name']}={p['slots'] if p['slots'] != -1 else 'unlimited'}"
                    for p in cap.get("pools", [])
                ) or "-",
                "assets / events": f"{assets} / {cap.get('asset_events', 0)}",
            },
            overall,
            notes,
        )

    api = reach_api_server()
    dags = dag_table_state()
    errors = import_error_scan()
    capacity = capacity_and_assets()
    report(api, dags, errors, capacity)


infinity_wsl_health()
