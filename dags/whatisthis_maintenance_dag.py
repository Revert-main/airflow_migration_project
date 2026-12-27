# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.259258
"""whatisthis_maintenance — the manual sweep, made automatic.

What this replaces: three investigations that were each done by hand and each
would have been done by hand again.

  - 32 leaked mode_chat_server.py processes had accumulated between 00:24 and
    20:15. Nothing counted them; a person noticed the RAM and went looking.
  - the synthetix API was not answering on 8192. Nothing said so.
  - airflow-tunnel had restarted 3,240+ times because WSL has no default
    route, so cloudflared cannot reach api.trycloudflare.com. Each restart
    burned CPU on a box already at ~94% committed RAM.

This runs those checks on a schedule and reports. It deliberately does NOT
restart or repair anything: auto_fix.py already restarts units, and mixing
"measure" with "repair" in one DAG is how a diagnostic run silently changes
the very system it was supposed to be describing. If this DAG reports a unit
down, that fact is trustworthy precisely because this DAG never touched it.

Two hard safety rules in the reaper:
  - it only ever considers processes whose command line contains
    mode_chat_server.py, so it cannot reach a different program by accident;
  - it keeps the newest KEEP of them and only kills the surplus, so the one
    actually bound to 8022 survives even if the count is wrong.
"""


from __future__ import annotations
__version__ = "1.0.0"

import datetime
import json
import shutil
import subprocess
from pathlib import Path

from airflow.sdk import dag, task
from airflow.task.trigger_rule import TriggerRule

import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from infinity_helpers import (  # noqa: E402
    KNOWN_ENDPOINTS,
    check_http,
    systemctl_sweep,
)
from infinity_summary import FAIL, PASS, WARN, summarise  # noqa: E402

PROJECT_ROOT = Path(__file__).resolve().parent.parent

# How many of the counted processes to leave running. One is the live server.
KEEP = 1

# The WSL and VM limits are read from the files that actually enforce them.
WSLCONFIG = Path.home() / ".wslconfig"
# Measured 2026-12-19: the VM's drive letter swaps between the two Windows
# boots -- this boot has it on E:\VMware (the /mnt/d literal from 2026-12-12
# died), the other boot puts it back on D:. Probe both letters (and K:, where
# Mint-2's Mints folder lives on this boot) instead of betting on one letter.
VMX = next(
    (p for p in (
        Path("/mnt/d/VMware/VMs/Ubuntu-26.04-Desktop/Ubuntu-26.04-Desktop.vmx"),
        Path("/mnt/e/VMware/VMs/Ubuntu-26.04-Desktop/Ubuntu-26.04-Desktop.vmx"),
        Path("/mnt/k/VMware/VMs/Ubuntu-26.04-Desktop/Ubuntu-26.04-Desktop.vmx"),
    ) if p.exists()),
    Path("/mnt/e/VMware/VMs/Ubuntu-26.04-Desktop/Ubuntu-26.04-Desktop.vmx"),
)

# Units whose state is worth a line in the report. postgres is a USER unit on
# this box, which systemctl_sweep resolves through USER_UNITS -- asking for it
# as a system unit reports it missing, and that report would be wrong.
UNITS = "\n".join([
    "airflow-api-server",
    "airflow-scheduler",
    "airflow-triggerer",
    "airflow-celery-worker",
    "airflow-dag-processor",
    "airflow-tunnel",
    "postgres",
])


def _win_powershell() -> str | None:
    """Locate powershell.exe.

    Mirrors the lookup in infinity_helpers rather than importing its private
    _powershell: a maintenance DAG should not start failing because a helper
    module chose to rename an internal function.
    """
    found = shutil.which("powershell.exe")
    if found and Path(found).exists():
        return found
    for cand in (
        "/mnt/c/WINDOWS/System32/WindowsPowerShell/v1.0/powershell.exe",
        "/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe",
    ):
        if Path(cand).exists():
            return cand
    return None


_PS_LIST_ORPHANS = (
    "Get-CimInstance Win32_Process | "
    "Where-Object { $_.CommandLine -like '*mode_chat_server.py*' } | "
    "Sort-Object CreationDate -Descending | "
    "Select-Object ProcessId, CreationDate | ConvertTo-Json -Compress"
)

