"""Run a PowerShell script on the Windows host from inside WSL.

This is the mechanics infinity_sync_dag.py used to carry inline. It is here so
the runner DAG and any future DAG share one implementation, including the PATH
workaround that is easy to get wrong:

the systemd units start Airflow with a fixed PATH that does not include
/mnt/c/Windows/System32, so `shutil.which('powershell.exe')` returns None inside
a Celery task even though the same command works from an interactive shell.
Without the explicit candidates below this action fails only under Celery,
which is the worst place to discover it.

The script path is resolved relative to the project root and then translated
with `wslpath -w`, because the Windows interpreter does not understand
/mnt/c paths.
"""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

from infinity_actions.registry import action

# plugins/infinity_actions/actions/ps_script.py -> project root
PROJECT_ROOT = Path(__file__).resolve().parents[3]

_PS_CANDIDATES = (
    "/mnt/c/WINDOWS/System32/WindowsPowerShell/v1.0/powershell.exe",
    "/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe",
)


def _powershell() -> str:
    """Locate powershell.exe, falling back to the absolute interop paths."""
    found = shutil.which("powershell.exe")
    if found and Path(found).exists():
        return found
    for cand in _PS_CANDIDATES:
        if Path(cand).exists():
            return cand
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


@action("ps_script", "Run a PowerShell script from the project root on Windows.")
def run_ps_script(
    script: str,
    extra_args: tuple[str, ...] = (),
    timeout: int = 1800,
) -> dict:
    """Execute `script` with powershell.exe and require exit code 0.

    script    - path relative to the project root, e.g. 'auto_evolve.ps1'.
    extra_args - additional arguments passed after -File.
    timeout   - seconds before the subprocess is killed.

    Raises RuntimeError on a non-zero exit. Reporting a failed script as
    success is the exact bug this action exists to prevent, so there is no
    'best effort' mode here - a caller that wants to tolerate failure should
    catch the exception itself.
    """
    target = PROJECT_ROOT / script
    if not target.exists():
        raise FileNotFoundError(f"{script} not found at {target}")

    cmd = [
        _powershell(),
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        _to_windows_path(target),
        *[str(a) for a in extra_args],
    ]

    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    if proc.stdout:
        print(proc.stdout)
    if proc.stderr:
        print(proc.stderr)
    if proc.returncode != 0:
        raise RuntimeError(f"{script} failed with exit code {proc.returncode}")

    return {
        "script": script,
        "argv": cmd,
        "returncode": proc.returncode,
        "stdout_tail": proc.stdout[-2000:],
        "stderr_tail": proc.stderr[-2000:],
    }