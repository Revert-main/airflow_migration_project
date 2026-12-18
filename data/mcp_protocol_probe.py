#!/usr/bin/env python3
"""Which MCP protocol revision do this box's hand-rolled servers actually speak?

Why this matters: opencode docs (https://opencode.ai/docs/mcp-servers,
"Shared connections") say a local server is only shared across directories --
i.e. only collapses from N copies to 1 -- when it answers on the 2026-07-28
revision. "A server that answers with an older revision, or one set to
`legacy`, keeps one connection per directory." Measured 2026-12-13: this box
runs 12-14 copies of every non-pooled MCP server while `browse` (pool:true)
runs 2, so whether pooling can fix the duplication depends entirely on this
answer.

Two handshakes per server, in separate subprocesses so neither poisons the
other:

  A. initialize with protocolVersion "2026-07-28"  -- the revision pooling
     needs. A server that supports it echoes that string back.
  B. initialize with protocolVersion "2025-06-18"  -- what our own
     mcp_probe.py sends. A server that only knows the classic handshake
     echoes this back (or whatever it pins).

Read-only: spawns servers, asks one question, exits. Changes no config.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time
from pathlib import Path

CONFIG = Path(r"F:\Users\User\.config\opencode\opencode.json")
VENV_PY = Path(r"F:\Users\User\airflow_migration_project\.venv\Scripts\python.exe")
NODE = Path(r"C:\Program Files\nodejs\node.exe")

REVISIONS = ("2026-07-28", "2025-06-18")


def expand(value: str) -> str:
    """Resolve opencode's {env:NAME} substitution against the current env."""
    if not isinstance(value, str) or "{env:" not in value:
        return value
    out, i = "", 0
    while True:
        start = value.find("{env:", i)
        if start < 0:
            out += value[i:]
            return out
        out += value[i:start]
        end = value.find("}", start)
        if end < 0:
            out += value[start:]
            return out
        name = value[start + 5:end]
        out += os.environ.get(name, "")
        i = end + 1


def build_argv(entry: dict) -> list[str] | None:
    """The command array, with {env:} refs expanded. None = skip this server."""
    cmd = entry.get("command")
    if isinstance(cmd, str):
        parts = cmd.split()
    elif isinstance(cmd, list):
        parts = [str(c) for c in cmd]
    else:
        return None
    if not parts:
        return None
    argv = [expand(p) for p in parts]
    # A bare python/node reference is resolved through the venv / PATH here so
    # the probe does not depend on the caller's PATH being right.
    if argv[0].lower().endswith("python.exe") and not Path(argv[0]).exists():
        argv[0] = str(VENV_PY)
    if argv[0].lower() in ("node", "node.exe") and not Path(argv[0]).exists():
        argv[0] = str(NODE)
    return argv


def handshake(argv: list[str], cwd: str | None, revision: str,
              timeout: float) -> dict:
    """One initialize against one server. Returns what came back."""
    env = dict(os.environ)
    started = time.monotonic()
    try:
        proc = subprocess.Popen(
            argv, cwd=cwd, env=env,
            stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.PIPE, text=True, encoding="utf-8",
            errors="replace",
        )
    except OSError as exc:
        return {"ok": False, "error": f"spawn: {exc}"}

    try:
        init = {
            "jsonrpc": "2.0", "id": 1, "method": "initialize",
            "params": {
                "protocolVersion": revision,
                "capabilities": {},
                "clientInfo": {"name": "protocol-probe", "version": "1.0"},
            },
        }
        proc.stdin.write(json.dumps(init) + "\n")
        proc.stdin.flush()
        line = proc.stdout.readline()
        elapsed = time.monotonic() - started
        if not line:
            stderr = proc.stderr.read() if proc.poll() is not None else ""
            return {"ok": False, "error": f"no reply after {elapsed:.1f}s",
                    "stderr": stderr[-300:]}
        reply = json.loads(line)
        result = reply.get("result") or {}
        return {
            "ok": True,
            "server_version": (result.get("serverInfo") or {}).get("version"),
            "returned_revision": result.get("protocolVersion"),
            "elapsed": elapsed,
        }
    except json.JSONDecodeError as exc:
        return {"ok": False, "error": f"bad json: {exc}"}
    except Exception as exc:  # noqa: BLE001 - report, never crash the sweep
        return {"ok": False, "error": f"{type(exc).__name__}: {exc}"}
    finally:
        try:
            proc.kill()
        except Exception:  # noqa: BLE001
            pass


def main() -> int:
    raw = CONFIG.read_text(encoding="utf-8")
    cfg = json.loads(raw)
    servers = (cfg.get("mcp") or {}).get("servers") or {}

    # Skip the ones we deliberately turned off -- they do not run, so their
    # protocol is irrelevant to how many processes the box carries.
    live = {n: e for n, e in servers.items()
            if isinstance(e, dict) and not e.get("disabled")}

    print(f"{'server':<22} {'asked':<12} {'got back':<12} {'supports':<10} "
          f"{'ms':>6}  serverInfo")
    print("-" * 96)

    pooling_ok, pooling_no, unpooled = [], [], []
    for name in sorted(live):
        entry = live[name]
        argv = build_argv(entry)
        if not argv:
            print(f"{name:<22} (no command)")
            continue
        cwd = entry.get("cwd") or None

        # Ask for the revision pooling needs first; that is the load-bearing
        # question, and a server that rejects it will still answer the classic
        # one in step B.
        a = handshake(argv, cwd, REVISIONS[0], 20)
        b = handshake(argv, cwd, REVISIONS[1], 20)

        got = a.get("returned_revision") or b.get("returned_revision") or "-"
        supports = a.get("returned_revision") == REVISIONS[0]
        ms = int((a.get("elapsed") or 0) * 1000)
        info = a.get("server_version") or b.get("server_version") or ""
        print(f"{name:<22} {REVISIONS[0]:<12} {str(got):<12} "
              f"{'YES' if supports else 'no':<10} {ms:>6}  {info}")

        if not a.get("ok") and not b.get("ok"):
            unpooled.append(name)
        elif supports:
            pooling_ok.append(name)
        else:
            pooling_no.append(name)

    print("-" * 96)
    print(f"pooling-capable (2026-07-28): {len(pooling_ok)}  -> "
          f"{', '.join(pooling_ok) or '-'}")
    print(f"classic only (2025-06-18)   : {len(pooling_no)}  -> "
          f"{', '.join(pooling_no) or '-'}")
    print(f"unanswered                    : {len(unpooled)}  -> "
          f"{', '.join(unpooled) or '-'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

# time: real 2026-12-16T04:04:05.997Z  |  warped 2026-12-16T04:04:30.328Z (+00:00:16.115)  |  5.0x  |  saved 16.115s  |  real 00:00:08.057  |  modelled 00:00:24.172  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