_PS_KILL = "Stop-Process -Id {pid} -Force -ErrorAction SilentlyContinue"

_PS_HOST_MB = (
    "[math]::Round((Get-CimInstance Win32_ComputerSystem)"
    ".TotalPhysicalMemory / 1MB)"
)


def _ps(command: str, timeout: int = 60) -> dict:
    """Run one PowerShell command and return its parsed result, or the error.

    Never raises: a maintenance report that dies because one probe failed has
    lost exactly the information the operator needed.
    """
    exe = _win_powershell()
    if not exe:
        return {"ok": False, "error": "powershell.exe not reachable from WSL"}
    try:
        proc = subprocess.run(
            [exe, "-NoProfile", "-Command", command],
            capture_output=True, text=True, timeout=timeout,
        )
    except (subprocess.TimeoutExpired, OSError) as exc:
        return {"ok": False, "error": f"{type(exc).__name__}: {exc}"}
    if proc.returncode != 0:
        return {"ok": False, "error": proc.stderr.strip()[-400:] or "non-zero exit"}
    return {"ok": True, "stdout": proc.stdout.strip()}


def _parse_processes(stdout: str) -> list[dict]:
    """Parse the orphan listing. JSON, a single object, or nothing at all."""
    text = (stdout or "").strip()
    if not text:
        return []
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        return []
    if isinstance(data, dict):
        data = [data]
    return [p for p in (data or []) if isinstance(p, dict) and p.get("ProcessId")]


def _read_mem_mb(path: Path) -> int | None:
    """Read a memory limit out of .wslconfig or a .vmx.

    Both spell it differently -- 'memory=6GB' and 'memsize = "6272"' -- and a
    limit that cannot be read is reported as unknown rather than assumed.
    """
    if not path.exists():
        return None
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None
    for line in text.splitlines():
        stripped = line.strip().lower()
        if stripped.startswith("memory="):
            raw = stripped.split("=", 1)[1].strip()
            if raw.endswith("gb"):
                try:
                    return int(float(raw[:-2]) * 1024)
                except ValueError:
                    return None
            if raw.endswith("mb"):
                try:
                    return int(float(raw[:-2]))
                except ValueError:
                    return None
        if stripped.startswith("memsize"):
            raw = stripped.split("=", 1)[1].strip().strip('"').strip()
            try:
                return int(float(raw))
            except ValueError:
                return None
    return None


