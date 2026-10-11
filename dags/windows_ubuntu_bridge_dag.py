"""Keep the DAG code in the repo on Ubuntu and the DAG folder on Windows in step.

Two paths move a DAG file, and they are deliberately different speeds:

    localsync watch (Ubuntu)   reacts in ~3 seconds when a repo file changes
    this DAG                   every 30 minutes, as a second opinion

This run does the diff, pushes whatever the repo side owns, then reads the
Airflow api-server back to make sure nothing that was pushed fails to import.
A DAG file that lands and breaks the import is worse than a file that never
lands: it takes other DAGs' runs with it while the dag-processor reports the
error. So the import check polls -- the dag-processor only sees a new file on
its next pass -- and it fails loudly rather than reporting a green run.

Conflicts are never resolved here. If both sides of a file changed, the file is
left alone and the run ends WARN with the command that resolves it, because the
machine cannot know which side the author meant.
"""

from __future__ import annotations

import datetime
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

from airflow.sdk import dag, task
from airflow.task.trigger_rule import TriggerRule

sys.path.insert(0, str(Path(__file__).resolve().parent))
from infinity_summary import FAIL, PASS, WARN, summarise, verdict
from localsync_client import call

# Inside this WSL distro the api-server listens on localhost:8091, so a task
# can read the real metadata -- the same endpoint infinity_wsl_health uses.
AIRFLOW_API = os.environ.get("AIRFLOW_API_BASE",
                             "http://127.0.0.1:8091").rstrip("/") + "/api/v2"
IMPORT_POLL_ATTEMPTS = 6
IMPORT_POLL_DELAY = 7


def _airflow(path: str, timeout: int = 20, tries: int = 4):
    """GET from the local api-server. Raises with the body on any non-2xx.

    A dropped connection is retried; an HTTP status is not. Measured
    2026-10-07: 2 of 20 fresh sockets to this endpoint were reset by the peer.
    Every poll here opens a new socket (Connection: close), so a single
    `import_errors` poll had a real chance of dying on a blip and burning a
    whole retry with `retries: 2` to spare. A reset arrives as a bare
    ConnectionResetError, which is an OSError and not a URLError, so the
    handler below caught it only on the retry -- the task log showed the
    exception with none of this function's context on it.
    """
    last = None
    for attempt in range(1, tries + 1):
        req = urllib.request.Request(AIRFLOW_API + path,
                                     headers={"Connection": "close"})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return json.loads(r.read() or b"null")
        except urllib.error.HTTPError as e:
            # The server answered. That is an answer, not a blip -- retrying a
            # 4xx just spends the budget and hides the real message.
            raise RuntimeError(f"GET {path} -> HTTP {e.code}: "
                               f"{e.read()[:300].decode('utf-8', 'replace')}") from e
        except (urllib.error.URLError, OSError) as e:
            last = e
            if attempt < tries:
                print(f"GET {path} attempt {attempt}/{tries} lost the "
                      f"connection ({e}); retrying")
                time.sleep(2 * attempt)
    raise RuntimeError(f"cannot reach the local api-server at "
                       f"{AIRFLOW_API} after {tries} attempts ({last})") from last


def _import_errors() -> dict:
    """Current import errors, so a caller can poll until they settle."""
    data = _airflow("/importErrors") or {}
    errors = data.get("import_errors") or []
    return {
        "total": data.get("total_entries", len(errors)),
        "files": [(e.get("filename") or e.get("relative_fileloc") or "?")
                  for e in errors],
        "messages": [(e.get("stack_trace") or "").strip().splitlines()[-1][:200]
                     for e in errors],
    }


