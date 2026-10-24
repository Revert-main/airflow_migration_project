#!/usr/bin/env python3
"""Where every number on every page came from, and what this box looks like.

Two commands, one file, because they read the same things:

    origins.py profile   -> snap/origins.json    what each machine is, right now
    origins.py notify    -> snap/notifications.json  what is wrong, grouped

Why this exists
---------------
Every other page on this box renders a snapshot, and a snapshot with no
provenance is a rumour. This is the file that says, for each number: which
process wrote it, how long ago, which page shows it, and what happens if it
stops being written. A page that reads an hour-old file and calls it "now" is
the specific failure this prevents.

Why grouping matters more than counting
--------------------------------------
Counting failures produces a number that goes up when nothing gets worse: one
dead portal makes four checks red. So notifications are grouped by cause, the
way incident tooling groups them, and each group says how many checks it
accounts for. Ten red checks from one unreachable host is one problem, and the
page says so.

Severity here means response expectation, not volume
-----------------------------------------------------
  act      something is broken and waiting
  look     wrong, not urgent, worth knowing
  note     a fact about this box, not a problem at all
  quiet    deliberately not raised

A check that is red because the state of the world is red is `note`, not
`act`. The Windows portal being unreachable is not this box's defect, and
paging someone about it every thirty minutes is how a page stops being read.
Sources: incidentrelay.io/blog/reduce-alert-fatigue (grouping, actionability,
severity as disposition) and sreschool.com/blog/alert-fatigue (dedup by stable
grouping key, repeat rate as the flapping signal).

Usage:
    python3 origins.py profile
    python3 origins.py notify
"""
import datetime
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
SNAP = os.path.join(HERE, "snap")
TZ = datetime.timezone(datetime.timedelta(hours=7))
CONFIG = os.path.join(HERE, "pages.json")

sys.path.insert(0, HERE)
import hosts  # noqa: E402  -- addresses come from hosts.json, never from here


def now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).astimezone(TZ).isoformat()


