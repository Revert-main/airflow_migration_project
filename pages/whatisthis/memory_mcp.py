#!/usr/bin/env python3
"""Give this machine a memory: remember, recall, list, forget.

Why
---
The knowledge base (~/whatisthis-knowledge) is for things the user writes
down on purpose. Past conversations (~/wit-core) are for what was said.
Neither is for the small facts an agent learns mid-task and needs next
session: which portal address works today, which DAG failed and why, what
the user decided about timewarp.

This MCP stores those as one JSON object per line in
~/.config/whatisthis/memory.jsonl. Append-only on remember, rewritten on
forget. No database, no service: a file the agent can also read directly.

Tools
-----
    memory_remember(key, value, tags?)  upsert by key
    memory_recall(query)                substring search over key+value+tags
    memory_list(limit?)                 most recent entries
    memory_forget(key)                  remove by key
"""

import json
import os
import sys
import time

PROTOCOL = "2024-11-05"
NAME = "memory"
VERSION = "1.0.0"
STORE = os.path.expanduser(
    os.environ.get("WT_MEMORY_STORE", "~/.config/whatisthis/memory.jsonl"))


def text(s):
    return {"content": [{"type": "text", "text": "" if s is None else str(s)}]}


def fail(msg):
    return {"content": [{"type": "text", "text": "error: " + str(msg)}], "isError": True}


def _load():
    rows = []
    try:
        with open(STORE, encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                try:
                    rows.append(json.loads(line))
                except ValueError:
                    continue
    except FileNotFoundError:
        pass
    return rows


def _save(rows):
    os.makedirs(os.path.dirname(STORE), exist_ok=True)
    tmp = STORE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    os.replace(tmp, STORE)


def t_remember(key, value, tags):
    if not key or not value:
        return fail("key and value are required")
    rows = [r for r in _load() if r.get("key") != key]
    rows.append({
        "ts": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "key": str(key),
        "value": str(value),
        "tags": [str(t) for t in (tags or [])],
    })
    _save(rows)
    return text("remembered: %s (%d total)" % (key, len(rows)))


def t_recall(query):
    q = (query or "").lower()
    rows = _load()
    hits = [r for r in rows
            if q in r.get("key", "").lower()
            or q in r.get("value", "").lower()
            or any(q in t.lower() for t in r.get("tags", []))]
    if not hits:
        return text("(nothing remembered about %r)" % query)
    return text("\n".join(
        "%s  %s  %s%s" % (r["ts"], r["key"], r["value"],
                          ("  [" + ", ".join(r["tags"]) + "]") if r.get("tags") else "")
        for r in hits))


def t_list(limit):
    rows = _load()[-int(limit or 150):]
    if not rows:
        return text("(memory is empty)")
    return text("\n".join("%s  %s  %s" % (r["ts"], r["key"], r["value"]) for r in rows))


def t_forget(key):
    rows = _load()
    kept = [r for r in rows if r.get("key") != key]
    if len(kept) == len(rows):
        return text("no such key: %s" % key)
    _save(kept)
    return text("forgot: %s (%d left)" % (key, len(kept)))


TOOLS = [
    {"name": "memory_remember",
     "description": "Store a fact for later sessions, upserted by key. Use for things the user decides, portal addresses that work, DAG failure causes, and other small facts that belong to no file.",
     "inputSchema": {"type": "object", "properties": {
         "key": {"type": "string"},
         "value": {"type": "string"},
         "tags": {"type": "array", "items": {"type": "string"}}},
         "required": ["key", "value"]},
     "handler": lambda a: t_remember(a.get("key"), a.get("value"), a.get("tags"))},
    {"name": "memory_recall",
     "description": "Search remembered facts by substring over key, value and tags.",
     "inputSchema": {"type": "object", "properties": {
         "query": {"type": "string"}}, "required": ["query"]},
     "handler": lambda a: t_recall(a.get("query"))},
    {"name": "memory_list",
     "description": "List the most recent remembered facts. Default 50 entries.",
     "inputSchema": {"type": "object", "properties": {
         "limit": {"type": "integer", "description": "how many, newest last. Default 150 (owner, 2026-10-14)."}}},
     "handler": lambda a: t_list(a.get("limit"))},
    {"name": "memory_forget",
     "description": "Remove a remembered fact by key.",
     "inputSchema": {"type": "object", "properties": {
         "key": {"type": "string"}}, "required": ["key"]},
     "handler": lambda a: t_forget(a.get("key"))},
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
