#!/usr/bin/env python3
"""airflow_api -- the data foundation everything above Airflow sits on.

Why this file exists
--------------------
Three different files each kept their own list of Airflow URLs and each picked a
different one, so the same question ("how many DAGs are there?") could get three
answers depending on who was asked. `dagsflow.py` fell back to `127.0.0.1:8091`,
which was measured on 2026-10-09 to accept a TCP connection and never answer
HTTP -- a spare path that cannot spare anything. The fix is one ladder, built
bottom-up, that every layer above imports instead of repeating.

Layer 0 (this file, top): the base ladder and the transport.
Layer 1: typed accessors -- one function per Airflow resource.
Layer 2: aggregation -- counts, state tallies, per-DAG status.
Layer 3: consumers (dagsflow.py, the board, the MCP tool) import 1 and 2.

Each layer only calls the layer below it. Nothing here renders HTML.

The ladder, and why each rung is where it is
--------------------------------------------
  192.168.108.1  the portal on Windows, port 80 -- the only NIC that answers
                 since 2026-10-11 (the 192.168.1.37 NIC is gone: 100% ping
                 loss, absent from ARP). Identical bytes when both are up.

What is NOT a rung, measured 2026-10-09 and not to be added back:
  127.0.0.1:8091 accepts a TCP connection here and never returns HTTP.
  127.0.0.1:8081 is a local proxy that forwards to that same socket, so it
                  fails the same way, only after a timeout.
A fallback that hangs is worse than no fallback: it burns the caller's whole
budget before the ladder can move on. Both were in `dagsflow.py`'s private list
until this file replaced it.

Honesty rules carried over from the rest of this folder: a query that could not
run says so rather than returning an empty list, and every result carries which
base answered it, because "23 DAGs from a fallback" and "23 DAGs from the
portal" are not the same fact.
"""

from __future__ import annotations

import json
import os
import sys
import time
import urllib.error
import urllib.request

PROTOCOL = "2024-11-05"
NAME = "airflow-api"
VERSION = "1.0.0"

HERE = os.path.dirname(os.path.abspath(__file__))

# ---------------------------------------------------------------- layer 0

# (label, base URL of the REST API v2). Ordered; first one that answers wins.
# Portal only, both NICs. `127.0.0.1` and `8091` are deliberately absent and
# are not fallbacks: measured 2026-10-09, `127.0.0.1:8091` accepts a connection
# and never answers, and the local proxy on 8081 just forwards to that same
# dead socket. A fallback that hangs costs the caller its whole timeout, so a
# wrong rung is worse than no rung.
#
# Order changed 2026-10-09. `portal-1.37` was first because it is the address a
# browser on the LAN uses, and it answered /version in 19 ms when this file was
# written. Two hours later the same rung timed out after 6 s while
# `portal-108.1` answered in 13 ms, twice. A rung that answers sometimes is a
# rung that adds a timeout to every call the rest of the time, so the measured
# one goes first and the LAN address stays as the fallback rather than the
# other way round. Re-measure with `airflow_probe` before moving them again.
#
# Parked 2026-10-11. The 192.168.1.37 NIC is gone (100% ping loss, absent from
# ARP), so the rung below can never answer again -- and a dead rung is worse
# than no rung, because each call burns TRIES * TIMEOUT_S on it before moving
# on. Kept as a comment so the address is not lost if that network comes back.
BASES = (
    ("portal-108.1", "http://192.168.108.1/airflow-api/api/v2"),
    # ("portal-1.37", "http://192.168.1.37/airflow-api/api/v2"),
)

# Page URLs, for consumers that need a link a human can open. Same order.
PAGES = (
    ("portal-108.1", "http://192.168.108.1/airflow"),
    # ("portal-1.37", "http://192.168.1.37/airflow"),
)

