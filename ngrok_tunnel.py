# -*- coding: utf-8 -*-
# ngrok_tunnel.py - bring https://sara-infinity.ngrok.io/ back and keep it up forever.
# Auto-start tunnel to :80, auto-restart on crash, logs public URL to infinity_memory/ngrok_ledger.jsonl.
import datetime
import json
import msvcrt
import os
import socket
import subprocess
import sys
import time
import urllib.request

# Derived from this file instead of a literal: measured 2026-12-17, the hardcoded
# F:\ root pointed at a copy that no longer has .venv/infinity_memory, so every
# path below (ledger, domain, respawn state) silently went to a dead tree.
ROOT = os.path.dirname(os.path.abspath(__file__))
MEM = os.path.join(ROOT, "infinity_memory")
DEBUG_LOG = os.path.join(ROOT, "debug.log")
LEDGER = os.path.join(MEM, "ngrok_ledger.jsonl")
DOMAIN_FILE = os.path.join(MEM, "ngrok_domain.txt")
TARGET_PORT = 80
# Loop rounds with an unresponsive agent before it is killed and restarted.
# The loop sleeps 20 s per round, so 5 rounds is about 100 s -- long enough for
# a cold agent to register (it takes 10-20 s measured) and short enough that a
# dead public URL does not sit there for hours.
HUNG_ROUNDS = 5

# Respawn ladder (added 2026-12-12). Every ensure_* spawn registers its child
# pid here with the time it was spawned and its death history. The map is keyed
# by the CHILD pid on purpose: when a keeper exits, its orphans survive briefly,
# die when their parent socket closes, and the next keeper would otherwise
# re-spawn them at once into yet another copy. A service that keeps dying
# inside FAILURE_WINDOW seconds gets a growing backoff instead of a respawn on
# every poll pass, and after SILENCE_LIMIT seconds of silence the replacement
# stops and waits for a human rather than hammering a wedged box. The state is
# also written to infinity_memory\respawn_state.json so a fresh keeper inherits
# the ladder instead of restarting from zero.
MAX_FAILURES_IN_WINDOW = 6
FAILURE_WINDOW = 300          # seconds: deaths inside this window count together
BACKOFF_BASE = 60             # seconds: first backoff, doubles per extra death
BACKOFF_CAP = 900             # seconds: never wait longer than this
SILENCE_LIMIT = 1800          # 30 min: then stop and wait for a human
RESPAWN_STATE = os.path.join(MEM, "respawn_state.json")
_respawn = {}                 # child_pid -> {"service", "spawned", "deaths": [ts..]}


