"""Full health sweep of the whole box. One command, honest output.

Exists because "is anything broken" kept getting answered by checking one thing at a time
and missing something each time — a service that was down while three others were fine, a
page that 404'd behind a working API. This checks every layer and says which, rather than
leaving the reader to infer it from a partial list.

    python health_all.py            # sweep
    python health_all.py --verbose  # plus the slow details
"""
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

WSL = ["wsl", "-d", "Ubuntu-26.04", "-e", "bash", "-lc"]
VERBOSE = "--verbose" in sys.argv

FAIL = []
WARN = []


# Aim the HTTP sweep at the fixed LAN address with WT_HOST, e.g.
#   $env:WT_HOST = '192.168.1.23'
# The default stays 127.0.0.1 because this script also runs inside WSL, where
# the portal and the Airflow bridge are only reachable on loopback; pointing it
# at a LAN address there would report a false outage.
_WT_HOST = os.environ.get("WT_HOST") or "127.0.0.1"


def _lan_token():
    try:
        with open(r"F:\ProgramData\whatisthis\wt_index\lan.token", "r", encoding="utf-8") as fh:
            return fh.read().strip()
    except Exception:
        return ""


_TOKEN = _lan_token() if _WT_HOST != "127.0.0.1" else ""


def _retarget(table):
    # Applied after the tables are built, not before: the list they rewrite is
    # defined further down and referencing it earlier is a NameError.
    if _WT_HOST == "127.0.0.1":
        return table
    return [(n, u.replace("127.0.0.1", _WT_HOST), e) for (n, u, e) in table]


def mark(ok, label, detail=""):
    """ok True -> pass, False -> fail, None -> warn."""
    if ok is True:
        print(f"  ok    {label}" + (f"  {detail}" if detail else ""))
    elif ok is None:
        print(f"  WARN  {label}" + (f"  {detail}" if detail else ""))
        WARN.append(label)
    else:
        print(f"  FAIL  {label}" + (f"  {detail}" if detail else ""))
        FAIL.append(label)
    return ok


def http(url, timeout=25, expect=None):
    try:
        req = urllib.request.Request(url)
        # whatisthis (8788) answers 403 to any non-loopback caller that does not
        # present its LAN token, which would otherwise show a healthy service as
        # down whenever this script is pointed at the LAN address.
        if _TOKEN and ":8788" in url:
            req.add_header("X-Whatisthis-Token", _TOKEN)
        with urllib.request.urlopen(req, timeout=timeout) as r:
            body = r.read().decode("utf-8", "replace")
            if expect and expect not in body:
                return False, f"answered {r.status} but body missing {expect!r}"
            return True, f"{r.status} {len(body)}b"
    except urllib.error.HTTPError as e:
        return False, f"HTTP {e.code}"
    except Exception as e:
        return False, f"{type(e).__name__}: {str(e)[:60]}"


def wsl(script, timeout=40):
    try:
        r = subprocess.run(WSL + [script], capture_output=True, text=True, timeout=timeout)
        return r.stdout.strip()
    except Exception as e:
        return f"ERR {e}"


def head(title):
    print()
    print("=" * 74)
    print(title)
    print("=" * 74)


# ---------------------------------------------------------------- services
head("1. services on Windows")
SERVICES = [
    ("portal (chocolate)", "http://127.0.0.1/tools/health", '"ok":true'),
    ("  / control api", "http://127.0.0.1/api/control/overview", '"ok":true'),
    ("whatisthis", "http://127.0.0.1:8788/assistant", "Bot-Photal"),
    ("whatisthis setup", "http://127.0.0.1:8788/setup", "html"),
    ("mode-chat", "http://127.0.0.1:8022/api/status", '"modes"'),
    ("infinity api", "http://127.0.0.1:5000/status", '"status"'),
    ("ollama", "http://127.0.0.1:11434/api/tags", '"models"'),
]
SERVICES = _retarget(SERVICES)
for label, url, expect in SERVICES:
    ok, detail = http(url, expect=expect)
    mark(ok, f"{label:<22}", detail)

# ---------------------------------------------------------------- pages
head("2. portal pages")
# /api is a JSON endpoint index, not a document, so it is checked for JSON rather than
# for a tag. Listing it among the HTML pages made a working endpoint look like a broken
# page, which is the kind of false alarm that teaches people to ignore the report.
PAGES = ["/", "/hub", "/control", "/whoisthis", "/ytmusic", "/apidb", "/api-docs",
         "/dashboard", "/portal", "/ms", "/mode-chat", "/docs-manual",
         "/assistant", "/setup", "/airflow", "/tools", "/memory", "/console"]
bad_pages = []
for p in PAGES:
    ok, detail = http("http://127.0.0.1" + p, expect="<")
    if not ok:
        bad_pages.append(p)
        print(f"  FAIL  {p:<22} {detail}")
print(f"  ok    {len(PAGES) - len(bad_pages)}/{len(PAGES)} html pages served"
      + (f"   broken: {', '.join(bad_pages)}" if bad_pages else ""))
if bad_pages:
    FAIL.append(f"{len(bad_pages)} page(s)")

ok, detail = http("http://127.0.0.1/api", expect="{")
mark(ok, "/api (json index)", detail)

