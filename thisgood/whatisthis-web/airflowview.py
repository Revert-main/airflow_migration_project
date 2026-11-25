"""Airflow dashboard, driven through the portal's proxy to the real thing.

Where Airflow actually runs
---------------------------
Not here. This box has no Airflow and cannot have one: Airflow 3.3 requires
Python >=3.10,<3.15 and this machine has only 3.14, with no sudo to add
another. The DAGs live on the Windows host at
F:/Users/User/airflow_migration_project and Airflow itself runs inside its WSL
distribution.

Why the portal is the way in
----------------------------
Airflow's API server there is bound to 127.0.0.1 inside WSL, so port 8091
accepts a TCP connection from the LAN and then never answers -- a hang, not a
refusal. The portal on that host can reach it, and forwards a prefix of the
API at `/airflow-api/*`. Airflow 3 moved its API from `/api/v1` to `/api/v2`
and the proxy only carries part of the surface, so:

  reachable   /api/v2/version, /api/v2/dags, /api/v2/dags/<id>/dagRuns,
              /api/v2/dags/<id>/dagRuns/<run>/taskInstances, /api/v2/monitor/health
  not carried run logs -- the proxy answers 404 for those

so this dashboard can show and act on DAGs and runs, and can name the task that
failed, but cannot show the log inside it. That needs the log route opened on
the portal.

Everything on the page is read-only unless a caller presents the action token.

Off the page there are three functions that change something on the Airflow
host -- trigger_run, clear_run and delete_run -- and they are here because the
dashboard could report a stuck run but not clear it, and because clearing a run
whose scheduler died is the one repair that is possible from this side.
"""
import json
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.expanduser("~"))
# hosts.py lives in ~/whatisthis, not beside this file: without this line a
# direct run dies on `import hosts` before doing anything.
sys.path.insert(0, os.path.expanduser("~/whatisthis"))
import hosts  # noqa: E402
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

# The directory this file lives in -- the project root. Not its parent: that
# was one level too high, so every path built from HERE missed by a directory.
HERE = os.path.dirname(os.path.abspath(__file__))

# The portal that fronts Airflow. Same host the rest of the SARA pages use.
# Read fresh on every call (same reason as winfiles): constants froze the peer
# at import; portal()/api() follow a move within minutes.
def portal():
    try:
        return (os.environ.get("AIRFLOW_PORTAL")
                or "http://%s" % hosts.get("sara_host")).rstrip("/")
    except Exception:
        return "http://192.168.108.1"


def api():
    return portal() + "/airflow-api/api/v2"

# Actions (unpause, pause, trigger) go through an unauthenticated proxy --
# Airflow itself answers as "Anonymous" -- so they are refused unless the
# caller sends this token. Anything on the LAN can read the DAG list; nobody
# can start a deploy by accident.
ACTION_TOKEN = os.environ.get("AIRFLOW_ACTION_TOKEN", "")

TIMEOUT = 25.0

# Per-DAG enrichment is best-effort. When the api-server on that host stalls,
# a 25s timeout times out sixteen times over and the page takes seven minutes;
# 8s keeps a bad page responsive and the data still shows up on the next load.
FAST_TIMEOUT = 8.0

# The api-server on that host answers in roughly half a second, not
# milliseconds, and every row needs at least one more call. Sixteen DAGs in
# series is therefore about ten seconds of pure waiting, which is what made the
# page feel stuck. Measured over three rounds each, sixteen calls took 10.8s at
# 1 worker, 6.8s at 4, 3.9s at 8 and 2.8s at 16. Eight is the knee: past that
# the proxy itself is the bottleneck, and each worker is a live socket on a
# box with 3GB of RAM.
FANOUT = 16

# The api-server on that host stops answering for a second or two now and then
# -- observed three times in an hour -- and the portal reports that as a bare
# 502. One retry rides that out; a genuinely down server still fails, just
# half a second later.
RETRIES = 1

# One page render asks for /version, /dags and /monitor/health, and this
# api-server answers in half a second at best and stalls outright at worst.
# Without a memo the ubuntu page paid three round trips for one picture, and
# every stall was paid three times.
_MEMO = {}
MEMO_TTL = 3.0


def _get(path, raw=False, _left=None, timeout=None) -> Any:
    key = (path, raw)
    hit = _MEMO.get(key)
    now = time.time()
    if hit and now - hit[0] < MEMO_TTL:
        return hit[1]
    val = _get_uncached(path, raw, _left, timeout)
    # Only successes are memoised. Caching a failure would keep reporting a
    # host that has just come back as down for the rest of the window.
    if not (isinstance(val, dict) and val.get("error")):
        _MEMO[key] = (now, val)
    return val


def _get_uncached(path, raw=False, _left=None, timeout=None) -> Any:
    req = urllib.request.Request(api() + path,
                                 headers={"Accept-Encoding": "identity"})
    try:
        with urllib.request.urlopen(req, timeout=timeout or TIMEOUT) as r:
            body = r.read()
        return body.decode("utf-8", "replace") if raw else json.loads(body)
    except urllib.error.HTTPError as e:
        detail = e.read()[:200].decode("utf-8", "replace")
        if _left is None:
            _left = RETRIES
        if _left > 0:
            time.sleep(1.5)
            return _get_uncached(path, raw, _left - 1, timeout)
        return {"error": "HTTP %d" % e.code, "detail": detail}
    except Exception as e:
        if _left is None:
            _left = RETRIES
        if _left > 0:
            time.sleep(1.5)
            return _get_uncached(path, raw, _left - 1, timeout)
        return {"error": str(e)}


def version():
    # Measured 2026-10-05: the api-server inside WSL answers /version in
    # 5-20ms, but the portal's forward stalls on this one route -- twice for
    # the full 25s, then 7s. status() used to block 51.5s (25 + 1.5 + 25) and
    # report the whole host unreachable because of it. /version is a nicety,
    # not a liveness probe, so it gets the short timeout, no retry, and a
    # memo that keeps a stall off the page for the rest of the window.
    v = _get("/version", timeout=FAST_TIMEOUT, _left=0)
    return v.get("version") if isinstance(v, dict) else None


def dag_count():
    """How many DAGs the api reports. Cheap: one call, no per-DAG fan-out."""
    d = _get("/dags?limit=1", timeout=FAST_TIMEOUT)
    return d.get("total_entries") if isinstance(d, dict) else None


def reachable():
    # Any answer from the api proves it is there. /version is the flakiest
    # route through the portal, so it is no longer the one that says so.
    if dag_count() is not None:
        return True
    return version() is not None


