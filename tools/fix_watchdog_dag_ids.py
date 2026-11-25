"""Make every generated watchdog's dag_id match its own file name.

Measured 2026-11-10: 25 of the 33 stale dag rows in the Airflow metadata
database were named watchdog_watchdog_<something>, and every one of them had
a .py file still sitting in dags/ -- under the OTHER name. The generator in
chocolate_server/server.cjs built the file name from the target's name and
the dag_id by prepending "watchdog_" a second time, so a target that was
already called watchdog_X got the file watchdog_watchdog_X.py holding the
dag_id "watchdog_watchdog_X", while a plain target X got watchdog_X.py
holding "watchdog_X". The file and the dag_id disagreed.

That is not cosmetic. Airflow's metadata database keys a DAG by its dag_id,
and the staleness check compares the dag_id against the file on disk, so a
DAG whose id does not match its file looks exactly like a DAG whose file was
deleted -- permanently. The rows then sit there as "orphans" that no tool can
resolve, and the guard reports them forever.

This tool rewrites the dag_id inside the generated files so it equals the
file's own base name. It is deliberately narrow:

  * only files named watchdog_*.py;
  * only the single dag_id="..." line;
  * only when the dag_id does not already match the file name;
  * the original is copied to a backup directory first, and the rewritten
    file is compiled before it replaces the original.

Run it from Windows:
    .venv\Scripts\python.exe tools\fix_watchdog_dag_ids.py          (report only)
    .venv\Scripts\python.exe tools/fix_watchdog_dag_ids.py --apply  (write)
"""
from __future__ import annotations

import argparse
import ast
import json
import re
import shutil
import sys
from pathlib import Path

PROJECT = Path(r"F:\Users\User\airflow_migration_project")
DAGS = PROJECT / "dags"
BACKUP = PROJECT / ".dag_backups" / "watchdog_dag_id_fix"

DAG_ID_RE = re.compile(r'^\s*dag_id\s*=\s*["\'](?P<id>[^"\']+)["\']', re.M)


def fix_file(path: Path, apply: bool) -> dict:
    """Make path's dag_id equal its own base name. Returns a report."""
    out = {"file": path.name, "changed": False, "from": None, "to": None}
    try:
        src = path.read_text(encoding="utf-8")
    except OSError as exc:
        out["error"] = "read failed: %s" % exc
        return out
    m = DAG_ID_RE.search(src)
    if not m:
        out["note"] = "no dag_id line"
        return out
    current = m.group("id")
    wanted = path.stem
    out["from"], out["to"] = current, wanted
    if current == wanted:
        out["note"] = "already matches"
        return out
    fixed = src[:m.start()] + 'dag_id="%s"' % wanted + src[m.end():]
    try:
        ast.parse(fixed)
    except SyntaxError as exc:
        out["error"] = "the rewritten file does not parse: %s" % exc
        return out
    out["changed"] = True
    if not apply:
        out["note"] = "dry run"
        return out
    BACKUP.mkdir(parents=True, exist_ok=True)
    shutil.copy2(path, BACKUP / path.name)
    path.write_text(fixed, encoding="utf-8", newline="")
    out["backup"] = str(BACKUP / path.name)
    out["note"] = "rewritten"
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Make watchdog dag_ids match their file names.")
    ap.add_argument("--apply", action="store_true", help="write the change (default: report only)")
    ap.add_argument("--json", action="store_true", help="machine-readable report on stdout")
    args = ap.parse_args(argv)

    files = sorted(DAGS.glob("watchdog_*.py"))
    reports = [fix_file(p, args.apply) for p in files]
    changed = [r for r in reports if r.get("changed")]
    skipped = [r for r in reports if not r.get("changed")]

    if args.json:
        print(json.dumps({"checked": len(reports), "changed": len(changed),
                          "reports": reports}, indent=2, ensure_ascii=False))
    else:
        print("watchdog files checked: %d" % len(reports))
        for r in changed:
            print("  %-52s %s -> %s%s" % (r["file"], r["from"], r["to"],
                                           "  (written)" if args.apply else "  (dry run)"))
        for r in skipped:
            if r.get("error"):
                print("  ERROR %s: %s" % (r["file"], r["error"]))
        print("unchanged: %d   to change: %d%s"
              % (len(skipped), len(changed), "" if args.apply else "   (dry run)"))
    return 0 if not any(r.get("error") for r in reports) else 1


if __name__ == "__main__":
    sys.exit(main())
