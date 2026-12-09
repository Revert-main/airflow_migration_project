# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.257413
"""Tool lifecycle check - continuous version/upgrade planning + I/O/display reports.

Runs the shared framework in `dags/tool_lifecycle.py` (no extra deps) to:
- read `data/dag_tool_manifest.json` (tracked DAG tools + supported modes),
- observe current file state / __version__ and compare with available_version,
- emit a plan-only upgrade report (continuous check; never auto-applies),
- write standardized output in all display modes (json, text, markdown).

Outputs (artifacts):
- data/tool_lifecycle/latest.json
- data/tool_lifecycle/latest.md
- data/tool_lifecycle/latest.txt
- data/dag_tool_manifest.json (refreshed last_check metadata; tool entries kept)

Contracts (real/serious): input/output/display schemas in
data/tool_lifecycle/input_spec.json and output_spec.json.
"""
from __future__ import annotations

__version__ = "1.0.0"

import datetime
import sys
from pathlib import Path

from airflow.sdk import dag, task
from airflow.task.trigger_rule import TriggerRule

# DAGs run from the dags folder; ensure local shared modules resolve.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import tool_lifecycle as tl  # noqa: E402

MANIFEST = tl.MANIFEST_PATH
OUT_DIR = tl.LIFECYCLE_DIR


@dag(
    dag_id="tool_lifecycle_check",
    start_date=datetime.datetime(2026, 1, 1),
    schedule="@daily",
    catchup=False,
    max_active_runs=1,
    tags=["lifecycle", "version", "upgrade", "inventory", "io-contract"],
    default_args={
        "owner": "ops",
        "retries": 1,
        "retry_delay": datetime.timedelta(minutes=5),
    },
    doc_md=__doc__,
)
def tool_lifecycle_check():
    @task
    def run_check() -> dict:
        """Run continuous version/upgrade + I/O/display check (plan-only)."""
        out = tl.run_tool_check(manifest_path=MANIFEST, write=True, out_dir=OUT_DIR)
        plan = out.get("result") or {}
        # concise log for the task UI (full detail lives in artifacts)
        summary = {
            "ok": out.get("ok"),
            "checked_at": plan.get("checked_at"),
            "tool_count": plan.get("tool_count"),
            "upgrade_available_count": plan.get("upgrade_available_count"),
            "missing_file_count": plan.get("missing_file_count"),
            "io_contract_gap_count": plan.get("io_contract_gap_count"),
            "version_mismatch_count": plan.get("version_mismatch_count"),
            "apply_mode": plan.get("apply_mode"),
            "artifacts": [a.get("path") for a in (out.get("artifacts") or [])],
            "notes": out.get("notes") or [],
        }
        print(tl.render_display(out, "text"))
        return summary

    @task(trigger_rule=TriggerRule.ALL_DONE)
    def report(summary: dict) -> dict:
        """Final display summary (text) - the report always reflects measured output."""
        status = "OK" if summary.get("ok") else "ATTENTION"
        print(f"[{status}] tool_lifecycle_check -> {summary}")
        return summary

    report(run_check())


tool_lifecycle_check()
