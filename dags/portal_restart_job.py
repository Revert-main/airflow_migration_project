#!/usr/bin/env python3
"""portal_restart_job.py -- bring the Windows portal back when nothing else can.

Written 2026-10-14 22:20 after a restart of chocolate_server left port 80 dead
and every documented route runs THROUGH that portal, so the usual tools
(win-exec, win-files, win-code, this winrun.py) were all unavailable at the
moment they were needed. The way back is the one in
knowledge/findings-2026-10-12.md section 1:

  SMB-write this file into dags/ -> the WSL dag-processor imports it -> WSL can
  start a Windows process -> pwsh runs restart_choco.ps1 -> node serves :80.

Traps that cost a round trip last time, all avoided here:
  - bare `powershell.exe` is NOT on the dag-processor PATH; use the full
    /mnt/c/Program Files/PowerShell/7/pwsh.exe
  - WSL interop translates the working directory, not the arguments, so -File
    gets a Windows path
  - paths tested with os.path.exists must be /mnt/c/... because the importer is
    a Linux process
  - nothing here may raise at import: an exception becomes an Airflow import
    error, which is the one thing that must not happen
  - a FLAG file stops the next re-import from launching a second copy
"""
import os
import re
import subprocess

# The project lives on F: now (the /mnt/c copy is a stale fragment with no
# restart_choco.ps1 in it -- measured 2026-12-12, same fix as
# portal_restart_job2.py). Derive from __file__, /mnt/f as fallback.
_PROJECT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if not os.path.isdir(os.path.join(_PROJECT, "dags")):
    _PROJECT = "/mnt/f/Users/User/airflow_migration_project"
DAGS = os.path.join(_PROJECT, "dags")
FLAG = os.path.join(DAGS, ".portal_restart.flag")
PWSH = next((p for p in ("/mnt/f/Program Files/PowerShell/7/pwsh.exe",
                         "/mnt/c/Program Files/PowerShell/7/pwsh.exe")
             if os.path.isfile(p)), "/mnt/c/Program Files/PowerShell/7/pwsh.exe")


def _win(path):
    """WSL path -> Windows path (interop translates cwd, not arguments)."""
    m = re.match(r"^/mnt/([a-zA-Z])(/.*)$", path)
    return (m.group(1).upper() + ":" + m.group(2).replace("/", "\\")) if m else path


RESTART = _win(os.path.join(_PROJECT, "chocolate_server", "restart_choco.ps1"))
LOG = "/tmp/portal_restart_job.log"

try:
    if os.path.exists(FLAG):
        pass                                  # already launched once
    elif not os.path.isfile(PWSH):
        open(LOG, "a").write("pwsh not found at %s\n" % PWSH)
    else:
        open(FLAG, "w").write("launched\n")
        with open(LOG, "a") as fh:
            fh.write("launching %s\n" % RESTART)
            subprocess.Popen(
                [PWSH, "-NoProfile", "-File", RESTART],
                cwd=os.path.join(_PROJECT, "chocolate_server"),
                stdout=fh, stderr=fh,
            )
except Exception as exc:                      # never raise at import
    try:
        open(LOG, "a").write("error: %r\n" % (exc,))
    except Exception:
        pass
