#!/usr/bin/env python3
"""System notification/alert MCP — send alerts to Photal, terminal, log, webhook.

Why
---
Everywhere else in this stack, when something goes wrong (Airflow DAG fails,
portal goes down, model engine hangs), the only signal is a silent log line
or a red card on /tools. There was no "ping the human" path.

This gives every agent a `notify` tool that can:
  - Write to the shared memory (data/agent_memory/shared.md) — all agents read it
  - POST to the portal's /api/tododata — shows on Photal's dashboard
  - Log to web.log — appears in /console
  - Print to stdout — caught by systemd journal
  - Call the chocolate server's notification endpoint if it exists

No credentials travel; everything is same-origin or file-based.
"""
import json
import os
import sys
import time
import urllib.request
import urllib.error
from pathlib import Path

PROTOCOL = "2024-11-05"
NAME = "notify"
VERSION = "1.0.0"

# Shared memory location. This file runs on three machines (WSL, Windows, Mint),
# so the primary path is picked for the platform actually running it and the
# other stays as the fallback inside write_shared_memory(). 2026-10-25: the old
# hard-coded WSL path, resolved on Windows, meant <drive>:\mnt\c\... and mkdir()
# happily built that bogus tree, while the declared Windows fallback
# (E:\agent_memory\shared.md) does not exist — the real file is
# data\agent_memory\shared.md inside the project (190 KB, read by every agent).
_SHARED_PRIMARY = {
    "nt": r"F:\Users\User\airflow_migration_project\data\agent_memory\shared.md",
    "nix": "/mnt/c/Users/User/airflow_migration_project/data/agent_memory/shared.md",
}
_SHARED_FALLBACK = {
    "nt": r"E:\agent_memory\shared.md",
    "nix": "/mnt/e/agent_memory/shared.md",
}
_PLATFORM = "nt" if os.name == "nt" else "nix"
SHARED_MEMORY_PATH = _SHARED_PRIMARY[_PLATFORM]
SHARED_MEMORY_WIN = _SHARED_FALLBACK[_PLATFORM]

# Portal notification endpoint. SARA_BASE always wins. Delivery fans out to
# ALL localhost variants so notifications work on every machine/every localhost
# (IPv4/IPv6, resolver differences). Hardened 2026-11-08.
_SARA = os.environ.get("SARA_BASE")
PORTAL_BASES = [_SARA] if _SARA else (
    ["http://127.0.0.1", "http://localhost", "http://[::1]"] if os.name == "nt"
    else ["http://127.0.0.1", "http://localhost", "http://[::1]", "http://192.168.108.1:80"])
PORTAL_BASE = PORTAL_BASES[0]

def text(s):
    return {"content": [{"type": "text", "text": "" if s is None else str(s)}]}

def fail(msg):
    return {"content": [{"type": "text", "text": "error: " + str(msg)}], "isError": True}

def write_shared_memory(message, level="info"):
    """Append to shared.md on Windows (via SMB mount or direct if on Windows)."""
    ts = time.strftime("%Y-%m-%d %H:%M:%S")
    line = f"\n[{ts}] [{level.upper()}] {message}"
    for path in [SHARED_MEMORY_PATH, SHARED_MEMORY_WIN]:
        try:
            p = Path(path)
            p.parent.mkdir(parents=True, exist_ok=True)
            with open(p, "a", encoding="utf-8") as f:
                f.write(line)
            return True, path
        except Exception:
            continue
    return False, "no writable path"

def post_portal_notification(message, level="info"):
    """POST to portal's tododata, fanning out to all localhost variants (every machine/localhost)."""
    payload = json.dumps({"text": message, "level": level, "source": "notify-mcp", "ts": int(time.time())}).encode()
    bases = globals().get("PORTAL_BASES") or [globals().get("PORTAL_BASE", "http://127.0.0.1")]
    for base in bases:
        if not base:
            continue
        url = str(base).rstrip("/") + "/api/tododata"
        req = urllib.request.Request(url, data=payload, method="POST", headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=4) as r:
                if 200 <= r.status < 300:
                    return True
        except Exception:
            continue
    return False

def log_to_web(message, level="info"):
    """Append to web.log. Tries all plausible paths across machines/localhost contexts."""
    ts = time.strftime("%Y-%m-%d %H:%M:%S")
    line = f"{ts} [{level.upper()}] notify: {message}\n"
    candidates = [
        r"F:\Users\User\airflow_migration_project\web.log",
        "/mnt/c/Users/User/airflow_migration_project/web.log",
        "/home/mint/whatisthis/web.log",
        "/home/this-project/whatisthis/web.log",
    ]
    try:
        candidates.append(str((Path(__file__).resolve().parents[2] / "web.log")))
    except Exception:
        pass
    for p in candidates:
        if not p:
            continue
        try:
            pp = Path(p); pp.parent.mkdir(parents=True, exist_ok=True)
            with open(pp, "a", encoding="utf-8") as f:
                f.write(line)
            return True
        except Exception:
            continue
    return False

