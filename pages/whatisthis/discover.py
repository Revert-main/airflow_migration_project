#!/usr/bin/env python3
"""Find out where things are, right now, instead of being told in advance.

Run once per cycle, before anything else. Writes snap/hosts.json, and
hosts.py reads that in preference to the declared file.

Why this exists at all
----------------------
This is a computer, not a server. A server has one network and an address
someone chose; this machine moves between them, so its address changes and the
address of the machine it talks to changes too, often independently. Anything
that reads an address out of a file is describing a network that existed when
the file was written.

So the addresses are measured, every cycle, and the file is a fallback for the
case where measuring cannot find something -- which is different from a file
being the source of truth.

How a peer is found
-------------------
By signal, not by name. A candidate is accepted when a port that is always
expected to be open on it answers. Port 445 is that port here: it has answered
on every address this peer has ever had, including the ones where HTTP does
not. Name resolution is used to *propose* candidates, never to decide, because
a name that resolves is not a name that answers.

What it will not do
-------------------
It will not invent an address. A candidate that fails to answer is recorded as
failed with the reason, not dropped, so "we looked here and it was not there"
is visible instead of silently absent.

Output: snap/hosts.json
"""
import datetime
import json
import os
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
SNAP = os.path.join(HERE, "snap")
DECLARED = os.path.join(HERE, "hosts.json")
OUT = os.path.join(SNAP, "hosts.json")
TZ = datetime.timezone(datetime.timedelta(hours=7))

# The port that decides whether a candidate is really the peer. Not 80: HTTP on
# that host comes and goes with the services on it, and using it would make the
# peer look absent whenever a service is down, which is a different problem.
PROBE_PORT = 445
PROBE_TIMEOUT = 2.0


def now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).astimezone(TZ).isoformat()