# ---------------------------------------------------------------- wsl
head("3. WSL2 + Airflow")
# `wsl --list --quiet` is the authoritative answer to "is the distro there", and it is
# UTF-16LE so every character carries a NUL after it -- matching the raw output for a
# name never succeeds and the report claims the distro is missing while Airflow is
# answering from inside it. Read from /etc/os-release instead, which is plain text.
distro = wsl("grep -m1 '^PRETTY_NAME=' /etc/os-release 2>/dev/null | cut -d\\\" -f2")
if not distro:
    distro = wsl("uname -sr")
mark(bool(distro.strip()), "Ubuntu-26.04", distro.strip() or "not answering")

for unit in ("airflow-api-server", "airflow-scheduler", "airflow-triggerer",
             "airflow-celery-worker"):
    st = wsl(f"systemctl is-active {unit}").strip()
    mark(st == "active", unit, st)

for unit in ("airflow-dag-processor", "airflow-tunnel", "postgres"):
    st = wsl(f"systemctl --user is-active {unit}").strip()
    mark(st == "active", unit + " (user)", st)

ok, detail = http("http://localhost:8091/api/v2/monitor/health", expect='"metadatabase"')
mark(ok, "airflow api health", detail)

# ---------------------------------------------------------------- the dags mount
head("3b. the dags folder, from BOTH sides")
# Checked from Windows as well as from inside WSL, because the failure this catches is
# one where they disagree. Windows could list all 14 DAG files while Airflow reported
# zero, because the 9p mount had wedged: the files were there and Airflow could not see
# them, and every status page that only asked the API reported "no DAGs" as if they had
# been deleted. Nothing was deleted. A check that only asks Airflow cannot tell those two
# cases apart.
win = subprocess.run(
    ["powershell", "-NoProfile", "-Command",
     "(Get-ChildItem '" + r"F:\Users\User\airflow_migration_project\dags" +
     "' -Filter *.py -ErrorAction SilentlyContinue | Measure-Object).Count"],
    capture_output=True, text=True, timeout=60)
win_n = win.stdout.strip()
print(f"  info  windows sees {win_n} .py files in dags\\")

wsl_ls = wsl("ls /mnt/c/Users/User/airflow_migration_project/dags/*.py 2>/dev/null | wc -l")
mark("Input/output error" not in wsl_ls and "unknown io error" not in wsl_ls,
     "/mnt/c readable from WSL", wsl_ls.strip() + " files visible")

if win_n.isdigit() and wsl_ls.strip().isdigit() and win_n != wsl_ls.strip():
    mark(False, "windows and WSL agree on the dags folder",
         f"windows {win_n} vs wsl {wsl_ls.strip()} -- the 9p mount is partially broken")
elif win_n.isdigit() and wsl_ls.strip() == win_n:
    mark(True, "windows and WSL agree on the dags folder", f"{win_n} files both sides")

# ---------------------------------------------------------------- airflow data
head("4. Airflow metadata")
try:
    with urllib.request.urlopen("http://localhost:8091/api/v2/dags?limit=1", timeout=30) as r:
        dags = json.load(r)
    with urllib.request.urlopen("http://localhost:8091/api/v2/importErrors?limit=50", timeout=30) as r:
        errs = json.load(r)
    with urllib.request.urlopen("http://localhost:8091/api/v2/dags/~/dagRuns?limit=1000", timeout=60) as r:
        runs = json.load(r)
    mark(dags["total_entries"] > 0, "dags parsed", f"{dags['total_entries']}")
    mark(errs["total_entries"] == 0, "import errors", f"{errs['total_entries']}")
    mark(runs["total_entries"] > 0, "dag runs visible", f"{runs['total_entries']}")
    for e in errs.get("import_errors", [])[:3]:
        print(f"          {e.get('filename')}")
except Exception as e:
    mark(False, "airflow data", str(e)[:60])

# ---------------------------------------------------------------- memory
head("5. memory (the thing that was actually wrong today)")
free = wsl("free -m | awk '/^Mem:/{print $4\" free of \"$2\" MB\"}'")
swap = wsl("free -m | awk '/^Swap:/{print $2\" MB total, \"$3\" used\"}'")
print(f"  info  WSL  {free}, swap {swap}")

mem = wsl("free -m | awk '/^Mem:/{print $7}'")           # available MB
try:
    avail = int(mem)
    mark(True, "WSL available memory", f"{avail} MB")
except Exception:
    mark(None, "WSL available memory", mem)

# orphaned model runners -- the 12 GB bug
ps = wsl("ps -eo pid,ppid,rss,comm --sort=-rss | grep -i 'llama-server\\|ollama' | head -8")
if VERBOSE and ps:
    print("  info  top model processes in WSL:")
    for line in ps.splitlines():
        print("          " + line)

# ---------------------------------------------------------------- summary
print()
print("=" * 74)
if FAIL:
    print(f"{len(FAIL)} FAILING:")
    for f in FAIL:
        print("  - " + f)
elif WARN:
    print("no failures; warnings:")
    for w in WARN:
        print("  - " + w)
else:
    print("everything green")
print("=" * 74)
sys.exit(1 if FAIL else 0)

# time: real 2026-10-26T15:11:25.713Z  |  warped 2026-10-26T15:13:22.388Z (+00:01:56.675)  |  5.0x  |  saved 116.675s  |  real 00:00:58.337  |  modelled 00:02:55.013  |  timesession: saved by the session that wrote it