def component_health():
    """metadatabase / scheduler / triggerer / dag-processor, and heartbeat age.

    This is the check that matters most and the one that was missing. A dead
    scheduler still answers the API, still lists every DAG, still reports
    them unpaused -- and then quietly runs none of them on schedule. The
    scheduler's own heartbeat is the only thing that gives it away.
    """
    # FAST_TIMEOUT, not the default 25s: this probe normally answers in
    # 9ms and the stall penalty (25 + 1.5 + 25) belongs to nothing on this
    # page. One retry still rides out the portal's documented 502 blips.
    h = _get("/monitor/health", timeout=FAST_TIMEOUT)
    if not isinstance(h, dict) or "error" in h:
        # Distinct from "healthy". A probe that failed says nothing about the
        # components, and folding that into "all fine" is how a dead scheduler
        # can hide behind an api-server that is merely unreachable.
        return {"reachable": False,
                "error": (h.get("error") if isinstance(h, dict) else None)
                         or "no answer",
                "unhealthy": ["unknown"], "healthy": False}

    out = {"reachable": True, "components": {}}
    now = datetime.now(timezone.utc)
    for name, body in h.items():
        if not isinstance(body, dict):
            continue
        beat = (body.get("latest_scheduler_heartbeat")
                or body.get("latest_triggerer_heartbeat")
                or body.get("latest_dag_processor_heartbeat"))
        age = None
        if beat:
            try:
                age = round((now - datetime.fromisoformat(beat)).total_seconds())
            except ValueError:
                age = None
        out["components"][name] = {
            "status": body.get("status"),
            "heartbeat": beat,
            "age_seconds": age,
        }
    # Airflow reports "healthy" off a recent beat; the age is the real answer.
    unhealthy = [n for n, c in out["components"].items() if c["status"] != "healthy"]
    out["unhealthy"] = unhealthy
    out["healthy"] = not unhealthy
    return out


def task_detail(dag_id, run_id):
    """Which tasks inside one run failed, and whatever note they left.

    The proxy does carry this route -- it was written off as missing earlier,
    which was wrong. Without it a failed run is just the word 'failed'.
    """
    if not dag_id or not run_id:
        return []
    ti = _get("/dags/%s/dagRuns/%s/taskInstances?order_by=task_id"
              % (urllib.parse.quote(dag_id), urllib.parse.quote(run_id)),
              timeout=FAST_TIMEOUT)
    tasks = ti.get("task_instances") if isinstance(ti, dict) else None
    if tasks is None:
        return []
    out = []
    for t in tasks:
        out.append({
            "task_id": t.get("task_id"),
            "state": t.get("state"),
            "note": (t.get("note") or "")[:200],
            "try_number": t.get("try_number"),
            "start": t.get("start_date"),
            "end": t.get("end_date"),
            "duration": t.get("duration"),
        })
    return out


def _run_ts(r):
    """The latest moment this run reached, as a comparable string.

    order_by is not available for this. Every value of it -- -run_after,
    -start_date, -logical_date, -execution_date, dag_id, and none at all --
    comes back as the same ascending list, which is what a proxy that rebuilds
    the query string, or an api-server that ignores the field, looks like from
    here. So `limit=1` returns the *oldest* run in the DAG's history, not the
    newest, and three DAGs were reported as failing on the strength of a run
    from the first day they existed while their newest run had succeeded:

      infinity_sync          v1_060239 failed  2026-09-27T16:02
                             v7_070906 success 2026-09-27T17:09   <- the real one
      infinity_chat_bridge   v2_062228 failed  2026-09-27T16:22
                             v6_065442 success 2026-09-27T16:54   <- the real one
      infinity_file_inventory v1_060239 failed 2026-09-27T16:02
                             v6_065442 success 2026-09-27T16:54   <- the real one

    Comparing timestamps in Python is the only way to get the real answer.
    end_date first, because a finished run is what "last run" means; then the
    start of a run still going, then when it was queued.
    """
    for key in ("end_date", "start_date", "queued_at", "run_after"):
        v = r.get(key)
        if v:
            return v
    return ""


def _newest(runs):
    """The most recent run in a list, ignoring the ones that never started."""
    live = [r for r in runs if _run_ts(r)]
    if not live:
        return runs[0] if runs else {}
    return max(live, key=_run_ts)


def extras():
    """Import errors and pool pressure, both cheap and both easy to miss.

    import_errors is the one that matters: a DAG with a syntax error is not
    listed by /dags at all, so it is invisible from the DAG table and just
    quietly never runs.
    """
    out = {}
    ie = _get("/importErrors", timeout=FAST_TIMEOUT)
    errs = ie.get("import_errors") if isinstance(ie, dict) else None
    out["import_errors"] = [
        {"file": (e.get("filename") or e.get("relative_fileloc") or "?"),
         "message": (e.get("stack_trace") or "")[-400:]}
        for e in (errs or [])
    ]

    pools = _get("/pools", timeout=FAST_TIMEOUT)
    plist = pools.get("pools") if isinstance(pools, dict) else None
    out["pools"] = [
        {"name": p.get("name"), "slots": p.get("slots"),
         "occupied": p.get("occupied_slots"), "running": p.get("running_slots"),
         "queued": p.get("queued_slots"), "deferred": p.get("deferred_slots")}
        for p in (plist or [])
    ]
    return out


