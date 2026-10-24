#!/usr/bin/env python3
"""Airflow DAGs Actions MCP — trigger, pause, unpause, clear, get DAG info via Airflow REST API.

Why
---
The Airflow REST API (via portal) supports DAG actions: trigger, pause, unpause,
clear, get DAG info, get DAG runs, get task instances. This MCP exposes those
actions so agents can operate on Airflow DAGs without hand-typing curl commands.

Transport
---------
Newline-delimited JSON-RPC 2.0 on stdio. stdout carries protocol only; stderr
for diagnostics.
"""
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

PROTOCOL = "2024-11-05"
NAME = "airflow-actions"
VERSION = "1.0.0"

# Portal base URL — same as whatisthis_web.py uses
PORTAL_BASE = os.environ.get("SARA_BASE", "http://192.168.108.1:80")

def text(s):
    return {"content": [{"type": "text", "text": "" if s is None else str(s)}]}

def fail(msg):
    return {"content": [{"type": "text", "text": "error: " + str(msg)}], "isError": True}

def http_json(method, path, data=None, timeout=30):
    url = PORTAL_BASE + "/airflow-api/api/v1" + path
    body = None
    headers = {"Accept": "application/json"}
    if data is not None:
        body = json.dumps(data).encode()
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        return {"ok": False, "error": f"HTTP {e.code}: {e.read().decode('utf-8', 'replace')}"}
    except Exception as e:
        return {"ok": False, "error": str(e)}

def t_list_dags(_):
    return http_json("GET", "/dags?limit=100&only_active=false")

def t_get_dag(args):
    dag_id = args.get("dag_id")
    if not dag_id:
        return fail("dag_id required")
    return http_json("GET", f"/dags/{urllib.parse.quote(dag_id)}")

def t_trigger_dag(args):
    dag_id = args.get("dag_id")
    if not dag_id:
        return fail("dag_id required")
    conf = args.get("conf", {})
    note = args.get("note", "")
    return http_json("POST", f"/dags/{urllib.parse.quote(dag_id)}/dagRuns", {"conf": conf, "note": note})

def t_pause_dag(args):
    dag_id = args.get("dag_id")
    if not dag_id:
        return fail("dag_id required")
    return http_json("PATCH", f"/dags/{urllib.parse.quote(dag_id)}", {"is_paused": True})

def t_unpause_dag(args):
    dag_id = args.get("dag_id")
    if not dag_id:
        return fail("dag_id required")
    return http_json("PATCH", f"/dags/{urllib.parse.quote(dag_id)}", {"is_paused": False})

def t_clear_dag(args):
    dag_id = args.get("dag_id")
    if not dag_id:
        return fail("dag_id required")
    # Clear task instances (not DAG runs)
    return http_json("POST", f"/dags/{urllib.parse.quote(dag_id)}/clearTaskInstances", args.get("clear_args", {}))

def t_get_dag_runs(args):
    dag_id = args.get("dag_id")
    if not dag_id:
        return fail("dag_id required")
    limit = args.get("limit", 100)
    return http_json("GET", f"/dags/{urllib.parse.quote(dag_id)}/dagRuns?limit={limit}")

def t_get_task_instances(args):
    dag_id = args.get("dag_id")
    run_id = args.get("run_id")
    if not dag_id or not run_id:
        return fail("dag_id and run_id required")
    limit = args.get("limit", 100)
    return http_json("GET", f"/dags/{urllib.parse.quote(dag_id)}/dagRuns/{urllib.parse.quote(run_id)}/taskInstances?limit={limit}")

def t_retry_task(args):
    dag_id = args.get("dag_id")
    run_id = args.get("run_id")
    task_id = args.get("task_id")
    if not dag_id or not run_id or not task_id:
        return fail("dag_id, run_id, task_id required")
    return http_json("POST", f"/dags/{urllib.parse.quote(dag_id)}/dagRuns/{urllib.parse.quote(run_id)}/taskInstances/{urllib.parse.quote(task_id)}/retry", {})

def t_clear_task(args):
    dag_id = args.get("dag_id")
    run_id = args.get("run_id")
    task_id = args.get("task_id")
    if not dag_id or not run_id or not task_id:
        return fail("dag_id, run_id, task_id required")
    return http_json("POST", f"/dags/{urllib.parse.quote(dag_id)}/dagRuns/{urllib.parse.quote(run_id)}/taskInstances/{urllib.parse.quote(task_id)}/clear", {})