UI_BASE = "http://192.168.108.1"          # the portal itself, port 80
TIMEOUT_S = 12                            # per attempt; a route that hangs is dead
FORCE_BASE = os.environ.get("AIRFLOW_BASE")   # set to a label or a URL to pin it


def refresh() -> None:
    """Rebuild the ladder from the central table, if the peer moved.

    Called on every base pick (cheap: hosts.py re-reads its snapshot at most
    once per 120 s), so a Windows host that changes address is followed without
    restarting anything. Respects AIRFLOW_BASE: a pinned base never moves.
    Added 2026-10-11 -- before this the ladder was import-time constants and a
    moved portal meant editing this file and restarting every consumer.
    """
    if FORCE_BASE:
        return
    try:
        sys.path.insert(0, HERE)
        import hosts as _hosts
        host = _hosts.get("sara_host")
    except Exception:
        return
    if not host:
        return
    want = "http://%s/airflow-api/api/v2" % host
    global BASES, PAGES, UI_BASE  # noqa: PLW0603
    if BASES and BASES[0][1] == want:
        return
    UI_BASE = "http://%s" % host
    BASES = (("portal", want),)
    PAGES = (("portal", "http://%s/airflow" % host),)

# The portal's forward to the api-server inside WSL drops roughly one request in
# four: it answers HTTP 502 with the body {"ok":false,"error":"Airflow
# api-server unreachable (127.0.0.1:8091)"}. Measured 2026-10-11 over 20 calls
# through urllib: 200, 200, 502, 502, 200 ... -- so the failure is in the
# portal's own proxy hop, not here and not in Airflow.
#
# That body used to be parsed as data and reported as 0 DAGs, because `_attempt`
# counted any HTTPError as an answer. It is not an answer: a server saying it
# could not reach its upstream is a transport failure wearing a status code, and
# the ladder exists precisely to move on when a rung cannot serve. So 502/503/504
# now raise Transport, and each rung is retried before the ladder moves, because
# the same rung usually answers on the next try.
RETRYABLE_STATUS = frozenset({502, 503, 504})
TRIES = 3                                 # per rung, for a retryable status or reset
# Retries that fire instantly land in the same bad window: the portal's 502s come
# in streaks of one or two, and three back-to-back tries can all hit the same
# one. Measured 2026-10-11 over 30 calls the longest bad streak was 2, so a short
# pause between tries is enough to step out of it, and it costs nothing when the
# first try succeeds -- which is the common case.
RETRY_DELAY_S = float(os.environ.get("AIRFLOW_RETRY_DELAY", "0.4"))


class AirflowError(RuntimeError):
    """A query that could not run. Never turned into an empty result."""


class _Result(dict):
    """A dict that also knows which base produced it.

    `data` is the parsed body, `base` is the label, `url` is what was called.
    Behaves like a dict for the JSON inside, so `r["dags"]` still works.
    """

    def __init__(self, data, base, url, status, elapsed_ms):
        super().__init__(data if isinstance(data, dict) else {"value": data})
        self.base = base
        self.url = url
        self.status = status
        self.elapsed_ms = elapsed_ms


def _pick_base():
    """Resolve the base for this call: env override, else first rung."""
    refresh()
    if FORCE_BASE:
        if FORCE_BASE in dict(BASES):
            return dict(BASES)[FORCE_BASE]
        if FORCE_BASE.startswith("http"):
            return FORCE_BASE
        raise AirflowError("AIRFLOW_BASE=%r is neither a label nor a URL" % FORCE_BASE)
    return BASES[0][1]


def _label(base):
    for name, url in BASES:
        if url == base:
            return name
    return base


