# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.102658
#!/usr/bin/env python3
"""EUR-Lex data protection / privacy search monitor.

v2.0: delegates to the shared ``eurlex_intel`` tool. New capability: NEW-act
detection -- the tool remembers every CELEX id ever seen for these terms and
reports only genuinely new legal acts, instead of just counting results.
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
LABEL = "search_data"
TERMS = ["data protection", "personal data", "privacy", "ePrivacy", "data subject", "data processing"]


def _intel(*args: str) -> dict:
    cmd = [sys.executable, str(INTEL), *args]
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
    payload = json.loads(result.stdout)
    if result.returncode == 3 or payload.get("overall") not in (PASS, WARN, FAIL):
        payload["overall"] = FAIL
    return payload


@dag(
    dag_id="eurlex_search_data",
    schedule="0 7 * * 3",
    start_date=datetime.datetime(2026, 1, 1),
    catchup=False,
    max_active_runs=3,
    tags=["eurlex", "search", "data-protection", "privacy", "monitor", "legal", "intel-v2"],
    default_args={"owner": "legal_watch", "retries": 2, "retry_delay": datetime.timedelta(minutes=10)},
    doc_md="""# eurlex_search_data (v2)

Weekly data-protection legal-act search via the shared `eurlex_intel` layer.
Reports result counts, failed terms and **newly seen CELEX ids**; writes the
shared ledger.
""",
)
def eurlex_search_data():
    @task
    def search_data_terms() -> dict:
        try:
            return _intel("scan", *TERMS, "--label", LABEL)
        except Exception as e:  # noqa: BLE001
            return {"overall": FAIL, "headline": f"intel tool failed: {type(e).__name__}: {e}",
                    "rows": {}, "notes": []}

    @task
    def evaluate_searches(searched: dict) -> dict:
        overall = searched.get("overall", FAIL)
        rows = dict(searched.get("rows", {}))
        return summarise(
            "eurlex_search_data",
            searched.get("headline", "no headline"),
            rows,
            overall=overall,
            notes=searched.get("notes"),
        )

    @task(trigger_rule=TriggerRule.ALL_DONE)
    def report(evaluation: dict) -> dict:
        return evaluation

    report(evaluate_searches(search_data_terms()))


eurlex_search_data()