TOOLS = [
    {
        "name": "airflow_list_dags",
        "description": "List all Airflow DAGs with basic info (id, paused, schedule, etc.)",
        "inputSchema": {"type": "object", "properties": {}},
        "handler": lambda a: t_list_dags(a)
    },
    {
        "name": "airflow_get_dag",
        "description": "Get detailed info for a specific DAG",
        "inputSchema": {"type": "object", "properties": {"dag_id": {"type": "string"}}, "required": ["dag_id"]},
        "handler": lambda a: t_get_dag(a)
    },
    {
        "name": "airflow_trigger_dag",
        "description": "Trigger a DAG run with optional conf and note",
        "inputSchema": {
            "type": "object",
            "properties": {
                "dag_id": {"type": "string"},
                "conf": {"type": "object", "default": {}},
                "note": {"type": "string", "default": ""}
            },
            "required": ["dag_id"]
        },
        "handler": lambda a: t_trigger_dag(a)
    },
    {
        "name": "airflow_pause_dag",
        "description": "Pause a DAG (stops scheduling)",
        "inputSchema": {"type": "object", "properties": {"dag_id": {"type": "string"}}, "required": ["dag_id"]},
        "handler": lambda a: t_pause_dag(a)
    },
    {
        "name": "airflow_unpause_dag",
        "description": "Unpause a DAG (resumes scheduling)",
        "inputSchema": {"type": "object", "properties": {"dag_id": {"type": "string"}}, "required": ["dag_id"]},
        "handler": lambda a: t_unpause_dag(a)
    },
    {
        "name": "airflow_clear_dag",
        "description": "Clear task instances for a DAG (optionally with filters)",
        "inputSchema": {
            "type": "object",
            "properties": {
                "dag_id": {"type": "string"},
                "clear_args": {"type": "object", "default": {}}
            },
            "required": ["dag_id"]
        },
        "handler": lambda a: t_clear_dag(a)
    },
    {
        "name": "airflow_get_dag_runs",
        "description": "Get recent DAG runs for a DAG",
        "inputSchema": {
            "type": "object",
            "properties": {
                "dag_id": {"type": "string"},
                "limit": {"type": "integer", "default": 100}
            },
            "required": ["dag_id"]
        },
        "handler": lambda a: t_get_dag_runs(a)
    },
    {
        "name": "airflow_get_task_instances",
        "description": "Get task instances for a specific DAG run",
        "inputSchema": {
            "type": "object",
            "properties": {
                "dag_id": {"type": "string"},
                "run_id": {"type": "string"},
                "limit": {"type": "integer", "default": 100}
            },
            "required": ["dag_id", "run_id"]
        },
        "handler": lambda a: t_get_task_instances(a)
    },
    {
        "name": "airflow_retry_task",
        "description": "Retry a failed task instance",
        "inputSchema": {
            "type": "object",
            "properties": {
                "dag_id": {"type": "string"},
                "run_id": {"type": "string"},
                "task_id": {"type": "string"}
            },
            "required": ["dag_id", "run_id", "task_id"]
        },
        "handler": lambda a: t_retry_task(a)
    },
    {
        "name": "airflow_clear_task",
        "description": "Clear a specific task instance (reset to scheduled)",
        "inputSchema": {
            "type": "object",
            "properties": {
                "dag_id": {"type": "string"},
                "run_id": {"type": "string"},
                "task_id": {"type": "string"}
            },
            "required": ["dag_id", "run_id", "task_id"]
        },
        "handler": lambda a: t_clear_task(a)
    },
]

def reply(mid, result):
    sys.stdout.write(json.dumps({"jsonrpc": "2.0", "id": mid, "result": result}) + "\n")
    sys.stdout.flush()

def fail_reply(mid, code, message):
    sys.stdout.write(json.dumps({"jsonrpc": "2.0", "id": mid, "error": {"code": code, "message": message}}) + "\n")
    sys.stdout.flush()

def main():
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            m = json.loads(line)
        except ValueError:
            continue
        mid, method, params = m.get("id"), m.get("method"), m.get("params", {})
        if method == "initialize":
            reply(mid, {"protocolVersion": PROTOCOL, "capabilities": {"tools": {}}, "serverInfo": {"name": NAME, "version": VERSION}})
        elif method in ("notifications/initialized", "notifications/cancelled"):
            return
        elif method == "ping":
            reply(mid, {})
        elif method == "tools/list":
            reply(mid, {"tools": [{"name": t["name"], "description": t["description"], "inputSchema": t["inputSchema"]} for t in TOOLS]})
        elif method == "tools/call":
            name, args = params.get("name"), params.get("arguments", {})
            for t in TOOLS:
                if t["name"] == name:
                    try:
                        out = t["handler"](args)
                        reply(mid, {"content": [{"type": "text", "text": json.dumps(out, ensure_ascii=False)[:4000]}]})
                    except Exception as e:
                        reply(mid, {"content": [{"type": "text", "text": "ERROR: " + str(e)[:300]}], "isError": True})
                    break
            else:
                reply(mid, {"content": [{"type": "text", "text": "unknown tool"}], "isError": True})
        elif mid is not None and not str(method or "").startswith("notifications/"):
            fail_reply(mid, -32601, "unknown method: " + str(method))

if __name__ == "__main__":
    main()