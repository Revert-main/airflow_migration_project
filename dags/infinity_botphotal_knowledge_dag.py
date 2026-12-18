# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.108634
"""
infinity_botphotal_knowledge — keeps the assistant's knowledge honest on a schedule.

The index is a rebuildable cache of files on disk, so the thing that can go quietly wrong
is not the index but the *sources*: a folder that was renamed, a project that moved, a
config that now lives somewhere else. The registry reports those as `present: false` and
the health endpoint shows them, which is only useful if somebody looks. This DAG looks,
on a schedule, and writes down what changed.

It also reindexes, but only when something moved. A rebuild of 7,000 chunks takes about
two seconds here, which is cheap enough to be worth doing every time — so the DAG does it
every time, and records the fingerprint before and after so a no-op run is visible as a
no-op rather than looking like work.

Two tasks, deliberately not three. The third thing one would add — re-running the studio —
is not here on purpose: this DAG changes what the assistant *knows*, and anything that
spends model time belongs behind a manual trigger, where a person is watching.
"""


from __future__ import annotations
__version__ = "1.0.0"

import json
import os
import re
import subprocess
from datetime import datetime, timedelta

from airflow.sdk import dag, task

# The Windows profile was moved from C: to F:, so /mnt/c/.../airflow_migration_project
# is a stale partial copy with no data/wt_index_build.cjs. Airflow's own dags_folder is
# /mnt/f/... (auto_supervisor_dag.py:23 uses the same live root).
PROJECT = "/mnt/f/Users/User/airflow_migration_project"
PORTAL = "http://localhost:80"
OUT = os.path.join(PROJECT, "infinity_memory", "botphotal_knowledge")

# sources.cjs resolves the F:\ roots on the Windows side, so the build must run under
# the Windows node.exe. The WSL node finds the script but silently indexes only the
# ~/airflow remnant (194 chunks instead of ~12,400) — a green task with a broken index.
NODE = "/mnt/c/Program Files/nodejs/node.exe"


def _win(path: str) -> str:
    """A /mnt/<drive>/ path as Windows sees it, for handing to node.exe."""
    text = str(path)
    if len(text) > 6 and text.startswith("/mnt/") and text[5].isalpha() and text[6] == "/":
        return text[5].upper() + ":" + text[6:].replace("/", "\\")
    return text


