"""HTTP client for the Ubuntu-side `localsync` service. A library, not a DAG.

The sync service runs on the Ubuntu box (192.168.108.128) and listens on
0.0.0.0:8092. Nothing else on this machine has to think about how to reach it:

    from localsync_client import call
    status = call("/status")

Which address is used is decided here, once, by probing. The WSL distro that
runs these DAGs sits behind Windows on a different subnet from the Ubuntu box,
so a single hard-coded address would be a guess: the box answers on
192.168.108.128 from this side, and whether that route also works in the other
direction depends on the router between them. `LOCALSYNC_URLS` overrides the
candidate list; every candidate is tried with a short `/health` probe and the
first one that answers is remembered for the rest of the process.

If none answers, the error says which ones were tried and that the service
itself may be down -- `systemctl --user start localsync` on the Ubuntu box --
because a silent fallback to a wrong address is worse than a failed task.
"""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request

# Loopback first: localsync now runs as a user service on the same WSL distro
# that runs Airflow, so it is a local process and 127.0.0.1 is where it is.
# The old address stays second -- it is the box this file was written for, and
# on a machine where the service really is a separate host the loopback probe
# simply fails and the list carries on to it. `LOCALSYNC_URLS` still overrides
# the whole list.
DEFAULT_BASES = "http://127.0.0.1:8092,http://192.168.108.128:8092"
PROBE_TIMEOUT = 4
CALL_TIMEOUT = 45

_found: str | None = None


def bases() -> list[str]:
    raw = os.environ.get("LOCALSYNC_URLS") or DEFAULT_BASES
    return [b.strip().rstrip("/") for b in raw.split(",") if b.strip()]


def _probe(base: str) -> bool:
    req = urllib.request.Request(base + "/health", headers={"Connection": "close"})
    try:
        with urllib.request.urlopen(req, timeout=PROBE_TIMEOUT) as r:
            return r.status == 200
    except Exception:
        return False


def sync_base() -> str:
    """First candidate that answers /health. Cached after the first success."""
    global _found
    if _found and _probe(_found):
        return _found
    tried = []
    for base in bases():
        tried.append(base)
        if _probe(base):
            _found = base
            return base
    raise RuntimeError(
        "localsync is not answering on any of: %s. "
        "On the Ubuntu box (192.168.108.128): systemctl --user start localsync; "
        "check http://<ubuntu>:8092/health from a browser. If the service is up "
        "but these addresses are wrong for this network, set LOCALSYNC_URLS."
        % ", ".join(tried)
    )


def call(path: str, method: str = "GET", body: dict | None = None,
         timeout: int = CALL_TIMEOUT):
    """One call to localsync. Returns parsed JSON, raises with the body on error."""
    base = sync_base()
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(base + path, data=data, method=method)
    req.add_header("Connection", "close")
    if data:
        req.add_header("Content-Type", "application/json")
    token = os.environ.get("LOCALSYNC_TOKEN")
    if not token:
        # Airflow tasks run in WSL with no LOCALSYNC_TOKEN in their
        # environment, so every POST went out without the header and the
        # server answered 403 "X-Localsync-Token required" (measured
        # 2026-10-24, local_change_watch/apply try 4). The token belongs to
        # localsync.service on the Ubuntu box; data/localsync.token is its
        # copy, refreshed by refresh_local_token() below or by hand.
        try:
            _here = os.path.dirname(os.path.abspath(__file__))
            with open(os.path.join(_here, "..", "data", "localsync.token"),
                      encoding="utf-8") as _fh:
                token = _fh.read().strip() or None
        except OSError:
            token = None
    if token:
        req.add_header("X-Localsync-Token", token)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            raw = r.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        detail = e.read()[:400].decode("utf-8", "replace")
        raise RuntimeError(f"{method} {base}{path} -> HTTP {e.code}: {detail}") from e
    except urllib.error.URLError as e:
        # A base that probed fine can still fail here, so drop it from the cache
        # and let the next call re-probe rather than hammer a dead address.
        global _found
        if _found == base:
            _found = None
        raise RuntimeError(
            f"cannot reach localsync at {base} ({e.reason}); "
            f"service may be stopped on the Ubuntu box"
        ) from e


def needs_work(status: dict) -> tuple[bool, list[str]]:
    """Is there anything a repair pass should do? Returns (yes, reasons).

    Shared by local_sync_all and local_change_watch so the two runs decide the
    same way -- a rule that lives in one DAG file and is copied into another is
    a rule that eventually differs between them.
    """
    reasons: list[str] = []
    if not status.get("ok"):
        bad = [f"{r.get('name')}={r.get('state')}"
               for r in status.get("locals") or [] if not r.get("ok")]
        reasons.append("locals not ok: " + (", ".join(bad) or "unknown"))
    dags = status.get("dags") or {}
    for side in ("push", "pull"):
        if dags.get(side):
            reasons.append(f"dag files waiting to be {side}ed: "
                           f"{', '.join(dags[side])}")
    if dags.get("conflict"):
        reasons.append("dag conflicts need a human: "
                       + ", ".join(c.get("file", "?") for c in dags["conflict"]))
    units = status.get("units") or {}
    for name, info in units.items():
        if info.get("exists") and info.get("active") != "active":
            reasons.append(f"{name} is {info.get('active')}")
    return bool(reasons), reasons
