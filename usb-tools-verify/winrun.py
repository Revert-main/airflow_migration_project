#!/usr/bin/env python3
"""winrun.py -- run a command on the Windows host from this box, without the
Code Mode / execute tool.

Same channel the win-exec MCP uses: the chocolate portal on 192.168.108.1,
POST /bot-vscode/save then POST /api/run, with the exec token read from
~/.config/whatisthis/exec.token. Written 2026-10-14 because two opencode
servers share one SQLite file, the gateway crashes at startup with
"database is locked", and tool calls that ran long inside the Code Mode
runtime were interrupted. This path is plain HTTP from a normal shell.

    ./winrun.py pwsh 'Get-Date'
    ./winrun.py bash  'ls /mnt/c/Users/User | head -3'
    ./winrun.py bash  @script.sh      # script read from a file, avoids quoting
Exit 0 when the job exits 0.
"""
import json
import os
import sys
import urllib.error
import urllib.request

PORTAL = "http://192.168.108.1"
TOKEN = os.path.expanduser("~/.config/whatisthis/exec.token")
# name the portal saves under, and where the WSL runner finds it
SCRIPT = {"pwsh": "mint_run.ps1", "bash": "mint_run.sh"}
# where the portal's own runner looks for a saved script (the same prefix
# win_exec_mcp.py uses; the 400 came from guessing a different one)
PREFIX = "bot_vscode_sim/workspace"


def post(path, body, timeout):
    data = json.dumps(body).encode()
    with open(TOKEN, encoding="utf-8") as f:
        tok = f.read().strip()
    req = urllib.request.Request(PORTAL + path, data=data, method="POST",
                                 headers={"Content-Type": "application/json",
                                          "x-exec-token": tok})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8", "replace"))


def main(argv):
    if len(argv) < 3:
        print(__doc__)
        return 2
    runtime, src = argv[1], argv[2]
    if src.startswith("@"):
        with open(src[1:], encoding="utf-8") as f:
            script = f.read()
    else:
        script = src
    timeout_ms = int(os.environ.get("WINRUN_TIMEOUT_MS", "600000"))
    try:
        post("/bot-vscode/save", {"path": SCRIPT[runtime], "content": script}, 60)
    except (urllib.error.URLError, OSError) as e:
        print("could not save the script: %s" % e)
        return 1
    try:
        body = post("/api/run",
                    {"method": "direct", "file": "%s/%s" % (PREFIX, SCRIPT[runtime]),
                     "timeoutMs": timeout_ms, "args": []},
                    timeout_ms / 1000.0 + 30)
    except (urllib.error.URLError, OSError) as e:
        print("run failed: %s" % e)
        return 1
    job = body.get("job") or {}
    out = (job.get("output") or job.get("stdout") or "").rstrip()
    if out:
        print(out)
    err = (job.get("stderr") or "").rstrip()
    if err:
        print("[stderr] " + err)
    print("[exit %s  %s ms  %s]" % (job.get("exitCode"), job.get("ms"),
                                    job.get("status")))
    return int(job.get("exitCode") or 0)


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))