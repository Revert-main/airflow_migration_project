# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.101100
#!/usr/bin/env python3
"""EUR-Lex GDPR (32016R0679) daily monitor.

CELEX: 32016R0679 - Regulation (EU) 2016/679 (GDPR)

v2.0: delegates to the shared ``eurlex_intel`` tool. New capability: baseline
drift detection and a Thai title that prefers an EUR-Lex THA expression when
one is published, falling back to the locally maintained title (the fallback
source is reported, never presented as an EUR-Lex statement).
"""
from __future__ import annotations

__version__ = "2.0.0"

import datetime
import json
import subprocess
import sys
from pathlib import Path

from airflow.sdk import dag, task
from airflow.task.trigger_rule import TriggerRule

DAGS = Path(__file__).resolve().parent
sys.path.insert(0, str(DAGS))
from infinity_summary import FAIL, PASS, WARN, summarise, verdict  # noqa: E402

INTEL = DAGS.parent / "tools" / "eurlex_intel.py"
CELEX = "32016R0679"
LABEL = "gdpr"


def _intel(*args: str) -> dict:
    cmd = [sys.executable, str(INTEL), *args]
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    payload = json.loads(result.stdout)
    if result.returncode == 3 or payload.get("overall") not in (PASS, WARN, FAIL):
        payload["overall"] = FAIL
    return payload


@dag(
    dag_id="eurlex_gdpr",
    schedule="0 6 * * *",
    start_date=datetime.datetime(2026, 1, 1),
    catchup=False,
    max_active_runs=3,
    tags=["eurlex", "gdpr", "monitor", "legal", "intel-v2"],
    default_args={"owner": "legal_watch", "retries": 2, "retry_delay": datetime.timedelta(minutes=10)},
    doc_md="""# eurlex_gdpr (v2)

Daily GDPR monitor via the shared `eurlex_intel` layer.
Checks in-force status, entry/end dates, ELI, EN/FR/DE titles, TH title and
**drift against the saved baseline**. Any change raises WARN for human review.
""",
)
def eurlex_gdpr():
    @task
    def check_gdpr() -> dict:
        try:
            return _intel("watch", CELEX, "--label", LABEL, "--zones", "eu_core")
        except Exception as e:  # noqa: BLE001
            return {"overall": FAIL, "headline": f"intel tool failed: {type(e).__name__}: {e}",
                    "rows": {}, "notes": []}

    @task
    def evaluate_gdpr(checked: dict) -> dict:
        overall = checked.get("overall", FAIL)
        rows = dict(checked.get("rows", {}))
        rows.setdefault("celex", CELEX)
        return summarise(
            "eurlex_gdpr",
            checked.get("headline", "no headline"),
            rows,
            overall=overall,
            notes=checked.get("notes"),
        )

    @task(trigger_rule=TriggerRule.ALL_DONE)
    def report(evaluation: dict) -> dict:
        return evaluation

    report(evaluate_gdpr(check_gdpr()))


eurlex_gdpr()