def declared() -> dict:
    """The fallback file. Missing is fine: a machine with no declared addresses
    still has real ones, and that is the normal case here."""
    try:
        with open(DECLARED, encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return {}


def own_addresses() -> list[dict]:
    """Every address this machine holds, taken from netscan's snapshot.

    Read, not measured. netscan.py is the one tool that shells out to `ip`, and
    discover.py used to shell out as well -- so two files each held an opinion
    about this machine's address and they could disagree, which is the exact
    failure the whole design exists to prevent. One reader, one answer.

    Falls back to measuring when the snapshot is not there yet, so discover.py
    still works on its own, before the first cycle. The fallback says so in the
    value it returns rather than pretending the snapshot was consulted.
    """
    path = os.path.join(HERE, "snap", "network.json")
    try:
        with open(path, encoding="utf-8") as fh:
            doc = json.load(fh)
    except (OSError, ValueError):
        return _own_addresses_measured()
    rows = []
    for i in doc.get("interfaces") or []:
        for x in i.get("ipv4") or []:
            if x.get("address") and not str(x["address"]).startswith("127."):
                rows.append({"interface": i.get("name"),
                             "address": x["address"],
                             "cidr": (x.get("subnet") or {}).get("prefix")})
                break
    if rows:
        return rows
    return _own_addresses_measured()


def _own_addresses_measured() -> list[dict]:
    """The `ip` call, used only when netscan has not run yet."""
    rows = []
    try:
        out = subprocess.run(["ip", "-br", "-4", "addr"], capture_output=True,
                             text=True, timeout=5).stdout
    except (OSError, subprocess.SubprocessError) as exc:
        return [{"error": "%s: %s" % (type(exc).__name__, exc)}]
    for line in out.splitlines():
        parts = line.split()
        if len(parts) < 3 or parts[0] == "lo" or parts[1] != "UP":
            continue
        rows.append({"interface": parts[0], "address": parts[2].split("/")[0],
                     "cidr": parts[2]})
    return rows


def default_route() -> str:
    try:
        out = subprocess.run(["ip", "route", "show", "default"],
                             capture_output=True, text=True, timeout=5).stdout
        for tok in out.split():
            if tok.count(".") == 3:
                return tok
    except (OSError, subprocess.SubprocessError):
        pass
    return ""


def resolve(name: str) -> list[str]:
    """Addresses a name points at. Proposes; never decides.

    getaddrinfo is asked for AF_INET only, but some resolvers still hand back
    sockaddr6 entries whose first field is an int, so the address is coerced
    rather than trusted to be a str.
    """
    try:
        infos = socket.getaddrinfo(name, None, socket.AF_INET, socket.SOCK_STREAM)
    except OSError:
        return []
    return sorted({str(i[4][0]) for i in infos})


def probe(address: str, port: int = PROBE_PORT, timeout: float = PROBE_TIMEOUT) -> dict:
    """One TCP connect. Says the port accepted, and nothing more.

    Deliberately not enough on its own -- see speak_smb(). A NAT gateway
    accepts every port and drops the connection afterwards, so a connect that
    succeeds is not evidence that anything is listening.
    """
    t0 = time.monotonic()
    try:
        with socket.create_connection((address, port), timeout=timeout):
            return {"open": True, "ms": round((time.monotonic() - t0) * 1000),
                    "port": port, "error": ""}
    except OSError as exc:
        return {"open": False, "ms": None, "port": port,
                "error": "%s" % type(exc).__name__}


def speak_smb(address: str) -> dict:
    """Prove the thing on the other end is the peer and not a router.

    A completed, authenticated directory listing is proof: it means SMB
    negotiated, the credentials were accepted, and a share answered. A bare
    TCP connect proves none of that -- 172.25.208.1, this machine's own VMware
    gateway, accepts port 445 and port 8091 and then answers nothing, which is
    exactly the shape a dead peer looks like from the outside.
    """
    try:
        from smbclient import register_session, listdir  # noqa: PLC0415
    except ImportError:
        # smbclient lives in ~/.venvs/smb. Its absence is a fact about this
        # interpreter, not about the peer, so it must not look like a failure.
        return {"verified": False, "why": "smbclient not in this interpreter"}
    cred = os.path.expanduser("~/.config/whatisthis/smb.credentials")
    try:
        with open(cred, encoding="utf-8") as fh:
            user, pw = (fh.read().splitlines() + ["", ""])[:2]
        register_session(address, username=user.strip(), password=pw.strip())
        # UNC, not smb://. smbclient splits an smb:// URL whose host is a bare
        # IPv4 literal wrongly and ends up connecting to an empty server name --
        # "Failed to connect to 'smb::445': Name or service not known", the same
        # message for every host, which reads like a network fault and is not
        # one. The UNC form is what the working tools on this box already use.
        n = len(listdir("\\\\%s\\users\\User\\airflow_migration_project" % address))
        return {"verified": True, "entries": n, "why": ""}
    except Exception as exc:  # noqa: BLE001 - the type is the message
        return {"verified": False, "why": "%s: %s" % (type(exc).__name__,
                                                      str(exc)[:90])}


def self_reported_ips(hosts_to_try: list[str]) -> list[str]:
    """Addresses the Windows host reports about itself.

    Written by a scheduled task over there (see write_ips.ps1, one-time setup
    on that host) into infinity_memory/this_box_ips.json. Read here over SMB
    from any host that has 445 open -- usually the last-known peer, which is
    enough to learn the *new* address when only one NIC moved. A report is a
    proposal like any other: every address in it must still pass speak_smb().
    """
    try:
        from smbclient import open_file, register_session  # noqa: PLC0415
    except ImportError:
        return []
    cred = os.path.expanduser("~/.config/whatisthis/smb.credentials")
    try:
        with open(cred, encoding="utf-8") as fh:
            user, pw = (fh.read().splitlines() + ["", ""])[:2]
    except OSError:
        return []
    out = []
    for host in hosts_to_try:
        try:
            register_session(host, username=user.strip(), password=pw.strip())
            with open_file("\\\\%s\\users\\User\\airflow_migration_project\\infinity_memory\\this_box_ips.json"
                           % host, mode="r", encoding="utf-8") as fh:
                doc = json.load(fh)
            for ip in doc.get("ips") or []:
                if isinstance(ip, str) and ip.count(".") == 3 and ip not in out:
                    out.append(ip)
            if out:
                return out
        except Exception:
            continue
    return out


def sweep_subnet() -> list[dict]:
    """Every neighbour on this machine's /24 that has 445 open.

    Last resort, run only when no candidate verified: a peer with a brand-new
    DHCP address is in none of the lists, but it is still on the same wire.
    Returns candidate dicts for the open ones; verification still happens in
    discover_peer, because an open port is not proof (see speak_smb).
    Bounded: 254 addresses, 32 threads, 0.8 s connects -- about 10 s worst.
    Added 2026-10-11, when the 192.168.1.37 NIC vanished and nothing proposed
    its replacement: every list on disk named an address that no longer exists.
    """
    prefix = ""
    for a in own_addresses():
        addr = str(a.get("address") or "")
        if addr.count(".") == 3 and not addr.startswith("127."):
            prefix = ".".join(addr.split(".")[:3]) + "."
            break
    if not prefix:
        return []
    try:
        from concurrent.futures import ThreadPoolExecutor  # noqa: PLC0415
    except ImportError:
        return []
    targets = ["%s%d" % (prefix, i) for i in range(2, 255)]

    def _open(address: str) -> str | None:
        r = probe(address, PROBE_PORT, timeout=0.8)
        return address if r["open"] else None

    found = []
    try:
        with ThreadPoolExecutor(max_workers=32) as pool:
            for hit in pool.map(_open, targets):
                if hit:
                    found.append({"address": hit,
                                  "source": "subnet sweep %s0/24" % prefix})
    except Exception:
        return []
    return found


def probe_http(address: str, port: int = 80, timeout: float = 3.0) -> dict:
    """One HTTP GET. Returns whether the portal answers."""
    try:
        with urllib.request.urlopen("http://%s:%d/" % (address, port), timeout=timeout) as r:
            r.read(1024)
            return {"open": True, "ms": None, "error": ""}
    except urllib.error.HTTPError as exc:
        return {"open": True, "ms": None, "error": "HTTP %d" % exc.code}
    except Exception as exc:
        return {"open": False, "ms": None, "error": "%s" % type(exc).__name__}


def discover_peer(label: str, candidates: list[dict]) -> dict:
    """Which candidate is actually there.

    Every candidate is probed, including ones that fail. The result records the
    winner by address, and also lists the ones that did not answer -- a peer
    that moved leaves exactly that trace, and losing it would mean re-deriving
    the same conclusion next cycle with no way to compare.

    For portal addresses (sara_host, windows_lan), both SMB (445) and HTTP (80)
    must answer. For share addresses (windows_share), only SMB is required.
    """
    tried, failed = [], []
    for c in candidates:
        address = c.get("address")
        verify = c.get("verify", "port")  # "port" = SMB only, "http" = HTTP + SMB, "ports" = HTTP + SMB
        if not address:
            continue
        r = probe(address, c.get("port") or PROBE_PORT)
        row = {"address": address, "source": c.get("source", ""),
               "open": r["open"], "ms": r["ms"], "error": r["error"]}
        if r["open"]:
            # Connected. Now make it answer, or it does not count.
            v = speak_smb(address)
            row["verified"] = v.get("verified")
            row["entries"] = v.get("entries")
            row["why"] = v.get("why", "")
            # For portal addresses, also verify HTTP port 80
            if verify in ("http", "ports"):
                http = probe_http(address)
                row["http_open"] = http["open"]
                row["http_error"] = http["error"]
                if not http["open"]:
                    row["verified"] = False
                    row["why"] = (row["why"] + "; " if row["why"] else "") + "HTTP port 80: " + http["error"]
            if row.get("verified"):
                tried.append(row)
                return {"label": label, "address": address,
                        "found_by": c.get("source", ""), "probed": tried}
        tried.append(row)
    # "Nothing verified" is reported as its own thing, not as a failed probe.
    # Falling back to a declared address after an unverified discovery looks
    # exactly like a successful one from the outside, and the difference is
    # whether the number on the page describes the machine that answered.
    unverifiable = any(t.get("verified") is False and not t.get("why", "").startswith(("ValueError", "TimeoutError"))
                       for t in tried)
    if unverifiable:
        verdict = ("could not verify any candidate: this interpreter has no "
                   "smbclient, so nothing was proven and nothing is claimed")
    else:
        verdict = ("no candidate answered SMB: every address that accepted a "
                   "connection then failed to list the share")
    return {"label": label, "address": "", "found_by": "",
            "probed": tried, "verified": False, "verdict": verdict}


def main() -> int:
    os.makedirs(SNAP, exist_ok=True)
    dec = declared()
    declared_addrs = (dec.get("addresses") or {})

    # Candidates for the Windows peer, in order of trust: declared addresses first
    # (they carry the verify type), then resolved names, then written-down candidates.
    candidates = []
    seen = set()

    # Declared addresses first - they carry the verify type
    for key in ("sara_host", "windows_lan", "windows_share"):
        spec = declared_addrs.get(key) or {}
        v = spec.get("value")
        if v and v not in seen:
            candidates.append({"address": v, "source": "declared %s" % key, "verify": spec.get("verify", "port")})
            seen.add(v)

    # Then environment overrides
    names = []
    for spec in declared_addrs.values():
        env = spec.get("env")
        if env and os.environ.get(env):
            names.append(os.environ[env])
    share = declared_addrs.get("windows_share") or {}
    if share.get("value"):
        names.append("this-pc")

    for n in names:
        for a in resolve(n):
            if a not in seen:
                # Try to find verify type from declared addresses
                verify = "port"
                for spec in declared_addrs.values():
                    if spec.get("value") == a:
                        verify = spec.get("verify", "port")
                        break
                candidates.append({"address": a, "source": "resolved %s" % n, "verify": verify})
                seen.add(a)

    # Addresses somebody wrote down to try, each with the reason it was tried.
    # Last in the order, because a candidate is a guess and a declared address
    # is at least a statement someone meant. A candidate that answers is
    # accepted on exactly the same terms as any other: it must complete a
    # listing, not merely accept a connection.
    for entry in (dec.get("candidates") or {}).get("windows") or []:
        v = entry.get("address")
        if v and v not in seen:
            candidates.append({"address": v,
                               "source": "candidate: %s" % (entry.get("why", "")[:64]),
                               "verify": "port"})
            seen.add(v)

    peer = discover_peer("The Windows host", candidates)

    # The peer moved to an address nobody wrote down. First ask the host
    # itself (its scheduled task reports its own IPs over SMB), then sweep
    # the local /24. Both only *propose*: discover_peer still demands an
    # authenticated listing before anything counts as found.
    if not peer.get("address"):
        heard = [t.get("address") for t in peer.get("probed", []) if t.get("open")]
        for ip in self_reported_ips([a for a in heard if a]):
            if ip not in seen:
                candidates.append({"address": ip, "source": "this_box_ips.json on peer"})
                seen.add(ip)
        if len(candidates) > len(peer.get("probed", [])):
            peer = discover_peer("The Windows host (via self-report)", candidates)
    if not peer.get("address"):
        extra = [c for c in sweep_subnet() if c["address"] not in seen]
        if extra:
            print("discover: peer not in any list; sweeping subnet (%d open)"
                  % len(extra))
            peer = discover_peer("The Windows host (via sweep)",
                                 candidates + extra)

    own = own_addresses()
    # netscan already decided which address is the LAN one; taking its word is
    # one fewer place that can disagree. Fall back to the prefix test only when
    # the snapshot is missing.
    lan = ""
    try:
        with open(os.path.join(HERE, "snap", "network.json"),
                  encoding="utf-8") as fh:
            lan = (json.load(fh).get("lan") or "")
    except (OSError, ValueError):
        pass
    if not lan:
        for a in own:
            if a.get("address", "").startswith(("192.168.", "10.", "172.2", "172.3")):
                lan = a["address"]
                break

    doc = {
        "generated": now(),
        "self": {"addresses": own, "lan": lan or "",
                 "default_route": default_route(),
                 "hostname": socket.gethostname()},
        "peer": peer,
        "verdict": ("peer found at %s via %s" % (peer["address"], peer["found_by"])
                    if peer.get("address") else peer.get("verdict", "peer not found")),
    }
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(doc, fh, indent=2)

    print("discover: self %s | peer %s"
          % (lan or "(no LAN address)", peer.get("address") or "NOT FOUND"))
    for t in peer.get("probed", []):
        if not t.get("open"):
            mark, why = "-", t["error"]
        elif t.get("verified"):
            mark, why = "YES", "%s entries" % t.get("entries")
        else:
            mark, why = "no", t.get("why") or "connected but did not answer"
        print("   %-16s connect=%-5s verified=%-4s %-26s %s"
              % (t["address"], "yes" if t.get("open") else "no", mark,
                 t["source"], why))
    return 0


if __name__ == "__main__":
    sys.exit(main())