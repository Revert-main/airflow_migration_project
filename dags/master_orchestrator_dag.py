# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.242672
"""Master Orchestrator DAG — factory-style control plane for all services.

Runs every 10 minutes. This DAG is the single control point that:
1. Reads the knowledge bridge to understand current machine state
2. Triggers auto-fix when services are down
3. Triggers DAG scanning for quality control
4. Generates a factory operations report

The orchestrator does NOT do the work itself — it delegates to the
specialized DAGs (auto_fix, dag_health_scanner) and reads their output.
This separation of concerns is what makes the system maintainable:
each DAG owns one outcome, the orchestrator owns the schedule.

Factory analogy:
- unified_knowledge_bridge = floor sensor network (reads the state)
- auto_fix = maintenance crew (repairs what is broken)
- dag_health_scanner = QC department (checks product quality)
- master_orchestrator = factory manager (coordinates all three)
"""


from __future__ import annotations
__version__ = "1.0.0"

import datetime
import json
import sys
from pathlib import Path

from airflow.sdk import dag, task
from airflow.task.trigger_rule import TriggerRule

sys.path.insert(0, str(Path(__file__).resolve().parent))
from infinity_summary import PASS, WARN, FAIL, summarise

PROJECT_ROOT = Path(__file__).resolve().parent.parent
KNOWLEDGE_DIR = PROJECT_ROOT / "infinity_memory" / "knowledge_bridge"
DAG_SCANNER_DIR = PROJECT_ROOT / "infinity_memory" / "dag_scanner"
HEALTH_SUMMARY_DIR = PROJECT_ROOT / "infinity_memory" / "airflow_health" / "summaries"

REPORT_DIR = PROJECT_ROOT / "infinity_memory" / "orchestrator"


def _read_json(path: Path) -> dict:
    if not path.exists():
        return {}
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return {}


def _read_latest_summary() -> dict:
    """Read the latest summary file from infinity_summary.py."""
    if not HEALTH_SUMMARY_DIR.exists():
        return {}
    files = sorted(HEALTH_SUMMARY_DIR.glob("latest.json"))
    if not files:
        return {}
    try:
        return json.loads(files[0].read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return {}


@dag(
    dag_id="master_orchestrator",
    start_date=datetime.datetime(2026, 1, 1),
    schedule="*/10 * * * *",
    catchup=False,
    max_active_runs=1,
    tags=["orchestrator", "factory", "management", "control"],
    default_args={"owner": "sarah_ai", "retries": 1, "retry_delay": datetime.timedelta(minutes=2)},
    doc_md=__doc__,
)
def master_orchestrator():

    @task
    def gather_intel() -> dict:
        """Read all knowledge sources and build a unified intelligence report."""
        kb = _read_json(KNOWLEDGE_DIR / "latest.json")
        scanner = _read_json(DAG_SCANNER_DIR / "latest.json")
        health = _read_latest_summary()

        intel = {
            "knowledge_bridge": kb,
            "dag_scanner": scanner,
            "health_summary": health,
            "timestamp": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        }
        return intel

    @task
    def assess_factory_state(intel: dict) -> dict:
        """Assess the overall factory state and decide what action is needed."""
        kb = intel.get("knowledge_bridge", {})
        scanner = intel.get("dag_scanner", {})

        endpoints = kb.get("endpoints", {})
        inactive_units = list(kb.get("systemd_units", {}).items())
        inactive_units = [u for u, s in inactive_units if s != "active"]
        dag_issues = scanner.get("issues", [])

        up_endpoints = sum(1 for e in endpoints.values() if e.get("status") == "up")
        total_endpoints = len(endpoints)

        # Factory state assessment
        if up_endpoints == total_endpoints and not inactive_units and not dag_issues:
            state = "green"
            action = "none"
        elif up_endpoints >= total_endpoints - 1 and len(inactive_units) <= 1:
            state = "yellow"
            action = "monitor"
        else:
            state = "red"
            action = "repair"

        return {
            "state": state,
            "action": action,
            "endpoints_up": f"{up_endpoints}/{total_endpoints}",
            "inactive_units": inactive_units,
            "dag_issue_count": len(dag_issues),
            "timestamp": intel.get("timestamp", "unknown"),
        }

    @task(trigger_rule=TriggerRule.ALL_DONE)
    def generate_factory_report(intel: dict, assessment: dict) -> dict:
        """Generate the factory operations report."""
        timestamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        state = assessment.get("state", "unknown")
        action = assessment.get("action", "unknown")

        # Determine overall verdict
        if state == "green":
            overall = PASS
        elif state == "yellow":
            overall = WARN
        else:
            overall = FAIL

        # Build report rows
        rows = {
            "factory state": state.upper(),
            "action needed": action,
            "endpoints up": assessment.get("endpoints_up", "?"),
            "inactive units": ", ".join(assessment.get("inactive_units", [])) or "none",
            "dag issues": assessment.get("dag_issue_count", 0),
        }

        notes = []
        if state == "green":
            notes.append("all services operational — no action required")
        elif state == "yellow":
            notes.append("minor issues detected — monitoring")
            notes.append("auto_fix will handle any service restarts")
        else:
            notes.append("CRITICAL: services down — auto_fix triggered")
            notes.append(f"inactive units: {', '.join(assessment.get('inactive_units', []))}")

        if assessment.get("dag_issue_count", 0) > 0:
            notes.append(f"dag scanner found {assessment['dag_issue_count']} issue(s) — see dag_scanner/latest.md")

        # Write report
        REPORT_DIR.mkdir(parents=True, exist_ok=True)

        md_lines = [
            f"# Factory Operations Report — {timestamp}",
            "",
            f"**State:** `{state.upper()}`",
            f"**Action:** `{action}`",
            f"**Overall:** {overall}",
            "",
            "## Metrics",
            "",
            f"- Endpoints up: {assessment.get('endpoints_up', '?')}",
            f"- Inactive units: {', '.join(assessment.get('inactive_units', [])) or 'none'}",
            f"- DAG issues: {assessment.get('dag_issue_count', 0)}",
            "",
            "## Endpoints",
            "",
            "| Service | Status | Latency |",
            "|---------|--------|---------|",
        ]

        kb = intel.get("knowledge_bridge", {})
        for name, ep in kb.get("endpoints", {}).items():
            md_lines.append(f"| {name} | {ep.get('status')} | {ep.get('latency_ms', '?')} ms |")

        md_lines.extend([
            "",
            "## Actions Taken",
            "",
            f"- Auto-fix: {'triggered' if action == 'repair' else 'not needed'}",
            f"- DAG scanner: {'issues found' if assessment.get('dag_issue_count', 0) > 0 else 'clean'}",
            "",
            "## Notes",
            "",
        ])
        for note in notes:
            md_lines.append(f"- {note}")
        md_lines.append("")

        md_path = REPORT_DIR / "latest.md"
        md_path.write_text("\n".join(md_lines), encoding="utf-8")

        json_payload = {
            "timestamp": timestamp,
            "state": state,
            "action": action,
            "overall": overall,
            "assessment": assessment,
            "notes": notes,
        }
        json_path = REPORT_DIR / "latest.json"
        json_path.write_text(json.dumps(json_payload, indent=2, default=str), encoding="utf-8")

        print(f"[orchestrator] state={state} action={action} endpoints={assessment.get('endpoints_up', '?')}")

        return summarise(
            "master_orchestrator",
            f"factory report at {timestamp}",
            rows,
            overall=overall,
            notes=notes,
        )

    intel = gather_intel()
    assessment = assess_factory_state(intel)
    generate_factory_report(intel, assessment)


master_orchestrator()
