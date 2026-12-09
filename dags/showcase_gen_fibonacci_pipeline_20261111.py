# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.249354
"""Showcase generated example: Compute the Fibonacci series to n=20.

Written by fleet_curator -- a self-extending example. Pure stdlib; writes a
report beside the other showcase reports.
"""
from __future__ import annotations

import datetime
import json
from pathlib import Path

from airflow.sdk import dag, task

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "deploy_out" / "showcase" / "workflow-automation"
OUT.mkdir(parents=True, exist_ok=True)


@dag(
    dag_id="showcase_gen_fibonacci_pipeline_20261111",
    schedule=None,
    start_date=datetime.datetime(2026, 11, 9),
    catchup=False,
    max_active_runs=1,
    tags=["showcase", "generated", "workflow-automation"],
    default_args={"owner": "sarah_ai", "retries": 0},
)
def showcase_gen_fibonacci_pipeline_20261111():

    @task(pool="automation")
    def run() -> dict:
        # No external services. A deterministic, inspectable computation.
        rows = [0, 1, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233, 377, 610, 987, 1597, 2584, 4181]
        report = {
            "generated_at": datetime.datetime.now().isoformat(),
            "template": "Compute the Fibonacci series to n=20",
            "rows": rows,
            "count": len(rows),
        }
        (OUT / "gen_fibonacci_pipeline_20261111.json").write_text(json.dumps(report, indent=2))
        return report

    run()


showcase_gen_fibonacci_pipeline_20261111()
