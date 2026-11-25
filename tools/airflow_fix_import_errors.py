#!/usr/bin/env python3
"""Repair Airflow import errors automatically -- the fixer behind /control, the
ops button, the MCP tool and the import_error_doctor DAG.

Why
---
Clearing import errors only makes Airflow re-read the same broken file, so the
error returns on the next parse. This tool repairs the source instead:

  R1  DAG(retries=..., retry_delay=...)  -> moved into default_args
      Airflow 3's DAG.__init__ rejects both keywords. Measured 2026-10-29 on
      the 12 watchdog_*.py files the portal DAG Advisor generated with
      `retries=2` passed straight into `with DAG(...)`.
  R2  the six deprecated-import patterns fix_dag_imports.ps1 already knew
      about, ported so the same rules run on Linux too (ps1 does not).

Every file it touches is copied into <parent>/.dag_backups/importfix_<stamp>/
first -- outside the dags folder, because Airflow parses subdirectories
recursively and a backup copy of a broken file left inside dags/ becomes a
fresh import error on the next parse cycle (measured 2026-10-29).

Usage
-----
    python airflow_fix_import_errors.py              # dry run: report only
    python airflow_fix_import_errors.py --apply      # rewrite, re-parse, recheck
    python airflow_fix_import_errors.py --base http://host:8091 --base ...

Bases default to AIRFLOW_FIX_BASES (comma separated) or the local api-server.
A base that does not answer is reported as unreachable instead of being
silently skipped: "every machine" has to mean every machine, including the
ones that are down.

Standard library only, so the same file runs under the Windows system python,
the WSL airflow venv and the doctor DAG's interpreter.
"""
from __future__ import annotations

import argparse
import datetime
import json
import os
import re
import shutil
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

DEFAULT_BASES = ["http://127.0.0.1:8091"]
DAGS_DIR = Path(__file__).resolve().parents[1] / "dags"

# Task-level defaults that Airflow 3 removed from DAG.__init__. They belong in
# default_args, which still forwards them to every task in the DAG.
MOVABLE_KWARGS = ("retries", "retry_delay")

# R2: ported from fix_dag_imports.ps1 (same rules, same order) so one tool
# covers both machines. Each entry is (pattern, replacement).
LEGACY_RULES = [
    (r"from airflow\.operators\.python import",
     "from airflow.providers.standard.operators.python import"),
    (r"import airflow\.operators\.python",
     "import airflow.providers.standard.operators.python"),
    (r"from airflow\.operators\.bash import",
     "from airflow.providers.standard.operators.bash import"),
    (r"import airflow\.operators\.bash",
     "import airflow.providers.standard.operators.bash"),
    (r"from airflow\.models\.param import Param", "from airflow.sdk import Param"),
    (r"from airflow\.models import Param", "from airflow.sdk import Param"),
    (r"schedule_interval\s*=", "schedule="),
    (r"from airflow\.models\.dagbag import DagBag",
     "from airflow.dag_processing.dagbag import DagBag"),
]


def http(url, payload=None, timeout=30, attempts=3):
    """GET (payload None) or POST JSON. Returns (ok, data_or_note)."""
    body = None if payload is None else json.dumps(payload).encode("utf-8")
    last = ""
    for attempt in range(1, attempts + 1):
        req = urllib.request.Request(
            url, data=body, method="POST" if payload is not None else "GET",
            headers={"Content-Type": "application/json",
                     "Accept": "application/json", "Connection": "close"})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                raw = r.read()
            try:
                return True, json.loads(raw.decode("utf-8", "replace"))
            except ValueError:
                return True, {"raw": raw[:400].decode("utf-8", "replace")}
        except urllib.error.HTTPError as e:
            # Airflow answered: a 4xx/5xx is a fact, not a transport problem.
            detail = e.read()[:400].decode("utf-8", "replace")
            return False, "HTTP %d from %s: %s" % (e.code, url, detail)
        except Exception as e:  # reset, timeout, refused -- retried
            last = "%s: %s" % (type(e).__name__, e)
            if attempt < attempts:
                time.sleep(0.5 * attempt)
    return False, "%s (after %d attempts)" % (last, attempts)