def notify(args):
    """Main notify tool handler."""
    message = args.get("message", "")
    level = args.get("level", "info")  # info, warn, critical
    targets = args.get("targets", ["shared", "log", "portal"])
    
    if not message:
        return fail("message is required")
    
    results = {}
    
    if "shared" in targets:
        ok, path = write_shared_memory(message, level)
        results["shared_memory"] = {"ok": ok, "path": path}
    
    if "log" in targets:
        ok = log_to_web(message, level)
        results["web_log"] = {"ok": ok}
    
    if "portal" in targets:
        ok = post_portal_notification(message, level)
        results["portal"] = {"ok": ok}
    
    # Always print to stdout (systemd journal)
    print(f"[NOTIFY-{level.upper()}] {message}", flush=True)
    results["stdout"] = {"ok": True}
    
    return text(json.dumps({"ok": True, "message": message, "level": level, "results": results}, ensure_ascii=False))

TOOLS = [
    {
        "name": "notify",
        "description": "Send a system notification/alert to multiple targets: shared memory (data\\agent_memory\\shared.md), web.log, portal dashboard, stdout. Use for Airflow failures, portal down, model engine issues, or any event the human should see.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "message": {"type": "string", "description": "The notification message"},
                "level": {"type": "string", "enum": ["info", "warn", "critical"], "default": "info"},
                "targets": {"type": "array", "items": {"type": "string", "enum": ["shared", "log", "portal", "stdout"]}, "default": ["shared", "log", "portal"]}
            },
            "required": ["message"]
        },
        "handler": notify
    },
    {
        "name": "notify_airflow_failure",
        "description": "Convenience tool: notify about an Airflow DAG failure with structured details.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "dag_id": {"type": "string"},
                "task_id": {"type": "string"},
                "run_id": {"type": "string"},
                "error": {"type": "string"}
            },
            "required": ["dag_id", "task_id", "run_id"]
        },
        "handler": lambda a: notify({
            "message": f"Airflow DAG {a['dag_id']} task {a['task_id']} failed (run {a['run_id']}): {a.get('error', 'unknown error')}",
            "level": "critical",
            "targets": ["shared", "log", "portal", "stdout"]
        })
    },
    {
        "name": "notify_portal_down",
        "description": "Convenience tool: notify that the Windows portal is unreachable.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "details": {"type": "string", "default": ""}
            }
        },
        "handler": lambda a: notify({
            "message": f"Windows portal DOWN: {a.get('details', 'no response on /tools/health')}",
            "level": "critical",
            "targets": ["shared", "log", "portal", "stdout"]
        })
    },
    {
        "name": "notify_model_engine",
        "description": "Convenience tool: notify about model engine (opencode gateway) issues.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "issue": {"type": "string"},
                "model": {"type": "string", "default": ""}
            },
            "required": ["issue"]
        },
        "handler": lambda a: notify({
            "message": f"Model engine issue: {a['issue']}" + (f" (model: {a['model']})" if a.get('model') else ""),
            "level": "warn",
            "targets": ["shared", "log", "stdout"]
        })
    }
]

def handle(msg):
    method = msg.get("method")
    mid = msg.get("id")

    if method == "initialize":
        return {"jsonrpc": "2.0", "id": mid, "result": {
            "protocolVersion": PROTOCOL, "capabilities": {"tools": {}},
            "serverInfo": {"name": NAME, "version": VERSION}}}

    if method in ("notifications/initialized", "notifications/cancelled"):
        return None

    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": mid, "result": {
            "tools": [{"name": t["name"], "description": t["description"], "inputSchema": t["inputSchema"]} for t in TOOLS]}}

    if method == "tools/call":
        params = msg.get("params") or {}
        args = params.get("arguments") or {}
        for t in TOOLS:
            if params.get("name") == t["name"]:
                try:
                    return {"jsonrpc": "2.0", "id": mid, "result": t["handler"](args)}
                except Exception as exc:
                    return {"jsonrpc": "2.0", "id": mid, "result": fail("%s: %s" % (type(exc).__name__, exc))}
        return {"jsonrpc": "2.0", "id": mid, "result": fail("no such tool: %s" % params.get("name"))}

    if method == "ping":
        return {"jsonrpc": "2.0", "id": mid, "result": {}}

    if mid is not None and not str(method or "").startswith("notifications/"):
        return {"jsonrpc": "2.0", "id": mid, "error": {"code": -32601, "message": "unknown method: %s" % method}}

    return None

def main():
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except ValueError:
            continue
        reply = handle(msg)
        if reply is not None:
            sys.stdout.write(json.dumps(reply) + "\n")
            sys.stdout.flush()

if __name__ == "__main__":
    main()

# time: real 2026-10-26T15:11:22.716Z  |  warped 2026-10-26T15:13:13.398Z (+00:01:50.682)  |  5.0x  |  saved 110.682s  |  real 00:00:55.340  |  modelled 00:02:46.022  |  timesession: saved by the session that wrote it
