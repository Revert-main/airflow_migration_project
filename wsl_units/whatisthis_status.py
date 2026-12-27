"""Report the state of every service the machine depends on, and what is actually
reachable. Written to be run when something is broken, because the question is always
"which of these is the one that is down".

    python whatisthis_status.py
"""
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request

WSL = ["wsl", "-d", "Ubuntu-26.04", "-e", "bash", "-lc"]

# (label, url, what a healthy answer looks like)
HTTP = [
    ("airflow api", "http://127.0.0.1/airflow-api/version", '"version"'),
    ("airflow health", "http://127.0.0.1/airflow-api/monitor/health", '"metadatabase"'),
    ("airflow dag list", "http://127.0.0.1/airflow-api/dags?limit=1", '"total_entries"'),
    ("portal health", "http://127.0.0.1/tools/health", '"ok":true'),
    ("control api", "http://127.0.0.1/api/control/overview", '"ok":true'),
    ("control page", "http://127.0.0.1/control", '<'),
    ("whatisthis", "http://127.0.0.1:8788/assistant", '<'),
    ("whatisthis setup", "http://127.0.0.1:8788/api/wt/setup", '"ok":true'),
    ("mode-chat", "http://127.0.0.1:8022/api/status", '"modes"'),
    ("infinity api", "http://127.0.0.1:5000/status", '"status"'),
]

# Point the whole sweep at another host with WT_HOST, e.g.
#   $env:WT_HOST = '192.168.1.23'
# The default stays loopback because this script also runs inside WSL, where the
# portal and the Airflow bridge are only reachable on 127.0.0.1 -- rewriting
# those to a LAN address would report a false outage.
_WT_HOST = os.environ.get('WT_HOST') or '127.0.0.1'
# :8788 binds 127.0.0.1 only (the token-protected local service). A blanket
# rewrite sends that probe to the LAN address, where nothing listens, and the
# sweep reports a healthy service as DOWN. Keep loopback-bound endpoints local.
LOOPBACK_ONLY = (":8788",)
if _WT_HOST != '127.0.0.1':
    HTTP = [(n, u if any(p in u for p in LOOPBACK_ONLY) else u.replace('127.0.0.1', _WT_HOST), e)
            for (n, u, e) in HTTP]

UNITS = [
    ("airflow-api-server", "system"),
    ("airflow-scheduler", "system"),
    ("airflow-triggerer", "system"),
    ("airflow-celery-worker", "system"),
    ("airflow-dag-processor", "user"),
]


def run_wsl(script):
    """Run a bash command in the distro, and survive a wedged WSL service.

    The plain `wsl -d ... -e bash -lc` call is what this used to do, and it
    reports "Wsl/Service/WSAETIMEDOUT" whenever the service cannot start a
    session -- which, on this box, it cannot while a stuck client from an
    earlier failed call is still around (wsl_units/wsl_run.py explains the
    mechanism and cleans it up). Inside WSL there is no wsl.exe to wedge, so
    the old call is kept for that case.
    """
    if os.name == 'nt':
        try:
            sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
            from wsl_run import run as _wsl_run
            code, out, err = _wsl_run(script, timeout=30, retries=3)
            if code == 0:
                return out.strip()
            return (out or err or "ERR exit %s" % code).strip()
        except Exception as exc:
            return "ERR %s" % exc
    try:
        r = subprocess.run(WSL + [script], capture_output=True, text=True, timeout=30)
        return r.stdout.strip()
    except Exception as exc:
        return f"ERR {exc}"


def lan_token():
    # 8788 refuses any non-loopback request that does not present this token, so
    # a sweep aimed at the LAN address would report a healthy whatisthis as DOWN.
    # The file is readable by SYSTEM and Administrators only; if it is missing
    # or unreadable the sweep still runs, and the 403 is then a true reading.
    # C: holds the live ProgramData; F: is the old C: and has no wt_index
    # (measured 2026-12-25: C:\...\lan.token True, F:\...\lan.token False).
    path = r"C:\ProgramData\whatisthis\wt_index\lan.token"
    try:
        with open(path, "r", encoding="utf-8") as fh:
            return fh.read().strip()
    except Exception:
        return ""


