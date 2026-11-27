#!/usr/bin/env python3
"""One place to change an address, and one command to find out what it broke.

    hosts.py get sara_host            print one address, resolved
    hosts.py show                     the whole table with its overrides
    hosts.py check                    configured vs reachable, right now
    hosts.py where 192.168.1.37       which key is this, and who uses it

The problem this exists for
---------------------------
Nineteen files had 192.168.1.37 written into them and thirteen had 192.168.108.1.
Changing an address therefore meant grepping for a literal and hoping the grep
was complete, with no way to tell afterwards which caller had been missed. Two
files that disagree about an address are worse than two files that are both
wrong, because the disagreement is invisible until something times out.

The rule
--------
An address is read from here, or from an environment variable of the same name,
and never written into a caller. `get()` fails loudly on an unknown key rather
than returning None, because a tool that quietly probes "None" produces a
timeout that gets filed against the wrong machine.

Why check() is the important one
-------------------------------
Knowing where an address is written is half the job. The other half is knowing
whether it still points at something. `check` compares every configured address
against a live probe and prints the drift, so when the Windows machine moves,
the answer is one command rather than a stack of symptoms.

Read-only apart from nothing: this file opens one JSON file and makes sockets.
It changes no state, which is why it is safe to run while something is broken.
"""
import datetime
import json
import os
import re
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
FILE = os.path.join(HERE, "hosts.json")

_cache = None
_found = None
_found_mtime = 0.0
_found_at = 0.0
# A long-running process (the web front door, the proxy) must not answer from
# boot-time addresses forever: re-read the snapshot when the file changed, or
# when the reading is older than this. Cheap -- one stat per call.
FOUND_MAX_AGE_S = 120.0
# A snapshot can be re-read every call and still be weeks out of date. The
# Windows host moved from 192.168.1.10 to 192.168.1.71 on 2026-11-26 while the
# 2026-10-22 snapshot kept answering 192.168.1.10 with "verified: true".
# Anything older than a day is history, not a measurement.
MEASURED_MAX_AGE_S = 86400.0
_LIVE = None
_LIVE_AT = 0.0

# What discover.py measured this cycle. Its own keys mean the peer: the Windows
# machine has one address that answers and several that are declared, and when
# the answers disagree the answer that answered is the correct one.
PEER_KEYS = ("windows_lan", "sara_host", "windows_share")


def _snapshot_expired(doc: dict) -> bool:
    """True when the snapshot's own timestamp is older than a day."""
    stamp = doc.get("generated")
    if not stamp:
        return False
    try:
        when = datetime.datetime.fromisoformat(str(stamp))
    except ValueError:
        return False
    if when.tzinfo is None:
        when = when.replace(tzinfo=datetime.timezone.utc)
    now = datetime.datetime.now(datetime.timezone.utc)
    return (now - when).total_seconds() > MEASURED_MAX_AGE_S


def live_windows_peer() -> str:
    """Default-route IPv4 of this Windows host, measured at call time.

    route.exe is used instead of Get-NetRoute: measured on 2026-11-28, the
    former answered in 169 ms while the latter took about 9 seconds under load.
    Cached for 10 seconds so a busy web front end does not spawn a process per
    request. On Linux the table and discover.py remain the source.
    """
    global _LIVE, _LIVE_AT
    if os.name != "nt":
        return ""
    now = time.monotonic()
    if _LIVE is not None and now - _LIVE_AT < 10.0:
        return _LIVE
    _LIVE = ""
    try:
        out = subprocess.run(
            ["route.exe", "print", "0.0.0.0"],
            capture_output=True, text=True, timeout=4
        ).stdout
        best = None
        for line in out.splitlines():
            p = line.split()
            if len(p) < 5 or p[0] != "0.0.0.0" or p[1] != "0.0.0.0":
                continue
            if p[2] == "0.0.0.0" or not re.fullmatch(r"\d+\.\d+\.\d+\.\d+", p[3]):
                continue
            try:
                metric = int(p[4])
            except ValueError:
                continue
            if best is None or metric < best[0]:
                best = (metric, p[3])
        if best:
            _LIVE = best[1]
    except (OSError, subprocess.SubprocessError):
        pass
    _LIVE_AT = now
    return _LIVE


