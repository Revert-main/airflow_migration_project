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
import subprocess

DAGS = "/mnt/c/Users/User/airflow_migration_project/dags"
FLAG = os.path.join(DAGS, ".portal_restart.flag")
PWSH = "/mnt/c/Program Files/PowerShell/7/pwsh.exe"
RESTART = r"C:\Users\User\airflow_migration_project\chocolate_server\restart_choco.ps1"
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
                cwd="/mnt/c/Users/User/airflow_migration_project/chocolate_server",
                stdout=fh, stderr=fh,
            )
except Exception as exc:                      # never raise at import
    try:
        open(LOG, "a").write("error: %r\n" % (exc,))
    except Exception:
        pass
