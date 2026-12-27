# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.245786
#!/usr/bin/env python3
"""portal_restart_job2.py -- second attempt at bringing :80 back, without pwsh.

2026-10-14 22:22. The first job went in at 22:17 and the portal was still
down, so do not assume which part of it failed. What IS confirmed over SMB is
that C:\\Program Files\\nodejs\\node.exe exists (104714056 bytes, 2026-09-21),
and WSL interop can start a Windows executable directly, so this variant skips
pwsh entirely and runs node itself. Same rules as the first job: no exception
may escape at import, and a FLAG file stops a second copy.
"""
__version__ = "1.0.0"

import os
import subprocess

# The project moved C: -> F: (the /mnt/c copy is a stale read-only fragment,
# measured 2026-12-10; its chocolate_server/ holds no server.cjs at all).
# Derive from this file, with the measured F: root as fallback.
_PROJECT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if not os.path.isdir(os.path.join(_PROJECT, "dags")):
    _PROJECT = "/mnt/c/Users/User/airflow_migration_project"
DAGS = os.path.join(_PROJECT, "dags")
FLAG = os.path.join(DAGS, ".portal_restart2.flag")
CHOCO = os.path.join(_PROJECT, "chocolate_server")
NODE = "/mnt/c/Program Files/nodejs/node.exe"   # real C: install, still valid
LOG = "/tmp/portal_restart_job2.log"

try:
    if os.path.exists(FLAG):
        pass
    elif not os.path.isfile(NODE):
        open(LOG, "a").write("node.exe not at %s\n" % NODE)
    else:
        open(FLAG, "w").write("launched\n")
        with open(LOG, "a") as fh:
            fh.write("starting node server.cjs at %s\n" % CHOCO)
            fh.flush()
            subprocess.Popen([NODE, "server.cjs"], cwd=CHOCO, stdout=fh, stderr=fh)
except Exception as exc:
    try:
        open(LOG, "a").write("error: %r\n" % (exc,))
    except Exception:
        pass
