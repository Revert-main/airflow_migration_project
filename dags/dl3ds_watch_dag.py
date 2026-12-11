# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.099682
"""dl3ds_watch: watch the 3ds Max 2026 installer download and say when it is ready.

The download runs on the Ubuntu box, not here. `~/dl3dsmax.py run` under the
`dl3dsmax.service` user unit resumes whatever is already on disk and republishes
progress to `~/whatisthis/dl3ds_progress.json` every half second by atomic
replace. `whatisthis-web` reads that file and serves it as `GET /dl3ds.json`,
which is what this DAG polls.

Why this is a watcher and not the downloader. This DAG runs inside WSL on the
Windows host. The files are on the Ubuntu box. SMB reads them and refuses a
write (STATUS_ACCESS_DENIED, measured), and the frontend has no write route on
purpose -- every side effect it owns is POST_ONLY or refused. So nothing in the
LAN can start a systemd unit on that box, and a stall is reported here together
with the exact command, for a person or an agent on the box to run. A DAG that
claimed to restart it would be claiming a capability nobody has measured.

Schedule is every 5 minutes. 5.38 GB at the measured ~10 MB/s is about nine
minutes of transfer, and the file is republished twice a second, so polling
faster buys nothing but two more HTTP calls per run.

Addresses are candidates, not constants: the same list-of-probed-bases pattern
as `localsync_client`, overridable with `WT_DL3DS_URLS`. If none answers the
error names every one it tried instead of falling through to a value that would
look identical to success.
"""

from __future__ import annotations

import datetime
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

from airflow.sdk import dag, task
from airflow.task.trigger_rule import TriggerRule

sys.path.insert(0, str(Path(__file__).resolve().parent))
from infinity_summary import FAIL, PASS, WARN, summarise, verdict

# Probed in order; the first that answers /ops.json is used for this run.
# Mint is on VMware NAT (192.168.108.128) again since 2026-10-22: its NIC had no
# The old 192.168.108.128 (VMware NAT) answers nothing now, and a probe that
# waits for a timeout is a DAG that fails every run.
DEFAULT_BASES = "http://192.168.108.130:8080,http://192.168.108.128:8080,http://127.0.0.1:8080"
PROBE_TIMEOUT = 4
CALL_TIMEOUT = 15

# dl3dsmax.py republishes twice a second, so a gap this long means the writer
# stopped -- not a slow network and not a slow disk.
STALL_SECONDS = 900

# Read from the progress file so this DAG and the page cannot disagree about
# what was downloaded or where it went.
DEST = ("/run/media/ubuntu/0aef0218-d999-4265-8d3f-5944667b7e4a"
        "/home/ubuntu/3dsmax_installer")
PARTS = [
    ("Autodesk_3ds_Max_2026_EFGJKPS_Win_64bit_001_002.exe", 16366976),
    ("Autodesk_3ds_Max_2026_EFGJKPS_Win_64bit_002_002.7z", 5760931476),
]

_found: str | None = None


# ------------------------------------------------------------------- helpers


def fmt(n) -> str:
    """Bytes the way dl3dsmax.py prints them, so both readouts match."""
    try:
        n = int(n)
    except (TypeError, ValueError):
        return "?"
    if n >= 1 << 30:
        return "%.2f GB" % (n / (1 << 30))
    if n >= 1 << 20:
        return "%.1f MB" % (n / (1 << 20))
    return "%d KB" % (n >> 10)


def bases() -> list[str]:
    raw = os.environ.get("WT_DL3DS_URLS") or DEFAULT_BASES
    return [b.strip().rstrip("/") for b in raw.split(",") if b.strip()]


