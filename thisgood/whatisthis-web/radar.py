"""Radar: what is unfinished, and what is due for renewal. One JSON, one page.

The owner runs this whole system alone and asked (2026-10-11) for proactive
notice instead of archaeology: which work never finished, and which parts
belong to an older era. This module answers both by measuring, not by
remembering -- every section below reads live state at request time.

Sections:
  failing   Airflow DAGs with failed runs (the red pile needs triage first)
  imports   DAG files still on deprecated Airflow 2 imports (Airflow 3 runs
            here: 3.3.2, and the scheduler says so on every task log line)
  bak       .bak* files in dags/ (traces of edits nobody closed)
  trial     3ds Max trial countdown (the one external clock that stops work)
  generated timestamp, so the page can say how fresh the answer is

Deliberately read-only: the radar never edits, pauses or triggers anything.
Fixing is a separate decision with its own guardrails (see memory
airflow-dag-fixes-2026-10-11); a watcher that also acts is a different tool.
"""
from __future__ import annotations

import datetime as dt
import os
import re
import sys
import time

sys.path.insert(0, os.path.expanduser("~"))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

try:
    import airflow_api as _af
except Exception:                                  # pragma: no cover
    _af = None

try:
    import wincheck as _wc
except Exception:                                  # pragma: no cover
    _wc = None

TRIAL_END = dt.date(2026, 11, 10)   # ~30 days from the 2026-10-11 activation
_DEPRECATED_RE = re.compile(
    r"from airflow\.(decorators|operators)|from airflow import DAG\b")


def _failing() -> dict:
    """DAGs with failed runs, most failures first."""
    if _af is None:
        return {"error": "airflow_api unavailable", "rows": []}
    try:
        stats = _af.dag_stats()
    except Exception as e:
        return {"error": "dagStats failed: %s" % e, "rows": []}
    data = stats if isinstance(stats, dict) else {}
    items = data.get("dags", [])
    if not isinstance(items, list):
        items = []
    rows = []
    for entry in items:
        if not isinstance(entry, dict):
            continue
        n = 0
        for s in entry.get("stats", []) or []:
            if isinstance(s, dict) and s.get("state") == "failed":
                try:
                    n += int(s.get("count", 0) or 0)
                except (TypeError, ValueError):
                    pass
        if n > 0:
            rows.append({"dag": str(entry.get("dag_id", "?")), "failed": n})
    rows.sort(key=lambda r: -r["failed"])
    return {"rows": rows}


def _modern() -> dict:
    """Deprecated imports + leftover .bak files in the live dags folder.

    Reads over SMB like wincheck does (cmd_list only prints, so scandir and
    open_file are used directly with the base _register returns).
    """
    if _wc is None:
        return {"error": "wincheck unavailable", "deprecated": [], "bak": []}
    try:
        # smbclient lives in the smb venv, not system site-packages.
        sys.path.insert(0, os.path.expanduser(
            "~/.venvs/smb/lib/python3.12/site-packages"))
        import smbclient  # type: ignore
        base = _wc._register()
        entries = sorted(smbclient.scandir(base + "\\dags"),
                         key=lambda e: e.name.lower()) or []
    except Exception as e:
        return {"error": "smb unreachable: %s" % e, "deprecated": [],
                "bak": []}
    deprecated, bak = [], []
    for entry in entries:
        try:
            if entry.is_dir():
                continue
            name = entry.name
        except Exception:
            continue
        if ".bak" in name:
            bak.append("dags/" + name)
            continue
        if not name.endswith(".py"):
            continue
        try:
            with smbclient.open_file(base + "\\dags\\" + name,
                                     mode="rb") as fh:
                text = fh.read(200000).decode("utf-8", "replace")
        except Exception:
            continue
        for i, line in enumerate(text.splitlines(), 1):
            if _DEPRECATED_RE.search(line):
                deprecated.append({"file": "dags/" + name, "line": i,
                                   "text": line.strip()[:120]})
    return {"deprecated": deprecated, "bak": bak}


def scan() -> dict:
    """Everything unfinished, in one dict the page renders as-is."""
    failing = _failing()
    modern = _modern()
    days = (TRIAL_END - dt.date.today()).days
    return {
        "ok": True,
        "generated": int(time.time() * 1000),
        "failing": failing,
        "modern": modern,
        "trial": {"end": TRIAL_END.isoformat(), "days_left": days,
                  "note": "3ds Max trial; renders stop when it lapses "
                          "unless subscribed/educational/Blender"},
        "errors": [v["error"] for v in (failing, modern) if "error" in v],
    }


if __name__ == "__main__":
    import json
    print(json.dumps(scan(), indent=1, ensure_ascii=False)[:3000])