@dag(
    dag_id="windows_ubuntu_bridge",
    schedule="*/30 * * * *",
    start_date=datetime.datetime(2026, 1, 1),
    catchup=False,
    max_active_runs=1,
    tags=["localsync", "sync", "dags", "windows"],
    default_args={"owner": "sarah_ai", "retries": 2,
                  "retry_delay": datetime.timedelta(minutes=3)},
    doc_md="""## windows_ubuntu_bridge

Diff the repo copy of `dags/` (Ubuntu) against the folder Airflow on Windows
reads, deploy the side that is newer, then poll the api-server until it has
re-parsed the folder and fail if any file stopped importing.

Endpoints: `GET /dagdiff`, `POST /dagdeploy` on the Ubuntu sync service.
""",
)
def windows_ubuntu_bridge():
    @task
    def dag_diff() -> dict:
        """Which side of every file is newer. Read-only."""
        diff = call("/dagdiff")
        for name in diff.get("push") or []:
            print(f"repo is newer -> {name}")
        for name in diff.get("pull") or []:
            print(f"windows is newer -> {name}")
        for c in diff.get("conflict") or []:
            print(f"CONFLICT {c.get('file')}: {c.get('why')}")
        if not (diff.get("push") or diff.get("pull") or diff.get("conflict")):
            print(f"in step already: {len(diff.get('identical') or [])} file(s) "
                  f"identical, {diff.get('remote_count', 0)} on the Windows side")
        return diff

    @task
    def deploy(diff: dict) -> dict:
        """Push what the repo owns. Conflicts are reported, never decided."""
        if not diff.get("push"):
            return {"action": "none", "pushed": [], "conflicts":
                    diff.get("conflict") or []}
        print(f"deploying: {', '.join(diff['push'])}")
        return call("/dagdeploy", method="POST")

    @task(trigger_rule=TriggerRule.ALL_DONE)
    def import_errors(deployed: dict) -> dict:
        """Poll the api-server until the processor has seen the folder.

        A file that was just written is not an import error yet -- the
        dag-processor reads the folder on its own pass, so an error in a file
        written seconds ago would otherwise be missed and the run would go
        green. Nothing was pushed means nothing to wait for.
        """
        pushed = (deployed or {}).get("pushed") or []
        seen = _import_errors()
        if pushed:
            for attempt in range(1, IMPORT_POLL_ATTEMPTS + 1):
                if seen["total"]:
                    break
                time.sleep(IMPORT_POLL_DELAY)
                seen = _import_errors()
                print(f"after {attempt * IMPORT_POLL_DELAY}s: "
                      f"{seen['total']} import error(s)")
        if seen["total"]:
            detail = "; ".join(f"{f}: {m}" for f, m in
                               zip(seen["files"], seen["messages"]))
            raise RuntimeError(
                f"{seen['total']} DAG file(s) stopped importing after deploy: "
                f"{detail}. On the Ubuntu box, put the previous copy back with "
                f"`python3 localsync.py dagdeploy --pull <file>` and re-read "
                f"the conflict report first."
            )
        return {"total": 0, "files": [], "waited": bool(pushed)}

    @task(trigger_rule=TriggerRule.ALL_DONE)
    def report(diff: dict, deployed: dict, errors: dict | None) -> dict:
        """Verdict: conflicts are WARN, a broken import is FAIL."""
        conflicts = diff.get("conflict") or []
        pushed = (deployed or {}).get("pushed") or []
        readable = bool(diff)
        if errors is None:
            # The check never produced a result: it failed, or a task above it
            # did. Passing on that is only safe when nothing was written.
            imported_ok = not pushed
        else:
            imported_ok = errors.get("total", 0) == 0

        overall = verdict(
            PASS if readable else FAIL,
            PASS if imported_ok else FAIL,
            WARN if conflicts else PASS,
            WARN if errors is None else PASS,
        )
        notes = []
        if conflicts:
            notes.append("resolve with: python3 localsync.py dagdeploy "
                         "--push|--pull <file>  (both sides changed -- "
                         "reading them first is the point)")
        if not pushed:
            notes.append("nothing to deploy this run")
        if errors is None:
            notes.append("import check produced no result -- see the task log "
                         "of import_errors")

        return summarise(
            "windows_ubuntu_bridge",
            f"deployed {len(pushed)} file(s); "
            f"{diff.get('remote_count', 0)} file(s) on the Windows side",
            {
                "repo files": len(diff.get("repo") or []),
                "windows files": diff.get("remote_count", 0),
                "identical": len(diff.get("identical") or []),
                "waiting to push": len(diff.get("push") or []),
                "waiting to pull": len(diff.get("pull") or []),
                "conflicts": f"[WARN] {len(conflicts)}" if conflicts else PASS,
                "pushed this run": ", ".join(pushed) or "-",
                "import errors": PASS if imported_ok else "[FAIL]",
            },
            overall,
            notes,
        )

    diff = dag_diff()
    deployed = deploy(diff)
    errors = import_errors(deployed)
    report(diff, deployed, errors)


windows_ubuntu_bridge()
