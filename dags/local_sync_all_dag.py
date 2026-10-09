"""Full localsync pass: status, repair what is broken, then prove it is not.

Why this exists: the Ubuntu box already watches its own files every three
seconds and fixes itself (localsync.py `watch`), so this DAG is not the thing
that does the work -- it is the second opinion that runs on a different machine
and a different clock. If the watcher dies, the port-80 mirror never gets
reopened, or a page-fix module stops being served, this run fails instead of
everybody finding out the next time they open a page.

What "repair" means, and why a DAG is allowed to do it: restarting a local
systemd unit on the Ubuntu box, or writing a DAG file to the Windows folder
when the repo copy is the newer side. Both are done through localsync's own
`/sync`, which prints what it changed; nothing here reaches past that endpoint.

Note for whoever reads a failed run: while the Airflow scheduler is unhealthy,
this DAG -- like every other scheduled DAG -- is not running at all. Runs that
appear are rows waiting for a scheduler.
"""

from __future__ import annotations

import datetime
import sys
from pathlib import Path

from airflow.sdk import dag, task
from airflow.task.trigger_rule import TriggerRule

sys.path.insert(0, str(Path(__file__).resolve().parent))
from infinity_summary import FAIL, PASS, WARN, summarise, verdict
from localsync_client import call, needs_work as _needs_work


@dag(
    dag_id="local_sync_all",
    schedule="*/30 * * * *",
    start_date=datetime.datetime(2026, 1, 1),
    catchup=False,
    max_active_runs=1,
    tags=["localsync", "ubuntu", "sync", "monitoring"],
    default_args={"owner": "sarah_ai", "retries": 2,
                  "retry_delay": datetime.timedelta(minutes=3)},
    doc_md="""## local_sync_all

Every 30 minutes: ask the Ubuntu sync service what state it is in, hand it a
repair pass if anything is wrong, then ask again and fail the run if the
service still reports a problem. Endpoints: `GET /status`, `POST /sync`.
""",
)
def local_sync_all():
    @task
    def read_status() -> dict:
        """What the sync service sees right now (read-only)."""
        return call("/status")

    @task
    def repair_if_needed(status: dict) -> dict:
        """POST /sync only when the status gives a reason to."""
        needed, reasons = _needs_work(status)
        if not needed:
            return {"action": "none", "reasons": []}
        print("repairing: " + "; ".join(reasons))
        return call("/sync", method="POST")

    @task(trigger_rule=TriggerRule.ALL_DONE)
    def verify(status: dict, repair: dict) -> dict:
        """Ask again after the repair. A service that is still broken fails here."""
        after = call("/status")
        if not after.get("ok"):
            bad = [f"{r.get('name')}={r.get('state')}"
                   for r in after.get("locals") or [] if not r.get("ok")]
            raise RuntimeError(
                "localsync still reports a problem after repair: "
                + ", ".join(bad)
                + ". Run `python3 localsync.py check` on the Ubuntu box."
            )
        dags = after.get("dags") or {}
        if dags.get("conflict"):
            print("conflicts left for a human (by design): "
                  + ", ".join(c.get("file", "?") for c in dags["conflict"]))
        return {"ok": True, "repairs": repair.get("repairs") or [],
                "pushed": (repair.get("dags") or {}).get("pushed") or []}

    @task(trigger_rule=TriggerRule.ALL_DONE)
    def report(status: dict, repair: dict, verified: dict | None) -> dict:
        """One verdict block: what was wrong, what was done, what remains."""
        after = verified or {}
        dags = status.get("dags") or {}
        units = status.get("units") or {}
        needed, reasons = _needs_work(status)
        units_down = [n for n, i in units.items()
                      if i.get("exists") and i.get("active") != "active"]
        locals_ok = all(r.get("ok") for r in status.get("locals") or [])
        conflicts = dags.get("conflict") or []
        verified_ok = bool(after.get("ok"))

        overall = verdict(
            PASS if locals_ok else FAIL,
            PASS if verified_ok else FAIL,
            WARN if conflicts else PASS,
        )
        notes = []
        if reasons:
            notes.append("found: " + "; ".join(reasons))
        if conflicts:
            notes.append("resolve on the Ubuntu box with "
                         "python3 localsync.py dagdeploy --push|--pull <file>")
        if units_down:
            notes.append("unit(s) not active: " + ", ".join(units_down))
        if repair.get("action") == "none":
            notes.append("nothing to repair this run")

        return summarise(
            "local_sync_all",
            f"localsync status on {status.get('at', '?')}",
            {
                "service reachable": PASS if status else FAIL,
                "all locals serving fixes": PASS if locals_ok else "[FAIL] see status",
                "marker parity": PASS if (status.get("marker_parity") or {}).get("ok")
                                 else "[FAIL] mirrors disagree",
                "repair needed": "yes" if needed else "no",
                "repairs applied": len(after.get("repairs") or []),
                "dag files pushed": len((repair.get("dags") or {}).get("pushed") or []),
                "dag conflicts": f"[WARN] {len(conflicts)}" if conflicts else PASS,
                "verified after repair": PASS if verified_ok else "[FAIL]",
            },
            overall,
            notes,
        )

    status = read_status()
    repair = repair_if_needed(status)
    verified = verify(status, repair)
    report(status, repair, verified)


local_sync_all()
