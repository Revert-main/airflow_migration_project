#!/usr/bin/env python3
"""Check every DAG on the Airflow that runs in WSL on the Windows host.

Why a tool and not the dashboard
--------------------------------
/airflow answers "4 failing". Three of those four were not failing: their newest
run had succeeded and the page was showing their *oldest*. This walks the API
itself and says what is actually true, which is a different question and needs
different code.

Five things about that API, all found by being wrong first
--------------------------------------------------------
1. order_by does nothing. -run_after, -start_date, -logical_date,
   -execution_date, dag_id and no parameter at all come back as the same
   ascending list. So `limit=1` is the oldest run in the DAG's history. The
   newest run has to be picked out of a page of runs, in Python.
2. POST /dags/{id}/dagRuns wants a body. An empty {} is a 422. With neither
   dag_run_id nor logical_date it invents an id and leaves logical_date null,
   which is also what puts a run at the top of every ordering in the database.
3. POST /dags/{id}/actions/trigger does not exist in Airflow 3 -- 405. It was
   Airflow 2's experimental API and the portal's route list still advertises it.
4. The api-server inside WSL (127.0.0.1:8091) drops requests. One trigger
   attempt in five comes back 502 "api-server unreachable", so every call here
   retries and a failure is reported as a failure rather than as "no runs".
5. Task logs are unreachable, and not because the route is missing -- the log
   server on this-pc.my-laptop:8793 times out. So the reason a task failed has
   to come from the task's own output or from reading the DAG, not from a log.

Usage
-----
    python3 dagcheck.py               report on every DAG
    python3 dagcheck.py --trigger X   queue one run of X and watch it
    python3 dagcheck.py X             report on one DAG, with its tasks

Exit code is 0 when nothing is wrong, 1 when something is. A DAG that has never
run is not a failure -- half of them are schedule=None and manual on purpose --
so it is reported and not counted.
"""
import argparse
import json
import os
import sys
import time
from typing import Any
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.expanduser("~/whatisthis"))
import hosts  # noqa: E402

# Resolved, not written down. This was hardcoded to http://192.168.1.37, which
# answered "Connection refused" from this box on 2026-10-08 while
# http://192.168.108.1 -- the same Windows host, on this box's own network --
# answered 200, so every DAG check failed with a network error and read like an
# Airflow problem. hosts.get measures first, then the environment, then hosts.json.
API = "http://%s/airflow-api/api/v2" % hosts.get("windows_lan")
TRIES = 4
TERMINAL = {"success", "failed"}
STUCK = {"running", "queued"}


def req(method, path, body=None, tries=TRIES) -> tuple[Any, Any]:
    """One API call, retried. Returns (status, parsed-or-text)."""
    last = (0, "no attempt")
    for i in range(tries):
        data = json.dumps(body).encode() if body is not None else None
        r = urllib.request.Request(API + path, data=data, method=method)
        if data:
            r.add_header("Content-Type", "application/json")
        try:
            with urllib.request.urlopen(r, timeout=30) as x:
                raw = x.read()
                return x.status, (json.loads(raw) if raw else {})
        except urllib.error.HTTPError as e:
            detail = e.read()[:200].decode("utf-8", "replace")
            last = (e.code, detail)
            if e.code != 502:          # a 502 here is the flaky api-server
                return last
        except Exception as e:
            last = (0, str(e)[:90])
        time.sleep(1.5)
    return last


def q(s):
    return urllib.parse.quote(str(s))


def run_ts(r):
    for k in ("end_date", "start_date", "queued_at", "run_after"):
        if r.get(k):
            return r[k]
    return ""


