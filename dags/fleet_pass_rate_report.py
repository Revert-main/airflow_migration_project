# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.105858
"""fleet_pass_rate_report: one pass-rate verdict for every DAG in the fleet.

Thirty per-DAG watchdogs used to do this job -- one Airflow DAG per target,
hourly, each writing one JSON verdict. The board was doubled, thirty
scheduler slots were held to ask the same API the same question, and the
advisor's "create a watchdog" button made the fleet grow every time someone
touched it. This is the same job with one DAG: it walks the DAG list once
and writes one verdict file per DAG into the same folder the per-DAG
watchdogs wrote into, so everything that reads those files (the portal's DAG
Advisor page, the gap registry, the health checks) keeps working unchanged.

It reports; other DAGs repair.
"""

from __future__ import annotations

import json
import os
import urllib.request
from datetime import datetime, timedelta, timezone

from airflow.sdk import DAG, task

API = "http://127.0.0.1:8091/api/v2"
# The project moved C: -> F:; the /mnt/c copy is a stale read-only fragment
# (measured 2026-12-10), so verdict files must be derived from this file.
_PROJECT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if not os.path.isdir(os.path.join(_PROJECT, "dags")):
    _PROJECT = "/mnt/c/Users/User/airflow_migration_project"
OUT_DIR = os.path.join(_PROJECT, "infinity_memory", "dag_scanner", "watchdog")
WINDOW = 20
PASS_BAR = 0.9


def _verdict(dag_id, states):
    total = len(states)
    passed = sum(1 for s in states if s == "success")
    rate = (passed / total) if total else 0.0
    return {
        "dag_id": dag_id,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "window": total,
        "passed": passed,
        "pass_rate": round(rate, 4),
        "pass_bar": PASS_BAR,
        "verdict": "PASS" if rate >= PASS_BAR else "FAIL",
        "states": states[-5:],
    }


with DAG(
    dag_id="fleet_pass_rate_report",
    description="Pass rate for every DAG in the fleet, one verdict file per DAG",
    schedule="0 * * * *",
    start_date=datetime(2026, 1, 1, tzinfo=timezone.utc),
    catchup=False,
    max_active_runs=1,
    tags=["watchdog", "fleet", "report"],
    default_args={"retries": 1, "retry_delay": timedelta(minutes=5)},
) as dag:

    @task
    def report() -> dict:
        os.makedirs(OUT_DIR, exist_ok=True)
        with urllib.request.urlopen(API + "/dags?limit=200&only_active=false",
                                    timeout=90) as r:
            dags = json.loads(r.read()).get("dags") or []
        written, below = [], []
        for d in dags:
            dag_id = d.get("dag_id")
            if not dag_id:
                continue
            try:
                with urllib.request.urlopen(
                        "%s/dags/%s/dagRuns?limit=%d" % (API, dag_id, WINDOW),
                        timeout=45) as r:
                    runs = json.loads(r.read()).get("dag_runs") or []
                v = _verdict(dag_id, [x.get("state") for x in runs])
                path = os.path.join(OUT_DIR, "%s.json" % dag_id.replace("/", "_"))
                with open(path, "w", encoding="utf-8") as fh:
                    json.dump(v, fh, ensure_ascii=False, indent=1)
                written.append(dag_id)
                if v["verdict"] == "FAIL":
                    below.append(dag_id)
            except Exception as exc:  # one DAG must not stop the report
                below.append("%s (%s)" % (dag_id, type(exc).__name__))
        return {"dags_reported": len(written), "below_pass_bar": below}

    report()