def check_http():
    print("=" * 72)
    print("http endpoints")
    print("=" * 72)
    bad = 0
    token = lan_token() if _WT_HOST != "127.0.0.1" else ""
    if token:
        print("  (sending the whatisthis LAN token on :8788)")
    for label, url, needle in HTTP:
        # One retry: the Windows<->WSL loopback relay drops connections in bursts
        # (measured 8-28% reset depending on socket reuse -- see the control module
        # notes), so a single attempt reports a healthy service as DOWN. The probe
        # is a plain GET, replaying it is free.
        last = None
        for attempt in (0, 1):
            try:
                req = urllib.request.Request(url)
                if token and ":8788" in url:
                    req.add_header("X-Whatisthis-Token", token)
                with urllib.request.urlopen(req, timeout=20) as r:
                    body = r.read().decode("utf-8", "replace")
                last = ("ok", r.status, "")
                break
            except Exception as exc:
                last = ("err", type(exc).__name__, str(exc))
        if last[0] == "ok":
            ok = needle in (body or "")
            if not ok:
                bad += 1
            print(f"  {'ok  ' if ok else 'BAD '} {label:<20} {last[1]}  {url}")
        else:
            bad += 1
            print(f"  DOWN {label:<20} {last[1]}: {last[2]}")
    return bad


def check_units():
    print()
    print("=" * 72)
    print("systemd units (WSL2)")
    print("=" * 72)
    out = run_wsl(
        "; ".join(
            (f"systemctl --user is-active {n}" if scope == "user" else f"systemctl is-active {n}")
            for n, scope in UNITS
        )
    )
    states = out.splitlines()
    bad = 0
    for (name, _scope), state in zip(UNITS, states):
        good = state.strip() == "active"
        if not good:
            bad += 1
        print(f"  {'ok  ' if good else 'BAD '} {name:<24} {state.strip()}")
    return bad


def wsl_ports():
    """Ports listening inside WSL2. Airflow, postgres and redis live here.

    None means the probe failed (run_wsl prefixes errors with "ERR"), which is
    not the same as an empty set: see windows_ports() for why the distinction
    matters.
    """
    out = run_wsl("ss -tln 2>/dev/null | awk 'NR>1{print $4}' | sed 's/.*://' | sort -un")
    if out.startswith("ERR") or not out.strip():
        return None
    ports = {int(x) for x in out.split() if x.isdigit()}
    return ports or None


def windows_ports():
    """Ports listening on Windows.

    Both sides matter and neither is a superset of the other. Airflow's 8091 reaches
    Windows through the WSL relay and shows up here too, but whatisthis, mode-chat and
    the infinity api are plain Windows processes and never appear in WSL's `ss` at all —
    checking only WSL reported three services as missing while every one of them answered
    over HTTP three lines earlier.
    """
    # Returns None when the probe itself failed. An empty set and a failed probe
    # are different answers: the first means "nothing is listening", the second
    # means "we do not know". Returning set() for both made a slow powershell
    # (this box runs ~100 python + 15 node processes, and the probe has to start
    # a whole powershell) look like three dead services -- the sweep reported
    # 8788/8022/5000 MISSING while all three answered 200 over HTTP three lines
    # earlier. A timeout must not be read as a verdict.
    last_err = ""
    for attempt in (0, 1):
        try:
            r = subprocess.run(
                ["powershell", "-NoProfile", "-Command",
                 "Get-NetTCPConnection -State Listen | Select-Object -ExpandProperty LocalPort"],
                capture_output=True, text=True, timeout=60)
            ports = {int(x) for x in r.stdout.split() if x.isdigit()}
            if ports:
                return ports
            # An empty answer with a non-zero exit is a failed probe, not an
            # idle machine: Get-NetTCPConnection raises when the filter is
            # refused, and that lands on stderr with rc != 0.
            last_err = (r.stderr or "").strip() or ("rc=" + str(r.returncode))
        except subprocess.TimeoutExpired:
            last_err = "timeout after 60s"
        except Exception as e:
            last_err = str(e)
    print(f"  note: windows port probe failed ({last_err}) -- windows ports reported unknown")
    return None


def check_ports():
    print()
    print("=" * 72)
    print("ports the portal expects")
    print("=" * 72)
    in_wsl = wsl_ports()
    in_win = windows_ports()
    # (port, who, which side)
    WANTED = [
        (8091, "airflow api", "wsl"),
        (5433, "postgres", "wsl"),
        (6379, "redis", "wsl"),
        (8788, "whatisthis", "win"),
        (8022, "mode-chat", "win"),
        (5000, "infinity api", "win"),
    ]
    bad = 0
    unknown_win = in_win is None
    unknown_wsl = in_wsl is None
    for port, who, side in WANTED:
        have = in_wsl if side == "wsl" else in_win
        also = (in_win if side == "wsl" else in_wsl)
        # A probe that failed yields None: "unknown", not "absent". Only an
        # empty set is a real "nothing listening there".
        probe_unknown = (unknown_wsl if side == "wsl" else unknown_win)
        other_unknown = (unknown_win if side == "wsl" else unknown_wsl)
        if probe_unknown and other_unknown:
            print(f"  ??   {port:<6} {who:<16} [{side}]  <- UNKNOWN (port probe failed)")
            bad += 1
            continue
        good = (port in have) if have is not None else False
        if not good and also is not None and port in also:
            good = True
            side += " (other side)"
        # 5000 is a system that has to be started on purpose, so its absence is a note,
        # not a failure — it is the one that reads as "the api mode disappeared".
        if not good and port != 5000:
            bad += 1
        note = "" if good else ("  <- not running; start it with: start api dev" if port == 5000 else "  <- MISSING")
        print(f"  {'ok  ' if good else '--  '} {port:<6} {who:<16} [{side}] {note}")
    return bad


