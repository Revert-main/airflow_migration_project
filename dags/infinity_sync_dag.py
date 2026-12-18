# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.238539
"""Infinity sync DAG - project structure reconciliation.

Runs auto_evolve.ps1 (ROOT_MAP integrity) and post_restart_sync.ps1 (pulse
check + DAG scan) through the PowerShell that ships with Windows, because the
Airflow Celery workers run inside WSL and have no native pwsh.

Both scripts exit non-zero on failure. The previous versions always printed
"SUCCESS" regardless, so this DAG would have reported green unconditionally.
"""


from __future__ import annotations
__version__ = "1.0.0"

import datetime
import shutil
import subprocess
from pathlib import Path

from airflow.sdk import dag, task

PROJECT_ROOT = Path(__file__).resolve().parent.parent


def _powershell() -> str:
    """Locate Windows PowerShell from inside WSL.

    shutil.which() alone is not enough: the systemd units run Airflow with an
    explicit PATH that does not include /mnt/c/Windows/System32, so Windows
    interop binaries are invisible to the Celery task even though they work
    from an interactive shell.
    """
    candidates = [
        shutil.which("powershell.exe"),
        "/mnt/c/WINDOWS/System32/WindowsPowerShell/v1.0/powershell.exe",
        "/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe",
    ]
    for c in candidates:
        if c and Path(c).exists():
            return c
    raise RuntimeError(
        "powershell.exe not reachable - Windows interop is required but "
        "/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe was not found"
    )


def _to_windows_path(path: Path) -> str:
    """Translate a WSL path into a Windows path for powershell.exe."""
    proc = subprocess.run(
        ["wslpath", "-w", str(path)], capture_output=True, text=True, timeout=30
    )
    if proc.returncode != 0:
        raise RuntimeError(f"wslpath failed for {path}: {proc.stderr.strip()}")
    return proc.stdout.strip()


def _decode(data: bytes) -> str:
    """Read a Windows child's output without ever failing on it.

    powershell.exe writes its OEM codepage (measured on this box: IBM437, code
    page 437) while Python's text mode decodes UTF-8, so one high byte raised
    UnicodeDecodeError and failed the whole DAG -- measured 2026-12-18 on
    auto_evolve.ps1: "'utf-8' codec can't decode byte 0xaa in position 3".
    Try UTF-8 first (what a well-behaved child emits), then the codepage it
    actually used, then replacement, so a codepage surprise can never fail a
    sync again.
    """
    for enc in ("utf-8", "cp437"):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    return data.decode("utf-8", errors="replace")


def _run_ps(script: str, *extra: str, timeout: int = 1800) -> str:
    target = PROJECT_ROOT / script
    if not target.exists():
        raise FileNotFoundError(f"{script} not found at {target}")
    proc = subprocess.run(
        [
            _powershell(),
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            _to_windows_path(target),
            *extra,
        ],
        capture_output=True,
        timeout=timeout,
    )
    out = _decode(proc.stdout)
    err = _decode(proc.stderr)
    if out:
        print(out)
    if err:
        print(err)
    if proc.returncode != 0:
        raise RuntimeError(f"{script} failed with exit code {proc.returncode}")
    return out


@dag(
    dag_id="infinity_sync",
    start_date=datetime.datetime(2026, 1, 1),
    schedule="@daily",
    catchup=False,
    tags=["infinity", "sync", "maintenance"],
    default_args={"owner": "sarah_ai", "retries": 1, "retry_delay": datetime.timedelta(minutes=10)},
    doc_md=__doc__,
)
def infinity_sync():

    @task
    def reconcile_root_map() -> str:
        """Create any directory the root map declares but that is missing."""
        return _run_ps("auto_evolve.ps1")

    @task
    def post_restart_sync(root_map: str) -> str:
        """Full post-restart reconciliation: root map, pulse check, DAG scan.

        Takes root_map as an argument to force ordering. Without it the two
        tasks run concurrently and both write the same log file. Note the
        argument is what creates the edge - "a() >> b()" does not pass XCom and
        raises "missing a required argument" at DAG parse time.
        """
        return _run_ps("post_restart_sync.ps1")

    post_restart_sync(reconcile_root_map())


infinity_sync()