def _load_respawn():
    try:
        with open(RESPAWN_STATE, "r", encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _save_respawn():
    try:
        os.makedirs(MEM, exist_ok=True)
        tmp = RESPAWN_STATE + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(_respawn, f)
        os.replace(tmp, RESPAWN_STATE)
    except Exception:
        pass


def _respawn_backoff(service):
    """Seconds to wait before respawning `service`, 0 when it may go now."""
    now = time.time()
    deaths = [t for t in _respawn_deaths(service) if now - t < FAILURE_WINDOW]
    if len(deaths) < MAX_FAILURES_IN_WINDOW:
        return 0
    extra = len(deaths) - MAX_FAILURES_IN_WINDOW
    wait = min(BACKOFF_BASE * (2 ** extra), BACKOFF_CAP)
    last = deaths[-1]
    if now - last >= SILENCE_LIMIT:
        return 0  # silence long enough: the death history has settled
    remaining = wait - (now - last)
    return max(0.0, remaining)


def _respawn_deaths(service):
    out = []
    for rec in _respawn.values():
        if rec.get("service") == service:
            out.extend(rec.get("deaths", []))
    return sorted(out)


def register_spawn(service, pid):
    _respawn[str(pid)] = {"service": service, "spawned": time.time(), "deaths": []}
    _save_respawn()


def note_death(service, pid):
    rec = _respawn.get(str(pid))
    if rec is None:
        rec = {"service": service, "spawned": 0, "deaths": []}
        _respawn[str(pid)] = rec
    rec["deaths"].append(time.time())
    _save_respawn()
    log("RESPAWN", "{} pid {} died ({} recent deaths)".format(
        service, pid, len(_respawn_deaths(service))))


def reap_respawn():
    """Drop children that are gone and whose death window has settled."""
    now = time.time()
    for pid, rec in list(_respawn.items()):
        if rec.get("deaths") and now - max(rec["deaths"]) > FAILURE_WINDOW:
            del _respawn[pid]
    _save_respawn()


def reserved_domain():
    """Return the reserved domain to pin, or None to use a random URL.

    ngrok free assigns an unpredictable *.ngrok-free.dev subdomain on every
    agent start, so any hardcoded public URL in a page or config goes stale as
    soon as the tunnel restarts. A reserved domain is stable, but reserving one
    requires the account dashboard, so it is read from a file rather than
    hardcoded here.

    To pin a URL: create infinity_memory\\ngrok_domain.txt containing just the
    host, e.g. "myapp.ngrok.io" or "app.example.com". Leave the file absent (or
    empty) to keep using the random free subdomain.
    """
    try:
        with open(DOMAIN_FILE, "r", encoding="utf-8") as f:
            raw = f.read()
    except OSError:
        return None
    # The file is documented with "#" comment lines, so skip them - otherwise
    # the first token of the file ("#") would be taken as the hostname.
    for line in raw.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        host = line.split()[0].replace("https://", "").replace("http://", "").rstrip("/")
        return host or None
    return None

NODE = r"C:\Program Files\nodejs\node.exe"
CHOCO = os.path.join(ROOT, "chocolate_server", "server.cjs")
WTAGENT_PY = os.path.join(ROOT, ".venv", "Scripts", "python.exe")
# Canonical backend tree, same as start_all.ps1. The repo copy under ROOT
# was a stale snapshot whose skills/manager.py had no SKILL.md bundle
# discovery, so a keeper-launched :8192 reported only the 10 python
# built-ins while the D: tree reported 95 (85 markdown + 10 python).
# Measured 2026-12-08; do not point this back at ROOT/thiscode_agent
# unless that copy is re-synced from D: first.
WTAGENT_WD = os.path.join(ROOT, "thiscode_agent")
FTP_SRV = os.path.join(ROOT, "chocolate_server", "ftp_server.cjs")
FTP_CTRL, FTP_DATA, FTP_DATA_TLS = 2121, 2122, 2124
TCP_DENIED = os.path.join(MEM, "ngrok_tcp_denied")
TCP_LOCK = os.path.join(MEM, "ngrok_tcp.lock")
ENDPOINTS = os.path.join(MEM, "ngrok_endpoints.json")

# When the portal was last asked to start, and how long a copy is given to bind
# before another one is allowed to be started. The portal does its startup work
# before it listens, and that work is slower than the poll interval -- so the
# grace period is what stops every slow start from producing a second portal.
CHOCO_START_GRACE = 90
_choco_spawned_at = 0.0

# The exclusive lock handle that keeps a second keeper off this box. Held for
# the life of the process; see claim_single_instance() for why it exists.
_lock_handle = None

# The assistant service on :8788, the installed program rather than the dev tree.
WT_PORT = 8788
WT_DIR = r"C:\Program Files\whatisthis"
WT_NODE = os.path.join(WT_DIR, "app", "node.exe")
WT_STANDALONE = os.path.join(WT_DIR, "app", "whatisthis", "standalone.cjs")
WT_START_GRACE = 90
_wt_spawned_at = 0.0


def dual_ts():
    now = time.time()
    return {
        "utc_minus5": datetime.datetime.utcfromtimestamp(now - 5 * 3600).strftime("%Y-%m-%d %H:%M:%S"),
        "utc_minus4": datetime.datetime.utcfromtimestamp(now - 4 * 3600).strftime("%Y-%m-%d %H:%M:%S"),
        "utc_plus7": datetime.datetime.utcfromtimestamp(now + 7 * 3600).strftime("%Y-%m-%d %H:%M:%S"),
        "epoch": int(now),
    }


def log(evt, msg, ok=True):
    try:
        os.makedirs(MEM, exist_ok=True)
        entry = json.dumps({"ts": dual_ts(), "bridge": "ngrok", "event": evt, "ok": bool(ok), "detail": msg}, ensure_ascii=False)
        with open(LEDGER, "a", encoding="utf-8") as f:
            f.write(entry + "\n")
        with open(DEBUG_LOG, "a", encoding="utf-8") as f:
            f.write("[NGROK] {} {}\n".format(evt, msg))
    except Exception as e:
        print("ledger fail:", e)
    # The console is the weakest link, not the ledger. This keeper is often
    # started by a watchdog that then exits, so stdout ends up being a pipe
    # nobody reads: once its buffer fills, a plain print() blocks forever and
    # the whole keeper stops mid-loop -- measured 2026-11-20, the tunnel went
    # offline and the ledger went silent at the exact line where print() sat
    # outside this guard. A print must never be able to stop the keeper.
    try:
        print("[{}] {}".format(dual_ts()["utc_plus7"], msg))
    except Exception:
        pass


def find_ngrok():
    candidates = [
        os.path.join(os.environ.get("LOCALAPPDATA", ""), "Microsoft", "WinGet", "Packages",
                     "Ngrok.Ngrok_Microsoft.Winget.Source_8wekyb3d8bbwe", "ngrok.exe"),
    ]
    for c in candidates:
        if os.path.exists(c):
            return c
    try:
        from shutil import which
        w = which("ngrok")
        if w:
            return w
    except Exception:
        pass
    return None


def find_ngrok_config():
    """First ngrok.yml that actually carries an authtoken, or None.

    ngrok v3 only reads %LOCALAPPDATA%\\ngrok\\ngrok.yml by default, while the
    token on this box lives in the legacy %USERPROFILE%\\.config\\ngrok\\ngrok.yml
    (measured 2026-12-26: agent exits code=1 with ERR_NGROK_4018, keeper respawns
    forever, :4040 never binds). The path is passed to the agent via --config.
    """
    paths = [
        os.path.join(os.environ.get("USERPROFILE", ""), ".config", "ngrok", "ngrok.yml"),
        os.path.join(os.environ.get("LOCALAPPDATA", ""), "ngrok", "ngrok.yml"),
    ]
    for cfg in paths:
        if os.path.exists(cfg):
            try:
                with open(cfg, encoding="utf-8") as f:
                    if "authtoken" in f.read():
                        return cfg
            except Exception:
                pass
    return None


def ngrok_configured(exe):
    cfg = find_ngrok_config()
    if cfg:
        log("SETUP", "authtoken found in {}".format(cfg))
        return True
    return False


def claim_single_instance():
    """Take an exclusive lock so only one keeper of this kind runs at a time.

    Measured 2026-11-10: eleven copies of this script were alive at once, each
    with its own _choco_spawned_at grace timer. That is fatal, because the grace
    timer is the ONLY thing that stops the keeper from starting a second portal
    -- and it is per-process. So when the portal went down, all eleven keepers
    saw a closed port 80, all eleven spawned a portal, and eleven copies raced
    for the bind. One won; the other ten sat with no listener at all, each
    holding the same SQLite database open and each blocked in the portal's
    startup work, and together they held roughly half a gigabyte for nothing.

    The watchdog that started them was not wrong to ask for a restart. It was
    wrong to be able to ask eleven times: start_all.ps1 checks whether the
    service answers, and the answer was no, so it started another keeper on
    every pass. Nothing anywhere said "there is already a keeper".

    So: one lock file, one exclusive byte-range lock on it, held for the life
    of the process. The second and later copies exit immediately and say who
    holds it.

    Two details that are easy to get wrong here, and both were:

      * Windows releases a byte-range lock when the owning process exits, so a
        lock can never be stale. There is nothing to detect and nothing to
        steal -- which is why this function has no "is the owner still alive"
        check.

      * os.kill(pid, 0) is NOT a liveness probe on Windows. CPython implements
        it as TerminateProcess(handle, sig), so it would KILL the very keeper
        this lock is meant to protect. An earlier draft of this function used
        it and would have terminated the running keeper on the next start.

    Returns the open handle on success, None when another instance holds it.
    """
    global _lock_handle
    path = os.path.join(MEM, "ngrok_tunnel.lock")
    owner_path = os.path.join(MEM, "ngrok_tunnel.owner")
    try:
        os.makedirs(MEM, exist_ok=True)
    except OSError:
        pass
    # The lock is a byte RANGE, so the file needs at least one byte to lock.
    # It is created once here and never truncated before the lock is taken.
    try:
        if not os.path.exists(path):
            with open(path, "wb") as cf:
                cf.write(b"0")
    except OSError:
        return None
    try:
        fh = open(path, "r+b")
    except OSError:
        return None
    try:
        fh.seek(0)
        msvcrt.locking(fh.fileno(), msvcrt.LK_NBLCK, 1)
    except OSError:
        fh.close()
        # The owner's pid lives in a SEPARATE file on purpose: a byte-range
        # lock on Windows denies reads of the locked byte, so reading the pid
        # out of the lock file itself fails with a permission error and the
        # loser can only say "someone else holds it".
        owner = ""
        try:
            with open(owner_path, "r", encoding="ascii") as rf:
                owner = rf.read(16).strip()
        except OSError:
            owner = "?"
        log("LOCK", "another keeper (pid {}) already holds the tunnel lock -- exiting".format(owner), True)
        return None
    # We hold it. Record who we are, for the next process that reads the file.
    try:
        with open(owner_path, "w", encoding="ascii") as of:
            of.write(str(os.getpid()))
    except OSError:
        pass
    _lock_handle = fh
    return fh


def port_open(port, host="127.0.0.1"):
    try:
        s = socket.create_connection((host, port), timeout=2)
        s.close()
        return True
    except OSError:
        return False


def ensure_chocolate():
    global _choco_spawned_at
    if port_open(TARGET_PORT):
        return True
    now = time.time()
    wait = _respawn_backoff("chocolate")
    if wait > 0:
        log("CHOCO", "chocolate backoff: respawn held for {:.0f}s more".format(wait), False)
        return False
    if _choco_spawned_at and (now - _choco_spawned_at) < CHOCO_START_GRACE:
        # A copy is already on its way up. Starting another one now only creates a
        # duplicate that loses the bind and stays alive without a listener.
        return False
    _choco_spawned_at = now
    try:
        # This is the third portal launch path, after restart_choco.ps1 and
        # start_all.ps1, and the only one that used to spawn node with a bare
        # inherited environment. /workfiles is owner-or-loopback by default, so a
        # portal started from here served 403 to every LAN caller while the two
        # documented launch paths opened it -- the same bug that ps1:141 and
        # start_all.ps1:186 already fix. Set the flag here too, or whichever
        # keeper happens to own port 80 decides whether the page works.
        env = dict(os.environ)
        env["SARA_WORKFILES_OPEN"] = "1"
        proc = subprocess.Popen([NODE, CHOCO], cwd=os.path.dirname(CHOCO), env=env,
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        register_spawn("chocolate", proc.pid)
        for _ in range(30):
            time.sleep(2)
            if port_open(TARGET_PORT):
                break
        log("CHOCO", "chocolate server restarted on :{}".format(TARGET_PORT), port_open(TARGET_PORT))
        return port_open(TARGET_PORT)
    except Exception as e:
        log("CHOCO", "failed to start chocolate: {}".format(e), False)
        return False


def open_firewall():
    try:
        out = subprocess.run(
            ["netsh", "advfirewall", "firewall", "add", "rule", "name=SARA-FTP",
             "dir=in", "action=allow", "protocol=TCP", "localport=2121-2124"],
            capture_output=True, text=True, timeout=15)
        if "Ok." in (out.stdout + out.stderr):
            log("FIREWALL", "inbound rule SARA-FTP (2121-2124) created")
    except Exception as e:
        log("FIREWALL", "could not add rule: {}".format(e), False)


_wtagent_spawned_at = 0


def ensure_wtagent():
    """Keep the thiscode_agent FastAPI backend on :8192 alive.

    The /assistant page proxies /wtagent to this port. The portal watchdog
    already keeps node and the standalone assistant alive; the coding UI
    needs the same treatment or a reboot leaves the workbench calling a
    dead loopback port.
    """
    global _wtagent_spawned_at
    if port_open(8192):
        return True
    now = time.time()
    wait = _respawn_backoff("wtagent")
    if wait > 0:
        log("WTAGENT", "wtagent backoff: respawn held for {:.0f}s more".format(wait), False)
        return False
    if _wtagent_spawned_at and (now - _wtagent_spawned_at) < 120:
        return False
    _wtagent_spawned_at = now
    try:
        proc = subprocess.Popen(
            [WTAGENT_PY, "-m", "uvicorn", "api.server:create_app", "--factory",
             "--host", "127.0.0.1", "--port", "8192", "--log-level", "warning"],
            cwd=WTAGENT_WD,
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        register_spawn("wtagent", proc.pid)
        for _ in range(30):
            time.sleep(2)
            if port_open(8192):
                break
        ok = port_open(8192)
        log("WTAGENT", "thiscode_agent API on :8192 " + ("up" if ok else "not up"), ok)
        return ok
    except Exception as e:
        log("WTAGENT", "failed to start: {}".format(e), False)
        return False


def ensure_ftp():
    if port_open(FTP_CTRL):
        return True
    wait = _respawn_backoff("ftp")
    if wait > 0:
        log("FTP", "ftp backoff: respawn held for {:.0f}s more".format(wait), False)
        return False
    try:
        proc = subprocess.Popen([NODE, FTP_SRV], cwd=os.path.dirname(FTP_SRV),
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        register_spawn("ftp", proc.pid)
        time.sleep(2)
        ok = all(port_open(p) for p in (FTP_CTRL, FTP_DATA, FTP_DATA_TLS))
        log("FTP", "ftp/ftps server up ({})".format("ok" if ok else "partial"), ok)
        if ok:
            open_firewall()
        return ok
    except Exception as e:
        log("FTP", "failed to start ftp server: {}".format(e), False)
        return False


def ensure_whatisthis():
    """Keep the assistant service on :8788 alive.

    Measured 2026-10-22: the same program, run by hand as the user, listens in
    about fifteen seconds. Run from the Scheduled Task it never listens at all --
    the process sits at a few megabytes and never gets past its own module load.
    And as SYSTEM it is worse: more than four minutes for the module load, and
    then it hangs without binding. The difference is the account, not the code:
    the module's startup work reaches the WSL share and the user's home, and from
    the system profile both are somewhere else.

    So the service runs here, as the user, the same way the portal and the FTP
    server do -- one mechanism for the whole fleet instead of a task whose launch
    is the thing that is broken.

    The interface is 0.0.0.0 because that is what puts it on the LAN, and the LAN
    is token-protected: standalone.cjs refuses any non-loopback request that does
    not present lan.token. A missing token fails closed, so an open bind without
    a working token cannot happen.

    The wait is the same as the portal's: the program does its startup work before
    it listens, and a second copy started in that window only produces a process
    with no listener at all.
    """
    global _wt_spawned_at
    # Ownership (changed 2026-12-13): start_all.ps1 and the watchdog own
    # the PROJECT standalone (chocolate_server/whatisthis/standalone.cjs)
    # since 2026-11-26. This keeper spawning the INSTALLED copy
    # (F:\Program Files\whatisthis\app\...) made two owners for :8788:
    # whichever won the bind served a different code and index snapshot,
    # so /assistant on :8788 drifted from the portal panels (measured
    # 2026-12-13: modes/duoinfinity/panelsfix missing there, health
    # flapping while both copies were alive). Observe only now.
    log("WT", "whatisthis owned by start_all/watchdog; keeper observes only (port_open={})".format(port_open(WT_PORT)), True)
    return port_open(WT_PORT)


def tunnels_info():
    try:
        d = json.load(urllib.request.urlopen("http://127.0.0.1:4040/api/tunnels", timeout=3))
        out = []
        for t in d.get("tunnels", []):
            out.append({"public_url": t.get("public_url"),
                        "addr": (t.get("config") or {}).get("addr", "")})
        return out
    except Exception:
        return []


def public_urls():
    return [t.get("public_url") for t in tunnels_info()]


def write_endpoints(http_url, tunnels):
    ftp = {}
    for t in tunnels:
        a = t.get("addr") or ""
        port = a.rsplit(":", 1)[-1].strip()
        url = t.get("public_url") or ""
        if port.isdigit() and url.startswith("tcp://"):
            h, p = url[len("tcp://"):].rsplit(":", 1)
            try:
                ftp[int(port)] = {"host": h, "port": int(p)}
            except Exception:
                pass
    try:
        os.makedirs(MEM, exist_ok=True)
        with open(ENDPOINTS, "w", encoding="utf-8") as f:
            json.dump({"web": http_url, "ts": dual_ts(), "ftp": ftp}, f, ensure_ascii=False, indent=1)
    except Exception as e:
        log("ENDPOINTS", "write failed: {}".format(e), False)
    return ftp


def start_ftp_tunnels(exe):
    if os.path.exists(TCP_DENIED):
        return [], False
    if not port_open(FTP_CTRL):
        log("TCP", "ftp server not ready - skipping tcp tunnels", False)
        return [], False
    procs = []
    for p in (FTP_CTRL, FTP_DATA):
        procs.append(subprocess.Popen([exe, "tcp", str(p)],
                                      stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                      creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)))
    time.sleep(5)
    tunnels = tunnels_info()
    tcp = [t for t in tunnels if (t.get("public_url") or "").startswith("tcp://")]
    if tcp:
        with open(TCP_LOCK, "w", encoding="utf-8") as f:
            f.write(str(int(time.time())))
        log("TCP", "ftp tcp tunnels UP: " + ", ".join(t["public_url"] for t in tcp), True)
        return procs, True
    for pr in procs:
        try:
            pr.terminate()
        except Exception:
            pass
    with open(TCP_DENIED, "w", encoding="utf-8") as f:
        f.write("free plan needs a card for tcp endpoints (ERR_NGROK_8013)")
    log("TCP",
        "ngrok free plan rejected tcp endpoints (add a card in dashboard to unlock ftp over ngrok) - "
        "web manager stays available on the https tunnel", False)
    return [], False


def lan_only():
    """Is this machine meant to be LAN only?

    The owner asked for it on 2026-10-22. The portal refuses a caller that is
    not on this machine's own networks, so the public tunnel is a door in front
    of a wall: it exposes the name of the machine and nothing else.

    The flag is a file so it survives a reboot, and an environment variable
    does the same for a single run. Either one turns it on. """
    if os.environ.get("SARA_LAN_ONLY"):
        return True
    try:
        return os.path.exists(os.path.join(MEM, "lan_only"))
    except Exception:
        return False


def start_tunnel(exe):
    # 127.0.0.1:80, not bare 80. Bare 80 makes ngrok dial localhost, and on
    # Windows localhost resolves to the IPv6 loopback [::1]:80 as often as the
    # IPv4 one. The portal binds IPv4 only on purpose (server.cjs app.listen on
    # 0.0.0.0 -- a bare listen binds :: and breaks the WSL/LAN probes), so the
    # IPv6 dial is refused and the public URL answers ERR_NGROK_8012 / 502
    # while the portal is healthy. Measured 2026-12-05: intermittent 502 on
    # https://debating-device-satirical.ngrok-free.dev with the agent logging
    # "dial tcp [::1]:80: connectex ... actively refused it".
    # A reserved domain is used when infinity_memory\ngrok_domain.txt names
    # one, otherwise ngrok assigns a random free subdomain. Passing --domain
    # for a host that was never reserved only produced failed launches.
    upstream = "127.0.0.1:" + str(TARGET_PORT)
    cmds = [exe, "http", upstream]
    cfg = find_ngrok_config()
    if cfg:
        # Without this the v3 agent never sees the authtoken (ERR_NGROK_4018
        # respawn loop, measured 2026-12-26) and :4040 stays dark forever.
        cmds += ["--config", cfg]
    host = reserved_domain()
    if host:
        cmds += ["--domain=" + host]
        log("TUNNEL", "starting ngrok http {} (pinned {})".format(upstream, host))
    else:
        log("TUNNEL", "starting ngrok http {} (random url)".format(upstream))
    return subprocess.Popen(cmds, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))


def main():
    # First thing, before anything is started. A keeper that loses the race
    # must not start a portal, an FTP server or an assistant on its way out.
    global _respawn
    _respawn = _load_respawn()
    if claim_single_instance() is None:
        return 0

    exe = find_ngrok()
    if not exe:
        log("SETUP", "ngrok binary not found - run: winget install Ngrok.Ngrok", False)
        return 1
    if not ngrok_configured(exe):
        log("SETUP",
            "authtoken not set - run once: \"{}\" config add-authtoken <YOUR_TOKEN> (from https://dashboard.ngrok.com)".format(exe),
            False)
        return 2

    ensure_chocolate()
    ensure_ftp()
    ensure_whatisthis()
    ensure_wtagent()
    if lan_only():
        # The keeper keeps the services alive and leaves the tunnel shut. It
        # must not open it again behind the owner's back, which is why this is
        # a check here and not only a task that is disabled: the task can be
        # started again by hand, and the file is what the keeper obeys.
        log("LIVE", "LAN only: the public tunnel stays closed", True)
        try:
            with open(os.path.join(MEM, "ngrok_url.json"), "w", encoding="utf-8") as f:
                json.dump({"url": "", "urls": [], "lan_only": True, "ts": dual_ts()},
                          f, ensure_ascii=False)
        except Exception:
            pass
        while True:
            ensure_chocolate()
            ensure_ftp()
            ensure_whatisthis()
            ensure_wtagent()
            time.sleep(20)
    proc = start_tunnel(exe)
    ftp_procs, ftp_ok, ftp_tried = [], False, False
    # Consecutive loop rounds with no tunnel reported by the agent's own API.
    # Used to catch the failure mode poll() cannot see: an agent that is alive
    # but wedged (no connection to the edge, local API unresponsive) never
    # exits, so "restart when proc.poll() is not None" never fires -- see the
    # 2026-11-20 outage where the public URL answered ERR_NGROK_3200 for as
    # long as the wedged process stayed up.
    no_tunnel_rounds = 0
    while True:
        tunnels = tunnels_info()
        urls = [t.get("public_url") for t in tunnels if t.get("public_url")]
        http = [u for u in urls if u.startswith("https://")]
        if urls:
            no_tunnel_rounds = 0
            murl = http[0] if http else urls[0]
            log("LIVE", "tunnel UP -> {}".format(", ".join(urls)), True)
            status = "LOCAL:{} {}".format(TARGET_PORT, "OK")
            # store current url so widget/check tools can show it
            try:
                with open(os.path.join(MEM, "ngrok_url.json"), "w", encoding="utf-8") as f:
                    json.dump({"url": murl, "urls": urls, "ts": dual_ts()}, f, ensure_ascii=False)
            except Exception:
                pass
            write_endpoints(murl, tunnels)
            log("URL", "{} {}".format(status, murl), True)
        else:
            no_tunnel_rounds += 1
            log("TUNNEL", "no public url yet (agent starting?)")
            if no_tunnel_rounds >= HUNG_ROUNDS and proc.poll() is None:
                log("TUNNEL",
                    "agent alive but silent for {} rounds (~{} s) - killing wedged ngrok".format(
                        no_tunnel_rounds, no_tunnel_rounds * 20),
                    False)
                try:
                    proc.kill()
                except OSError:
                    pass
                note_death("ngrok", proc.pid)
                proc = start_tunnel(exe)
                no_tunnel_rounds = 0

        if proc.poll() is not None:
            log("TUNNEL", "ngrok exited code={} - restarting".format(proc.returncode), False)
            note_death("ngrok", proc.pid)
            proc = start_tunnel(exe)
        ensure_chocolate()
        ensure_ftp()
        ensure_whatisthis()
        ensure_wtagent()
        reap_respawn()

        # ftp tcp tunnels (ngrok free plan typically requires a card - ERR_NGROK_8013)
        if not ftp_tried:
            ftp_procs, ftp_ok = start_ftp_tunnels(exe)
            ftp_tried = True
        elif ftp_ok:
            for pr in ftp_procs:
                if pr.poll() is not None:
                    log("TCP", "a tcp tunnel exited ({}) - restarting".format(pr.returncode), False)
                    ftp_procs, ftp_ok = start_ftp_tunnels(exe)
                    break
        time.sleep(20)


if __name__ == "__main__":
    sys.exit(main())