def found() -> dict:
    """The addresses measured this cycle, or {} before the first run.

    Empty is a normal state, not an error: on a machine that has just booted,
    or before the first step of the cycle, nothing has measured anything yet,
    and the declared file is the right answer until it does.

    Re-reads the snapshot when the file is newer than the reading, or when the
    reading is older than FOUND_MAX_AGE_S, so a process that has been up for
    days follows a moved peer instead of answering from boot time. Added
    2026-10-11: before this, a reboot of the Windows host changed its address
    and every long-running process here kept dialling the old one until
    restarted by hand.
    """
    global _found, _found_mtime, _found_at
    path = os.path.join(HERE, "snap", "hosts.json")
    try:
        mtime = os.path.getmtime(path)
    except OSError:
        mtime = 0.0
    stale = (_found is None or mtime != _found_mtime
             or time.monotonic() - _found_at > FOUND_MAX_AGE_S)
    if stale:
        try:
            with open(path, encoding="utf-8") as fh:
                doc = json.load(fh)
                _found = doc if isinstance(doc, dict) else {}
        except (OSError, ValueError):
            _found = {}
        if isinstance(_found, dict) and _snapshot_expired(_found):
            _found = {}
        _found_mtime = mtime
        _found_at = time.monotonic()
    return _found if isinstance(_found, dict) else {}


def reset() -> None:
    """Forget the measurement. Called at the top of each cycle so a moved
    network is not answered from the last cycle's result."""
    global _found, _cache, _found_mtime, _found_at
    _found = None
    _cache = None
    _found_mtime = 0.0
    _found_at = 0.0


def measured(key: str) -> str:
    """What this cycle measured for `key`, or "" when it could not be measured.

    Deliberately does not fall back to the declared value: a caller asking what
    was measured must be able to get "nothing", or the measurement cannot be
    told apart from the declaration and stops being evidence of anything.
    """
    doc = found()
    if key in PEER_KEYS:
        return (doc.get("peer") or {}).get("address") or ""
    if key == "ubuntu_lan":
        return (doc.get("self") or {}).get("lan") or ""
    return ""


def config() -> dict:
    global _cache
    if _cache is None:
        with open(FILE, encoding="utf-8") as fh:
            _cache = json.load(fh)
    return _cache


def get(key: str, default: str | None = None) -> str:
    """One address, resolved. Measured, then environment, then the file.

    Environment sits in the middle on purpose: a one-off override should not
    require editing a tracked file, but a measurement is newer than anything a
    human or a shell has written down, so it wins over both.
    """
    # Order matters and is the whole design: measured, then environment, then
    # declared. A machine that moved has a measurement and a stale declaration,
    # and the measurement is the one that can be reached.
    # Only the two Wi-Fi aliases follow the default route. windows_share is a
    # different NIC on purpose (Hyper-V/VMnet8), so it must not be rewritten.
    if key in ("windows_lan", "sara_host"):
        live = live_windows_peer()
        if live:
            return live
    m = measured(key)
    if m:
        return m
    spec = (config().get("addresses") or {}).get(key)
    if spec is None:
        if default is not None:
            return default
        raise KeyError("no address called %r; known: %s"
                       % (key, ", ".join(sorted(config().get("addresses") or {}))))
    env = spec.get("env")
    if env and os.environ.get(env):
        return os.environ[env]
    return spec.get("value") or (default or "")


def origin(key: str, env_name: str | None = None) -> str:
    """http://<address> for a key, with an environment override that cannot go stale.

    An override holding a plain address names a host this box already knows
    about, and a host it knows about has a measurement, so the measurement wins.
    That is the whole point: an environment value never expires while a
    measurement is refreshed by the 30-minute cycle, and WIN_PORTAL set to
    100.70.176.124 kept two MCP servers dialling a Tailscale address that
    answered nothing while get() already said 192.168.108.1.

    An override naming something this file does not model -- a port, a path,
    http://127.0.0.1:8081 for the local proxy, a tunnel name -- is returned as
    written, because get() has no way to express it.
    """
    value = ((os.environ.get(env_name) if env_name else "") or "").strip().rstrip("/")
    address = get(key)
    if value:
        netloc = value.split("://", 1)[-1].split("/", 1)[0]
        # Measured values and declared ones, both. A declaration alone is not
        # enough: the moment a measurement replaces it, the address the shell
        # still carries would stop looking like a known host and the stale
        # override would win again -- which is the failure this exists to stop.
        known = set()
        for k, spec in (config().get("addresses") or {}).items():
            if isinstance(spec, dict) and spec.get("value"):
                known.add(str(spec["value"]))
            try:
                known.add(get(k))
            except Exception:
                continue
        if netloc not in known:
            return value
    return "http://%s" % address


def port(name: str, default: int | None = None) -> int:
    p = (config().get("ports") or {}).get(name)
    if p is None:
        if default is None:
            raise KeyError("no port called %r; known: %s"
                           % (name, ", ".join(sorted(config().get("ports") or {}))))
        return default
    return int(p)