def age(ts):
    if not ts:
        return "?"
    try:
        from datetime import datetime, timezone
        t = datetime.fromisoformat(ts.replace("Z", "+00:00"))
        s = (datetime.now(timezone.utc) - t).total_seconds()
    except Exception:
        return "?"
    if s < 0:
        return "in the future"
    for div, unit in ((86400, "d"), (3600, "h"), (60, "m")):
        if s >= div:
            return "%d%s ago" % (int(s // div), unit)
    return "%ds ago" % int(s)


def latest_runs(dag_id, limit=30):
    st, d = req("GET", "/dags/%s/dagRuns?limit=%d" % (q(dag_id), limit))
    if st != 200 or not isinstance(d, dict):
        return None, d if isinstance(d, str) else d.get("error", "HTTP %s" % st)
    runs = d.get("dag_runs") or []
    total = d.get("total_entries")
    # limit is not honoured and the page size is 50, so a DAG with more runs
    # than that hands back the oldest 50 and its newest run is not in the list
    # at all. expert_random_pipeline_v3 has 107. There is no offset that works
    # either -- limit, offset and page_number all return the same page -- so the
    # newest run of such a DAG is only reachable by GET on its run id.
    if isinstance(total, int) and total > len(runs):
        return runs, "truncated"
    return runs, None


def newest(runs):
    live = [r for r in runs if run_ts(r)]
    return max(live, key=run_ts) if live else (runs[0] if runs else None)


def tasks_of(dag_id, run_id):
    st, d = req("GET", "/dags/%s/dagRuns/%s/taskInstances?order_by=task_id"
                % (q(dag_id), q(run_id)))
    if st != 200 or not isinstance(d, dict):
        return []
    return d.get("task_instances") or []


def trigger(dag_id):
    st, d = req("POST", "/dags/%s/dagRuns" % q(dag_id),
                {"dag_run_id": "manual__%s" % time.strftime("%Y%m%dT%H%M%S"),
                 "logical_date": time.strftime("%Y-%m-%dT%H:%M:%SZ")})
    if st not in (200, 201):
        return None, "HTTP %s %s" % (st, str(d)[:120])
    return d.get("dag_run_id"), None


def components():
    st, d = req("GET", "/monitor/health")
    out = {}
    if isinstance(d, dict):
        for name, body in d.items():
            if isinstance(body, dict):
                out[name] = body.get("status")
    return out


def import_errors():
    st, d = req("GET", "/importErrors")
    if not isinstance(d, dict):
        return []
    return [{"file": e.get("filename") or e.get("relative_fileloc") or "?",
             "msg": (e.get("stack_trace") or "")[-200:]}
            for e in (d.get("import_errors") or [])]


def report(only=None):
    st, d = req("GET", "/dags?limit=200&order_by=dag_id")
    dags = d.get("dags") if isinstance(d, dict) else None
    if not dags:
        print("dagcheck: cannot list DAGs: %s" % str(d)[:160])
        return 2

    comp = components()
    errs = import_errors()
    print("airflow      : %s" % API)
    print("components   : %s" % (", ".join("%s=%s" % kv for kv in sorted(comp.items()))
                                 or "unknown"))
    if errs:
        print("import errors: %d" % len(errs))
        for e in errs:
            print("   %s\n      %s" % (e["file"], e["msg"].replace("\n", " ")))
    else:
        print("import errors: none")
    print()

    problems = 0
    overdue = 0
    trunc = []
    for dag in sorted(dags, key=lambda x: x.get("dag_id") or ""):
        dag_id = dag.get("dag_id")
        if only and dag_id != only:
            continue
        runs, err = latest_runs(dag_id)
        if err == "truncated":
            trunc.append(dag_id)
        if runs is None:
            print("%-38s UNREADABLE  %s" % (dag_id[:38], err))
            problems += 1
            continue
        if not runs:
            # schedule=None in /dags is not the schedule: Airflow 3 moved it to
            # timetable_* and left the old key null. Reading the old key made
            # every DAG here look manual, including the two @daily ones.
            when = dag.get("timetable_description") or dag.get("timetable_summary") \
                or dag.get("schedule") or "no timetable"
            print("%-38s never run   (%s, paused=%s, parsed %s)"
                  % (dag_id[:38], when, dag.get("is_paused"),
                     age(dag.get("last_parsed_time"))))
            if dag.get("timetable_periodic"):
                problems += 1
            continue
        r = newest(runs) or {}
        state = r.get("state")
        flag = ""
        if state in STUCK:
            stuck = [x for x in runs if x.get("state") in STUCK]
            flag = "  <-- STUCK, %d run(s) not moving" % len(stuck)
            problems += 1
        elif state == "failed":
            flag = "  <-- FAILING"
            problems += 1
        print("%-38s %-9s %-26s last activity %s%s"
              % (dag_id[:38], state, r.get("dag_run_id", "")[:26],
                 age(run_ts(r)), flag))
        bad = [t for t in tasks_of(dag_id, r["dag_run_id"])
               if t.get("state") in ("failed", "upstream_failed")]
        for t in bad:
            note = (t.get("note") or "").replace("\n", " ")[:110]
            print("      %-30s %-16s try=%s %s"
                  % (t.get("task_id"), t.get("state"), t.get("try_number"), note))
        history = {}
        for x in runs:
            history[x.get("state")] = history.get(x.get("state"), 0) + 1
        print("      %d runs: %s" % (len(runs),
              ", ".join("%s=%d" % kv for kv in sorted(history.items(),
                                                      key=lambda i: str(i[0])))))
        # A periodic DAG whose next slot is already in the past is the quiet
        # version of "nothing is scheduling anything": the run looks fine, the
        # DAG looks healthy, and the schedule has silently stopped firing.
        nxt = dag.get("next_dagrun_run_after")
        if dag.get("timetable_periodic") and nxt:
            late = age(nxt)
            if late.endswith("ago"):
                print("      next slot was %s -- overdue" % late)
                overdue += 1
    if trunc:
        # Said out loud rather than left implicit: for these DAGs the "last run"
        # below is the newest of the first fifty, and the real newest is only
        # reachable by asking for it by run id.
        print("\ntruncated at 50 runs, newest not listable here: %s"
              % ", ".join(trunc))
    print("\n%d overdue schedule(s), %d problem(s)" % (overdue, problems))
    return 1 if problems else 0


def watch(dag_id, budget=600):
    rid, err = trigger(dag_id)
    if not rid:
        print("dagcheck: could not trigger %s: %s" % (dag_id, err))
        return 2
    print("triggered %s -> %s" % (dag_id, rid))
    deadline = time.time() + budget
    while time.time() < deadline:
        runs, _ = latest_runs(dag_id)
        r = next((x for x in (runs or []) if x.get("dag_run_id") == rid), None)
        if r is None:
            print("  run vanished")
            return 2
        ts = tasks_of(dag_id, rid)
        line = "  %-9s %s" % (r.get("state"), " ".join(
            "%s=%s" % (t.get("task_id"), t.get("state")) for t in ts))
        print("%s  %s" % (time.strftime("%H:%M:%S"), line))
        if r.get("state") in TERMINAL:
            for t in ts:
                if t.get("note"):
                    print("      %s: %s" % (t.get("task_id"),
                                            t["note"].replace("\n", " ")[:300]))
            return 0 if r.get("state") == "success" else 1
        time.sleep(15)
    print("  still %s after %ds -- if the scheduler is dead, nothing will move"
          % (r.get("state"), budget))
    return 1


def trigger_all():
    """Queue one run of every DAG, and be honest about what that means.

    Queueing is not running. With the scheduler dead -- and it has been dead
    since 2026-10-01T14:59 -- a queued run has its row written and its task
    instances created in state None, and nothing further happens until a
    scheduler picks them up. So this prints the queue afterwards rather than a
    row of green ticks, because a green tick here would be a lie: the run has
    not started, and the log for it does not exist yet.
    """
    st, d = req("GET", "/dags?limit=200&order_by=dag_id")
    dags = d.get("dags") if isinstance(d, dict) else None
    if not dags:
        print("dagcheck: cannot list DAGs: %s" % str(d)[:160])
        return 2

    stamp = time.strftime("%y%m%d_%H%M%S")
    queued = failed = 0
    for dag in sorted(dags, key=lambda x: x.get("dag_id") or ""):
        dag_id = dag.get("dag_id")
        rid, err = trigger(dag_id)
        if rid:
            queued += 1
            print("  queued  %-38s %s" % (dag_id[:38], rid))
        else:
            failed += 1
            print("  FAILED  %-38s %s" % (dag_id[:38], err))
        time.sleep(0.4)

    print("\n%d queued, %d could not be queued" % (queued, failed))
    comp = components()
    print("components: %s" % ", ".join("%s=%s" % kv for kv in sorted(comp.items())))
    if comp.get("scheduler") != "healthy":
        print("\nThe scheduler is not healthy, so nothing above has started. Every\n"
              "one of those runs is a row in the database waiting for a scheduler\n"
              "that is not running. They will all start at once when it comes back --\n"
              "together with the schedule slots that went overdue meanwhile. On the\n"
              "Windows host, in an elevated PowerShell window:\n"
              "\n"
              "  wsl -d Ubuntu-26.04 -u root -- systemctl restart airflow-scheduler airflow-celery-worker")

    stuck = 0
    for dag in sorted(dags, key=lambda x: x.get("dag_id") or ""):
        runs, _ = latest_runs(dag["dag_id"])
        stuck += sum(1 for r in (runs or []) if r.get("state") in STUCK)
    print("\n%d run(s) now queued across the install." % stuck)
    return 0 if queued and not failed else 1


def main():
    ap = argparse.ArgumentParser(description=(__doc__ or "").split("\n")[0])
    ap.add_argument("dag", nargs="?", help="limit the report to one DAG")
    ap.add_argument("--trigger", metavar="DAG")
    ap.add_argument("--all", action="store_true",
                    help="queue one run of every DAG")
    ap.add_argument("--watch", type=int, default=600)
    args = ap.parse_args()
    if args.all:
        return trigger_all()
    if args.trigger:
        return watch(args.trigger, args.watch)
    return report(args.dag)


if __name__ == "__main__":
    sys.exit(main())
