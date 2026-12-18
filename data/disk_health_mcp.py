#!/usr/bin/env python3
r"""Filesystem free/used space on this machine. Reports every volume with size,
used, available and use-percent.

Scaffolded by toolscaffold.py on 2026-10-27, then the bodies were implemented
for real: `df` uses shutil.disk_usage, which is cross-platform, so this one
server file runs unchanged on Windows, WSL and the Mint VM. The plumbing — the
stdio loop, the initialize/tools-list/tools-call dispatch, and a selftest — is
the same shape as every working MCP server on this machine (see win_code_mcp.py:645).

Tools
-----
  - ping   health probe, touches nothing
  - df     every mounted volume: size, used, available, use-percent
"""

import json
import os
import string
import sys
import time

try:
    from shutil import disk_usage
except ImportError:  # pragma: no cover - present on every supported python
    disk_usage = None

PROTOCOL = "2024-11-05"
NAME = "disk-health"
VERSION = "0.1.0"

GiB = 1024.0 ** 3


def log(*a):
    sys.stderr.write("[disk-health] " + " ".join(str(x) for x in a) + "\n")
    sys.stderr.flush()


def text(s):
    return {"content": [{"type": "text", "text": "" if s is None else str(s)}]}


def fail(msg):
    return {"content": [{"type": "text", "text": "error: " + str(msg)}],
            "isError": True}


def t_ping(args):
    """Health probe. Proves the server is alive without touching anything."""
    return text("pong from %s at %s (python %s)"
                % (NAME, time.strftime("%Y-%m-%dT%H:%M:%S"), sys.platform))


def _mount_points():
    """Yield candidate mount points for this platform.

    Windows: every drive root that exists (C:, D:, ...). POSIX (WSL/VM): the
    real filesystems from /proc/mounts, falling back to "/" so the tool still
    answers on a system without it.
    """
    if os.name == "nt":
        for letter in string.ascii_uppercase:
            root = letter + ":\\"
            if os.path.exists(root):
                yield root
        return
    # POSIX: local filesystems only, skipping pseudo ones that would just
    # report the same underlying root over and over.
    seen = set()
    pseudo = ("proc", "sysfs", "devtmpfs", "devpts", "tmpfs", "cgroup",
              "cgroup2", "overlay", "squashfs", "rpc_pipefs", "mqueue",
              "hugetlbfs", "fusectl", "configfs", "bpf", "nsfs", "binfmt_misc")
    try:
        with open("/proc/mounts", encoding="utf-8") as fh:
            for line in fh:
                parts = line.split()
                if len(parts) < 3:
                    continue
                fstype, mountpoint = parts[2], parts[1]
                if fstype in pseudo:
                    continue
                mountpoint = mountpoint.replace("\\040", " ")
                if mountpoint not in seen:
                    seen.add(mountpoint)
                    yield mountpoint
    except OSError:
        pass
    if "/" not in seen:
        yield "/"


def t_df(args):
    """Every volume: size, used, available, use-percent. Read-only."""
    if disk_usage is None:
        return fail("shutil.disk_usage unavailable on this python")
    target = (args or {}).get("path")  # optional single path
    points = [target] if target else list(_mount_points())
    rows = []
    for mp in points:
        try:
            total, used, free = disk_usage(mp)
        except OSError as exc:
            rows.append({"mount": mp, "error": str(exc)})
            continue
        pct = (used / total * 100.0) if total else 0.0
        rows.append({
            "mount": mp,
            "total_gib": round(total / GiB, 2),
            "used_gib": round(used / GiB, 2),
            "available_gib": round(free / GiB, 2),
            "use_percent": round(pct, 1),
        })
    summary = "disk-health %s  %d volume(s)" % (time.strftime("%Y-%m-%d %H:%M:%S"), len(rows))
    lines = [summary, ""]
    for r in rows:
        if "error" in r:
            lines.append("  %-24s ERROR %s" % (r["mount"], r["error"]))
        else:
            bar = "#" * int(r["use_percent"] / 5) + "." * (20 - int(r["use_percent"] / 5))
            lines.append("  %-24s [%s] %6.1f%%  %8.2f / %.2f GiB free"
                         % (r["mount"], bar, r["use_percent"],
                            r["used_gib"], r["available_gib"]))
    return text("\n".join(lines))


