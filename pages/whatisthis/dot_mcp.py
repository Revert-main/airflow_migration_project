#!/usr/bin/env python3
"""Expose dotfind.py to Thiscode as MCP tools.

Why
---
The `glob` tool cannot see dot-prefixed directories, and it fails quietly. On
this box, measured 2026-10-06:

    path=/home/ubuntu/.config/opencode  pattern=*         -> 8 hits
    path=/home/ubuntu                   pattern=.*        -> 13 hits
    path=/home/ubuntu                   pattern=.config/* -> "No files found"
    path=/home/ubuntu                   pattern=.*/*      -> "No files found"

A dot works as the last segment of a pattern and as the `path` argument, and
breaks as an intermediate segment. "No files found" is returned either way, so
the empty result reads the same whether the tree is empty or the pattern is the
problem.

That hides exactly the files that matter on a Linux box: `~/.config/opencode/`,
`~/.opencode/`, `~/.config/whatisthis/` (which holds the SMB credentials, the
gate key and the exec token), `~/.venvs/`, `~/.agents/`.

So this wraps `whatisthis/dotfind.py`, which walks the tree instead of matching
patterns, and adds nothing of its own beyond the MCP shell. The Windows host has
the same gap and gets the same treatment from `win_dots` in the win-files MCP.

Usage
-----
    from the agent:  call dot_list / dot_files / dot_find
    from a shell:   python3 ~/whatisthis/dotfind.py ~ --depth 2
"""

import json
import os
import subprocess
import sys

PROTOCOL = "2024-11-05"
NAME = "dot-files"
VERSION = "1.0.0"
DOTFIND = os.path.join(os.path.dirname(os.path.abspath(__file__)), "dotfind.py")


def text(s):
    return {"content": [{"type": "text", "text": "" if s is None else str(s)}]}


def fail(msg):
    return {"content": [{"type": "text", "text": "error: " + str(msg)}], "isError": True}


def run(root, depth, name, extra):
    args = [sys.executable, DOTFIND, root or "~",
            "--depth", str(int(depth or 2))]
    if name:
        args += ["--name", name]
    args += extra
    if len(sys.argv) and os.environ.get("DOTFIND_DEBUG"):
        sys.stderr.write("[dot-mcp] " + " ".join(args) + "\n")
    try:
        r = subprocess.run(args, capture_output=True, text=True, timeout=180,
                           cwd=os.path.expanduser("~"))
    except subprocess.TimeoutExpired:
        return fail("dotfind took longer than 180s; narrow the path or --depth")
    except Exception as exc:
        return fail("%s: %s" % (type(exc).__name__, exc))
    if r.returncode != 0:
        return fail(r.stderr.strip()[:400] or "dotfind exited %d" % r.returncode)
    return text(r.stdout.strip() or "(nothing found)")


def t_list(root, depth, name):
    """Dot-prefixed files and directories."""
    return run(root, depth, name, [])


def t_files(root, depth, name):
    """Dot-prefixed files only."""
    return run(root, depth, name, ["--files"])


def t_dirs(root, depth, name):
    """Dot-prefixed directories only."""
    return run(root, depth, name, ["--dirs"])


def t_find(root, depth, name):
    """Every entry, not just the dot-prefixed ones.

    Use this when the interesting file has no leading dot: `smb.credentials`,
    `gate.passwd` and `exec.token` all live in `~/.config/whatisthis/` and none
    of them is named with a dot.
    """
    return run(root, depth, name, ["--any"])


TOOLS = [
    {
        "name": "dot_list",
        "description": "List dot-prefixed files and directories under a path. Use this first "
                       "for anything involving config, skills, agents, credentials or virtualenvs "
                       "-- those live under .config, .opencode, .agents, .venvs, and the glob "
                       "tool silently returns nothing for a dot directory used as an intermediate "
                       "path segment.",
        "inputSchema": {"type": "object", "properties": {
            "path": {"type": "string", "description": "default ~"},
            "depth": {"type": "integer", "description": "default 2"},
            "name": {"type": "string", "description": "substring filter"}}},
        "handler": lambda a: t_list(a.get("path", "~"), a.get("depth", 2), a.get("name")),
    },
    {
        "name": "dot_files",
        "description": "Dot-prefixed files only, no directories.",
        "inputSchema": {"type": "object", "properties": {
            "path": {"type": "string"},
            "depth": {"type": "integer"},
            "name": {"type": "string"}}},
        "handler": lambda a: t_files(a.get("path", "~"), a.get("depth", 2), a.get("name")),
    },
    {
        "name": "dot_dirs",
        "description": "Dot-prefixed directories only, with a file count for each.",
        "inputSchema": {"type": "object", "properties": {
            "path": {"type": "string"},
            "depth": {"type": "integer"},
            "name": {"type": "string"}}},
        "handler": lambda a: t_dirs(a.get("path", "~"), a.get("depth", 2), a.get("name")),
    },
    {
        "name": "dot_find",
        "description": "List every entry under a path, dot-prefixed or not. Use when the file "
                       "you want has no leading dot but sits in a dot directory, e.g. the "
                       "credentials and tokens in ~/.config/whatisthis/.",
        "inputSchema": {"type": "object", "properties": {
            "path": {"type": "string"},
            "depth": {"type": "integer"},
            "name": {"type": "string"}}},
        "handler": lambda a: t_find(a.get("path", "~"), a.get("depth", 2), a.get("name")),
    },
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
            "tools": [{"name": t["name"], "description": t["description"],
                       "inputSchema": t["inputSchema"]} for t in TOOLS]}}

    if method == "tools/call":
        params = msg.get("params") or {}
        args = params.get("arguments") or {}
        for t in TOOLS:
            if params.get("name") == t["name"]:
                try:
                    return {"jsonrpc": "2.0", "id": mid, "result": t["handler"](args)}
                except Exception as exc:
                    return {"jsonrpc": "2.0", "id": mid,
                            "result": fail("%s: %s" % (type(exc).__name__, exc))}
        return {"jsonrpc": "2.0", "id": mid,
                "result": fail("no such tool: %s" % params.get("name"))}

    if method == "ping":
        return {"jsonrpc": "2.0", "id": mid, "result": {}}

    return {"jsonrpc": "2.0", "id": mid,
            "error": {"code": -32601, "message": "method not found: %s" % method}}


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