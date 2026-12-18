"""Desk patch v2, both machines.

1. desk_dags(): read the four eurlex watches directly (one /dags call + one
   dagRuns call per watch, fanned out) instead of airflowview.status(), which
   reads all 63 dags and measured 5.4s alone / past the 8s route budget through
   the server -- the route answered with the deadline note, never the desk.
2. t_desk_trigger(): _call_route passes parse_qs values as lists, so
   ?verb=trigger arrived as ["trigger"] and was handed to admin_action as a
   list. Unwrap the way t_tree._one does.

Idempotent: skips a file that already carries the marker.
Usage: python desk_patch2.py <path-to-whatisthis_web.py>
"""
import os
import shutil
import sys

NEW_DESK_DAGS = '''def desk_dags():
    """The EUR-Lex watches the desk shows, read from the Airflow that runs the
    eurlex dags.

    The four watches are read directly -- one /dags call, then one dagRuns call
    per watch fanned out across threads -- and not through airflowview.status():
    status() reads every dag in the install (63 on 2026-11-15), each with its
    own dagRuns round trip, measured 5.4s by itself and past this route's 8s
    budget once it went through the server, so the desk answered with the
    deadline note instead of the desk. Same fields, four dags' worth of work,
    about a second.
    """
    import urllib.parse
    from concurrent.futures import ThreadPoolExecutor

    out = {"ok": False, "error": "airflow view unavailable on this host",
           "watches": []}
    if airflowview is None:
        return out
    get = getattr(airflowview, "_get", None)
    newest = getattr(airflowview, "_newest", None)
    if get is None or newest is None:
        out["error"] = "airflow view on this host has no direct reader"
        return out

    raw = get("/dags?limit=200&order_by=dag_id")
    dags = raw.get("dags") if isinstance(raw, dict) else None
    if dags is None:
        out["error"] = ((raw.get("error") or "airflow not answering")
                        if isinstance(raw, dict) else "no answer")
        return out
    by_id = dict((d.get("dag_id"), d) for d in dags if d.get("dag_id"))

    fast_t = getattr(airflowview, "FAST_TIMEOUT", 8.0)

    def latest(dag_id):
        runs = get("/dags/%s/dagRuns?limit=50" % urllib.parse.quote(dag_id),
                   timeout=fast_t)
        if not isinstance(runs, dict) or runs.get("error"):
            return {}, 0, None
        rs = runs.get("dag_runs") or []
        return newest(rs), len(rs), runs.get("total_entries")

    ids = [w[0] for w in DESK_WATCH]
    fan = {}
    with ThreadPoolExecutor(max_workers=4) as pool:
        for dag_id, res in zip(ids, pool.map(latest, ids)):
            fan[dag_id] = res

    watches = []
    for (dag_id, label, celex, eli, topic) in DESK_WATCH:
        d = by_id.get(dag_id)
        r0, n, tot = fan.get(dag_id, ({}, 0, None))
        row = {
            "dag_id": dag_id,
            "label": label,
            "celex": celex,
            "eli": eli,
            "topic": topic,
            "found": d is not None,
            "paused": bool(d.get("is_paused")) if d else None,
            "schedule": ((d.get("timetable_summary") or "").strip()
                         if d else None),
            "last_state": r0.get("state"),
            "last_run": r0.get("dag_run_id"),
            "last_start": r0.get("start_date"),
            "last_end": r0.get("end_date"),
            "last_duration": r0.get("duration"),
            "failed_tasks": [],
            "tasks_read": False,
        }
        # Same honesty as dag_rows(): this API pages at 50 ascending, so with
        # more runs than that the row is the newest of the first fifty, and
        # the row says so rather than looking like the newest run.
        if isinstance(tot, int) and isinstance(n, int) and tot > n:
            row["truncated"] = ("%d of %d runs listable; this is not the "
                                "newest" % (n, tot))
        if row["last_state"] == "failed" and row["last_run"]:
            try:
                tasks = airflowview.task_detail(dag_id, row["last_run"]) or []
            except Exception:
                tasks = []
            row["failed_tasks"] = [
                {"task_id": t.get("task_id"), "state": t.get("state"),
                 "note": t.get("note")}
                for t in tasks if t.get("state") in ("failed", "upstream_failed")
            ]
            row["tasks_read"] = bool(tasks)
        watches.append(row)

    states = {}
    for w in watches:
        s = w["last_state"] or "never"
        states[s] = states.get(s, 0) + 1
    out["ok"] = True
    out["watches"] = watches
    out["summary"] = {"total": len(watches), "states": states,
                      "failing": sum(1 for w in watches
                                     if w["last_state"] in ("failed",
                                                            "upstream_failed"))}
    return out
'''

OLD_PARAMS = '''    params = params or {}
    verb = params.get("verb") or "trigger"
    dag_id = params.get("dag_id") or ""
'''

NEW_PARAMS = '''    params = params or {}

    def _one(key, default=""):
        # _call_route hands parse_qs values over as lists: ?verb=trigger
        # arrives as ["trigger"]. The page handlers unwrap the same way
        # (t_tree._one), and admin_action wants the string, not the list.
        v = params.get(key, default)
        return (v[0] if v else default) if isinstance(v, list) else v

    verb = _one("verb") or "trigger"
    dag_id = _one("dag_id") or ""
'''


def patch(path):
    src = open(path, encoding="utf-8").read()
    if "no direct reader" in src:
        print("SKIP already patched:", path)
        return 0
    start = src.find("def desk_dags():")
    end = src.find("\n\ndef t_desk_status", start)
    if start < 0 or end < 0:
        print("ANCHOR FAIL desk_dags:", path)
        return 1
    n = src.count(OLD_PARAMS)
    if n != 1:
        print("ANCHOR FAIL params count=%d:" % n, path)
        return 1
    src = src[:start] + NEW_DESK_DAGS.rstrip("\n") + src[end:]
    src = src.replace(OLD_PARAMS, NEW_PARAMS, 1)
    bak = path + ".bak-20261115-desk2"
    if not os.path.exists(bak):
        shutil.copy2(path, bak)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(src)
    print("patched", path, len(src))
    return 0


if __name__ == "__main__":
    sys.exit(patch(sys.argv[1]))

# time: real 2026-12-16T04:04:05.191Z  |  warped 2026-12-16T04:04:27.909Z (+00:00:14.502)  |  5.0x  |  saved 14.502s  |  real 00:00:07.251  |  modelled 00:00:21.753  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