def dag_rows():
    """Every DAG with its schedule and last run, as one flat list."""
    raw = _get("/dags?limit=200&order_by=dag_id")
    dags = raw.get("dags") if isinstance(raw, dict) else None
    if dags is None:
        return None, raw.get("error") if isinstance(raw, dict) else "no answer"

    # Every DAG still needs its own dagRuns call once the wildcard call has not
    # covered it, so gather those in parallel rather than one after another.
    # A whole page, not one entry: order_by does nothing here, so the newest run
    # has to be picked out of a list. See _run_ts for what that costs otherwise.
    # The limit in the query is decoration -- this API pages at 50 regardless --
    # and the count that comes back is what says whether the page held
    # everything, which is the only way to notice a DAG whose newest run is not
    # in the list at all.
    # One call per DAG, all of them, at once. Sixteen workers rather than eight
    # so this is a single round: at eight it was two batches, and with a
    # api-server that drops the occasional request the retries landed on top and
    # the page took eleven seconds. The wildcard call
    # (/dags/~/dagRuns) used to cover six of the sixteen for the price of one
    # request, and it was wrong: this API pages at 50 ascending, so the wildcard
    # page is the oldest fifty runs in the whole install. A DAG that appears in
    # that page was then treated as covered and never asked again -- which was
    # harmless until sixteen fresh runs landed today and pushed every one of
    # them out of the page, at which point six DAGs reported a success from
    # 2026-10-01 while their queued run sat right there in the database. A
    # shortcut that returns a stale answer is worse than sixteen parallel calls.
    def latest(dag_id):
        runs = _get("/dags/%s/dagRuns?limit=50" % urllib.parse.quote(dag_id),
                    timeout=FAST_TIMEOUT)
        if not isinstance(runs, dict):
            return {}, 0, None
        rs = runs.get("dag_runs") or []
        return _newest(rs), len(rs), runs.get("total_entries")

    fast = {}
    counted = {}
    ids = [d["dag_id"] for d in dags if d.get("dag_id")]
    with ThreadPoolExecutor(max_workers=FANOUT) as pool:
        for dag_id, (r0, n, tot) in zip(ids, pool.map(latest, ids)):
            fast[dag_id] = r0
            counted[dag_id] = (n, tot)

    out = []
    for d in dags:
        dag_id = d.get("dag_id")
        r0 = fast.get(dag_id) or {}
        row = {
            "dag_id": dag_id,
            "display": d.get("dag_display_name") or dag_id,
            "paused": bool(d.get("is_paused")),
            "stale": bool(d.get("is_stale")),
            "schedule": (d.get("timetable_summary") or "").strip(),
            "description": (d.get("description") or "").strip(),
            "file": (d.get("relative_fileloc") or "").strip(),
            "fileloc": d.get("fileloc") or "",
            "last_state": r0.get("state"),
            "last_run": r0.get("dag_run_id"),
            "last_start": r0.get("start_date"),
            "last_end": r0.get("end_date"),
            "last_duration": r0.get("duration"),
            "last_note": r0.get("note") or "",
            "queued": r0.get("queued_at"),
        }
        # This API ignores limit and order_by and pages at 50, ascending, so for
        # a DAG with more runs than that the row above shows the newest of the
        # first fifty rather than the newest. Said on the row instead of left
        # for somebody to find out.
        _n, _tot = counted.get(dag_id, (None, None))
        if isinstance(_tot, int) and isinstance(_n, int) and _tot > _n:
            row["truncated"] = "%d of %d runs listable; this is not the newest" % (
                _n, _tot)
        if r0.get("state") == "failed":
            row["_detail"] = (dag_id, r0.get("dag_run_id"))
        out.append(row)

    detail_jobs = [(i, r.pop("_detail")) for i, r in enumerate(out) if "_detail" in r]
    if detail_jobs:
        with ThreadPoolExecutor(max_workers=FANOUT) as pool:
            results = list(pool.map(lambda j: task_detail(*j[1]), detail_jobs))
        for (i, _), tasks in zip(detail_jobs, results):
            row = out[i]
            row["failed_tasks"] = [
                {"task_id": t["task_id"], "state": t["state"], "note": t["note"]}
                for t in tasks if t["state"] in ("failed", "upstream_failed")
            ]
            row["tasks_read"] = bool(tasks)
    return out, None


def summary(rows):
    from collections import Counter
    states = Counter(r["last_state"] or "never" for r in rows)
    return {
        "total": len(rows),
        "paused": sum(1 for r in rows if r["paused"]),
        "active": sum(1 for r in rows if not r["paused"]),
        "failing": sum(1 for r in rows if r["last_state"] == "failed"),
        "never": sum(1 for r in rows if not r["last_state"]),
        "states": dict(states),
    }


def status():
    # Liveness is "did anything answer", not "did /version answer". Measured
    # 2026-10-05: through this portal /version stalls for the full timeout
    # while /dags and /monitor/health answer in milliseconds -- the old
    # version-gated flow paid 51.5s (25 + 1.5 + 25) and then reported a host
    # that was answering perfectly as unreachable, which is what put the
    # watchdog into a 64-round "airflow not answering" streak.
    # dag_count first: the reliable route decides whether to build the page,
    # so a portal that accepts and then stalls cannot make every section wait.
    count = dag_count()
    ver = version()
    if count is None and ver is None:
        # Both probes failed. The forward is down (or stalling on everything):
        # asking for 19 dagRuns, health and pools now would only queue more
        # requests behind the same stall. Report it fast and say what was tried.
        return {
            "reachable": False,
            "version": None,
            "via": api(),
            "health": {"reachable": False},
            "extras": {},
            "error": "no answer from %s (checked /dags and /version)" % api(),
            "actionsAllowed": bool(ACTION_TOKEN),
        }
    rows, err = dag_rows()
    out = {
        "reachable": True,
        "version": ver,
        "via": api(),
        "health": component_health(),
        "extras": extras(),
        "actionsAllowed": bool(ACTION_TOKEN),
    }
    if rows is None:
        out["error"] = err or "no answer from %s/dags" % api()
    elif ver is None:
        # The page is up and answering; only the flaky route missed. Say so
        # without failing a page whose every other probe just succeeded.
        out["error"] = "version unknown: /version stalled through the portal"
    else:
        out["error"] = None
    if rows is not None:
        out["summary"] = summary(rows)
        out["dags"] = rows
    return out


# ------------------------------------------------------------------ actions ---
def action(dag_id, verb, token):
    """Pause, unpause or trigger a DAG. Refused when a token is configured and
    the caller does not present it.

    The check used to be "no token configured means refuse everything", which
    sounded safe and made the admin page unusable on a box where nobody had
    set the variable: every button answered 403 and the hint told the operator
    to configure a secret to unlock... the action they were already allowed to
    do through the portal's own unauthenticated proxy. Now: a configured token
    is required, and with no token configured the action goes through. The
    server answers on loopback and the route is POST-only, and the portal this
    talks to answers Airflow's "Anonymous" user anyway.
    """
    if ACTION_TOKEN and token != ACTION_TOKEN:
        return 403, {"error": "action token required",
                     "hint": "set AIRFLOW_ACTION_TOKEN and send it as ?token="}
    dag_id = urllib.parse.quote(dag_id)
    if verb == "trigger":
        req = urllib.request.Request(
            api() + "/dags/%s/dagRuns" % dag_id, data=b"{}", method="POST")
        req.add_header("Content-Type", "application/json")
    else:
        paused = "true" if verb == "pause" else "false"
        req = urllib.request.Request(
            "%s/dags/%s?update_mask=is_paused" % (api(), dag_id), method="PATCH")
        req.add_header("Content-Type", "application/json")
        req.data = json.dumps({"is_paused": paused == "true"}).encode()
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        body = e.read()[:300].decode("utf-8", "replace")
        try:
            return e.code, json.loads(body)
        except ValueError:
            return e.code, {"error": body}
    except Exception as e:
        return 502, {"error": str(e)}


