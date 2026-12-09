# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.094802
"""Auto-fix DAG — reads the knowledge bridge and repairs what is down.

Runs every 5 minutes. Reads infinity_memory/knowledge_bridge/latest.json,
identifies inactive systemd units, and restarts them. Does not attempt to
fix network-level problems (e.g. a portal that is listening but returning
500) — only service-level restarts.

Safety:
- Maximum 3 restarts per run to avoid restart storms.
- Only restarts units that are NOT active (skips "unknown" to avoid
  restarting units that are in a transient state).
- Logs every action taken so the operator can audit what was fixed.
"""


from __future__ import annotations
__version__ = "1.0.0"

import datetime
import json
import subprocess
import sys
from pathlib import Path

from airflow.sdk import dag, task
from airflow.task.trigger_rule import TriggerRule

sys.path.insert(0, str(Path(__file__).resolve().parent))
from infinity_helpers import systemctl_status, _user_bus_env
from infinity_summary import PASS, WARN, FAIL, summarise

PROJECT_ROOT = Path(__file__).resolve().parent.parent
KNOWLEDGE_DIR = PROJECT_ROOT / "infinity_memory" / "knowledge_bridge"
LATEST_JSON = KNOWLEDGE_DIR / "latest.json"

MAX_RESTARTS_PER_RUN = 3


def _read_knowledge_graph() -> dict:
    """Read the latest knowledge bridge output. Returns {} on failure."""
    if not LATEST_JSON.exists():
        return {}
    try:
        return json.loads(LATEST_JSON.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return {}


def _restart_unit(unit: str, scope: str = "user") -> dict:
    """Restart a systemd unit and return the result."""
    cmd = ["systemctl", "--user", "restart", unit] if scope == "user" else ["systemctl", "restart", unit]
    env = _user_bus_env() if scope == "user" else None
    try:
        proc = subprocess.run(
            cmd, capture_output=True, text=True, timeout=30, env=env,
        )
        return {
            "unit": unit,
            "scope": scope,
            "returncode": proc.returncode,
            "success": proc.returncode == 0,
            "stderr": proc.stderr.strip()[-300:],
        }
    except Exception as e:
        return {
            "unit": unit,
            "scope": scope,
            "returncode": -1,
            "success": False,
            "stderr": f"{type(e).__name__}: {e}",
        }


@dag(
    dag_id="auto_fix",
    start_date=datetime.datetime(2026, 1, 1),
    schedule="*/5 * * * *",
    catchup=False,
    max_active_runs=1,
    tags=["auto-fix", "maintenance", "repair"],
    default_args={"owner": "sarah_ai", "retries": 1, "retry_delay": datetime.timedelta(minutes=2)},
    doc_md=__doc__,
)
def auto_fix():

    @task
    def detect_problems() -> dict:
        """Read the knowledge graph and list what needs fixing."""
        graph = _read_knowledge_graph()
        if not graph:
            return {"status": "no_data", "inactive_units": [], "overall": "unknown"}

        units = graph.get("systemd_units", {})
        inactive = [u for u, s in units.items() if s != "active"]
        overall = graph.get("overall", "unknown")

        return {
            "status": "ok",
            "overall": overall,
            "inactive_units": inactive,
            "timestamp": graph.get("timestamp", "unknown"),
        }

    @task
    def restart_inactive_units(problems: dict) -> dict:
        """Restart up to MAX_RESTARTS_PER_RUN inactive units."""
        if problems.get("status") != "ok":
            return {"restarted": [], "skipped": [], "errors": []}

        inactive = problems.get("inactive_units", [])
        if not inactive:
            return {"restarted": [], "skipped": [], "errors": []}

        to_restart = inactive[:MAX_RESTARTS_PER_RUN]
        skipped = inactive[MAX_RESTARTS_PER_RUN:]

        restarted = []
        errors = []
        for unit in to_restart:
            # Determine scope from the unit name
            user_units = {"postgres", "redis-server", "airflow-dag-processor", "localsync", "portal-proxy"}
            scope = "user" if unit in user_units else "system"
            result = _restart_unit(unit, scope)
            if result["success"]:
                restarted.append(unit)
            else:
                errors.append({"unit": unit, "error": result["stderr"]})

        return {"restarted": restarted, "skipped": skipped, "errors": errors}

    @task(trigger_rule=TriggerRule.ALL_DONE)
    def report_results(
        problems: dict,
        restart_results: dict,
    ) -> dict:
        """Summarize what was found and what was fixed."""
        restarted = restart_results.get("restarted", [])
        errors = restart_results.get("errors", [])
        inactive = problems.get("inactive_units", [])

        rows = {
            "overall": problems.get("overall", "unknown"),
            "inactive units": ", ".join(inactive) if inactive else "none",
            "restarted": ", ".join(restarted) if restarted else "none",
            "errors": str(len(errors)) if errors else "none",
        }

        if errors:
            overall = FAIL
        elif restarted:
            overall = WARN
        elif inactive:
            overall = FAIL
        else:
            overall = PASS

        notes = []
        if restarted:
            notes.append(f"restarted: {', '.join(restarted)}")
        if errors:
            notes.append(f"failed to restart: {', '.join(e['unit'] for e in errors)}")
        if problems.get("status") == "no_data":
            notes.append("knowledge bridge data not available — is unified_knowledge_bridge running?")

        return summarise(
            "auto_fix",
            f"auto-fix run at {datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')}",
            rows,
            overall=overall,
            notes=notes,
        )

    problems = detect_problems()
    restart_results = restart_inactive_units(problems)
    report_results(problems, restart_results)


auto_fix()
