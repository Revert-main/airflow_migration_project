# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.095762
"""Auto supervisor — one brain watching the whole box, fixing what it can.

Runs every 5 minutes. It does NOT replace human judgment:
- Windows services (chocolate, whatisthis, mode-chat, infinity-api) are restarted via start_all.ps1 when they stop answering (HTTP 200).
- WSL Airflow API is checked via its /api/v2/version endpoint; if it stops answering, this DAG kills the systemd PIDs so systemd brings them back (the same trick restart_airflow.sh uses, no sudo needed).
- Disk/memory pressure is reported and logged; it never deletes files.
- Every run writes a machine-readable verdict to logs/auto_supervisor.json and appends one line to the portal shift record, so my work is always traceable.
- Human gates remain: deleting files, pushing code, paying costs, changing permissions, decoding ambiguous prompts.
"""
from __future__ import annotations

import datetime as dt
import json
import os
import shutil
import socket
import subprocess
import urllib.request
from pathlib import Path

from airflow.sdk import dag, task

PROJECT = Path("/mnt/f/Users/User/airflow_migration_project")  # live root: F: drive (WSL /mnt/f); C: has no start_all.ps1
LOGDIR = PROJECT / "logs"
REPORT = LOGDIR / "auto_supervisor.json"
SHIFT_URL = "http://127.0.0.1:80/api/truth/note"
# Plain constant, resolved at import but with NO exists() check and NO C:
# fallback (2026-12-15). The old conditional ran Path.exists() while the 9p
# /mnt/f mount was stalled during the RAM storm, got False, and the imported
# module kept "/mnt/c/Program Files/PowerShell/7/pwsh.exe" for the rest of its
# life: every start_all then died with ENOENT on /mnt/c (ledger entries every
# 5 minutes until 14:31). C: has had no pwsh since the 2026-12-11 machine
# switch, so the fallback turned a transient mount stall into a path that
# never exists. PROJECT above already assumes /mnt/f, so this does too; if the
# mount is stalled the call fails naming the real file instead of a wrong one.
PWSH = "/mnt/f/Program Files/PowerShell/7/pwsh.exe"


def _now() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")


def _win_path(path) -> str:
    """Turn a WSL path into a Windows one, for a Windows program to open.

    This DAG runs INSIDE WSL and calls Windows programs (pwsh.exe). A path
    like /mnt/c/Users/User/x.ps1 means nothing to Windows: pwsh answered
    "The argument '/mnt/c/Users/User/.../trim_memory.ps1' is not recognized as
    the name of a script file" and printed its usage instead of running
    anything.

    That was not only the new memory task. check_windows calls
    start_all.ps1 the same way, so the supervisor's own RESTART path -- the
    one that brings a dead service back -- had never actually worked; it
    printed usage and the task then reported a restart it never performed.
    The scheduled runs only looked healthy because no service was down at the
    time, so the broken path was never taken.

    The same trap is documented in chocolate_server/whatisthis/brain.cjs for
    the gateway's session location, and it has the same shape: a Windows
    process given a WSL path resolves it against its own root.
    """
    s = str(path)
    if not s.startswith("/mnt/"):
        return s
    rest = s[len("/mnt/"):]
    if len(rest) < 2 or rest[1] != "/":
        return s
    drive = rest[0].upper()
    tail = rest[2:].replace("/", "\\")
    return "%s:\\%s" % (drive, tail)


def _tcp(host: str, port: int, timeout: float = 4.0) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except Exception:
        return False


def _http(url: str, timeout: float = 8.0, expect: str | None = None) -> bool:
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            body = r.read().decode("utf-8", "replace")
            return r.status == 200 and (not expect or expect in body)
    except Exception:
        return False


def _http_probe(url: str, expect: str | None = None, tries: int = 3) -> bool:
    """A single transient timeout must not be read as 'service is down'.

    Measured 2026-11-29: the supervisor declared whatisthis/infinity-api down
    on one failed read, then its own restart path failed too, 200+ times in two
    days, while a direct check from the same box answered HTTP 200. Retry with
    a short pause so the verdict is stable before anything is restarted.
    """
    for i in range(tries):
        if _http(url, timeout=5.0, expect=expect):
            return True
        if i + 1 < tries:
            import time
            time.sleep(1.5)
    return False


