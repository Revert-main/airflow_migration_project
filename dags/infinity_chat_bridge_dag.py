# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.233571
"""Chat bridge DAG - drain the !command queue via run_our_chat.ps1.

On-demand only (schedule=None): it executes shell commands pulled off the chat
channel, so it must never run on a timer.

The timeout is enforced on the Python side as well as inside the script. The
script's own WaitForExit(timeout) used to be dead code - it called
ReadToEnd() first, which blocks until the child exits, so the timeout never
fired and a hung command would have pinned a Celery slot forever.
"""


from __future__ import annotations
__version__ = "1.0.0"

import datetime
import shutil
import subprocess
from pathlib import Path

from airflow.sdk import dag, task
from airflow.task.trigger_rule import TriggerRule

PROJECT_ROOT = Path(__file__).resolve().parent.parent
HARD_TIMEOUT_SEC = 900


def _to_windows_path(path: Path) -> str:
    proc = subprocess.run(
        ["wslpath", "-w", str(path)], capture_output=True, text=True, timeout=30
    )
    if proc.returncode != 0:
        raise RuntimeError(f"wslpath failed for {path}: {proc.stderr.strip()}")
    return proc.stdout.strip()


@dag(
    dag_id="infinity_chat_bridge",
    start_date=datetime.datetime(2026, 1, 1),
    schedule=None,
    catchup=False,
    tags=["infinity", "chat", "manual"],
    default_args={"owner": "sarah_ai", "retries": 0},
    doc_md=__doc__,
)
def infinity_chat_bridge():

    @task(trigger_rule=TriggerRule.ONE_SUCCESS)
    def drain_queue() -> str:
        """Execute pending !commands from infinity_memory/our_chat.jsonl."""
        script = PROJECT_ROOT / "run_our_chat.ps1"
        candidates = [
            shutil.which("powershell.exe"),
            "/mnt/c/WINDOWS/System32/WindowsPowerShell/v1.0/powershell.exe",
            "/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe",
        ]
        exe = next((c for c in candidates if c and Path(c).exists()), None)
        if not exe:
            raise RuntimeError(
                "powershell.exe not reachable - the Airflow systemd units run with a "
                "PATH that excludes /mnt/c/Windows/System32, so Windows interop is "
                "invisible to the task"
            )
        try:
            proc = subprocess.run(
                [exe, "-NoProfile", "-ExecutionPolicy", "Bypass",
                 "-File", _to_windows_path(script), "-TimeoutSec", "120"],
                capture_output=True, text=True, timeout=HARD_TIMEOUT_SEC,
            )
        except subprocess.TimeoutExpired:
            raise RuntimeError(
                f"run_our_chat.ps1 exceeded the {HARD_TIMEOUT_SEC}s hard limit and "
                "was killed; a queued command is hanging"
            )
        if proc.stdout:
            print(proc.stdout[-4000:])
        if proc.stderr:
            print(proc.stderr[-2000:])
        if proc.returncode != 0:
            raise RuntimeError(f"run_our_chat.ps1 failed with exit {proc.returncode}")
        return proc.stdout

    drain_queue()


infinity_chat_bridge()
