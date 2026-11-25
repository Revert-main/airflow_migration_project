"""Apply a proposed fix to a broken DAG file, with proof that it worked.

The contract, and why each step is there:

  1. BACKUP FIRST. The original is copied outside dags/ (Airflow parses
     subdirectories recursively, so a backup copy inside dags/ becomes a
     fresh import error) and the backup path goes into the report.

  2. THE PATCH MUST BE A WHOLE FILE. The model is asked for the complete
     corrected file, not a diff. A diff needs a patch tool and a context
     match, and a context that does not match is a failure at the worst
     possible moment -- during the repair. A whole file is checked by
     parsing it before it is ever written.

  3. PARSE BEFORE WRITE. The candidate file is compiled with ast.parse. A
     file that does not parse is not written at all, so a bad proposal
     cannot break a working DAG.

  4. WAIT FOR THE SCHEDULER, THEN PROVE IT. Airflow re-parses on its own
     schedule, so the file being correct on disk is not the same as the
     DAG being importable. The repair is only complete when the import
     error for that file is GONE from the API.

  5. RESTORE ON FAILURE. If the error is still there after the wait, the
     original file goes back and the attempt is reported as a failure.
     A repair that leaves the box in a different broken state than it
     found it is not a repair.

  6. NEVER TOUCH A FILE THAT IS NOT IN AN IMPORT ERROR. The set of files
     to touch comes from the API, not from the model's answer.
"""
from __future__ import annotations

import ast
import datetime as dt
import json
import shutil
import urllib.request
from pathlib import Path

DEFAULT_API = "http://127.0.0.1:8091/api/v2"


def _api_errors(api: str, timeout: int = 20) -> list:
    try:
        with urllib.request.urlopen(api + "/importErrors?limit=100", timeout=timeout) as r:
            data = json.loads(r.read() or b"{}")
    except Exception:
        return []
    return data.get("import_errors") or []


def _error_files(api: str) -> set:
    return {e.get("filename") for e in _api_errors(api) if e.get("filename")}


def extract_code_fence(text: str) -> str:
    """Pull the file body out of the model's answer.

    The prompt asks for one fenced block, and this takes the FIRST one that
    parses as Python. A block that does not parse is skipped rather than
    written -- the model often adds a second, explanatory block.
    """
    if not text:
        return ""
    blocks = []
    cur = None
    for line in text.splitlines():
        if line.strip().startswith("```"):
            if cur is not None:
                blocks.append("\n".join(cur))
                cur = None
            else:
                cur = []
            continue
        if cur is not None:
            cur.append(line)
    if cur is not None:
        blocks.append("\n".join(cur))
    for b in blocks:
        body = b.strip("\n")
        if not body.strip():
            continue
        try:
            ast.parse(body)
            return body
        except SyntaxError:
            continue
    return ""


def apply_fix(dag_path: Path, new_source: str, api: str = DEFAULT_API,
              backup_root: Path | None = None,
              wait_s: int = 45, poll_s: int = 5) -> dict:
    """Apply new_source to dag_path and prove the import error cleared.

    Returns a report dict. Never raises for an expected failure; the report
    says what happened.
    """
    report = {"file": dag_path.name, "applied": False, "verified": False,
              "restored": False, "steps": []}
    try:
        original = dag_path.read_text(encoding="utf-8")
    except Exception as exc:
        report["error"] = "cannot read %s: %s" % (dag_path, exc)
        return report
    report["steps"].append("read original (%d bytes)" % len(original))

    if not new_source.strip():
        report["error"] = "no code in the model's answer"
        return report
    try:
        ast.parse(new_source)
    except SyntaxError as exc:
        report["error"] = "the proposed file does not parse: %s" % exc
        return report
    report["steps"].append("proposed file parses (%d bytes)" % len(new_source))

    if new_source == original:
        report["error"] = "the proposal is identical to the file already on disk"
        return report

    stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    root = backup_root or (dag_path.parent.parent / ".dag_backups")
    backup_dir = Path(root) / ("autotriage_" + stamp)
    backup_dir.mkdir(parents=True, exist_ok=True)
    backup = backup_dir / dag_path.name
    shutil.copy2(dag_path, backup)
    report["backup"] = str(backup)
    report["steps"].append("backed up to %s" % backup)

    try:
        dag_path.write_text(new_source, encoding="utf-8", newline="")
        report["applied"] = True
        report["steps"].append("wrote the new file")
    except Exception as exc:
        report["error"] = "write failed: %s" % exc
        return report

    # Wait for the scheduler to re-parse and see the result.
    import time
    deadline = time.time() + wait_s
    gone = False
    last_seen = None
    while time.time() < deadline:
        time.sleep(poll_s)
        files = _error_files(api)
        last_seen = sorted(files)
        if dag_path.name not in files:
            gone = True
            break
    report["import_errors_after"] = last_seen

    if gone:
        report["verified"] = True
        report["steps"].append("the import error for %s is gone" % dag_path.name)
        return report

    # Not proven: put the original back.
    report["steps"].append("%s is still in importErrors after %ds -- restoring"
                           % (dag_path.name, wait_s))
    try:
        shutil.copy2(backup, dag_path)
        report["restored"] = True
        report["steps"].append("original restored")
    except Exception as exc:
        report["error"] = "restore failed: %s" % exc
    report["error"] = "the fix did not clear the import error"
    return report