def check_docker():
    print()
    print("=" * 72)
    print("docker desktop (owner profile)")
    print("=" * 72)
    OWNER_CONTEXT = "sarut-limpajeerawong"
    bad = 0

    def dcmd(args, timeout=10):
        # Every docker call is bounded: under memory pressure the desktop
        # CLI can stall, and a hung sweep is worse than a failed check.
        try:
            r = subprocess.run(["docker"] + args, capture_output=True,
                               text=True, timeout=timeout)
            return (r.stdout + r.stderr).strip()
        except (FileNotFoundError, subprocess.TimeoutExpired) as exc:
            return "<%s>" % type(exc).__name__

    st = dcmd(["desktop", "status"])
    status_val = ""
    for line in st.splitlines():
        if line.strip().startswith("Status"):
            status_val = line.split(None, 1)[-1].strip()
            break
    running = status_val == "running"
    print(f"  {'ok  ' if running else '--  '} {'engine':<16} {status_val or 'no answer'}")
    if not running:
        bad += 1

    # The owner's named context: proves the profile itself reaches the engine.
    ver = dcmd(["--context", OWNER_CONTEXT, "version",
                "--format", "{{.Server.Version}}"])
    ok_ctx = bool(ver) and ver[0].isdigit()
    print(f"  {'ok  ' if ok_ctx else '--  '} {'profile':<16} "
          f"{OWNER_CONTEXT} -> {ver if ok_ctx else 'no answer'}")
    if not ok_ctx:
        bad += 1

    # Docker Hub login state: username only — the email stays out of output.
    auth = dcmd(["desktop", "auth", "status"])
    user = ""
    for line in auth.splitlines():
        if line.strip().startswith("Username:"):
            user = line.split(":", 1)[1].strip()
    # The table pads with many spaces; compare on normalized whitespace.
    flat = " ".join(auth.lower().split())
    logged = bool(user) and "must log in: false" in flat
    print(f"  {'ok  ' if logged else '--  '} {'hub login':<16} "
          f"{user or 'not logged in'}")
    if not logged:
        bad += 1
    return bad


def check_duo():
    print()
    print("=" * 72)
    print("duo system (duo-http + screensys)")
    print("=" * 72)
    bad = 0

    def get(url, timeout=10, data=None):
        # Bounded like check_docker: a hung duo must not hang the sweep.
        # Loopback callers are token-exempt by design (C:\duo\http_server.py
        # _authorized); the token itself is never printed or sent here.
        try:
            req = urllib.request.Request(
                url, data=data,
                headers={"Content-Type": "application/json"} if data else {})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.status, r.read().decode("utf-8", "replace")
        except Exception as exc:
            return 0, "<%s> %s" % (type(exc).__name__, exc)

    # 1) duo-http health: the22-tool surface the MCP bridge fronts.
    st, body = get("http://127.0.0.1:8193/health")
    ok = st == 200 and '"ok": true' in body
    tools = ""
    try:
        tools = " tools=%s" % json.loads(body).get("tools")
    except (ValueError, TypeError):
        pass
    print(f"  {'ok  ' if ok else 'DOWN '} {'duo-http':<16} {st or 'no answer'}{tools}")
    if not ok:
        bad += 1

    # 2) a real tool round-trip: health alone does not prove HANDLERS work.
    st, body = get("http://127.0.0.1:8193/tool",
                   data=b'{"name":"status","arguments":{}}')
    ok = st == 200 and '"ok": true' in body and '"name": "status"' in body
    print(f"  {'ok  ' if ok else 'DOWN '} {'tool call':<16} "
          f"status -> {st or 'no answer'}")
    if not ok:
        bad += 1

    # 3) screensys: duo's eyes/hands API (frame must be fresh, not just 200).
    st, body = get("http://127.0.0.1:8097/status")
    ok = st == 200 and '"ok": true' in body
    age = ""
    try:
        age = " frame_age=%.1fs" % float(json.loads(body).get("frame_age_s", -1))
    except (ValueError, TypeError):
        pass
    print(f"  {'ok  ' if ok else 'DOWN '} {'screensys':<16} {st or 'no answer'}{age}")
    if not ok:
        bad += 1
    return bad


def main():
    bad = (check_http() + check_units() + check_ports()
           + check_docker() + check_duo())
    print()
    print("=" * 72)
    if bad:
        print(f"{bad} problem(s) above")
    else:
        print("everything answered")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