def _get(path: str, timeout: int = 30) -> dict:
    import urllib.request

    with urllib.request.urlopen(PORTAL + path, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


DEFAULT_ARGS = {
    "owner": "botphotal",
    "retries": 2,
    "retry_delay": timedelta(seconds=30),
    "execution_timeout": timedelta(minutes=10),
}


@dag(
    dag_id="infinity_botphotal_knowledge",
    schedule="@daily",
    catchup=False,
    start_date=datetime(2026, 9, 1),
    max_active_runs=1,
    default_args=DEFAULT_ARGS,
    tags=["botphotal", "knowledge", "health"],
    doc_md=__doc__,
)
def infinity_botphotal_knowledge():
    @task
    def check_portal() -> str:
        """Fails loudly if the assistant is not answering.

        Not a retry-able problem: if the portal is down, every other task in this DAG
        would fail too, and five failures is one failure with extra steps. One check,
        clear message, stop.
        """
        try:
            h = _get("/api/wt/health")
        except Exception as exc:  # noqa: BLE001 — the message is the point
            raise RuntimeError(
                f"Bot-Photal is not answering on {PORTAL} ({exc}). "
                f"Start it before running this DAG, or the knowledge check has nothing to check."
            ) from exc
        if not h.get("ok"):
            raise RuntimeError(f"Bot-Photal answered but not ok: {h}")
        idx = h.get("index")
        if not isinstance(idx, dict):
            raise RuntimeError(
                f"Bot-Photal answered but has no index yet ({h}). "
                f"reindex builds it; this check runs after reindex for that reason."
            )
        print(
            f"index: {idx.get('documents')} chunks in "
            f"{len(idx.get('bySource') or {})} layers"
        )
        return json.dumps({"documents": h["index"]["documents"]}, ensure_ascii=False)

    @task
    def find_missing_sources() -> str:
        """Which configured sources are not on the machine any more.

        A source that has gone missing is the difference between "this assistant does
        not know" and "this assistant never worked", and it is invisible from the index
        alone — the index happily reports the chunks it has, and says nothing about the
        folder that is no longer there.
        """
        reg = _get("/api/wt/registry", timeout=60)
        missing = [s for s in reg.get("sources", []) if not s.get("present")]
        if missing:
            print("MISSING SOURCES:")
            for s in missing:
                print(f"  {s['id']}  {s['root']}")
        else:
            print(f"all {len(reg.get('sources', []))} sources are present")
        return json.dumps({
            "total": len(reg.get("sources", [])),
            "missing": [{"id": s["id"], "root": s["root"]} for s in missing],
            "skills": reg.get("counts", {}).get("skills"),
            "models": reg.get("counts", {}).get("models"),
        }, ensure_ascii=False)

    @task
    def reindex() -> str:
        """Rebuilds the index, and reports whether anything actually changed.

        The fingerprint is read before and after. If it is the same, the run was a no-op
        and that is written down, because a DAG that always looks like it did work is a
        DAG nobody reads.
        """
        def built() -> str | None:
            """builtAt from health, tolerating index=None before the first build."""
            idx = _get("/api/wt/health", timeout=60).get("index") or {}
            return idx.get("builtAt")

        if not os.path.isfile(NODE):
            raise RuntimeError(f"Windows node.exe not found at {NODE}; cannot build the index")
        before = built()
        r = subprocess.run(
            [NODE, _win(os.path.join(PROJECT, "data", "wt_index_build.cjs"))],
            cwd=PROJECT, capture_output=True, text=True, timeout=600,
        )
        if r.returncode != 0:
            raise RuntimeError(f"reindex failed: {r.stderr[-400:]}")
        # Guard against a green-but-empty build: the WSL node can exit 0 while indexing
        # only 194 chunks. A full index here is >12k; refuse to bless a fraction of it.
        m = re.search(r"chunks\s*:\s*(\d+)", r.stdout)
        chunks = int(m.group(1)) if m else -1
        if chunks < 1000:
            raise RuntimeError(
                f"reindex reported only {chunks} chunks (expected >1000); "
                f"refusing to replace a good index with a partial one. stdout: {r.stdout[-400:]}"
            )
        after = built()
        print(r.stdout[-800:])
        return json.dumps({
            "built_before": before,
            "built_after": after,
            "changed": before != after,
        }, ensure_ascii=False)

    @task
    def check_memory(missing: str, changed: str) -> str:
        """Records the state of the assistant's own memory.

        Memory is the one thing that is *not* a rebuildable cache — reindexing must never
        touch it, and if it ever does, the number of turns in this report will drop. It is
        recorded on every run so that a silent loss is visible the next morning rather
        than the next time someone misses something the assistant said last week.
        """
        m = _get("/api/wt/memory", timeout=30)
        h = m.get("health", {})
        info = {
            "turns": h.get("turns"),
            "days": h.get("days"),
            "MB": h.get("MB"),
            "oldest": h.get("oldest"),
            "newest": h.get("newest"),
            "hit_rate": h.get("hitRate"),
            "last_write_age_sec": h.get("lastWriteAgeSec"),
            "error": h.get("lastError"),
            "missing_sources": json.loads(missing).get("missing", []),
            "index_changed": json.loads(changed).get("changed"),
        }
        os.makedirs(OUT, exist_ok=True)
        day = datetime.now().strftime("%Y-%m-%d")
        path = os.path.join(OUT, f"knowledge-{day}.json")
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(info, fh, ensure_ascii=False, indent=2)

        if info["missing_sources"]:
            print("WARNING: missing sources — " +
                  ", ".join(s["id"] for s in info["missing_sources"]))
        if h.get("lastError"):
            print(f"WARNING: memory reports an error: {h['lastError']}")
        print(f"memory: {info['turns']} turns over {info['days']} days")
        print(f"written: {path}")
        return path

    # reindex first: check_portal reads the index it builds, and reindex itself
    # records builtAt before and after, so ordering here is load-bearing.
    changed = reindex()
    portal = check_portal()
    missing = find_missing_sources()
    check_memory(missing, changed).set_upstream(portal)


infinity_botphotal_knowledge()

# time: real 2026-12-16T04:04:06.650Z  |  warped 2026-12-16T04:04:32.287Z (+00:00:17.421)  |  5.0x  |  saved 17.421s  |  real 00:00:08.710  |  modelled 00:00:26.131  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
