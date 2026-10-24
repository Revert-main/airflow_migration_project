# -*- coding: utf-8 -*-
# ngrok_tunnel.py - bring https://sara-infinity.ngrok.io/ back and keep it up forever.
# Auto-start tunnel to :80, auto-restart on crash, logs public URL to infinity_memory/ngrok_ledger.jsonl.
import datetime
import json
import os
import socket
import subprocess
import sys
import time
import urllib.request

ROOT = r"C:\Users\User\airflow_migration_project"
MEM = os.path.join(ROOT, "infinity_memory")
DEBUG_LOG = os.path.join(ROOT, "debug.log")
LEDGER = os.path.join(MEM, "ngrok_ledger.jsonl")
DOMAIN_FILE = os.path.join(MEM, "ngrok_domain.txt")
TARGET_PORT = 80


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
    print("[{}] {}".format(dual_ts()["utc_plus7"], msg))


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


def ngrok_configured(exe):
    paths = [
        os.path.join(os.environ.get("USERPROFILE", ""), ".config", "ngrok", "ngrok.yml"),
        os.path.join(os.environ.get("LOCALAPPDATA", ""), "ngrok", "ngrok.yml"),
    ]
    for cfg in paths:
        if os.path.exists(cfg):
            try:
                with open(cfg, encoding="utf-8") as f:
                    if "authtoken" in f.read():
                        log("SETUP", "authtoken found in {}".format(cfg))
                        return True
            except Exception:
                pass
    return False


def port_open(port, host="127.0.0.1"):
    try:
        s = socket.create_connection((host, port), timeout=2)
        s.close()
        return True
    except OSError:
        return False


def ensure_chocolate():
    """Keep the portal on :80 alive.

    The wait after the spawn is the whole point. The portal does its startup work
    before it binds -- the mail gateway and the sync index -- and on this box that
    takes longer than the poll interval. So the old two-second check asked "is the
    port open yet?" while the copy it had just started was still starting, said no,
    and the next poll started another one. Every slow start produced a second
    portal, and the loser stayed alive with no listener at all: it was still in its
    own startup, holding memory and a handle on the same database, and nothing in
    the process table said it was useless.

    So: spawn once, then wait for the port for up to a minute, and do not spawn
    again while a copy is still on its way up.
    """
    global _choco_spawned_at
    if port_open(TARGET_PORT):
        return True
    now = time.time()
    if _choco_spawned_at and (now - _choco_spawned_at) < CHOCO_START_GRACE:
        # A copy is already on its way up. Starting another one now only creates a
        # duplicate that loses the bind and stays alive without a listener.
        return False
    _choco_spawned_at = now
    try:
        subprocess.Popen([NODE, CHOCO], cwd=os.path.dirname(CHOCO),
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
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


def ensure_ftp():
    if port_open(FTP_CTRL):
        return True
    try:
        subprocess.Popen([NODE, FTP_SRV], cwd=os.path.dirname(FTP_SRV),
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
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
    if port_open(WT_PORT):
        return True
    now = time.time()
    if _wt_spawned_at and (now - _wt_spawned_at) < WT_START_GRACE:
        return False
    _wt_spawned_at = now
    try:
        env = dict(os.environ)
        env["WT_HOST"] = "0.0.0.0"
        proc = subprocess.Popen([WT_NODE, WT_STANDALONE], cwd=WT_DIR, env=env,
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        for _ in range(30):
            time.sleep(2)
            if port_open(WT_PORT):
                break
        ok = port_open(WT_PORT)
        log("WT", "whatisthis assistant on :{} (pid {})".format(WT_PORT, proc.pid), ok)
        return ok
    except Exception as e:
        log("WT", "failed to start whatisthis: {}".format(e), False)
        return False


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
    # localhost:80 is the primary target. A reserved domain is used when
    # infinity_memory\ngrok_domain.txt names one, otherwise ngrok assigns a
    # random free subdomain. Passing --domain for a host that was never
    # reserved only produced failed launches.
    cmds = [exe, "http", str(TARGET_PORT)]
    host = reserved_domain()
    if host:
        cmds += ["--domain=" + host]
        log("TUNNEL", "starting ngrok http {} -> localhost:{} (pinned {})".format(
            TARGET_PORT, TARGET_PORT, host))
    else:
        log("TUNNEL", "starting ngrok http {} -> localhost:{} (random url)".format(
            TARGET_PORT, TARGET_PORT))
    return subprocess.Popen(cmds, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))


def main():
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
            time.sleep(20)
    proc = start_tunnel(exe)
    ftp_procs, ftp_ok, ftp_tried = [], False, False
    while True:
        tunnels = tunnels_info()
        urls = [t.get("public_url") for t in tunnels if t.get("public_url")]
        http = [u for u in urls if u.startswith("https://")]
        if urls:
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
            log("TUNNEL", "no public url yet (agent starting?)")

        if proc.poll() is not None:
            log("TUNNEL", "ngrok exited code={} - restarting".format(proc.returncode), False)
            proc = start_tunnel(exe)
        ensure_chocolate()
        ensure_ftp()
        ensure_whatisthis()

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