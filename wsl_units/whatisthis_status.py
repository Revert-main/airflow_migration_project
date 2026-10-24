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
#   $env:WT_HOST = '192.168.1.10'
# The default stays loopback because this script also runs inside WSL, where the
# portal and the Airflow bridge are only reachable on 127.0.0.1 -- rewriting
# those to a LAN address would report a false outage.
_WT_HOST = os.environ.get('WT_HOST') or '127.0.0.1'
if _WT_HOST != '127.0.0.1':
    HTTP = [(n, u.replace('127.0.0.1', _WT_HOST), e) for (n, u, e) in HTTP]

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
        try:
            req = urllib.request.Request(url)
            if token and ":8788" in url:
                req.add_header("X-Whatisthis-Token", token)
            with urllib.request.urlopen(req, timeout=20) as r:
                body = r.read().decode("utf-8", "replace")
            ok = needle in body
            if not ok:
                bad += 1
            print(f"  {'ok  ' if ok else 'BAD '} {label:<20} {r.status}  {url}")
        except Exception as exc:
            bad += 1
            print(f"  DOWN {label:<20} {type(exc).__name__}: {exc}")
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
    """Ports listening inside WSL2. Airflow, postgres and redis live here."""
    out = run_wsl("ss -tln 2>/dev/null | awk 'NR>1{print $4}' | sed 's/.*://' | sort -un")
    return {int(x) for x in out.split() if x.isdigit()}


def windows_ports():
    """Ports listening on Windows.

    Both sides matter and neither is a superset of the other. Airflow's 8091 reaches
    Windows through the WSL relay and shows up here too, but whatisthis, mode-chat and
    the infinity api are plain Windows processes and never appear in WSL's `ss` at all —
    checking only WSL reported three services as missing while every one of them answered
    over HTTP three lines earlier.
    """
    try:
        r = subprocess.run(
            ["powershell", "-NoProfile", "-Command",
             "Get-NetTCPConnection -State Listen | Select-Object -ExpandProperty LocalPort"],
            capture_output=True, text=True, timeout=30)
        return {int(x) for x in r.stdout.split() if x.isdigit()}
    except Exception:
        return set()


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
    for port, who, side in WANTED:
        have = in_wsl if side == "wsl" else in_win
        # Checked on the other side as well, so a service that moved is not reported as
        # missing when it is simply listening somewhere else now.
        also = (in_win if side == "wsl" else in_wsl)
        good = port in have
        if not good and port in also:
            good = True
            side += " (other side)"
        # 5000 is a system that has to be started on purpose, so its absence is a note,
        # not a failure — it is the one that reads as "the api mode disappeared".
        if not good and port != 5000:
            bad += 1
        note = "" if good else ("  <- not running; start it with: start api dev" if port == 5000 else "  <- MISSING")
        print(f"  {'ok  ' if good else '--  '} {port:<6} {who:<16} [{side}] {note}")
    return bad


def main():
    bad = check_http() + check_units() + check_ports()
    print()
    print("=" * 72)
    if bad:
        print(f"{bad} problem(s) above")
    else:
        print("everything answered")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
