"""Importable I/O contract helpers for DAG tools (pairs with tool_lifecycle specs).

Use this from DAG tasks/modules to produce standardized, schema-stamped input/output
and render display (json/text/markdown). No Airflow imports.

Example:
    from tool_lifecycle_support.io_contract import make_input, make_output, render_display
    inp = make_input("my_tool", {"k": "v"}, mode="params")
    out = make_output("my_tool", {"rows": 1}, ok=True, version="1.0.0")
    print(render_display(out, "text"))
"""
from __future__ import annotations

import datetime as _dt
import json
from typing import Any

__version__ = "1.0.0"
SCHEMA_VERSION = "1.0"


def utc_now() -> str:
    return _dt.datetime.now(_dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def make_input(tool: str, params: dict[str, Any] | None = None, *, mode: str = "params", source: str | None = None) -> dict[str, Any]:
    return {"schema_version": SCHEMA_VERSION, "kind": "ToolInput", "tool": tool, "mode": mode, "source": source, "params": params or {}, "received_at": utc_now()}


def make_output(tool: str, result: Any = None, *, ok: bool = True, version: str | None = None, errors: list[str] | None = None, artifacts: list[dict[str, Any]] | None = None, display_hints: dict[str, Any] | None = None) -> dict[str, Any]:
    return {"schema_version": SCHEMA_VERSION, "kind": "ToolOutput", "tool": tool, "tool_version": version, "ok": bool(ok), "result": result, "artifacts": artifacts or [], "errors": errors or [], "display_hints": display_hints or {}, "produced_at": utc_now()}


def render_display(output: dict[str, Any], mode: str = "text") -> str:
    mode = (mode or "text").lower()
    if mode == "json":
        return json.dumps(output, indent=2, ensure_ascii=False) + "\n"
    if mode == "markdown":
        ok = output.get("ok")
        return f"# {output.get('kind','Output')} `{output.get('tool','')}`\n\n- ok: `{ok}`\n- at: `{output.get('produced_at','')}`\n- version: `{output.get('tool_version')}`\n\n```json\n{json.dumps(output.get('result'), indent=2, ensure_ascii=False)}\n```\n"
    res = output.get("result")
    return f"[{output.get('kind')}] tool={output.get('tool')} ok={output.get('ok')} at={output.get('produced_at')}\nresult={res}\nerrors={output.get('errors') or []}\n"
