# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.100343
#!/usr/bin/env python3
"""EUR-Lex AI Act (32024R1689) daily monitor.

CELEX: 32024R1689 - Regulation (EU) 2024/1689 (AI Act)

v2.0: delegates all EUR-Lex traffic and verdict logic to the shared
``eurlex_intel`` tool, so this DAG and the agent CLI read the same baseline and
write the same ledger. New capability: baseline drift detection -- a change in
in-force status, ELI or validity dates now raises WARN even if the hard-coded
expectations still match, and the first run seeds the baseline.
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
CELEX = "32024R1689"
LABEL = "ai_act"


def _intel(*args: str) -> dict:
    """Call the shared tool. Exit 0/1/2 = PASS/WARN/FAIL, 3 = tool error."""
    cmd = [sys.executable, str(INTEL), *args]
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    payload = json.loads(result.stdout)
    if result.returncode == 3 or payload.get("overall") not in (PASS, WARN, FAIL):
        payload["overall"] = FAIL
    return payload


@dag(
    dag_id="eurlex_ai_act",
    schedule="0 6 * * *",
    start_date=datetime.datetime(2026, 1, 1),
    catchup=False,
    max_active_runs=3,
    tags=["eurlex", "ai-act", "monitor", "legal", "intel-v2"],
    default_args={"owner": "legal_watch", "retries": 2, "retry_delay": datetime.timedelta(minutes=10)},
    doc_md="""# eurlex_ai_act (v2)

Daily AI Act monitor via the shared `eurlex_intel` layer.
Checks in-force status, ELI, EN/FR/DE titles and **drift against the saved
baseline**. Writes to the shared EU-intel ledger for every other DAG and the
agent to read.
""",
)
def eurlex_ai_act():
    @task
    def check_ai_act() -> dict:
        try:
            return _intel("watch", CELEX, "--label", LABEL, "--zones", "eu_core")
        except Exception as e:  # noqa: BLE001
            return {"overall": FAIL, "headline": f"intel tool failed: {type(e).__name__}: {e}",
                    "rows": {}, "notes": []}

    @task
    def evaluate_ai_act(checked: dict) -> dict:
        overall = checked.get("overall", FAIL)
        rows = dict(checked.get("rows", {}))
        rows.setdefault("celex", CELEX)
        return summarise(
            "eurlex_ai_act",
            checked.get("headline", "no headline"),
            rows,
            overall=overall,
            notes=checked.get("notes"),
        )

    @task(trigger_rule=TriggerRule.ALL_DONE)
    def report(evaluation: dict) -> dict:
        return evaluation

    report(evaluate_ai_act(check_ai_act()))


eurlex_ai_act()