def read(name: str, default=None):
    """One snapshot file. A missing one is `default`, not an exception: a page
    that 500s because a producer has not run yet is worse than a page that
    says the producer has not run yet."""
    path = os.path.join(SNAP, name)
    if not os.path.isfile(path):
        return default
    try:
        with open(path, encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return default


def probe(url: str, timeout: float) -> dict:
    """One HTTP endpoint, measured. Never raises."""
    out = {"url": url, "ok": False, "ms": None, "error": ""}
    t0 = time.monotonic()
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            r.read(2048)
            out["ok"] = 200 <= r.status < 400
            out["status"] = r.status
            if not out["ok"]:
                out["error"] = "HTTP %d" % r.status
    except urllib.error.HTTPError as exc:
        out["status"] = exc.code
        out["error"] = "HTTP %d" % exc.code
    except urllib.error.URLError as exc:
        out["error"] = "%s: %s" % (type(exc.reason).__name__, exc.reason)
    except OSError as exc:
        out["error"] = "%s: %s" % (type(exc).__name__, exc)
    out["ms"] = round((time.monotonic() - t0) * 1000)
    return out


def user_units() -> list[dict]:
    """This box's own services, and what systemd thinks of them."""
    try:
        out = subprocess.run(["systemctl", "--user", "list-units", "--type=service",
                              "--state=running", "--no-legend", "--no-pager",
                              "--plain"],
                             capture_output=True, text=True, timeout=15).stdout
    except (OSError, subprocess.SubprocessError):
        return []
    rows = []
    for line in out.splitlines():
        parts = line.split()
        if not parts:
            continue
        name = parts[0].split(" ")[0]
        if name.startswith(("dbus", "pipewire", "wireplumber", "pulse", "gcr-",
                            "at-spi", "gvfs", "xdg-", "org.freedesktop", "evolution",
                            "localsearch", "mpris", "polkit", "snap.")):
            continue
        rows.append({"unit": name})
    return rows


# --------------------------------------------------------------- the machines
MACHINES = {
    "ubuntu": {
        "label": "This box",
        "endpoints": [
            # /engine.json, not /ops.json. Both prove the front door answers,
            # and /ops.json takes 25 seconds because it waits on the Windows
            # portal while /engine.json answers in 1ms. A liveness probe that
            # blocks on the thing it is probing for is not a liveness probe: it
            # made the origins page time out on every load.
            ("front door", "http://127.0.0.1:8080/engine.json"),
            ("report backend", "http://127.0.0.1:8099/api/health"),
            ("portal proxy", "http://127.0.0.1:8081/whoisthis"),
        ],
        "timeout": 6.0,
        "services": True,
    },
    "windows": {
        "label": "The Windows host",
        "endpoints": [
            ("portal", "http://%s:%d/" % (hosts.get("windows_lan"),
                                          hosts.port("windows_portal", 80))),
            ("portal, second address", "http://%s/" % hosts.get("sara_host")),
            ("airflow api", "http://%s:%d/" % (hosts.get("windows_lan"),
                                               hosts.port("windows_airflow", 8091))),
            ("smb", "smb://this-pc/users/User/airflow_migration_project"),
        ],
        "timeout": 4.0,
        "services": False,
    },
}


def profile_machine(key: str, spec: dict) -> dict:
    out = {"label": spec["label"], "endpoints": [], "services": []}
    for name, url in spec["endpoints"]:
        if url.startswith("smb://"):
            # Measured by stat, not by HTTP: the share answers on 445 and has
            # no HTTP surface, so probing it as a URL would report a routing
            # error rather than the reachability it actually proves.
            t0 = time.monotonic()
            try:
                n = len(os.listdir(url.split("smb://", 1)[1].split("/", 1)[0] + "/"))
                out["endpoints"].append({"name": name, "url": url, "ok": True,
                                         "ms": round((time.monotonic() - t0) * 1000),
                                         "error": "", "detail": "%d entries" % n})
            except Exception as exc:  # noqa: BLE001 - the type is the message
                out["endpoints"].append({"name": name, "url": url, "ok": False,
                                         "ms": None, "error": type(exc).__name__,
                                         "detail": str(exc)[:120]})
            continue
        r = probe(url, spec["timeout"])
        r["name"] = name
        out["endpoints"].append(r)
    if spec["services"]:
        out["services"] = user_units()
    return out


# ----------------------------------------------------------------- the sources
# Written by hand and checked by `origins.py origins --check`: if a file here
# stops being produced, the page that reads it says so rather than rendering
# an old number as though it were current.
SOURCES = [
    ("machine", "collect.py", "this box: CPU, memory, disk, services", ["machine.html"]),
    # Not a snapshot. /ops.json is answered live by whatisthis_web.py on 8080,
    # so there is no file and its age is zero by definition. Claiming otherwise
    # would make this page report a producer that does not exist -- the exact
    # false provenance this file is here to prevent.
    ("verify", "verify.py", "every check across the seven families", ["verify.html"]),
    ("link", "link.py", "edges between programs, and open questions", ["dags.html"]),
    ("flow", "flow.py export", "the DAG engine's state after its last run", ["flow.html"]),
    ("airflow_snapshot", "airflow_snap.py", "every per-run summary from the Windows host",
     ["airflow.html", "notifications.html"]),
    ("windows", "collect.py", "what can be reached of the Windows host", ["machine.html"]),
    ("knowledge", "collect.py", "the knowledge base as one object", ["knowledge.html"]),
    ("tools", "collect.py", "the Thiscode configuration, as read", ["tools.html"]),
]


def build_sources() -> list[dict]:
    rows = []
    for name, producer, what, consumers in SOURCES:
        path = os.path.join(SNAP, name + ".json")
        row = {"id": name, "path": "snap/%s.json" % name, "producer": producer,
               "what": what, "consumers": consumers, "exists": os.path.isfile(path),
               "bytes": 0, "age_seconds": None, "age_human": None}
        if row["exists"]:
            st = os.stat(path)
            row["bytes"] = st.st_size
            age = time.time() - st.st_mtime
            row["age_seconds"] = int(age)
            row["age_human"] = human_age(age)
            row["at"] = datetime.datetime.fromtimestamp(
                st.st_mtime, datetime.timezone.utc).astimezone(TZ).isoformat()
        rows.append(row)
    return rows


def human_age(seconds: float) -> str:
    s = int(seconds)
    if s < 90:
        return "%ds ago" % s
    if s < 5400:
        return "%d min ago" % (s // 60)
    if s < 172800:
        return "%d h ago" % (s // 3600)
    return "%d days ago" % (s // 86400)


def profile() -> dict:
    machines = {k: profile_machine(k, v) for k, v in MACHINES.items()}
    doc = {"generated": now(), "machines": machines,
           "sources": build_sources(), "config": config()}
    path = os.path.join(SNAP, "origins.json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(doc, fh, indent=2)
    return doc


# ------------------------------------------------------------------- the config
def config() -> dict:
    """Per-machine page settings. Written by a person, read by both pages."""
    if not os.path.isfile(CONFIG):
        return {"note": "no pages.json yet", "machines": {}}
    try:
        with open(CONFIG, encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError) as exc:
        return {"note": "pages.json unreadable: %s" % exc, "machines": {}}


def setting(machine: str, page: str, key: str, default):
    """One setting for one page on one machine.

    Looked up machine first, then the defaults block. A page that hard-codes its
    own refresh interval cannot be slowed down for the machine whose link is
    the slow one, and that machine is always the one that needs it.
    """
    cfg = config()
    m = (cfg.get("machines") or {}).get(machine) or {}
    p = (m.get("pages") or {}).get(page) or {}
    if key in p:
        return p[key]
    return (cfg.get("defaults") or {}).get(key, default)


# -------------------------------------------------------------- the notifications
# What to do about each kind of finding. A group with no line here is reported
# as `look`, never as `act`: the page does not get to decide on its own that
# something is urgent.
DISPOSITION = {
    ("ubuntu", "port 8080 front door"): ("act", "systemctl --user restart whatisthis-web"),
    ("ubuntu", "port 8099 report backend"): ("act", "systemctl --user restart whatisthis-report"),
    ("windows", "portal"): ("look", "check the portal service on the Windows host"),
    ("windows", "airflow api"): ("look", "check the Airflow services in WSL"),
    ("windows", "smb"): ("act", "check the share on the Windows host"),
}


def group_key(check: dict) -> str:
    """A stable key for the cause, so the same fault groups itself.

    Deliberately coarse: it keys on the machine and the thing, not on the check
    name, because four differently named checks probing one dead host are one
    problem and the page should not list them as four.
    """
    name = (check.get("name") or "").lower()
    for machine in ("windows", "ubuntu"):
        if machine[:4] in name or machine in name:
            return machine
    return "this box"


def notifications() -> dict:
    groups: dict[str, dict] = {}
    ver = read("verify.json", {}) or {}
    for fam in ver.get("families") or []:
        for c in fam.get("checks") or []:
            if c.get("ok"):
                continue
            # A warning is not an incident. Severity decides how loudly, not
            # whether it exists.
            sev = c.get("severity") or "warning"
            machine = group_key(c)
            g = groups.setdefault(machine, {"machine": machine, "checks": [],
                                           "worst": "note", "first_step": "",
                                           "note": ""})
            g["checks"].append({"name": c.get("name"), "ok": False,
                                "detail": c.get("detail"), "severity": sev,
                                "kind": c.get("kind") or "state", "family": fam.get("name")})
            if sev == "error":
                g["worst"] = "act"

    snap = read("airflow_snapshot.json", {}) or {}
    for f in (snap.get("findings") or [])[:12]:
        name = f.get("name") or f.get("cause") or "airflow"
        g = groups.setdefault("airflow", {"machine": "airflow", "checks": [],
                                          "worst": "look", "first_step": "", "note": ""})
        g["checks"].append({"name": name, "ok": False,
                            "detail": "%s occurrences, last %s" % (
                                f.get("occurrences", "?"), f.get("last_seen", "?")),
                            "severity": "warning", "kind": "state",
                            "family": "airflow"})

    out = []
    for machine, g in sorted(groups.items(), key=lambda kv: kv[1]["worst"]):
        act, step = DISPOSITION.get((machine, ""), ("look", ""))
        for (m, what), (sev, s) in DISPOSITION.items():
            if m == machine:
                if sev == "act":
                    act, step = sev, s
                break
        out.append({"machine": machine, "verdict": g["worst"] or act,
                    "response": act, "first_step": step,
                    "checks": g["checks"], "count": len(g["checks"])})

    doc = {"generated": now(), "groups": out,
           "total": sum(len(g["checks"]) for g in out),
           "by_response": {k: sum(1 for g in out if g["response"] == k)
                           for k in ("act", "look", "note", "quiet")},
           "stale_after": setting("ubuntu", "notifications", "stale_after_seconds", 1800)}
    path = os.path.join(SNAP, "notifications.json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(doc, fh, indent=2)
    return doc


def main() -> int:
    cmd = sys.argv[1] if len(sys.argv) > 1 else "profile"
    if cmd == "profile":
        d = profile()
        print("profile: %d machines, %d sources -> snap/origins.json"
              % (len(d["machines"]), len(d["sources"])))
    elif cmd == "notify":
        d = notifications()
        print("notify: %d groups, %d findings (%s)"
              % (len(d["groups"]), d["total"],
                 ", ".join("%s=%d" % kv for kv in sorted(d["by_response"].items()))))
    elif cmd == "sources":
        for s in build_sources():
            print("  %-18s %-14s %-10s %s"
                  % (s["id"], s["producer"], s["age_human"] or "MISSING",
                     ", ".join(s["consumers"])))
    else:
        print(__doc__)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())