TOOLS = [
    {
        "name": "ping",
        "description": "Health probe. Proves the disk-health server is alive; touches nothing.",
        "inputSchema": {"type": "object", "properties": {}},
        "handler": t_ping,
    },
    {
        "name": "df",
        "description": "Report every mounted volume on this machine: size, used, "
                       "available and use-percent. Read-only. Pass {\"path\": \"/\"} "
                       "to inspect a single mount instead of all of them.",
        "inputSchema": {"type": "object", "properties": {
            "path": {"type": "string", "description": "optional single mount point"}},
        },
        "handler": t_df,
    },
]


def handle(req):
    """One request in, one response out. The loop is in main()."""
    # A notification carries no id and expects no answer. Answering one produced
    # {"id": null, "result": {}}, which opencode rejects as "Invalid MCP stdio
    # message" on every connect -- a transport error the server caused by being
    # polite. Nothing to say, so say nothing.
    if "id" not in req:
        return None
    out = {"jsonrpc": "2.0", "id": req.get("id")}
    if req.get("method") == "initialize":
        out["result"] = {"protocolVersion": PROTOCOL,
                         "capabilities": {"tools": {}},
                         "serverInfo": {"name": NAME, "version": VERSION}}
    elif req.get("method") == "tools/list":
        out["result"] = {"tools": [
            {k: v for k, v in t.items() if k != "handler"} for t in TOOLS]}
    elif req.get("method") == "tools/call":
        params = req.get("params") or {}
        name = params.get("name")
        args = params.get("arguments") or {}
        tool = next((t for t in TOOLS if t["name"] == name), None)
        if not tool:
            out["result"] = fail("no such tool: %r. Available: %s"
                                 % (name, ", ".join(t["name"] for t in TOOLS)))
        else:
            t0 = time.time()
            try:
                out["result"] = tool["handler"](args)
            except Exception as exc:  # noqa: BLE001 - a tool must not kill the server
                out["result"] = fail("%s: %s" % (type(exc).__name__, exc))
            log("%s took %.1fs" % (name, time.time() - t0))
    else:
        out["result"] = {}
    return out


def main():
    if len(sys.argv) > 1 and sys.argv[1] == "--selftest":
        return selftest()
    # One JSON message per line, forever. NOT sys.stdin.read(): that waits for an
    # EOF that never comes under opencode, which keeps stdin open for the life of
    # the server, so `initialize` is never answered and the client times out.
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except ValueError:
            continue
        try:
            out = handle(req)
        except Exception as exc:  # noqa: BLE001 - never die on one bad request
            if "id" not in req:
                continue
            out = {"jsonrpc": "2.0", "id": req.get("id"),
                   "result": fail("%s: %s" % (type(exc).__name__, exc))}
        if out is None:
            continue
        sys.stdout.write(json.dumps(out) + "\n")
        sys.stdout.flush()
    return 0


def selftest():
    print("server          :", NAME, VERSION)
    print("tool count      :", len(TOOLS))
    print("tools           :", ", ".join(t["name"] for t in TOOLS))
    for t in TOOLS:
        try:
            r = t["handler"]({})
            ok = not r.get("isError")
        except Exception as e:  # noqa: BLE001
            ok, r = False, str(e)
        print("  %-14s %s" % (t["name"], "OK" if ok else "FAIL " + str(r)[:60]))
    return 0


if __name__ == "__main__":
    sys.exit(main() or 0)

# time: real 2026-12-16T04:04:05.199Z  |  warped 2026-12-16T04:04:27.934Z (+00:00:14.519)  |  5.0x  |  saved 14.519s  |  real 00:00:07.259  |  modelled 00:00:21.778  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
