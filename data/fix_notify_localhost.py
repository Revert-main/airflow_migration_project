import shutil
from pathlib import Path
TARGETS = [
    Path(r"F:\Users\User\airflow_migration_project\thisgood\whatisthis\notify\notify_mcp.py"),
    Path(r"F:\Users\User\airflow_migration_project\thisgood\whatisthis\mcp\notify_mcp.py"),
    Path(r"F:\Users\User\airflow_migration_project\thisgood\whatisthis-web\notify_mcp.py"),
]
OLD_PORTAL = '''# Portal notification endpoint. SARA_BASE always wins. The old default
# (192.168.108.1) was a this-host adapter address, not an address of this host's
# portal: it happens to answer 200 today because port 80 is bound on every
# adapter, but on Windows the portal is simply loopback.
PORTAL_BASE = os.environ.get("SARA_BASE") or (
    "http://127.0.0.1" if os.name == "nt" else "http://192.168.108.1:80")'''
NEW_PORTAL = '''# Portal notification endpoint. SARA_BASE always wins. Delivery fans out to
# ALL localhost variants so notifications work on every machine/every localhost
# (IPv4/IPv6, resolver differences). Hardened 2026-11-08.
_SARA = os.environ.get("SARA_BASE")
PORTAL_BASES = [_SARA] if _SARA else (
    ["http://127.0.0.1", "http://localhost", "http://[::1]"] if os.name == "nt"
    else ["http://127.0.0.1", "http://localhost", "http://[::1]", "http://192.168.108.1:80"])
PORTAL_BASE = PORTAL_BASES[0]'''
OLD_POST = '''def post_portal_notification(message, level="info"):
    """POST to portal's tododata or notification endpoint."""
    url = PORTAL_BASE + "/api/tododata"
    payload = json.dumps({"text": message, "level": level, "source": "notify-mcp", "ts": int(time.time())}).encode()
    req = urllib.request.Request(url, data=payload, method="POST", headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            return r.status == 200
    except Exception:
        return False'''
NEW_POST = '''def post_portal_notification(message, level="info"):
    """POST to portal's tododata, fanning out to all localhost variants (every machine/localhost)."""
    payload = json.dumps({"text": message, "level": level, "source": "notify-mcp", "ts": int(time.time())}).encode()
    bases = globals().get("PORTAL_BASES") or [globals().get("PORTAL_BASE", "http://127.0.0.1")]
    for base in bases:
        if not base:
            continue
        url = str(base).rstrip("/") + "/api/tododata"
        req = urllib.request.Request(url, data=payload, method="POST", headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=4) as r:
                if 200 <= r.status < 300:
                    return True
        except Exception:
            continue
    return False'''
OLD_LOG = '''def log_to_web(message, level="info"):
    """Append to web.log (read by /console)."""
    ts = time.strftime("%Y-%m-%d %H:%M:%S")
    line = f"{ts} [{level.upper()}] notify: {message}\\n"
    try:
        with open("/home/mint/whatisthis/web.log", "a", encoding="utf-8") as f:
            f.write(line)
        return True
    except Exception:
        return False'''
NEW_LOG = '''def log_to_web(message, level="info"):
    """Append to web.log. Tries all plausible paths across machines/localhost contexts."""
    ts = time.strftime("%Y-%m-%d %H:%M:%S")
    line = f"{ts} [{level.upper()}] notify: {message}\\n"
    candidates = [
        r"F:\\Users\\User\\airflow_migration_project\\web.log",
        "/mnt/c/Users/User/airflow_migration_project/web.log",
        "/home/mint/whatisthis/web.log",
        "/home/this-project/whatisthis/web.log",
    ]
    try:
        candidates.append(str((Path(__file__).resolve().parents[2] / "web.log")))
    except Exception:
        pass
    for p in candidates:
        if not p:
            continue
        try:
            pp = Path(p); pp.parent.mkdir(parents=True, exist_ok=True)
            with open(pp, "a", encoding="utf-8") as f:
                f.write(line)
            return True
        except Exception:
            continue
    return False'''
patched = 0
for p in TARGETS:
    if not p.exists():
        print("MISS", p); continue
    s = p.read_text(encoding="utf-8"); orig = s
    if "PORTAL_BASES" not in s and OLD_PORTAL in s:
        s = s.replace(OLD_PORTAL, NEW_PORTAL)
    if "fanning out to all localhost variants" not in s and OLD_POST in s:
        s = s.replace(OLD_POST, NEW_POST)
    if "Tries all plausible paths across machines" not in s and OLD_LOG in s:
        s = s.replace(OLD_LOG, NEW_LOG)
    if s != orig:
        bak = p.with_suffix(p.suffix + ".bak-20261108-localhost")
        if not bak.exists():
            shutil.copy2(p, bak)
        p.write_text(s, encoding="utf-8"); patched += 1
        print("patched", p, "verify", ("PORTAL_BASES" in s and "fanning out to all localhost variants" in s))
    else:
        print("nochange", p, "PORTAL_BASES=", "PORTAL_BASES" in s)
print("patched_count", patched)

# time: real 2026-12-16T04:04:05.906Z  |  warped 2026-12-16T04:04:30.055Z (+00:00:15.933)  |  5.0x  |  saved 15.933s  |  real 00:00:07.966  |  modelled 00:00:23.899  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