def _log_shift(text: str, kind: str = "work") -> None:
    try:
        import urllib.request as u

        body = json.dumps({"text": text[:500], "kind": kind, "source": "auto-supervisor"}).encode("utf-8")
        req = u.Request(SHIFT_URL, data=body, headers={"Content-Type": "application/json"})
        with u.urlopen(req, timeout=10) as r:
            r.read()
    except Exception as e:
        print(f"shift log failed: {e}", flush=True)


@dag(schedule="*/5 * * * *", start_date=dt.datetime(2026, 1, 1, tzinfo=dt.timezone.utc), catchup=False,
     default_args={"owner": "whatisthis", "retries": 1, "retry_delay": dt.timedelta(minutes=2)},
     tags=["auto", "supervisor", "guard"])
def auto_supervisor() -> None:

    @task
    def check_windows() -> dict:
        checks = {
            "chocolate": ("http://127.0.0.1/tools/health", '"ok":true'),
            # Measured 2026-12-09: /assistant does NOT contain "Bot-Photal"
            # (page has lowercase meta name="botphotal"/"whatisthis" and title
            # "WhatisThis"). The wrong expect made this probe fail forever, so
            # start_all.ps1 was called every run and its reclaim path killed a
            # healthy :8788 listener in a restart loop (service.log: new pid
            # every 2-4 min, EADDRINUSE FATALs). "whatisthis" is in the page.
            "whatisthis": ("http://127.0.0.1:8788/assistant", "whatisthis"),
            "mode-chat": ("http://127.0.0.1:8022/api/status", '"modes"'),
            "infinity-api": ("http://127.0.0.1:5000/status", '"status"'),
        }
        down = []
        for name, (url, expect) in checks.items():
            if not _http_probe(url, expect=expect):
                down.append(name)
        action = ""
        if down:
            try:
                # No cwd= here on purpose: the 9p /mnt/f mount can blink out at
                # exactly this moment (1666 ENOENT failures Nov 21-29), and
                # PowerShell is given the script by its absolute Windows path
                # via _win_path anyway, so a chdir adds risk and no value.
                proc = subprocess.run(
                    [PWSH, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
                     "-File", _win_path(PROJECT / "start_all.ps1"), "-Quiet"],
                    capture_output=True, text=True, timeout=120,
                )
                action = f"start_all exit={proc.returncode}"
            except Exception as e:
                action = f"start_all failed: {e}"
            # re-check
            still = []
            for name, (url, expect) in checks.items():
                if not _http_probe(url, expect=expect):
                    still.append(name)
            if not still:
                _log_shift(f"auto-supervisor: restarted {','.join(down)} -> up ({action})", "fix")
            else:
                _log_shift(f"auto-supervisor: still down {','.join(still)} after {action}", "work")
            return {"down": down, "still": still, "action": action, "ok": not still}
        return {"down": [], "ok": True}

    @task
    def check_wsl_airflow() -> dict:
        ok = _http("http://127.0.0.1:8091/api/v2/version", timeout=10)
        if ok:
            return {"ok": True}
        # API down: ask systemd to bring it back by killing the PIDs (Restart=always).
        # Measured: MainPID can read 0 while the API server is hung, which used
        # to log "killed PIDs []" and leave the stall in place. Fall back to the
        # process name so the repair never silently does nothing.
        restarted = []
        for unit in ("airflow-api-server", "airflow-scheduler", "airflow-triggerer", "airflow-celery-worker"):
            try:
                out = subprocess.run(["systemctl", "show", unit, "-p", "MainPID", "--value"],
                                     capture_output=True, text=True, timeout=10)
                pid = (out.stdout or "").strip()
                if pid and pid != "0":
                    subprocess.run(["kill", pid], timeout=10)
                    restarted.append(unit)
            except Exception as e:
                print(f"kill {unit} failed: {e}", flush=True)
        if not restarted:
            try:
                out = subprocess.run(["pgrep", "-f", "^airflow api_server"],
                                     capture_output=True, text=True, timeout=10)
                for pid in (out.stdout or "").split():
                    subprocess.run(["kill", pid.strip()], timeout=10)
                    restarted.append(f"api_server:{pid.strip()}")
            except Exception as e:
                print(f"pgrep fallback failed: {e}", flush=True)
        # A repair is only a repair when the check passes afterwards.
        import time
        time.sleep(8)
        recovered = _http("http://127.0.0.1:8091/api/v2/version", timeout=10)
        _log_shift(f"auto-supervisor: WSL Airflow unreachable -> killed {restarted}, "
                   f"recovered={recovered}", "fix")
        return {"ok": recovered, "restarted": restarted}

    @task
    def check_resources() -> dict:
        du = shutil.disk_usage("/")
        mem_total, mem_avail = 0, 0
        try:
            import re
            with open("/proc/meminfo", encoding="utf-8") as f:
                info = f.read()
            mem_total = int(re.search(r"MemTotal:\s+(\d+)", info).group(1)) // 1024
            mem_avail = int(re.search(r"MemAvailable:\s+(\d+)", info).group(1)) // 1024
        except Exception:
            pass
        warn = []
        if du.used / du.total > 0.9:
            warn.append(f"disk {round(100*du.used/du.total)}% full (owner decision)")
        if mem_total and mem_avail / max(mem_total, 1) < 0.15:
            warn.append(f"WSL avail memory {mem_avail}MB of {mem_total}MB (owner decision)")
        if warn:
            _log_shift("auto-supervisor resources: " + "; ".join(warn), "note")
        return {"disk_pct": round(100 * du.used / du.total, 1) if du.total else None,
                "mem_avail_mb": mem_avail, "warnings": warn, "ok": not warn}

    @task
    def reap_orphans() -> dict:
        """Kill Windows copies of our own services that have no listener.

        Measured 2026-11-10: eleven copies of chocolate_server/server.cjs were
        alive at once. One owned port 80; the other ten had no listener at
        all, each had already opened the same SQLite database, and each was
        parked in the portal's startup work. Together they held about half a
        gigabyte for a process that could never serve a request, and the box
        sat at 93% RAM, which is what made the services flap in the first
        place.

        The three fixes that stop it happening (the EADDRINUSE exit in
        server.cjs, the single-instance lock in ngrok_tunnel.py, and the
        duplicate check in start_all.ps1) are in place. This task is the
        belt to those braces: if a copy does end up orphaned, it is found and
        ended rather than left to hold memory for the rest of the day.

        The rule is deliberately narrow, because killing a process is not
        reversible:
          * only processes whose command line is one of our own services;
          * only those with NO listening socket at all -- a process that is
            serving something is doing its job, however many there are;
          * only ones started more than ten minutes ago, so a copy that is
            still starting is left alone to finish;
          * never the one that owns the service port.
        """
        script = r'''
$now = Get-Date
$targets = @(
  @{ Name = 'portal'; Pattern = 'chocolate_server\\server\.cjs'; Ports = @(80) },
  @{ Name = 'ftp';    Pattern = 'chocolate_server\\ftp_server\.cjs'; Ports = @(2121,2122,2123,2124) }
)
$killed = @()
foreach ($t in $targets) {
  $procs = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
             Where-Object { $_.CommandLine -match $t.Pattern })
  foreach ($p in $procs) {
    $listens = @(Get-NetTCPConnection -OwningProcess $p.ProcessId -State Listen -ErrorAction SilentlyContinue)
    if ($listens.Count -gt 0) { continue }          # it is serving something
    $gp = Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue
    if (-not $gp) { continue }
    if (($now - $gp.StartTime).TotalMinutes -lt 10) { continue }   # still starting
    Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
    $killed += "$($t.Name):$($p.ProcessId)"
  }
}
# A keeper that is not the one holding the tunnel lock is a duplicate.
#
# The keeper runs as a PAIR: the venv launcher and the real interpreter it
# spawns. The lock file records the CHILD's pid, because that is the process
# that actually holds the byte-range lock. Killing the parent alone took the
# child with it (measured 2026-11-10: the holder died with its launcher and
# the box was left with no keeper at all), and killing the child alone would
# leave the launcher to start another one.
#
# So the unit here is the PAIR: the holder's parent is protected with it, and
# every other pair is ended completely.
$keepers = @(Get-CimInstance Win32_Process -Filter "Name='python.exe'" -ErrorAction SilentlyContinue |
             Where-Object { $_.CommandLine -match 'ngrok_tunnel\.py' })
$holder = $null
try {
  $lock = Join-Path 'F:\Users\User\airflow_migration_project\infinity_memory' 'ngrok_tunnel.owner'
  if (Test-Path $lock) { $holder = (Get-Content $lock -Raw).Trim() }
} catch {}
if ($holder) {
  $holderPid = [int]$holder
  $keep = @($holderPid)
  foreach ($k in $keepers) {
    if ($k.ProcessId -eq $holderPid -and $k.ParentProcessId -ne 0) {
      $keep += [int]$k.ParentProcessId
    }
  }
  foreach ($k in $keepers) {
    if ($keep -contains [int]$k.ProcessId) { continue }
    if ($keep -contains [int]$k.ParentProcessId) { continue }
    $gp = Get-Process -Id $k.ProcessId -ErrorAction SilentlyContinue
    if (-not $gp) { continue }
    if (($now - $gp.StartTime).TotalMinutes -lt 10) { continue }
    Stop-Process -Id $k.ProcessId -Force -ErrorAction SilentlyContinue
    # The launcher goes with it: a launcher whose child is gone starts
    # another one, and that is how the pile grew in the first place.
    if ($k.ParentProcessId -ne 0) {
      $parent = Get-Process -Id $k.ParentProcessId -ErrorAction SilentlyContinue
      if ($parent -and $parent.ProcessName -like 'python*') {
        Stop-Process -Id $k.ParentProcessId -Force -ErrorAction SilentlyContinue
      }
    }
    $killed += "keeper:$($k.ProcessId)"
  }
}
if ($killed.Count) { Write-Output ($killed -join ',') }
'''
        try:
            proc = subprocess.run(
                [PWSH, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
                 "-Command", script],
                capture_output=True, text=True, timeout=90)
            killed = [x for x in (proc.stdout or "").split(",") if x.strip()]
        except Exception as e:
            return {"killed": [], "error": str(e)[:150]}
        if killed:
            _log_shift("auto-supervisor: ended %d orphaned copy/copies with no listener: %s"
                       % (len(killed), ", ".join(killed)), "fix")
        return {"killed": killed, "ok": True}

    @task
    def relieve_memory() -> dict:
        """Give the Windows host room when it is short on memory.

        Measured 2026-11-10: the box sat at 93-98% RAM with 0.3-0.9 GB free
        and \\Memory\\Pages/sec between 1158 and 7975 -- pages written to the
        pagefile and read back continuously. That is the state where services
        flap: a spawn that needs memory fails, the watchdog calls it a crash,
        and it restarts.

        The resident memory was mostly in idle desktop applications: fourteen
        Firefox processes, Steam's web helper, the phone companion, the
        wallpaper app, the graphics control panels. None of them were working.

        This runs tools/trim_memory.ps1, which calls EmptyWorkingSet on those
        idle processes. That is a HINT, not a kill: the pages move to the
        standby list where they can be reused, and they come back the moment
        the process touches them. Nothing is closed, nothing is saved or
        discarded, and no data is lost. Measured effect: 0.92 GB free became
        1.48 GB with every window still open.

        Our own services are never trimmed -- the portal, the assistant,
        mode-chat, the infinity api, the FTP server and the tunnel keeper are
        what this box is FOR, and their working sets are small and in use.
        """
        trim = PROJECT / "trim_memory.ps1"
        if not trim.exists():
            return {"ok": True, "note": "trim_memory.ps1 is not there"}
        try:
            proc = subprocess.run(
                [PWSH, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
                 "-File", _win_path(trim), "-Quiet"],
                capture_output=True, text=True, timeout=180)
        except Exception as e:
            return {"ok": False, "error": str(e)[:150]}
        out = (proc.stdout or "").strip()
        summary = {"ok": proc.returncode == 0, "output": out[:300]}
        if "trimmed=" in out:
            _log_shift("auto-supervisor: freed Windows memory by trimming idle "
                       "desktop working sets (%s)" % out[:200], "fix")
        return summary

    @task
    def publish(windows: dict, wsl: dict, resources: dict, orphans: dict,
                memory: dict) -> str:
        verdict = {"at": _now(), "windows": windows, "wsl_airflow": wsl,
                   "resources": resources, "orphans": orphans, "memory": memory,
                   "ok": bool(windows.get("ok") and resources.get("ok"))}
        LOGDIR.mkdir(parents=True, exist_ok=True)
        REPORT.write_text(json.dumps(verdict, indent=2, ensure_ascii=False), encoding="utf-8")
        return json.dumps(verdict, ensure_ascii=False)[:400]

    publish(check_windows(), check_wsl_airflow(), check_resources(), reap_orphans(),
            relieve_memory())


auto_supervisor()
