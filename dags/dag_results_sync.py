# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.098975
"""DAG results sync: publish each DAG's own work file for the results page.

Every DAG in this project writes its result somewhere under deploy_out/. The
showcase has always published its reports to pages/showcase/ so the browser
could read them, but nothing did that for the other DAGs: the schedule DAG
wrote a table per run and nobody could see it, so the work looked like it
never happened.

This DAG does the publishing for all of them, from one registry
(pages/dag-results/registry.json). Each entry names a DAG, the work file it
writes, and where that file is published. A DAG with no entry has no visible
result -- which is the point: the gap shows up instead of hiding.

Idempotent: a copy plus a JSON write. Nothing here decides what a DAG should
report; it only puts what the DAG already wrote where the page can read it.

Run on demand and daily at 20:15 Bangkok (13:15 UTC).
"""
from __future__ import annotations
from zoneinfo import ZoneInfo

import datetime as dt
import json
import shutil
from pathlib import Path

from airflow.sdk import dag, task

# The project root, found by looking for the project itself rather than
# trusting __file__.
#
# Path(__file__).resolve().parent.parent is the obvious way and it is what
# the other DAGs here use -- but it breaks when the task runner imports the
# module with a relative __file__ (measured 2026-11-11: PROJECT_ROOT came
# out as "/" and the run died on PermissionError '/pages'). The candidates
# are tried in order and the first one that actually holds the project
# wins, so a wrong __file__ cannot point the DAG at the filesystem root.
_ROOT_CANDIDATES = (
    # The project moved C: -> F:; the /mnt/c copy is a stale read-only
    # fragment (measured 2026-12-10) that would still pass the pages+dags
    # check, so F: must come first.
    Path("/mnt/f/Users/User/airflow_migration_project"),
    Path("/mnt/c/Users/User/airflow_migration_project"),
    Path("/home/this-project"),
)


def _project_root() -> Path:
    """The project root: the first candidate that holds pages/ and dags/."""
    # A __file__ that resolves inside the project is the best evidence.
    try:
        here = Path(__file__).resolve()
        for cand in (here.parent.parent, *here.parents):
            if (cand / "dags").is_dir() and (cand / "pages").is_dir():
                return cand
    except Exception:
        pass
    for cand in _ROOT_CANDIDATES:
        if (cand / "dags").is_dir() and (cand / "pages").is_dir():
            return cand
    raise RuntimeError(
        "cannot find the project root (looked in %s); the DAG needs the "
        "project folder with dags/ and pages/" % ", ".join(str(c) for c in _ROOT_CANDIDATES)
    )


PROJECT_ROOT = _project_root()
DST = PROJECT_ROOT / "pages" / "dag-results"
REGISTRY = DST / "registry.json"
BANGKOK = ZoneInfo("Asia/Bangkok")

# Where the per-run tables of the schedule DAG live. The registry names the
# work file with a <run_id> placeholder because that DAG writes one folder
# per run; the newest folder is what the results page shows.
PS_RUNS = PROJECT_ROOT / "deploy_out" / "ps_runs"


def _latest_run_dir() -> Path | None:
    """The newest run folder of the schedule DAG, or None."""
    if not PS_RUNS.is_dir():
        return None
    folders = [p for p in PS_RUNS.iterdir() if p.is_dir() and (p / "schedule_table.json").exists()]
    if not folders:
        return None
    return max(folders, key=lambda p: p.name)


@dag(
    dag_id="dag_results_sync",
    schedule="15 20 * * *",
    start_date=dt.datetime(2026, 1, 1, tzinfo=BANGKOK),
    catchup=False,
    max_active_runs=1,
    tags=["dag-results", "sync", "publish"],
    doc_md="""## dag_results_sync

Publishes the work file of every DAG listed in pages/dag-results/registry.json
so the results page can read it. The registry is the one place that says
which DAG writes what and where it is published; adding a DAG means adding
an entry, not changing this file.

Idempotent. Daily 20:15 Bangkok (13:15 UTC).
""",
)
def dag_results_sync() -> None:

    @task
    def publish() -> dict:
        """Copy every registered work file to its published path."""
        if not REGISTRY.exists():
            raise FileNotFoundError(f"registry missing: {REGISTRY}")
        reg = json.loads(REGISTRY.read_text(encoding="utf-8"))
        copied: list[str] = []
        missing: list[str] = []
        for entry in reg.get("dags", []):
            published = entry.get("published")
            work = entry.get("work_file")
            if not published or not work:
                missing.append(entry.get("dag_id", "?"))
                continue
            # The schedule DAG writes one folder per run; the newest is the
            # one worth publishing.
            if "<run_id>" in work:
                newest = _latest_run_dir()
                if newest is None:
                    missing.append(entry.get("dag_id", "?"))
                    continue
                work = work.replace("<run_id>", newest.name)
            # The registry names files as they are served: /pages/... . That
            # leading slash is a URL root, not the filesystem root, so the
            # project folder is prepended by hand. Path / "/pages/..." would
            # resolve to /pages and try to create it at the filesystem root
            # (measured 2026-11-11: PermissionError '/pages').
            src = PROJECT_ROOT / work.lstrip("/")
            if not src.exists():
                missing.append(entry.get("dag_id", "?"))
                continue
            dst = PROJECT_ROOT / published.lstrip("/")
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst)
            copied.append(published)
        print(f"published {len(copied)} file(s); missing {len(missing)}")
        return {"copied": copied, "missing": missing}

    @task
    def stamp(sync: dict) -> dict:
        """Write the publish time into the registry the page reads."""
        reg = json.loads(REGISTRY.read_text(encoding="utf-8"))
        reg["generated_at"] = (dt.datetime.now(dt.timezone.utc)
                               .replace(microsecond=0).isoformat().replace("+00:00", "Z"))
        reg["published_count"] = len(sync.get("copied", []))
        reg["missing"] = sync.get("missing", [])
        REGISTRY.write_text(json.dumps(reg, indent=2, ensure_ascii=False) + "\n",
                            encoding="utf-8")
        return {"published": len(sync.get("copied", [])), "missing": len(sync.get("missing", []))}

    s = publish()
    stamp(s)


dag_results_sync()