def move_dag_kwargs(src, kwarg_names):
    """R1: pull `name=value` lines out of with DAG(...) into default_args.

    Returns (new_src, note). note is None when this file is not the DAG-call
    shape the rule knows how to edit -- guessing at arbitrary syntax would be
    worse than leaving the file for a human.
    """
    m = re.search(r"(with\s+DAG\()(.*?)(\)\s*as\s+\w+\s*:)", src, re.S)
    if not m:
        return src, "not a `with DAG(...)` block -- manual fix needed"
    inner = m.group(2)
    moved = []
    kept_lines = []
    for line in inner.split("\n"):
        stripped = line.strip().rstrip(",")
        km = re.match(r"^(\s*)(%s)\s*=\s*(.+)$" % "|".join(kwarg_names), line)
        if km and not stripped.startswith(("default_args", "kwargs")):
            moved.append((km.group(2), km.group(3).strip().rstrip(",")))
        else:
            kept_lines.append(line)
    if not moved:
        return src, "no movable kwargs found"
    new_inner = "\n".join(kept_lines)

    indent_m = re.search(r"\n(\s+)\w+\s*=", new_inner)
    indent = indent_m.group(1) if indent_m else "    "
    entries = ", ".join('"%s": %s' % (k, v) for k, v in moved)

    da = re.search(r"default_args\s*=\s*\{([^{}]*)\}", new_inner)
    if da:
        # single-line dict: merge in place
        existing = da.group(1).strip().rstrip(",")
        merged = (existing + ", " if existing else "") + \
            ", ".join('"%s": %s' % (k, v) for k, v in moved)
        new_inner = new_inner[:da.start()] + "default_args={" + merged + "}" + new_inner[da.end():]
    elif "default_args" in new_inner:
        return src, "default_args is multi-line -- manual fix needed"
    else:
        line = "%sdefault_args={%s}," % (indent, entries)
        new_inner = new_inner.rstrip("\n") + "\n" + line + "\n" + (" " * max(0, len(indent) - 4))

    return src[:m.start(2)] + new_inner + src[m.end(2):], \
        "moved %s into default_args" % ", ".join(k for k, _ in moved)


def rule_legacy(src):
    """R2: deprecated imports / schedule_interval, same as fix_dag_imports.ps1."""
    out = src
    for pat, rep in LEGACY_RULES:
        out = re.sub(pat, rep, out)
    if out != src and "from datetime import" not in out and "days_ago" in src:
        out = out.replace("from airflow.utils.dates import days_ago\n", "")
        out = "from datetime import datetime, timedelta\n" + out
        out = re.sub(r"days_ago\(\d+\)", "datetime(2026, 1, 1)", out)
    return out


def fix_file(path, stacktrace, apply, backup_dir):
    """Apply the rules the stacktrace proves are needed. Returns a report dict."""
    try:
        src = path.read_text(encoding="utf-8")
    except Exception as e:
        return {"file": path.name, "error": "read failed: %s" % e}
    orig = src
    rules = []

    if "DAG.__init__()" in stacktrace and "unexpected keyword argument" in stacktrace:
        names = set(re.findall(r"unexpected keyword argument '(\w+)'", stacktrace))
        # Move every removable kwarg whenever any of them is named. Airflow
        # raises on the first bad keyword it sees, so a trace mentioning
        # `retries` also hides a `retry_delay` a line below -- moving only the
        # named one turns one import error into the next (measured: fixing
        # retries= on the 26 watchdogs left 26 fresh `retry_delay` errors).
        movable = tuple(k for k in MOVABLE_KWARGS if k in names) or MOVABLE_KWARGS
        if any(k in names for k in MOVABLE_KWARGS):
            movable = MOVABLE_KWARGS
        src, note = move_dag_kwargs(src, movable)
        rules.append("dag_kwargs: " + (note or "no change"))

    fixed_src = rule_legacy(src)
    if fixed_src != src:
        rules.append("legacy_imports")
        src = fixed_src

    changed = src != orig
    if changed and apply:
        backup_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(path, backup_dir / path.name)
        path.write_text(src, encoding="utf-8", newline="")
    return {"file": path.name, "changed": changed,
            "applied": bool(changed and apply), "rules": rules}


