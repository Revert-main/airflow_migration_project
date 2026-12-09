# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.235026
"""File inventory DAG - rebuild the project file catalogue.

Runs file_inventory_checker.py (pure Python, runs natively in WSL) and the
gs_inventory.ps1 rebuild path through PowerShell interop.
"""


from __future__ import annotations
__version__ = "1.0.0"

import datetime
import subprocess
import sys
from pathlib import Path

from airflow.sdk import dag, task

PROJECT_ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = PROJECT_ROOT / "data"
PYTHON = sys.executable


def _run_py(script: str, *args: str, timeout: int = 1800) -> str:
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
        print(proc.stdout[-4000:])
    if proc.stderr:
        print(proc.stderr[-2000:])
    if proc.returncode != 0:
        raise RuntimeError(f"{script} failed with exit code {proc.returncode}")
    return proc.stdout


@dag(
    dag_id="infinity_file_inventory",
    start_date=datetime.datetime(2026, 1, 1),
    schedule="@weekly",
    catchup=False,
    tags=["infinity", "inventory", "reporting"],
    default_args={"owner": "sarah_ai", "retries": 1, "retry_delay": datetime.timedelta(minutes=10)},
    doc_md=__doc__,
)
def infinity_file_inventory():

    @task
    def build_python_inventory() -> dict:
        """Write a markdown inventory of the whole project tree."""
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        out = OUT_DIR / "airflow_file_inventory.md"
        _run_py(
            "file_inventory_checker.py",
            "--root",
            str(PROJECT_ROOT),
            "--format",
            "markdown",
            "--out",
            str(out),
        )
        return {"path": str(out)}

    @task
    def verify_inventory_output(build_result: dict) -> dict:
        """Confirm the inventory was actually written and is not empty.

        Takes build_result as an argument purely to create the dependency. With
        no argument there is no edge between the two tasks, so Airflow ran them
        concurrently and this one checked for the file before it was written.
        """
        out = Path(build_result["path"])
        if not out.exists():
            raise FileNotFoundError(f"inventory file was not created: {out}")
        size = out.stat().st_size
        print(f"inventory: {out} ({size} bytes)")
        if size < 100:
            raise RuntimeError(f"inventory suspiciously small: {size} bytes")
        return {"path": str(out), "bytes": size}

    build = build_python_inventory()
    verify_inventory_output(build)


infinity_file_inventory()