def source(key: str) -> str:
    """Where the value that would be used right now actually came from.

    Printed next to the value, because "the file says one thing and the
    environment says another" is invisible otherwise, and it is the whole reason
    an override is worth having.
    """
    if measured(key):
        return "measured this cycle (snap/hosts.json)"
    spec = (config().get("addresses") or {}).get(key) or {}
    env = spec.get("env")
    if env and os.environ.get(env):
        return "environment %s" % env
    return FILE + " (fallback, not measured)"


def who_uses(address: str) -> tuple[list[str], list[str]]:
    """Which declared users hold this address, and which files really do.

    The declared list comes from hosts.json and is the intention. The measured
    list is a grep of this box. They are printed side by side because a file
    that still hard-codes an address after the file was updated is the failure
    this whole exercise is trying to remove, and nothing else surfaces it.
    """
    spec = None
    for k, v in (config().get("addresses") or {}).items():
        if v.get("value") == address:
            spec = v
            break
    declared = list((spec or {}).get("used_by") or [])
    measured = []
    for root in (HERE, os.path.expanduser("~")):
        try:
            for entry in sorted(os.listdir(root)):
                if not entry.endswith((".py", ".html", ".service", ".md")):
                    continue
                p = os.path.join(root, entry)
                if not os.path.isfile(p):
                    continue
                try:
                    with open(p, encoding="utf-8", errors="replace") as fh:
                        if address in fh.read():
                            measured.append(entry)
                except OSError:
                    continue
            break
        except OSError:
            continue
    return declared, sorted(set(measured))


def probe_http(url: str, timeout: float) -> str:
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            r.read(1024)
            return "answers HTTP %d" % r.status
    except urllib.error.HTTPError as exc:
        return "HTTP %d" % exc.code
    except urllib.error.URLError as exc:
        return "%s" % (type(exc.reason).__name__)
    except OSError as exc:
        return type(exc).__name__


def probe_port(address: str, port_no: int, timeout: float = 3.0) -> str:
    t0 = time.monotonic()
    try:
        with socket.create_connection((address, port_no), timeout=timeout):
            return "port %d open (%d ms)" % (port_no, (time.monotonic() - t0) * 1000)
    except OSError as exc:
        return "%s on %d" % (type(exc).__name__, port_no)


def check() -> int:
    """Configured against reachable. Non-zero when something is not answering."""
    print("%-14s %-16s %-34s %s" % ("key", "value", "from", "live"))
    print("-" * 100)
    drift = 0
    for key, spec in sorted((config().get("addresses") or {}).items()):
        value = get(key)
        how = spec.get("verify")
        if how == "http":
            live = probe_http("http://%s:%d/" % (value, port("windows_portal", 80)), 4.0)
        elif how == "port":
            live = probe_port(value, 445)
        elif how == "ports":
            live = probe_port(value, port("windows_portal", 80), 3.0)
        elif how == "self":
            live = "this box, configured by the network"
        else:
            live = "not probed"
        bad = live.startswith(("TimeoutError", "ConnectionRefused", "NoRouteToHost",
                               "OSError", "NameResolution", "gaierror"))
        if bad:
            drift += 1
        print("%-14s %-16s %-34s %s%s"
              % (key, value, source(key), live,
                 "   <-- not answering" if bad else ""))
    print("-" * 100)
    print("%d of %d configured addresses are not answering"
          % (drift, len(config().get("addresses") or {})))
    return 1 if drift else 0


def show() -> int:
    for key, spec in sorted((config().get("addresses") or {}).items()):
        print("%-14s %-16s  %s" % (key, get(key), spec.get("what", "")))
        print("%-14s %-16s  env override: %s"
              % ("", "", spec.get("env") or "none"))
    print()
    for name, p in sorted((config().get("ports") or {}).items()):
        print("port %-16s %d" % (name, p))
    return 0


def main(argv: list[str]) -> int:
    if len(argv) < 2:
        print(__doc__)
        return 2
    cmd = argv[1]
    if cmd == "get":
        print(get(argv[2]))
    elif cmd == "port":
        print(port(argv[2]))
    elif cmd == "show":
        return show()
    elif cmd == "check":
        return check()
    elif cmd == "where":
        declared, measured = who_uses(argv[2])
        print("declared users: %s" % (", ".join(declared) or "none recorded"))
        print("files that still contain it: %s" % (", ".join(measured) or "none"))
        leftover = sorted(set(measured) - set(declared))
        if leftover:
            print("\nnot in the declared list: %s" % ", ".join(leftover))
    else:
        print(__doc__)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))