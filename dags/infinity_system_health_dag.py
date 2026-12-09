# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.239313
"""System health DAG - checks that the declared project resources actually exist.

Wraps nexus_core.py (whoiswho.json pulse check) and sentry_monitor.py.
Every task raises on a non-zero exit code so the DAG never reports a green
run while something is actually broken.
"""


from __future__ import annotations
__version__ = "1.0.0"

import datetime
import subprocess
import sys
from pathlib import Path

from airflow.sdk import dag, task

PROJECT_ROOT = Path(__file__).resolve().parent.parent
PYTHON = sys.executable


def _run(script: str, *args: str) -> str:
    """Run a project script and fail loudly. Never swallow the return code."""
    target = PROJECT_ROOT / script
    if not target.exists():
        raise FileNotFoundError(f"{script} not found at {target}")
    proc = subprocess.run(
        [PYTHON, str(target), *args],
        capture_output=True,
        text=True,
        cwd=str(PROJECT_ROOT),
        timeout=600,
    )
    if proc.stdout:
        print(proc.stdout)
    if proc.stderr:
        print(proc.stderr)
    if proc.returncode != 0:
        raise RuntimeError(f"{script} failed with exit code {proc.returncode}")
    return proc.stdout


@dag(
    dag_id="infinity_system_health",
    start_date=datetime.datetime(2026, 1, 1),
    schedule="@daily",
    catchup=False,
    tags=["infinity", "health", "monitoring"],
    default_args={"owner": "sarah_ai", "retries": 1, "retry_delay": datetime.timedelta(minutes=5)},
    doc_md=__doc__,
)
def infinity_system_health():

    @task
    def nexus_pulse_check() -> dict:
        """Verify every resource declared in whoiswho.json exists on disk."""
        _run("nexus_core.py")
        sys.path.insert(0, str(PROJECT_ROOT))
        try:
            from nexus_core import NexusCore

            results = NexusCore().system_pulse_check()
        finally:
            sys.path.pop(0)
        missing = sorted(k for k, v in results.items() if v == "❌ MISSING")
        online = sum(1 for v in results.values() if v == "✅ ONLINE")
        print(f"online={online} missing={len(missing)} -> {missing}")
        if missing:
            raise RuntimeError(
                f"{len(missing)} declared resource(s) missing: {missing}"
            )
        return {"online": online, "missing": missing}

    @task
    def sentry_scan() -> str:
        """Single anomaly scan (sentry_monitor's __main__ runs one pass)."""
        return _run("sentry_monitor.py")

    @task
    def mep_component_audit() -> dict:
        """Confirm the MEP engine sees its critical components, not an empty set."""
        sys.path.insert(0, str(PROJECT_ROOT / "dags"))
        try:
            from mep_logic_engine import MEPLogicEngine
        finally:
            sys.path.pop(0)
        engine = MEPLogicEngine()
        critical = engine.get_critical_components()
        if not engine.components:
            raise RuntimeError("MEP engine loaded 0 components - schema unreadable")
        print(f"components={sorted(engine.components)} critical={critical}")
        return {"components": sorted(engine.components), "critical": critical}

    nexus_pulse_check()
    sentry_scan()
    mep_component_audit()


infinity_system_health()