def _get(base: str, path: str, timeout: int = CALL_TIMEOUT):
    req = urllib.request.Request(base + path, headers={"Connection": "close"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        raw = r.read()
    return json.loads(raw) if raw else {}


def _reachable(base: str) -> bool:
    """Is the frontend up? Probed on the route this DAG actually reads.

    It used to probe /ops.json, which is NOT a cheap liveness check: that
    endpoint waits on six upstream reads (engine, portal, airflow, windows
    probes) and was measured taking 79 s when one of them stalls. With a 4 s
    probe timeout, a perfectly healthy frontend read as "down", and the DAG
    failed with "the Ubuntu frontend answered on none of: ..." -- twice on
    2026-11-11 at 10:05 and 10:10 while /ops.json answered in 3 ms from mint.

    /dl3ds.json is the route this DAG reads anyway, and it is one file read
    with no upstream fan-out, so a timeout on it really does mean the
    frontend is not answering. The old route is kept as a second chance:
    if the data route is missing but the frontend is plainly alive, that is
    still a usable frontend and the run should say so in its report rather
    than die before it starts.
    """
    try:
        _get(base, "/dl3ds.json", PROBE_TIMEOUT)
        return True
    except Exception:
        pass
    try:
        _get(base, "/ops.json", PROBE_TIMEOUT * 3)
        return True
    except Exception:
        return False


def pick_base() -> str:
    """First candidate that answers. Cached per process after one success."""
    global _found
    if _found and _reachable(_found):
        return _found
    tried = []
    for base in bases():
        tried.append(base)
        if _reachable(base):
            _found = base
            return base
    raise RuntimeError(
        "the Ubuntu frontend answered on none of: %s. On the Ubuntu box: "
        "systemctl --user status whatisthis-web; curl -s "
        "http://127.0.0.1:8080/dl3ds.json. If it is up and these addresses are "
        "wrong for this network, set WT_DL3DS_URLS." % ", ".join(tried)
    )


def age_of(progress: dict, now: float | None = None) -> float | None:
    """Seconds since the progress file was republished, or None if unknown."""
    updated = progress.get("updated")
    if not isinstance(updated, (int, float)):
        return None
    import time
    return max(0.0, (time.time() if now is None else now) - float(updated))


def classify(progress: dict, now: float | None = None) -> tuple[str, list[str]]:
    """Decide what this run means. Returns (verdict, reasons).

    Shared by the report task so the summary and the payload cannot drift apart:
    one rule, one place, exactly as `localsync_client.needs_work` is shared by
    the two repair DAGs.
    """
    reasons: list[str] = []
    state = str(progress.get("state") or "absent")
    if state == "absent":
        return FAIL, [
            "no progress file: dl3dsmax.py has never published one on that box. "
            "Run `systemctl --user start dl3dsmax` there; it resumes, so this "
            "costs nothing if a partial file is already there."
        ]
    if state == "done":
        return PASS, ["all %d parts complete (%s)" % (len(PARTS),
                                                      fmt(progress.get("have")))]
    if state == "error":
        return FAIL, ["dl3dsmax.py gave up; its log lines are in the progress "
                      "file: %s" % ("; ".join(progress.get("log") or []) or "none")]
    if state == "stopped":
        return WARN, ["stopped by a signal; `systemctl --user start dl3dsmax` "
                      "resumes from what is on disk"]

    # state == downloading, or something this file has never said before
    age = age_of(progress, now)
    if age is None:
        return WARN, ["state=%s but the file carries no update timestamp, so "
                      "the stall check cannot run" % state]
    if age > STALL_SECONDS:
        return FAIL, [
            "no progress for %d s while state=%s: the writer stopped. "
            "`systemctl --user restart dl3dsmax` on the Ubuntu box; it resumes "
            "from %s of %s." % (int(age), state, fmt(progress.get("have")),
                                fmt(progress.get("size")))
        ]
    return PASS, ["downloading, last publish %d s ago" % int(age)]


# ------------------------------------------------------------------- DAG


@dag(
    dag_id="dl3ds_watch",
    schedule="*/5 * * * *",
    start_date=datetime.datetime(2026, 10, 8),
    catchup=False,
    max_active_runs=1,
    tags=["monitoring", "download", "3dsmax"],
    default_args={"owner": "sarah_ai", "retries": 0},
    doc_md="""## dl3ds_watch

Polls `GET /dl3ds.json` on the Ubuntu box every 5 minutes and reports the state
of the 3ds Max 2026 installer download: downloading, stalled, stopped, done or
gave up.

It observes and it says so. Nothing on the LAN can restart a systemd unit on
the Ubuntu box, so a stall is reported with the exact command to run there
instead of being repaired from here.

When the state is `done` the payload carries the destination path and both part
filenames, which is what the installer needs on the Windows machine.
""",
)
def dl3ds_watch():

    @task
    def read_progress() -> dict:
        """The progress file as dl3dsmax.py last published it, plus where from."""
        base = pick_base()
        progress = _get(base, "/dl3ds.json")
        progress["_base"] = base
        progress["_age_s"] = age_of(progress)
        return progress

    @task(trigger_rule=TriggerRule.ALL_DONE)
    def report(progress: dict) -> dict:
        """One verdict block, written as Markdown and JSON like every other DAG."""
        state = str(progress.get("state") or "absent")
        overall, reasons = classify(progress)
        parts = progress.get("parts") or []
        rows = {
            "state": state,
            "have / size": "%s / %s" % (fmt(progress.get("have")),
                                        fmt(progress.get("size"))),
            "percent": "%s %%" % progress.get("percent", "?"),
            "last publish": ("%d s ago" % progress["_age_s"]
                             if progress.get("_age_s") is not None else "unknown"),
            "stall threshold": "%d s" % STALL_SECONDS,
            "speed": ("%s/s" % fmt(progress.get("speed_bps"))
                      if progress.get("speed_bps") else "idle"),
            "eta": ("%d s" % progress["eta_s"]
                    if progress.get("eta_s") else "-"),
            "parts complete": "%d of %d" % (sum(1 for p in parts if p.get("done")),
                                            len(PARTS)),
            "read from": progress.get("_base", "?"),
            "destination": progress.get("dest", DEST),
        }
        verdict_block = summarise(
            "dl3ds_watch",
            "3ds Max 2026 installer: %s" % state,
            rows,
            overall=verdict(overall),
            notes=reasons,
        )
        return {
            "state": state,
            "overall": verdict_block["overall"],
            "reasons": reasons,
            "dest": progress.get("dest", DEST),
            "parts": [{"name": n, "size": s} for n, s in PARTS],
            "ready": state == "done",
            "next_step": (
                "copy %s to the Windows machine and run the .exe; it is the "
                "ODIS self-extractor that pulls in the .7z beside it"
                % os.path.join(progress.get("dest", DEST), PARTS[0][0])
                if state == "done" else
                "nothing to do yet; this DAG reports every 5 minutes"
            ),
        }

    # Passed as an argument, not wired with >>: a TaskFlow edge is a call
    # argument (see health_check_dag.py), and calling read_progress() a second
    # time for the >> line would have asked Airflow to run the same fetch twice
    # and then wait for both.
    progress = read_progress()
    report(progress)


dl3ds_watch()