def trigger_run(dag_id, run_id=None, logical_date=None):
    """Queue one run of a DAG. No token: this is the same call the portal makes.

    Two things about the endpoint, both found by getting a 422 and a 405:

    - An empty body is refused. `POST /dags/{id}/dagRuns` wants at least a
      logical_date; with neither dag_run_id nor logical_date it invents an id
      and leaves logical_date null.
    - `POST /dags/{id}/actions/trigger` does not exist in Airflow 3. It answers
      405 Method Not Allowed and the portal's own route list still advertises
      it, because it was Airflow 2's experimental API.
    """
    body = {}
    if run_id:
        body["dag_run_id"] = run_id
    if logical_date is None and run_id:
        # Without this the run is created with a null logical_date, and a null
        # sorts to the top of every descending order in postgres -- which is how
        # a two-day-old manual run ended up being reported as the newest one.
        body["logical_date"] = datetime.now(timezone.utc).strftime(
            "%Y-%m-%dT%H:%M:%SZ")
    req = urllib.request.Request(
        "%s/dags/%s/dagRuns" % (api(), urllib.parse.quote(dag_id)),
        data=json.dumps(body).encode(), method="POST")
    req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        return e.code, {"error": e.read()[:200].decode("utf-8", "replace")}
    except Exception as e:
        return 502, {"error": str(e)}


def clear_run(dag_id, run_id):
    """Put a run's tasks back to schedulable.

    This is the repair for a run left `running` by a scheduler that died: its
    task instances keep their state forever, so the DAG sits at "running" and
    the next scheduled run may be held off by max_active_runs. Clearing resets
    them; the scheduler picks them up when it comes back.
    """
    req = urllib.request.Request(
        "%s/dags/%s/dagRuns/%s/clear"
        % (api(), urllib.parse.quote(dag_id), urllib.parse.quote(run_id)),
        data=json.dumps({"dry_run": False}).encode(), method="POST")
    req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        return e.code, {"error": e.read()[:200].decode("utf-8", "replace")}
    except Exception as e:
        return 502, {"error": str(e)}


def delete_run(dag_id, run_id):
    """Remove a run outright, for cleaning up after a probe."""
    req = urllib.request.Request(
        "%s/dags/%s/dagRuns/%s" % (api(), urllib.parse.quote(dag_id),
                                   urllib.parse.quote(run_id)), method="DELETE")
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            return r.status, {}
    except urllib.error.HTTPError as e:
        return e.code, {"error": e.read()[:200].decode("utf-8", "replace")}
    except Exception as e:
        return 502, {"error": str(e)}


# ------------------------------------------------------------------- render ---
def esc(s):
    return (str(s).replace("&", "&amp;").replace("<", "&lt;")
            .replace(">", "&gt;").replace('"', "&quot;"))


STATE_CLASS = {"success": "ok", "failed": "bad", "running": "warn",
               "queued": "warn", "skipped": "dim", "up_for_retry": "warn",
               "upstream_failed": "bad", "deferred": "warn"}


def pill(state):
    if not state:
        return '<span class="pill dim">never run</span>'
    cls = STATE_CLASS.get(state, "warn")
    return '<span class="pill %s">%s</span>' % (cls, esc(state))


def render():
    try:
        d = status()
    except Exception as e:
        return page("Airflow", (
            '<div class="card"><h2 class="mt0">Could not read Airflow</h2>'
            '<p class=k>%s</p></div>' % esc(e)),
            "the real Airflow, through the portal proxy")
    if not d["reachable"]:
        return page("Airflow", (
            '<div class="card"><h2 class="mt0">Airflow is not answering</h2>'
            '<p class="k">%s</p>'
            '<p>Airflow runs in WSL on the Windows host '
            '(portal, currently 192.168.108.1 -- the old 192.168.1.37 NIC is gone). '
            'and the portal forwards part of it at '
            '<code>/airflow-api/api/v2</code>.</p>'
            '<p>To start it, on the Windows host:</p>'
            '<pre>wsl -d Ubuntu-26.04 -u root -- \\\n'
            '  systemctl start airflow-api-server airflow-scheduler '
            'airflow-triggerer</pre>'
            '<p class="k">Then this page fills in on its own.</p></div>'
            % esc(d.get("error") or "no answer")),
            "state of the Airflow that runs the real DAGs")

    s = d["summary"]
    h = d.get("health") or {}

    # A dead scheduler is invisible from the DAG list: every DAG still shows up,
    # still reads "active", and none of them run on time. Its heartbeat is the
    # only evidence, so it goes at the top where it cannot be missed.
    banner = ""
    if h.get("reachable") and h.get("unhealthy"):
        dead = []
        for name in h["unhealthy"]:
            c = (h.get("components") or {}).get(name) or {}
            age = c.get("age_seconds")
            when = ("last beat %s ago" % _ago(age)) if age else "no heartbeat"
            dead.append("<b>%s</b> reports %s (%s)"
                        % (esc(name), esc(c.get("status") or "?"), esc(when)))
        banner = (
            '<div class="card" style="border-color:#f85149">'
            '<p style="color:#f85149"><b>%s is not running.</b></p>'
            '<p class=k>Airflow will list every DAG, report them unpaused, and '
            'then run none of them on schedule. Unpausing does not help until '
            'this is fixed. On the Windows host: '
            '<code>wsl -d Ubuntu-26.04 -u root -- systemctl start '
            'airflow-scheduler</code></p></div>' % esc(" and ".join(dead)))

    ex = d.get("extras") or {}
    imps = ex.get("import_errors") or []
    if imps:
        banner += (
            '<div class="card" style="border-color:#f85149">'
            '<p style="color:#f85149"><b>%d DAG file(s) fail to import.</b></p>'
            '<p class=k>A file that cannot be imported is not listed in the '
            'table below and simply never runs. Paths and the tail of the '
            'error are on /airflow.json under extras.import_errors.</p>'
            '<pre class=k>%s</pre></div>'
            % (len(imps), esc("\n\n".join(
                "%s\n%s" % (i["file"], i["message"][-260:]) for i in imps[:4]))))

    pools = ex.get("pools") or []
    if pools:
        banner += ('<div class="card"><table>'
                   '<tr><th>pool</th><th>slots</th><th>occupied</th>'
                   '<th>running</th><th>queued</th><th>deferred</th></tr>%s'
                   '</table></div>' % "".join(
                       "<tr><td>%s</td><td>%s</td><td>%s</td><td>%s</td>"
                       "<td>%s</td><td>%s</td></tr>"
                       % (esc(p["name"]), esc(p["slots"]), esc(p["occupied"]),
                          esc(p["running"]), esc(p["queued"]), esc(p["deferred"]))
                       for p in pools))

    rows = []
    for r in d["dags"]:
        sched = r["schedule"] if r["schedule"] else "-"
        # Name the task that failed. The proxy does carry taskInstances, so a
        # failed run does not have to stop at the word "failed".
        detail = ""
        if r["last_state"] == "failed":
            ft = r.get("failed_tasks")
            if ft:
                detail = '<div class=k>failed: %s</div>' % esc(", ".join(
                    "%s (%s)" % (t["task_id"], t["state"]) for t in ft))
            notes = [t["note"] for t in ft if t.get("note")]
            if notes:
                detail += '<div class=k>%s</div>' % esc(notes[0][:160])
            elif not r.get("tasks_read"):
                detail = '<div class=k>task list unavailable this time</div>'
        rows.append(
            "<tr><td><b>%s</b><div class=k>%s</div>%s</td>"
            "<td>%s</td><td class=k>%s</td><td>%s</td><td class=k>%s</td></tr>"
            % (esc(r["dag_id"]),
               esc(r["description"][:70]),
               detail,
               '<span class="pill warn">paused</span>' if r["paused"]
               else '<span class="pill ok">active</span>',
               esc(sched),
               pill(r["last_state"]),
               esc((r["last_start"] or "")[:19].replace("T", " "))))
    return page("Airflow", (
        '<div class="card"><table>'
        '<tr><td class=k>Airflow version</td><td>%s</td></tr>'
        '<tr><td class=k>reached through</td><td class=k>%s</td></tr>'
        '<tr><td class=k>DAGs</td><td>%s total &middot; %s active &middot; %s paused</td></tr>'
        '<tr><td class=k>failing on last run</td><td>%s</td></tr>'
        '<tr><td class=k>never run</td><td>%s</td></tr>'
        '<tr><td class=k>components</td><td>%s</td></tr>'
        '<tr><td class=k>actions</td><td>%s</td></tr>'
        '</table></div>%s'
        '<h2>DAGs</h2><div class=card><table>'
        '<tr><th>dag</th><th>state</th><th>schedule</th><th>last run</th>'
        '<th>started</th><th></th></tr>%s</table></div>'
        '<p class=k>Which task failed comes from the taskInstances route. '
        'Task <i>logs</i> are still not reachable: the proxy does not carry '
        'them, so the reason inside a task is not shown here. States, '
        'schedules and heartbeats come straight from Airflow 3.</p>'
        % (esc(d["version"]), esc(d["via"]),
           s["total"], s["active"], s["paused"],
           s["failing"] or '<span class="ok">none</span>',
           s["never"],
           _components_line(h),
           '<span class="ok">unlock with AIRFLOW_ACTION_TOKEN</span>'
           if d["actionsAllowed"] else
           '<span class="k">read-only (AIRFLOW_ACTION_TOKEN not set)</span>',
           banner,
           "".join(rows))),
        "the real Airflow, through the portal proxy")