def _attempt(base, path, timeout):
    url = base.rstrip("/") + "/" + path.lstrip("/")
    started = time.time()
    req = urllib.request.Request(url, headers={"Accept": "application/json"})
    # Assigned on every path that reaches the tail: the loop below either breaks
    # with both set, or raises.
    raw = ""
    status = 0
    for attempt in range(1, TRIES + 1):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                raw = r.read().decode("utf-8", "replace")
                status = r.status
        except urllib.error.HTTPError as exc:
            raw = exc.read().decode("utf-8", "replace")
            status = exc.code
            if status in RETRYABLE_STATUS:
                # The portal could not reach its upstream. Say so the way a dead
                # socket would, so the caller retries or moves the ladder on,
                # rather than handing the error body to a parser as data.
                if attempt < TRIES:
                    time.sleep(RETRY_DELAY_S)
                    continue
                raise Transport("HTTP %d from %s after %d tries"
                                % (status, _label(base), TRIES))
        except Exception as exc:
            raise Transport("%s: %s" % (type(exc).__name__, exc))
        break
    ms = int((time.time() - started) * 1000)
    try:
        data = json.loads(raw)
    except ValueError:
        data = {"_raw": raw[:2000]}
    return data, status, ms, url


class Transport(Exception):
    """The route did not answer at all (refused, timed out, reset)."""


def get(path, timeout=TIMEOUT_S, base=None):
    """Layer 0: fetch one API path.

    Returns a `_Result` carrying the parsed body plus which base answered.
    Raises `AirflowError` only when *no* rung could be tried -- a 404 from a
    live portal comes back as a normal result with `status == 404`, because
    "this endpoint does not exist" is information the caller wants.
    """
    rung = base or _pick_base()
    tried = []
    order = [rung] + [u for _, u in BASES if u != rung]
    if FORCE_BASE:
        order = [rung]      # a pinned base never silently falls back
    last = None
    for candidate in order:
        try:
            data, status, ms, url = _attempt(candidate, path, timeout)
        except Transport as exc:
            tried.append("%s (%s)" % (_label(candidate), exc))
            last = exc
            continue
        return _Result(data, _label(candidate), url, status, ms)
    raise AirflowError(
        "no Airflow route answered for %s: %s" % (path, "; ".join(tried) or last))


def base_now():
    """Which rung is first right now. Cheap: no request is made."""
    return _pick_base()


def post(path, body, timeout=TIMEOUT_S, base=None):
    """Layer 0: send one JSON body, with the same ladder as `get`.

    Added 2026-10-09 because triggering a run is the first thing anyone does
    with this file and it went through raw urllib, which has no fallback: with
    `portal-1.37` unreachable that call answered "Connection refused" instead of
    trying the rung that was up. A rung that refuses must move the ladder on,
    not end the call -- that is the whole reason the ladder exists.
    """
    rung = base or _pick_base()
    tried = []
    order = [rung] + [u for _, u in BASES if u != rung]
    if FORCE_BASE:
        order = [rung]
    payload = json.dumps(body).encode("utf-8")
    last = None
    for candidate in order:
        url = candidate.rstrip("/") + "/" + path.lstrip("/")
        req = urllib.request.Request(
            url, data=payload, method="POST",
            headers={"Content-Type": "application/json",
                     "Accept": "application/json"})
        started = time.time()
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                raw = r.read().decode("utf-8", "replace")
                status = r.status
        except urllib.error.HTTPError as exc:
            raw = exc.read().decode("utf-8", "replace")
            status = exc.code
        except Exception as exc:
            tried.append("%s (%s)" % (_label(candidate), exc))
            last = exc
            continue
        ms = int((time.time() - started) * 1000)
        try:
            data = json.loads(raw)
        except ValueError:
            data = {"_raw": raw[:2000]}
        return _Result(data, _label(candidate), url, status, ms)
    raise AirflowError(
        "no Airflow route answered POST %s: %s"
        % (path, "; ".join(tried) or last))