def main(argv=None):
    ap = argparse.ArgumentParser(prog="airflow_fix_import_errors",
                                 description="Detect and really repair Airflow import errors.")
    ap.add_argument("--apply", action="store_true",
                    help="rewrite the files (default: dry run, report only)")
    ap.add_argument("--base", action="append", dest="bases",
                    help="api-server base URL, repeatable (default: $AIRFLOW_FIX_BASES or local)")
    ap.add_argument("--dags-dir", default=str(DAGS_DIR), help="folder the DAG files live in")
    ap.add_argument("--backup-dir", default=None,
                    help="where to put the pre-fix backups (default: <parent>/.dag_backups/importfix_<stamp>, "
                         "deliberately OUTSIDE the dags folder because Airflow parses subdirectories recursively "
                         "and a backup copy of a broken file inside dags/ becomes a fresh import error)")
    ap.add_argument("--wait", type=float, default=8.0,
                    help="seconds to wait after refresh before re-checking (default 8)")
    ap.add_argument("--json", action="store_true", help="machine-readable report on stdout")
    args = ap.parse_args(argv)

    bases = args.bases or [b.strip() for b in
                           os.environ.get("AIRFLOW_FIX_BASES", "").split(",") if b.strip()] \
        or DEFAULT_BASES
    dags_dir = Path(args.dags_dir)
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    if args.backup_dir:
        backup_dir = Path(args.backup_dir) / ("importfix_" + stamp)
    else:
        # Outside the dags folder: Airflow parses subdirectories recursively, so a
        # backup copy of a broken file left inside dags/ becomes a fresh import
        # error on the next parse cycle (measured: 26 real errors fixed, 52 more
        # appeared from dags/.backup_importfix_<stamp>/ itself).
        backup_dir = dags_dir.parent / ".dag_backups" / ("importfix_" + stamp)

    report = {"apply": args.apply, "dags_dir": str(dags_dir), "bases": [],
              "files": [], "refresh": [], "remaining": {}, "unreachable": []}

    # 1) gather errors from every base that answers
    errors_by_file = {}
    for base in bases:
        ok, data = http(base.rstrip("/") + "/api/v2/importErrors?limit=100")
        if not ok:
            report["bases"].append({"base": base, "error": data})
            report["unreachable"].append(base)
            continue
        errs = (data or {}).get("import_errors") or []
        report["bases"].append({"base": base, "errors": len(errs)})
        for e in errs:
            name = (e.get("filename") or "").split("/")[-1].split("\\")[-1]
            if name:
                errors_by_file.setdefault(name, e.get("stack_trace") or "")

    # 2) repair each broken file once (files are shared across installs)
    for name, trace in sorted(errors_by_file.items()):
        path = dags_dir / name
        if not path.exists():
            report["files"].append({"file": name, "error": "not found in %s" % dags_dir})
            continue
        report["files"].append(fix_file(path, trace, args.apply, backup_dir))

    # 3) make every reachable base re-read the folder
    if args.apply and any(f.get("applied") for f in report["files"]):
        for base in bases:
            if base in report["unreachable"]:
                continue
            ok, data = http(base.rstrip("/") + "/api/v2/dagSources/refresh", payload={})
            report["refresh"].append({"base": base, "ok": ok,
                                      "note": None if ok else str(data)})
        if args.wait > 0:
            time.sleep(args.wait)

    # 4) re-check each base and say what is left
    for base in bases:
        if base in report["unreachable"]:
            continue
        ok, data = http(base.rstrip("/") + "/api/v2/importErrors?limit=100")
        if not ok:
            report["remaining"][base] = "recheck failed: %s" % data
            continue
        left = [(e.get("filename") or "") for e in (data or {}).get("import_errors") or []]
        report["remaining"][base] = len(left)
        if left:
            report.setdefault("remaining_files", {})[base] = left

    remaining = [v for v in report["remaining"].values() if isinstance(v, int)]
    report["ok"] = (not remaining) or all(v == 0 for v in remaining)

    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        mode = "APPLY" if args.apply else "DRY RUN"
        print("import-error fixer (%s)" % mode)
        for b in report["bases"]:
            print("  base %s: %s" % (b["base"], b.get("error") or ("%d error(s)" % b["errors"])))
        for f in report["files"]:
            state = "WOULD FIX" if f.get("changed") and not args.apply else \
                    ("fixed" if f.get("applied") else ("unchanged" if not f.get("error") else f["error"]))
            print("  %-42s %-10s %s" % (f["file"], state, "; ".join(f.get("rules") or [])))
        for r in report["refresh"]:
            print("  refresh %s: %s" % (r["base"], "ok" if r["ok"] else r["note"]))
        for base, n in report["remaining"].items():
            print("  remaining at %s: %s" % (base, n))
        if not args.apply and any(f.get("changed") for f in report["files"]):
            print("  (dry run -- re-run with --apply to write the fixes)")
    return 0 if report["ok"] else 3


if __name__ == "__main__":
    sys.exit(main())
