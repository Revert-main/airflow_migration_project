from __future__ import annotations

__version__ = "1.0.0"

"""Pass-rate watchdog for watchdog_infinity_ps_opencode_schedule - created automatically by the portal DAG Advisor.

Generated: 2026-10-30T11:19:23.673Z  (POST /api/dag-advisor/watchdog)
Observational by design: it pulls watchdog_infinity_ps_opencode_schedule's recent runs from the local
Airflow API and writes a JSON verdict to C:/Users/User/airflow_migration_project/infinity_memory/dag_scanner/watchdog/ (WSL: /mnt/c/Users/User/airflow_migration_project/infinity_memory/dag_scanner/watchdog).
It reports; other DAGs repair. Delete this file to retire the watchdog.
"""

import json
import os
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

from airflow.sdk import DAG, task

TARGET = "watchdog_infinity_ps_opencode_schedule"
API = "http://127.0.0.1:8091/api/v2"
WINDOW = 20
PASS_BAR = 0.9
OUT_DIR = "/mnt/c/Users/User/airflow_migration_project/infinity_memory/dag_scanner/watchdog"


with DAG(
    dag_id="watchdog_watchdog_infinity_ps_opencode_schedule",
    description="Pass-rate watchdog for watchdog_infinity_ps_opencode_schedule (observational, auto-created)",
    schedule="0 * * * *",
    start_date=datetime(2026, 1, 1),
    catchup=False,
    max_active_runs=1,
    default_args={"retries": 2, "retry_delay": timedelta(minutes=5)},
    tags=["watchdog", "auto", "advisor"],
) as dag:

    @task
    def report() -> dict:
        url = API + "/dags/" + urllib.parse.quote(TARGET, safe="") + "/dagRuns?limit=%d" % WINDOW
        with urllib.request.urlopen(url, timeout=30) as resp:
            runs = json.load(resp).get("dag_runs", [])
        done = [r for r in runs if r.get("state") in ("success", "failed")]
        ok = sum(1 for r in done if r.get("state") == "success")
        failed = len(done) - ok
        pass_rate = (ok / len(done)) if done else None
        needs = failed > 0 or (pass_rate is not None and pass_rate < PASS_BAR)
        payload = {
            "target": TARGET,
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "window": len(done),
            "success": ok,
            "failed": failed,
            "pass_rate": pass_rate,
            "verdict": "needs attention" if needs else "clean",
        }
        os.makedirs(OUT_DIR, exist_ok=True)
        with open(os.path.join(OUT_DIR, TARGET + ".json"), "w", encoding="utf-8") as fh:
            json.dump(payload, fh, indent=2)
        print(json.dumps(payload))
        return payload

    report()