def probe(timeout=4.0):
    """Layer 0 self-test: try every rung against /version and report each."""
    out = []
    for label, url in BASES:
        started = time.time()
        try:
            data, status, ms, _ = _attempt(url, "/version", timeout)
            ok = status == 200 and "version" in data
            out.append({"base": label, "url": url, "status": status, "ok": bool(ok),
                        "ms": int((time.time() - started) * 1000),
                        "version": data.get("version"),
                        "error": None if ok else str(data)[:160]})
        except Transport as exc:
            out.append({"base": label, "url": url, "status": 0, "ok": False,
                        "ms": int((time.time() - started) * 1000),
                        "version": None, "error": str(exc)})
    return out


# ---------------------------------------------------------------- layer 1
# One function per resource. Each is a thin, *named* wrapper over layer 0 so a
# caller never has to remember a path, and so a path change is one edit.

def version():
    return get("/version")


def dags(limit=100, only_active=False, paused=None):
    """All DAG definitions. `paused=True/False` filters, `only_active` too."""
    r = get("/dags?limit=%d&only_active=%s" % (limit, str(bool(only_active)).lower()))
    if paused is not None and isinstance(r.get("dags"), list):
        r["dags"] = [d for d in r["dags"] if bool(d.get("is_paused")) == bool(paused)]
    return r


def dag(dag_id):
    return get("/dags/%s" % dag_id)


def dag_runs(dag_id, limit=100, state=None, order_by="-execution_date"):
    path = "/dags/%s/dagRuns?limit=%d&order_by=%s" % (dag_id, limit, order_by)
    if state:
        path += "&state=%s" % state
    return get(path)


def task_instances(dag_id, run_id=None, limit=100):
    """Task instances, for one run or for the whole DAG."""
    if run_id:
        path = "/dags/%s/dagRuns/%s/taskInstances?limit=%d" % (dag_id, run_id, limit)
    else:
        path = "/dags/%s/taskInstances?limit=%d" % (dag_id, limit)
    return get(path)


def dag_stats():
    """Per-DAG state counts in one call -- the cheap way to see what is failing."""
    return get("/dagStats")


def pools():
    return get("/pools")


def assets():
    return get("/assets")


def import_errors():
    """Parse errors. An empty list here is the healthy case."""
    return get("/importErrors")


def plugins():
    return get("/plugins")


def variables():
    return get("/variables")


def connections(limit=200):
    return get("/connections?limit=%d" % limit)


def event_logs(limit=50):
    return get("/eventLogs?limit=%d&order_by=-when" % limit)


def config():
    """Airflow's effective config. Large; layer 2 should not call this."""
    return get("/config")


# ---------------------------------------------------------------- layer 2

def state_counts(dag_id, limit=1000):
    """Tally dag-run states for one DAG. Returns counts, not rows."""
    r = dag_runs(dag_id, limit=limit)
    runs = r.get("dag_runs") or []
    counts = {}
    for run in runs:
        s = run.get("state") or "unknown"
        counts[s] = counts.get(s, 0) + 1
    return {"dag_id": dag_id, "total": len(runs), "states": counts, "base": r.base}


def summary():
    """Everything a dashboard needs, in the order the layers produce it.

    version -> dags -> dagStats -> importErrors -> pools -> assets, all through
    layer 1, so one unreachable base fails the whole call with `AirflowError`
    rather than a page of zeros.
    """
    v = version()
    d = dags()
    s = dag_stats()
    ie = import_errors()
    pl = pools()
    aset = assets()

    all_dags = d.get("dags") or []
    stats = s.get("dags") or []
    failed = []
    running = []
    for row in stats:
        for st in row.get("stats") or []:
            if st.get("state") == "failed" and st.get("count", 0) > 0:
                failed.append({"dag_id": row.get("dag_id"), "count": st["count"]})
            if st.get("state") == "running" and st.get("count", 0) > 0:
                running.append({"dag_id": row.get("dag_id"), "count": st["count"]})

    return {
        "base": d.base,
        "url": d.url,
        "version": v.get("version"),
        "dags": len(all_dags),
        "paused": sum(1 for x in all_dags if x.get("is_paused")),
        "import_errors": len(ie.get("import_errors") or []),
        "pools": pl.get("total_entries"),
        "assets": aset.get("total_entries"),
        "failed": failed,
        "running": running,
        "page": PAGES[0][1],
    }


