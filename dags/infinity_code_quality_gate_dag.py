# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.234073
"""Code quality gate - Airflow 3 compatibility scan and security audit.

Runs airflow_migration_scanner.py over the DAG folder, then file_guard.py in
audit mode. The scanner task fails the run when it reports issues, so a green
run genuinely means "no known compatibility problems".
"""


from __future__ import annotations
__version__ = "1.0.0"

import datetime
import re
import subprocess
import sys
from pathlib import Path

from airflow.sdk import dag, task

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DAGS_DIR = Path(__file__).resolve().parent
PYTHON = sys.executable


def _run(script: str, *args: str, timeout: int = 900) -> str:
    target = PROJECT_ROOT / script
    if not target.exists():
        raise FileNotFoundError(f"{script} not found at {target}")
    proc = subprocess.run(
        [PYTHON, str(target), *args],
        capture_output=True,
        text=True,
        cwd=str(PROJECT_ROOT),
        timeout=timeout,
    )
    if proc.stdout:
        print(proc.stdout)
    if proc.stderr:
        print(proc.stderr)
    if proc.returncode != 0:
        raise RuntimeError(f"{script} failed with exit code {proc.returncode}")
    return proc.stdout


@dag(
    dag_id="infinity_code_quality_gate",
    start_date=datetime.datetime(2026, 1, 1),
    schedule="@daily",
    catchup=False,
    tags=["infinity", "quality", "security"],
    default_args={"owner": "sarah_ai", "retries": 0},
    doc_md=__doc__,
)
def infinity_code_quality_gate():

    @task
    def dag_compatibility_scan() -> dict:
        """Scan every DAG for Airflow 2 -> 3 migration issues.

        airflow_migration_scanner.py prints 'found N potential migration
        issue(s)' and always exits 0, so the count has to be parsed to make
        this task meaningful.
        """
        output = _run("airflow_migration_scanner.py", str(DAGS_DIR))
        match = re.search(r"found (\d+) potential migration issue", output)
        if not match:
            raise RuntimeError(
                f"could not parse scanner summary from output: {output[-300:]!r}"
            )
        issues = int(match.group(1))
        print(f"migration issues: {issues}")
        if issues:
            raise RuntimeError(
                f"{issues} Airflow 3 migration issue(s) found in {DAGS_DIR}"
            )
        return {"migration_issues": 0}

    @task
    def security_audit() -> str:
        """file_guard.py audit/status pass over the project tree."""
        return _run("file_guard.py", "status", timeout=600)

    @task
    def dag_syntax_gate() -> dict:
        """Every DAG file must at least parse as Python."""
        files = sorted(DAGS_DIR.glob("*.py"))
        if not files:
            raise RuntimeError(f"no DAG files found in {DAGS_DIR}")
        broken: list[str] = []
        for f in files:
            proc = subprocess.run(
                [PYTHON, "-m", "py_compile", str(f)],
                capture_output=True,
                text=True,
            )
            if proc.returncode != 0:
                broken.append(f"{f.name}: {proc.stderr.strip()[-200:]}")
        print(f"checked {len(files)} dag file(s)")
        if broken:
            raise RuntimeError("syntax errors: " + " | ".join(broken))
        return {"checked": len(files)}


    dag_syntax_gate()
    dag_compatibility_scan()
    security_audit()


infinity_code_quality_gate()
