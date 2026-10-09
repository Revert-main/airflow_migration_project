"""Watch the Ubuntu file-change log and act on it from the Airflow side.

Why two watchers: `localsync watch` on the Ubuntu box reacts to a file change
within three seconds and lives on that machine's clock. This one is the
independent path -- every five minutes it asks the same service what has
changed since, and if there is work it has not done yet, it does a repair pass.
If the watcher on the Ubuntu box stops saving state (crashed, killed, disk
full), the change log stops moving while the files keep changing, and this run
is the thing that notices.

It is deliberately quiet when there is nothing to do: a task that prints
"no changes" and passes is worth reading, a task that fails to say the same
thing is noise. Nothing here fails unless the service itself cannot be reached.
"""

from __future__ import annotations

import datetime
import sys
from pathlib import Path

from airflow.sdk import dag, task
from airflow.task.trigger_rule import TriggerRule

sys.path.insert(0, str(Path(__file__).resolve().parent))
from infinity_summary import FAIL, PASS, WARN, summarise, verdict
from localsync_client import call, needs_work


@dag(
    dag_id="local_change_watch",
    schedule="*/5 * * * *",
    start_date=datetime.datetime(2026, 1, 1),
    catchup=False,
    max_active_runs=1,
    tags=["localsync", "ubuntu", "sync", "watch"],
    default_args={"owner": "sarah_ai", "retries": 3,
                  "retry_delay": datetime.timedelta(minutes=2)},
    doc_md="""## local_change_watch

Five-minute poll of the localsync change log on the Ubuntu box:
`GET /status` for what changed, `POST /sync` when something is waiting.
Quiet and passing when there is nothing to do.
""",
)
def local_change_watch():
    @task
    def poll() -> dict:
        """What has changed, and is any of it still waiting to be applied."""
        status = call("/status")
        needed, reasons = needs_work(status)
        watch = status.get("watch") or {}
        last = (watch.get("last") or [])
        for change in last:
            print("recent: %(file)s %(action)s -> %(detail)s" % {
                "file": change.get("file"), "action": change.get("action"),
                "detail": change.get("detail") or "-"})
        return {
            "ok": bool(status.get("ok")),
            "needed": needed,
            "reasons": reasons,
            "changes": watch.get("count") or 0,
            "last_change_at": watch.get("last_change_at"),
            "last_sync": status.get("at"),
            "dags": {k: (status.get("dags") or {}).get(k)
                     for k in ("push", "pull", "conflict")},
        }

    @task
    def apply(polled: dict) -> dict:
        """Repair only when poll() found something waiting."""
        if not polled.get("needed"):
            return {"action": "none"}
        print("applying: " + "; ".join(polled.get("reasons") or []))
        return call("/sync", method="POST")

    @task(trigger_rule=TriggerRule.ALL_DONE)
    def report(polled: dict, applied: dict) -> dict:
        """Verdict: unreachable is a failure, a quiet poll is a pass."""
        if not polled:
            raise RuntimeError("poll returned nothing -- localsync unreachable")

        dags = polled.get("dags") or {}
        conflicts = dags.get("conflict") or []
        changed = polled.get("changes") or 0
        did = applied.get("action") != "none"

        overall = verdict(
            PASS if polled.get("ok") else FAIL,
            WARN if conflicts else PASS,
        )
        notes = []
        if not polled.get("ok"):
            notes.append("localsync reports: "
                         + "; ".join(polled.get("reasons") or []))
        if conflicts:
            notes.append("conflicts are never auto-picked -- resolve with "
                         "python3 localsync.py dagdeploy --push|--pull <file>")
        if applied.get("action") == "none":
            notes.append(f"nothing waiting; change log has {changed} entr"
                         f"{'y' if changed == 1 else 'ies'}, last at "
                         f"{polled.get('last_change_at') or 'never'}")

        return summarise(
            "local_change_watch",
            f"change log entries: {changed}, repair: {applied.get('action')}",
            {
                "service reachable": PASS,
                "status ok": PASS if polled.get("ok") else "[FAIL]",
                "changes recorded": changed,
                "work waiting": "yes" if polled.get("needed") else "no",
                "repair applied": applied.get("action") or "-",
                "dag conflicts": f"[WARN] {len(conflicts)}" if conflicts else PASS,
            },
            overall,
            notes,
        )

    polled = poll()
    applied = apply(polled)
    report(polled, applied)


local_change_watch()