# ---------------------------------------------------------------- layer 3
# The consumers are dagsflow.py (the page and its .json, already importing this
# file) and this server: `--mcp` exposes layers 1 and 2 over stdio so a question
# about Airflow is answered by one tool call instead of by curling a URL the
# caller has to know. Nothing new is measured here -- every tool is a layer 1
# or layer 2 function, and the ladder is still the only thing that decides
# which host answers.


def text(s):
    return {"content": [{"type": "text", "text": str(s)}]}


def fail(s):
    return {"content": [{"type": "text", "text": str(s)}], "isError": True}


def _guarded(fn, *args, **kwargs):
    """Run a layer 1/2 call and turn AirflowError into a readable failure.

    An unreachable Airflow must say which rung failed and why, not come back as
    an empty dict that reads like "0 DAGs".
    """
    try:
        return text(json.dumps(fn(*args, **kwargs), ensure_ascii=False, default=str))
    except AirflowError as exc:
        return fail(str(exc))
    except Exception as exc:                      # noqa: BLE001 - the reason is the message
        return fail("%s: %s" % (type(exc).__name__, exc))


TOOLS = [
    {"name": "airflow_summary",
     "description": "DAG count, paused count, import errors, running and failing "
                    "DAGs, and which portal NIC answered -- layer 2 in one call.",
     "inputSchema": {"type": "object", "properties": {}},
     "handler": lambda a: _guarded(summary)},
    {"name": "airflow_dags",
     "description": "List DAG definitions. Filter by only_active or by paused.",
     "inputSchema": {"type": "object", "properties": {
         "only_active": {"type": "boolean"},
         "paused": {"type": "boolean"},
         "limit": {"type": "integer", "description": "default 100"}}},
     "handler": lambda a: _guarded(dags, int(a.get("limit") or 100),
                                   bool(a.get("only_active")),
                                   a.get("paused"))},
    {"name": "airflow_dag_status",
     "description": "Run-state tally for one DAG: totals by state, not rows. "
                    "Use before reading runs, it is one call.",
     "inputSchema": {"type": "object", "properties": {
         "dag_id": {"type": "string"},
         "limit": {"type": "integer", "description": "runs to tally, default 1000"}}},
     "handler": lambda a: _guarded(state_counts, str(a.get("dag_id") or ""),
                                   int(a.get("limit") or 1000))},
    {"name": "airflow_runs",
     "description": "Recent dag runs for one DAG, newest first as the API "
                    "returns them; filter by state.",
     "inputSchema": {"type": "object", "properties": {
         "dag_id": {"type": "string"},
         "limit": {"type": "integer", "description": "default 100"},
         "state": {"type": "string", "description": "success | failed | running"}}},
     "handler": lambda a: _guarded(dag_runs, str(a.get("dag_id") or ""),
                                   int(a.get("limit") or 100), a.get("state"))},
    {"name": "airflow_import_errors",
     "description": "DAG files that do not parse. Empty is the healthy answer.",
     "inputSchema": {"type": "object", "properties": {}},
     "handler": lambda a: _guarded(import_errors)},
    {"name": "airflow_probe",
     "description": "Try every rung of the ladder against /version and report "
                    "which portal NIC answers and how fast. Layer 0 self-test.",
     "inputSchema": {"type": "object", "properties": {
         "timeout": {"type": "number", "description": "seconds per rung, default 4"}}},
     "handler": lambda a: text(json.dumps(
         {"base_now": _label(base_now()), "rungs": probe(float(a.get("timeout") or 4))},
         ensure_ascii=False))},
]