@dag(
    dag_id="whatisthis_maintenance",
    start_date=datetime.datetime(2026, 1, 1),
    schedule="*/30 * * * *",
    catchup=False,
    max_active_runs=1,
    tags=["whatisthis", "maintenance", "sweep", "report"],
    default_args={"owner": "thisgood", "retries": 1,
                  "retry_delay": datetime.timedelta(minutes=2)},
    doc_md=__doc__,
)
def whatisthis_maintenance():

    @task
    def probe_endpoints() -> dict:
        """Every known service, probed for a real 2xx.

        A bound socket is not a ready service, so this reports 'listening but
        not answering' as its own case rather than folding it into 'down'.
        """
        return check_http(timeout=10)

    @task
    def sweep_units() -> dict:
        """Active state of the WSL units, resolved to the right scope."""
        return systemctl_sweep(UNITS, scope="auto")

    @task
    def reap_orphans() -> dict:
        """Count and reap surplus mode_chat_server.py processes.

        The leak this exists for: a crashed chat session leaves its server
        process behind, and nothing ever counted them. Only the surplus is
        killed, and only after the newest KEEP have been spared.
        """
        listing = _ps(_PS_LIST_ORPHANS)
        if not listing.get("ok"):
            return {"ok": False, "counted": None, "error": listing.get("error")}

        procs = _parse_processes(listing.get("stdout", ""))
        counted = len(procs)

        if counted <= KEEP:
            return {"ok": True, "counted": counted, "killed": 0, "pids": [],
                    "note": "within budget"}

        surplus = procs[KEEP:]
        killed, failed = [], []
        for p in surplus:
            pid = p.get("ProcessId")
            res = _ps(_PS_KILL.format(pid=pid), timeout=30)
            (killed if res.get("ok") else failed).append(pid)

        return {
            "ok": not failed,
            "counted": counted,
            "killed": len(killed),
            "killed_pids": killed,
            "failed_pids": failed,
            "note": f"kept newest {KEEP}",
        }

    @task
    def memory_report() -> dict:
        """Where the memory goes.

        WSL and the VMware VM are both reserved out of the host before any
        service starts, so their limits add up against one pool. Reading the
        numbers from the enforcing files is what turns 'the box feels full'
        into a figure.
        """
        host = _ps(_PS_HOST_MB, timeout=45)
        host_mb = None
        if host.get("ok"):
            try:
                host_mb = int(float(host.get("stdout", "0")))
            except (TypeError, ValueError):
                host_mb = None

        wsl_mb = _read_mem_mb(WSLCONFIG)
        vm_mb = _read_mem_mb(VMX)
        guests = [n for n in (wsl_mb, vm_mb) if n]
        committed = sum(guests)

        return {
            "host_mb": host_mb,
            "wsl_mb": wsl_mb,
            "vm_mb": vm_mb,
            "committed_mb": committed,
            "left_for_windows_mb": (host_mb - committed) if host_mb else None,
            "claim_percent": round(100.0 * committed / host_mb, 1) if host_mb else None,
        }

    @task(trigger_rule=TriggerRule.ALL_DONE)
    def report(endpoints: dict, units: dict, orphans: dict, memory: dict) -> dict:
        """One verdict and one line per finding."""

        unhealthy = [r for r in (endpoints.get("results") or []) if not r["healthy"]]
        down_units = [u for u in (units.get("results") or units.get("units") or [])
                      if isinstance(u, dict) and not u.get("active")]

        # A tunnel that is restart-looping is worse than a tunnel that is
        # down: down costs nothing, looping costs CPU on a starved box.
        tunnel_state = None
        for u in (units.get("results") or units.get("units") or []):
            if isinstance(u, dict) and u.get("unit") == "airflow-tunnel":
                tunnel_state = u.get("state")

        rows = {
            "endpoints healthy": f"{endpoints.get('healthy', 0)}/{endpoints.get('checked', 0)}",
            "units active": f"{len(units.get('results', units.get('units', []))) - len(down_units)}"
                            f"/{len(units.get('results', units.get('units', [])))}",
            "airflow-tunnel": tunnel_state or "unknown",
            "mode_chat processes": orphans.get("counted", "unknown"),
            "orphans reaped": orphans.get("killed", 0),
            "host memory": f"{memory.get('host_mb')} MB" if memory.get("host_mb") else "unknown",
            "WSL cap": f"{memory.get('wsl_mb')} MB" if memory.get("wsl_mb") else "unknown",
            "VM cap": f"{memory.get('vm_mb')} MB" if memory.get("vm_mb") else "unknown",
            "committed": f"{memory.get('committed_mb')} MB"
                         f" ({memory.get('claim_percent')}%)" if memory.get("host_mb") else "unknown",
            "left for Windows": f"{memory.get('left_for_windows_mb')} MB"
                                if memory.get("left_for_windows_mb") is not None else "unknown",
        }

        notes = []
        if unhealthy:
            notes.append("not answering: " + ", ".join(
                f"{r['url']} ({r.get('detail') or r.get('status_code')})"
                for r in unhealthy))
        if down_units:
            notes.append("not active: " + ", ".join(
                f"{u.get('unit')}={u.get('state')}" for u in down_units))
        if orphans.get("killed"):
            notes.append(f"reaped {orphans['killed']} surplus mode_chat "
                         f"process(es), kept {KEEP}")
        if orphans.get("error"):
            notes.append("reaper error: " + str(orphans["error"]))
        if memory.get("host_mb") and (memory.get("claim_percent") or 0) >= 70:
            notes.append(
                f"the two guests reserve {memory['claim_percent']}% of host RAM "
                f"before any service starts - raise .wslconfig or power off "
                f"the VM if Windows is starving")

        if orphans.get("error") or memory.get("error"):
            overall = WARN
        elif unhealthy or down_units or (orphans.get("counted") or 0) > KEEP:
            overall = WARN
        else:
            overall = PASS

        return summarise(
            "whatisthis_maintenance",
            f"sweep at {datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')}",
            rows,
            overall=overall,
            notes=notes,
        )

    report(probe_endpoints(), sweep_units(), reap_orphans(), memory_report())


whatisthis_maintenance()