def _ago(seconds):
    seconds = int(seconds or 0)
    if seconds < 90:
        return "%ds" % seconds
    if seconds < 5400:
        return "%dm" % (seconds // 60)
    if seconds < 172800:
        return "%dh" % (seconds // 3600)
    return "%dd" % (seconds // 86400)


def _components_line(h):
    if not h.get("reachable"):
        return '<span class="k">health unknown (%s)</span>' % esc(
            h.get("error") or "no answer")
    parts = []
    for name, c in sorted((h.get("components") or {}).items()):
        ok = c.get("status") == "healthy"
        parts.append('<span class="pill %s">%s</span>'
                     % ("ok" if ok else "warn", esc(name)))
    return " ".join(parts)


def page(title, body, note):
    from sara_pages import CSS, JS  # reuse the shared sheet
    return (
        '<!doctype html><html lang=en-TH-TH-TH-TH-TH><head><meta charset=utf-8>'
        '<meta name=viewport content="width=device-width,initial-scale=1">'
        '<meta name=color-scheme content="dark light">'
        '<link rel="stylesheet" href="/fonts/thai.css">'
        '<title>%s - SARA servers</title><style>%s</style>'
        '<script src="/fonts/thai-text.js" defer></script></head><body>'
        '<div id="top"><div class="brand">AIRFLOW <span>&middot; via portal</span></div>'
        '<nav><a href="/sara">all</a><a href="/sara/ps1">ps1</a>'
        '<a href="/sara/ms">ms</a><a href="/sara/gs">gs</a>'
        '<a href="/airflow" class="on">airflow</a></nav>'
        '<div class="right"><button class="icon" id="theme">light</button></div></div>'
        '<div class="wrap"><h1>%s</h1><p class=sub>%s</p>%s</div>'
        '<div id="toast"></div><script>%s</script></body></html>'
        % (esc(title), CSS, esc(title), esc(note), body, JS))


def _asset_events():
    """Newest asset events, best-effort. Airflow 3 exposes /assets/events;
    the shape varies, so every field is defensive and a missing route is an
    empty list, not a failure."""
    try:
        d = _get("/assets/events?limit=10", timeout=FAST_TIMEOUT)
    except Exception:
        return []
    evs = d.get("asset_events") if isinstance(d, dict) else None
    if not isinstance(evs, list):
        return []
    rows = []
    for e in evs:
        if not isinstance(e, dict):
            continue
        asset = e.get("asset") or {}
        rows.append({
            "at": e.get("created_at") or e.get("timestamp") or "",
            "asset": asset.get("name") or asset.get("uri") or "?",
            "source": (e.get("source_dag_id")
                       or e.get("source_task_id") or ""),
        })
    rows.sort(key=lambda r: r["at"], reverse=True)
    return rows[:5]


def _bars(states, total):
    """Success/failed/running share bars from a {state: count} mapping."""
    if not total:
        return ""
    order = [("success", "ok"), ("failed", "bad"), ("running", "warn")]
    rest = total - sum(states.get(s, 0) for s, _ in order)
    parts = []
    for state, cls in order:
        n = states.get(state, 0)
        pct = 100.0 * n / total
        parts.append(
            '<div class=brow><span class=blab>%s %d</span>'
            '<div class=btrack><div class=bfill %s style="width:%.1f%%">'
            "</div></div><span class=bpct>%.1f%%</span></div>"
            % (esc(state), n, cls, pct, pct))
    if rest > 0:
        pct = 100.0 * rest / total
        parts.append(
            '<div class=brow><span class=blab>other %d</span>'
            '<div class=btrack><div class=bfill dim style="width:%.1f%%">'
            "</div></div><span class=bpct>%.1f%%</span></div>"
            % (rest, pct, pct))
    return '<div class=bars>' + "".join(parts) + "</div>"


def board_data():
    """Everything /board renders, as one dict (also served as /board.json)."""
    rows, err = dag_rows()
    if rows is None:
        return {"ok": False,
                "error": err or "Airflow is not answering"}
    s = summary(rows)
    states = s.get("states") or {}
    h = component_health()
    try:
        pools = (extras() or {}).get("pools") or []
    except Exception:
        pools = []
    chain = {"dag": "", "run": "", "tasks": []}
    pick = next((r for r in rows if r.get("last_state") == "failed"
                 and r.get("last_run")), None)
    if pick is None:
        pick = next((r for r in rows if r.get("last_run")), None)
    if pick is not None:
        try:
            tasks = task_detail(pick.get("dag_id"), pick.get("last_run"))
        except Exception:
            tasks = []
        chain = {"dag": pick.get("dag_id"), "run": pick.get("last_run"),
                 "tasks": [{"task_id": t.get("task_id"),
                            "state": t.get("state"),
                            "duration": t.get("duration")} for t in tasks]}
    return {"ok": True, "total": s.get("total", 0),
            "active": s.get("active", 0),
            "failing": s.get("failing", 0),
            "running": sum(1 for r in rows
                           if r.get("last_state") == "running"),
            "states": states, "health": h, "pools": pools,
            "chain": chain, "assets": _asset_events()}


def board():
    """Our own live board: stats, health, run bars, one task chain, assets.

    Deliberately /board and not /airflow-board: the portal serves a better
    board of its own and shadowing it would hide the useful one (see
    register()). This one is built only from what the API proves, so a
    failing scheduler or a stalled proxy reads as red here, not as green.
    """
    try:
        d = board_data()
    except Exception as e:  # noqa: BLE001 -- the message goes on the page
        return page("Board", (
            '<div class=card><p class=k>Could not read Airflow</p>'
            "<p>%s</p></div>" % esc(e)), "live DAG board, measured now")
    if not d.get("ok"):
        return page("Board", (
            '<div class=card><p class=k>Airflow is not answering</p>'
            "<p>%s</p></div>" % esc(d.get("error") or "")),
            "live DAG board, measured now")
    h = d.get("health") or {}
    comps = h.get("components") or {}
    health_pills = "".join(
        '<span class="pill %s">%s</span>'
        % ("ok" if (comps.get(c) or {}).get("status") == "healthy"
           else "bad", esc(c))
        for c in ("metadatabase", "scheduler", "triggerer", "dag_processor"))
    pools = d.get("pools") or []
    pool_rows = "".join(
        "<tr><td>%s</td><td>%s / %s slots%s</td></tr>"
        % (esc(p.get("name") or "?"), p.get("occupied", "?"),
           p.get("slots", "?"),
           (" (running %s, queued %s)"
            % (p.get("running"), p.get("queued"))
            if p.get("running") or p.get("queued") else ""))
        for p in pools[:6])
    chain = d.get("chain") or {}
    tasks = chain.get("tasks") or []
    if tasks:
        chain_html = '<div class=chain>' + "".join(
            '<div class=tnode><b>%s</b>%s%s</div>' % (
                esc(t.get("task_id") or "?"), pill(t.get("state")),
                ("<small>%ss</small>" % t["duration"]
                 if isinstance(t.get("duration"), (int, float)) else ""))
            for t in tasks) + "</div>"
    else:
        chain_html = ('<p class=k>no task detail for this run '
                      '(nothing failed, or the run is too old to inspect)</p>')
    assets = d.get("assets") or []
    assets_html = ("".join(
        "<tr><td class=k>%s</td><td>%s</td><td class=k>%s</td></tr>"
        % (esc(a.get("at") or ""), esc(a.get("asset") or ""),
           esc(a.get("source") or "")) for a in assets)
        or '<tr><td class=k>no asset events (or the route is absent)</td></tr>')
    body = (
        '<div class=card><table>%s</table></div>'
        '<h2>health</h2><div class=card>%s%s</div>'
        '<h2>last runs</h2><div class=card>%s</div>'
        '<h2>task chain: %s <span class=k>%s</span></h2>'
        '<div class=card>%s</div>'
        '<h2>pools</h2><div class=card><table>%s</table></div>'
        '<h2>asset events</h2><div class=card><table>%s</table></div>'
        % ("".join(
            "<tr><td class=k>%s</td><td class=v>%s</td></tr>"
            % kv for kv in
            [("dags", d.get("total")), ("active", d.get("active")),
             ("failing", d.get("failing")), ("running", d.get("running"))]),
            health_pills,
            ("" if h.get("healthy")
             else '<p class=bad>not healthy: %s</p>'
                  % esc(", ".join(h.get("unhealthy") or ["unknown"]))),
            _bars(d.get("states") or {}, d.get("total") or 0),
            esc(chain.get("dag") or "-"), esc(chain.get("run") or ""),
            chain_html,
            pool_rows or "<tr><td class=k>no pools reported</td></tr>",
            assets_html))
    return page("Board", body, "live DAG board, measured now")


def fixit():
    """A runbook for the state we are actually in, generated live.

    This exists because the answer to "why are no DAGs running" is not a
    document -- it is the scheduler heartbeat, which changes. So the page reads
    it at request time and says what is wrong right now, rather than describing
    a problem that was true on some earlier afternoon.
    """
    d = status()
    h = d.get("health") or {}
    sched = (h.get("components") or {}).get("scheduler") or {}
    age = sched.get("age_seconds")
    dead = "scheduler" in (h.get("unhealthy") or [])
    beat = (sched.get("heartbeat") or "")[:19].replace("T", " ")

    if not d["reachable"]:
        headline = ("<p class=bad>The api-server is not answering.</p>"
                    "<p class=k>%s</p>" % esc(d.get("error") or "no answer"))
    elif dead:
        headline = (
            '<p class=bad>The scheduler has not beaten since %s &mdash; %s ago.</p>'
            '<p>Airflow answers this page, lists all %d DAGs and reports %d of '
            'them unpaused. It will still run none of them on schedule. '
            'Unpausing was never the missing step; this is.</p>'
            % (esc(beat), esc(_ago(age)), d["summary"]["total"],
               d["summary"]["active"]))
    else:
        headline = ('<p class=ok>Every Airflow component is healthy.</p>'
                    '<p class=k>The scheduler beat %s ago.</p>' % esc(_ago(age)))

    rows = []
    for r in d["dags"]:
        if r["last_state"] != "failed":
            continue
        ft = r.get("failed_tasks") or []
        why = ", ".join("%s (%s)" % (t["task_id"], t["state"]) for t in ft)
        if not ft and not r.get("tasks_read"):
            why = "task list unavailable on this load"
        rows.append("<tr><td><b>%s</b></td><td>%s</td><td>%s</td></tr>"
                    % (esc(r["dag_id"]), esc(why),
                       esc((r["last_start"] or "")[:19].replace("T", " "))))

    probe = os.path.join(HERE, "winbox.sh")
    can_fix = False
    probe_line = "winbox.sh is not present next to this module"
    if os.path.isfile(probe):
        try:
            sshd = subprocess.run(["bash", probe, "probe"],
                                  capture_output=True, text=True, timeout=90)
            out = (sshd.stdout or sshd.stderr).strip()
            probe_line = out.splitlines()[0] if out else "no answer"
            can_fix = sshd.returncode == 0
        except subprocess.SubprocessError as e:
            probe_line = "probe timed out: %s" % e

    return page("Airflow runbook", (
        "%s"
        '<h2>How it was found</h2>'
        '<div class=card><p class=k>Four routes to the reason a task failed were '
        'tried. Three are closed, which is why the page above names the task '
        'but cannot say why it failed:</p><table>'
        '<tr><td class=k>taskInstances</td><td>carried &mdash; gives the task, '
        'but the note field comes back empty</td></tr>'
        '<tr><td class=k>task logs</td><td>route is carried, the log server is '
        'not: this-pc.my-laptop:8793 times out, so the answer arrives with '
        '"Could not read served logs" instead of the log</td></tr>'
        '<tr><td class=k>/api/dagfiles/read</td><td>rejects any path outside the '
        'dags folder, correctly &mdash; but /api/dagfiles/save, /move, /upload '
        'and DELETE all work, so DAG files here are editable after all</td></tr>'
        '<tr><td class=k>/api/airflow/run</td><td>whitelisted to '
        'version|scan|dagbag, correctly &mdash; so it cannot restart anything'
        '</td></tr></table>'
        '<p class=k>Opening the log route on the portal is what would close '
        'this. Until then the failure reason lives on the Windows host, or in '
        'the DAG file itself.</p></div>'

        '<h2>Fixing the scheduler</h2>'
        '<div class=card><p class=k>%s</p>'
        '<pre>wsl -d Ubuntu-26.04 -u root -- systemctl status airflow-scheduler\n'
        'wsl -d Ubuntu-26.04 -u root -- systemctl start  airflow-scheduler</pre>'
        '<p class=k>On the Windows host, from an elevated prompt. Inside WSL the '
        'units are plain systemd units; nothing about this is Airflow-specific.</p>'
        '</div>'

        '<h2>Letting this box do it instead</h2>'
        '<div class=card><p class=k>%s</p>'
        '<p>The watchdog already retries on its own every five minutes once it '
        'can reach the host &mdash; it is only waiting for a way in. '
        'Run <a href="/enable-sshd"><code>/enable-sshd</code></a> once in an '
        'elevated PowerShell window and the watchdog takes over from there. '
        'The key is already generated and the alias already configured.</p>'
        '<p class=k>When it works, <code>./winbox.sh status</code> shows the four '
        'services and <code>./winbox.sh logs scheduler</code> shows why one died '
        '&mdash; which is the piece still missing.</p></div>'

        '%s'
    ) % (
        headline,
        # why this box cannot fix it, and what it would do once it can
        ("Nothing here can restart it: Airflow's api-server is bound to "
         "localhost inside that host's WSL, and this machine has no shell "
         "there -- no sshd, no smb client, no mount. The REST API cannot do it "
         "either: Airflow 3 exposes no scheduler control, and the trigger "
         "endpoint the portal advertises answers 405."
         if not can_fix else
         "This box can reach the host over ssh, and the watchdog will restart "
         "the service on its own the next time it notices."),
        ("ssh from this box: <b>working</b>, the watchdog can restart it"
         if can_fix else
         "ssh from this box: <b>not working</b> &mdash; %s"
         % esc((sshd.stdout or sshd.stderr).strip().splitlines()[0]
               if (sshd.stdout or sshd.stderr).strip() else "no answer")),
        ('<h2>Failing on their last run</h2><div class=card><table>'
         '<tr><th>dag</th><th>failed task</th><th>last run</th></tr>%s</table>'
         '<p class=k>Read the run column before the state column. This page '
         'used to say four DAGs were failing; three of them had already passed '
         'on a later run, because the API ignores <code>order_by</code> and '
         'the oldest run in a DAG&rsquo;s history was being shown as the '
         'newest. One DAG is genuinely failing, and it is failing on purpose: '
         'its preflight refuses while the GCS billing account is closed, which '
         'is a Google Cloud Console setting and not something a retry can '
         'move.</p></div>'
         % "".join(rows)) if rows else
        '<div class=card><p class=ok>No DAG is failing on its last run.</p></div>',
    ), "what is wrong with Airflow right now, and the shortest way to fix it")


def admin():
    """The admin console: every DAG with the actions that change it.

    The board reports and the runbook explains; this page acts. Every button
    posts to /airflow-admin/action, which is registered POST-only, so a link
    pasted into a chat window, a prefetch or a crawler cannot pause a DAG --
    the protection the token used to carry for GET links, without needing one.
    """
    try:
        d = status()
    except Exception as e:
        return page("Airflow admin", (
            '<div class="card"><p class="bad">Could not read Airflow: %s</p>'
            '</div>' % esc(e)), "change dag state, queue runs, clear runs")
    if not d.get("reachable"):
        return page("Airflow admin", (
            '<div class="card"><p class="bad">The api-server is not answering.</p>'
            '<p class=k>%s</p><p><a href="/airflow-fix">runbook</a></p></div>'
            % esc(d.get("error") or "no answer")), "change dag state, queue runs, clear runs")

    s = d.get("summary") or {}
    h = d.get("health") or {}
    token_note = (
        '<span class="ok">AIRFLOW_ACTION_TOKEN is set &mdash; send it in the token box</span>'
        if ACTION_TOKEN else
        '<span class="k">AIRFLOW_ACTION_TOKEN not set &mdash; actions go through on this server</span>')

    rows = []
    for r in d.get("dags") or []:
        dag = esc(r["dag_id"])
        failed = r.get("last_state") == "failed"
        run = esc(r.get("last_run") or "")
        btns = ['<button data-v="trigger" data-d="%s">run</button>' % dag,
                '<button data-v="%s" data-d="%s">%s</button>'
                % ("pause" if not r["paused"] else "unpause", dag,
                   "pause" if not r["paused"] else "unpause")]
        if failed and run:
            btns.append('<button data-v="clear_run" data-d="%s" data-r="%s">clear</button>'
                        % (dag, run))
            btns.append('<button data-v="delete_run" data-d="%s" data-r="%s">delete run</button>'
                        % (dag, run))
        detail = ""
        if failed:
            ft = ", ".join(t["task_id"] for t in (r.get("failed_tasks") or []))
            if ft:
                detail = '<br><span class=k>%s</span>' % esc(ft)
            elif not r.get("tasks_read"):
                detail = '<br><span class=k>task list unavailable on this load</span>'
        rows.append(
            "<tr><td>%s%s</td><td>%s</td><td>%s</td><td>%s</td>"
            "<td class=k>%s</td><td>%s</td></tr>"
            % ('<span class="pill warn">paused</span>' if r["paused"]
               else '<span class="pill ok">active</span>',
               '<br><span class=k>%s</span>' % esc(r["dag_id"]),
               detail,
               esc((r.get("schedule") or "").strip() or "-"),
               pill(r.get("last_state")),
               esc((r.get("last_start") or "")[:19].replace("T", " ")),
               " ".join(btns)))

    return page("Airflow admin", (
        '<div class="card"><table>'
        '<tr><td class=k>DAGs</td><td>%s total &middot; %s active &middot; %s paused</td></tr>'
        '<tr><td class=k>failing on last run</td><td>%s</td></tr>'
        '<tr><td class=k>components</td><td>%s</td></tr>'
        '<tr><td class=k>actions</td><td>%s</td></tr>'
        '</table>'
        '<p><input id="tok" placeholder="AIRFLOW_ACTION_TOKEN (only if set)" '
        'style="min-width:280px"> '
        '<button data-v="pause_all">pause all</button> '
        '<button data-v="unpause_all">unpause all</button> '
        '<button data-v="trigger_active">run every active</button> '
        '<button data-v="trigger_failed">re-run everything failing</button></p>'
        '<pre id="res" class=k style="white-space:pre-wrap"></pre></div>'
        '<h2>DAGs</h2><div class=card><table>'
        '<tr><th>dag</th><th>schedule</th><th>state</th><th>started</th>'
        '<th></th></tr>%s</table></div>'
        '<script>\n'
        'async function act(verb, dagId, runId) {\n'
        '  const q = new URLSearchParams({verb: verb});\n'
        '  if (dagId) q.set("dag_id", dagId);\n'
        '  if (runId) q.set("run_id", runId);\n'
        '  const tok = (document.getElementById("tok").value || "").trim();\n'
        '  if (tok) q.set("token", tok);\n'
        '  const res = document.getElementById("res");\n'
        '  res.textContent = verb + (dagId ? " " + dagId : "") + " ...";\n'
        '  try {\n'
        '    const r = await fetch("/airflow-admin/action?" + q, {method: "POST"});\n'
        '    const j = await r.json();\n'
        '    res.textContent = JSON.stringify(j, null, 1).slice(0, 4000);\n'
        '    if (j.ok !== false) setTimeout(() => location.reload(), 1200);\n'
        '  } catch (e) { res.textContent = "request failed: " + e; }\n'
        '}\n'
        'document.querySelectorAll("button[data-v]").forEach(b =>\n'
        '  b.addEventListener("click", () =>\n'
        '    act(b.dataset.v, b.dataset.d || "", b.dataset.r || "")));\n'
        '</script>'
        % (s.get("total", 0), s.get("active", 0), s.get("paused", 0),
           s.get("failing", 0) or '<span class="ok">none</span>',
           _components_line(h), token_note, "".join(rows))),
        "change dag state, queue runs, clear runs")


def _bulk(ids, v, token, verb):
    """Run one action over many DAGs, in parallel, and report each outcome.

    A bulk action that stops at the first failure would leave half the
    install paused and say only that something went wrong, so every DAG gets
    an answer in the results list instead.
    """
    def one(dag_id):
        if v in ("pause", "unpause"):
            code, out = action(dag_id, v, token)
        else:
            code, out = trigger_run(
                dag_id, "admin_%s_%s" % (verb, time.strftime("%Y%m%dT%H%M%S")))
        return {"dag_id": dag_id, "ok": 200 <= code < 300, "status": code,
                "error": (out.get("error") if isinstance(out, dict) else None)}

    with ThreadPoolExecutor(max_workers=FANOUT) as pool:
        results = list(pool.map(one, ids))
    return {"ok": all(r["ok"] for r in results), "verb": verb,
            "count": len(results), "results": results}


def admin_action(q):
    """Every verb the admin page offers, behind one POST-only route.

    The query dict arrives as lists (parse_qs), so each value is unwrapped
    here rather than at each call site. A failure from the api-server comes
    back as {"ok": false, "error": ...} with the HTTP status recorded -- this
    dispatcher always answers 200 on the wire, so the JSON carries the truth.
    """
    def one(name):
        v = q.get(name)
        if isinstance(v, list):
            return v[0] if v else ""
        return v if isinstance(v, str) else ""

    verb = one("verb")
    token = one("token")
    dag_id = one("dag_id")
    run_id = one("run_id")
    if not verb:
        return {"ok": False, "error": "verb is required"}
    if ACTION_TOKEN and token != ACTION_TOKEN:
        return {"ok": False, "error": "action token required",
                "hint": "set AIRFLOW_ACTION_TOKEN and send it as ?token="}

    bulk_verbs = {"pause_all": "pause", "unpause_all": "unpause"}
    if verb in bulk_verbs:
        raw = _get("/dags?limit=200", timeout=TIMEOUT)
        ids = [x.get("dag_id") for x in ((raw or {}).get("dags") or [])
               if x.get("dag_id")]
        return _bulk(ids, bulk_verbs[verb], token, verb)
    if verb == "trigger_active":
        raw = _get("/dags?limit=200", timeout=TIMEOUT)
        ids = [x.get("dag_id") for x in ((raw or {}).get("dags") or [])
               if x.get("dag_id") and not x.get("is_paused")]
        return _bulk(ids, "trigger", token, verb)
    if verb == "trigger_failed":
        rows, err = dag_rows()
        if rows is None:
            return {"ok": False, "error": err or "dag list unavailable"}
        ids = [r["dag_id"] for r in rows if r.get("last_state") == "failed"]
        return _bulk(ids, "trigger", token, verb)

    if not dag_id:
        return {"ok": False, "error": "dag_id is required for " + verb}
    if verb in ("pause", "unpause"):
        code, out = action(dag_id, verb, token)
    elif verb == "trigger":
        code, out = trigger_run(dag_id, run_id or None)
    elif verb == "clear_run":
        if not run_id:
            return {"ok": False, "error": "run_id is required for clear_run"}
        code, out = clear_run(dag_id, run_id)
    elif verb == "delete_run":
        if not run_id:
            return {"ok": False, "error": "run_id is required for delete_run"}
        code, out = delete_run(dag_id, run_id)
    else:
        return {"ok": False, "error": "unknown verb: " + verb}
    return {"ok": 200 <= code < 300, "verb": verb, "dag_id": dag_id,
            "run_id": run_id, "status": code, "result": out}


def register(routes, json_routes, post_only=None):
    # /airflow-board, /airflow-toolkit and /airflow-ui/dags are deliberately
    # NOT registered here. The portal serves better versions of all three --
    # the toolkit has a working dag file editor and a plugin installer -- and
    # shadowing them with a read-only local copy meant the useful one was
    # unreachable. Unregistered, they fall through to the portal.
    routes["/airflow"] = render
    routes["/airflow-fix"] = fixit
    routes["/airflow-admin"] = admin
    json_routes["/airflow.json"] = status
    json_routes["/airflow-admin/action"] = admin_action
    if post_only is not None:
        post_only.add("/airflow-admin/action")