def handle(msg):
    method = msg.get("method")
    mid = msg.get("id")
    if method in ("notifications/initialized", "notifications/cancelled"):
        return None
    if method == "initialize":
        return {"jsonrpc": "2.0", "id": mid, "result": {
            "protocolVersion": PROTOCOL,
            "capabilities": {"tools": {}},
            "serverInfo": {"name": NAME, "version": VERSION},
            "instructions": ("Read-only access to Airflow through one ladder "
                             "(airflow_api.BASES). Every answer names the portal "
                             "NIC that produced it, because 23 DAGs from a "
                             "fallback and 23 DAGs from the portal are not the "
                             "same fact. Nothing here triggers a run.")}}
    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": mid, "result": {
            "tools": [{"name": t["name"], "description": t["description"],
                       "inputSchema": t["inputSchema"]} for t in TOOLS]}}
    if method == "tools/call":
        params = msg.get("params") or {}
        args = params.get("arguments") or {}
        for t in TOOLS:
            if params.get("name") == t["name"]:
                try:
                    return {"jsonrpc": "2.0", "id": mid, "result": t["handler"](args)}
                except Exception as exc:          # noqa: BLE001
                    return {"jsonrpc": "2.0", "id": mid,
                            "result": fail("%s: %s" % (type(exc).__name__, exc))}
        return {"jsonrpc": "2.0", "id": mid,
                "result": fail("no such tool: %s" % params.get("name"))}
    if method == "ping":
        return {"jsonrpc": "2.0", "id": mid, "result": {}}
    return {"jsonrpc": "2.0", "id": mid,
            "error": {"code": -32601, "message": "method not found: %s" % method}}


def serve_mcp():
    """stdio loop, the same shape as dag_mcp.py: one JSON object per line."""
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except ValueError:
            continue
        reply = handle(msg)
        if reply is not None:
            sys.stdout.write(json.dumps(reply) + "\n")
            sys.stdout.flush()


# ---------------------------------------------------------------- self-test

def _main(argv):
    """Layer-by-layer proof. `python3 airflow_api.py` runs every layer."""
    print("== layer 0: base ladder ==")
    for row in probe():
        print("  %-16s %-42s %s  %sms  %s%s" % (
            row["base"], row["url"], row["status"], row["ms"],
            ("v" + row["version"]) if row["version"] else "",
            ("  " + row["error"]) if row["error"] else ""))

    print("== layer 1: resources (first rung that answered) ==")
    for label, fn in (("version", version), ("dags", dags), ("pools", pools),
                      ("assets", assets), ("importErrors", import_errors),
                      ("plugins", plugins), ("variables", variables),
                      ("eventLogs", event_logs), ("dagStats", dag_stats)):
        try:
            r = fn()
            keys = ",".join(list(r.keys())[:4])
            print("  %-14s %s  base=%-14s %sms  keys=%s" % (
                label, r.status, r.base, r.elapsed_ms, keys))
        except AirflowError as exc:
            print("  %-14s FAILED %s" % (label, exc))

    print("== layer 2: aggregation ==")
    try:
        print("  " + json.dumps(summary(), indent=2)[:1200])
    except AirflowError as exc:
        print("  FAILED " + str(exc))
        return 1

    # One DAG, end to end, as proof that layer 1 composes.
    try:
        r = dags(limit=1)
        first = (r.get("dags") or [{}])[0].get("dag_id")
        if first:
            print("  state_counts(%s) = %s" % (first, state_counts(first)))
    except AirflowError as exc:
        print("  state_counts FAILED " + str(exc))
        return 1
    return 0


if __name__ == "__main__":
    # `--mcp` is how opencode starts this file (layer 3 over stdio); with no
    # argument it stays the layer-by-layer self-test it has always been, so
    # `python3 airflow_api.py` still prints the proof.
    if "--mcp" in sys.argv[1:]:
        serve_mcp()
        sys.exit(0)
    sys.exit(_main(sys.argv[1:]))
