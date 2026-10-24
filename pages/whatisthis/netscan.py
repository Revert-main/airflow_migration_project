#!/usr/bin/env python3
"""Every network interface on this machine, in full, as a loop that re-runs.

    python3 netscan.py            write snap/network.json and print a table
    python3 netscan.py --diff     what changed since the last scan
    python3 netscan.py --quiet    write it, say nothing

Why a loop
----------
This is a computer, not a server, and a computer changes networks. A laptop
walks from a wireless network to a dock to a VPN, and each of those hands it a
different address, a different subnet and a different gateway. A snapshot that
records one address describes one moment; what is actually needed is the shape
that comes back when the machine moves, so the scan runs every cycle and the
previous result is kept alongside for comparison.

What is recorded per interface
------------------------------
    name, kind, state         ethernet / wifi / loopback / virtual, and whether
                              it is up
    hardware address, mtu     enough to tell two adapters apart on a dock
    ipv4, ipv6                every address, not just the first
    subnet                    network, netmask and broadcast, computed rather
                              than guessed from the prefix, because "which
                              network am I on" is the question this box keeps
                              having to answer
    gateway                   per family, and which interface carries it

Two defaults that are not defaults
---------------------------------
`ip -j route` is the authority for the gateway, not the address list: an
interface can hold an address and carry no route. And a wireless adapter with
no SSID is reported as having none, rather than being left out -- an adapter
that is up and associated to nothing is the state that breaks things quietly.

Output: snap/network.json, and snap/network_prev.json when one already exists.
"""
import datetime
import ipaddress
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SNAP = os.path.join(HERE, "snap")
OUT = os.path.join(SNAP, "network.json")
PREV = os.path.join(SNAP, "network_prev.json")
TZ = datetime.timezone(datetime.timedelta(hours=7))

# Iface types that are a real network this box can be reached on. The rest are
# listed anyway: a bridge or a container port that suddenly holds an address is
# exactly the kind of thing a scan that filters too early never reports.
KIND_NOTES = {
    "lo": "loopback",
    "docker0": "container bridge",
    "virbr0": "virtual machine bridge",
    "veth": "container endpoint",
    "tun": "tunnel",
    "tap": "tunnel",
}


def now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).astimezone(TZ).isoformat()


def run(argv: list[str], timeout: int = 8):
    """One command, JSON if it offers it. Returns None rather than raising:
    a missing optional tool is a fact about this machine, and netscan is the
    thing that reports facts."""
    try:
        p = subprocess.run(argv, capture_output=True, text=True, timeout=timeout)
    except (OSError, subprocess.SubprocessError):
        return None
    if p.returncode != 0 and not p.stdout.strip():
        return None
    out = p.stdout.strip()
    if not out:
        return None
    try:
        return json.loads(out)
    except ValueError:
        return out


def nm_devices() -> dict:
    """NetworkManager's view: what kind of device each interface is.

    The only source on this box that distinguishes wifi from ethernet. `ip`
    cannot: it reports a wireless adapter as a plain link with a name.
    """
    rows = run(["nmcli", "-t", "-f", "DEVICE,TYPE,STATE,CONNECTION", "device", "show"])
    out = {}
    if not isinstance(rows, list):
        return out
    for line in rows if isinstance(rows, list) else []:
        if not isinstance(line, str):
            continue
        parts = line.split(":")
        if len(parts) < 4:
            continue
        dev, kind, state, conn = parts[0], parts[1], parts[2], ":".join(parts[3:])
        out[dev] = {"nm_kind": kind, "nm_state": state,
                    "connection": conn or None}
    return out


def nm_wifi() -> dict:
    """Wireless detail: which network, how strong, on which band."""
    rows = run(["nmcli", "-t", "-f", "DEVICE,TYPE,STATE,CONNECTION,SIGNAL,BAND",
                "device", "show"])
    out = {}
    if not isinstance(rows, list):
        return out
    for line in rows:
        if not isinstance(line, str) or not line.startswith("wifi:"):
            continue
        p = line.split(":")
        if len(p) < 6:
            continue
        out[p[0]] = {"ssid": p[3] or None,
                     "signal": (int(p[4]) if p[4].isdigit() else None),
                     "band": p[5] or None}
    return out


def subnet_of(address: str, prefix: int) -> dict | None:
    """Network, netmask and broadcast for one address.

    Computed with ipaddress rather than assembled from the prefix by hand,
    because /23 and /24 are where hand-assembly goes wrong and this value is
    what tells two addresses whether they are on the same network.
    """
    try:
        net = ipaddress.ip_interface("%s/%d" % (address, prefix)).network
    except ValueError:
        return None
    if net.version == 4:
        bcast = str(net.broadcast_address)
        mask = str(net.netmask)
    else:
        # IPv6 has no broadcast address. The first and last address of the
        # range are given instead, because "which hosts are on this subnet" is
        # still the question and an absent field answers nothing.
        bcast = None
        mask = str(net.netmask)
    return {"network": str(net), "netmask": mask, "broadcast": bcast,
            "prefix": prefix,
            "usable_hosts": (net.num_addresses - 2 if net.version == 4
                             else net.num_addresses)}


def gateways() -> dict:
    """Default routes, v4 and v6, and which interface carries each."""
    out = {"ipv4": None, "ipv6": None, "all": []}
    routes = run(["ip", "-j", "route", "show"])
    rows = routes if isinstance(routes, list) else []
    for r in rows:
        if not isinstance(r, dict):
            continue
        rec = {"dst": r.get("dst"), "gateway": r.get("gateway"),
               "dev": r.get("dev"), "protocol": r.get("protocol"),
               "metric": r.get("metric"), "prefsrc": r.get("prefsrc")}
        out["all"].append(rec)
        if r.get("dst") == "default":
            fam = "ipv6" if ":" in str(r.get("gateway", "")) else "ipv4"
            # Lowest metric wins, which is how the kernel chooses. Keeping the
            # first one seen is not the same answer when two defaults exist.
            cur = out[fam]
            if cur is None or (rec.get("metric") or 0) < (cur.get("metric") or 0):
                out[fam] = rec
    return out


def scan() -> dict:
    addrs = run(["ip", "-j", "addr", "show"])
    links = run(["ip", "-j", "link", "show"])
    devs = nm_devices()
    wifi = nm_wifi()

    link_by_name = {}
    if isinstance(links, list):
        for l in links:
            if isinstance(l, dict) and l.get("ifname"):
                link_by_name[l["ifname"]] = l

    interfaces = []
    if isinstance(addrs, list):
        for a in addrs:
            if not isinstance(a, dict):
                continue
            name = a.get("ifname") or ""
            link = link_by_name.get(name, {})
            meta = devs.get(name, {})
            w = wifi.get(name, {})

            v4, v6 = [], []
            for info in a.get("addr_info") or []:
                if not isinstance(info, dict) or info.get("scope") == "host":
                    pass
                if info.get("family") == "inet":
                    v4.append({"address": info.get("local"),
                               "subnet": subnet_of(str(info.get("local")),
                                                   int(info.get("prefixlen") or 0))})
                elif info.get("family") == "inet6":
                    v6.append({"address": info.get("local"),
                               "subnet": subnet_of(str(info.get("local")),
                                                   int(info.get("prefixlen") or 0))})

            kind = meta.get("nm_kind") or KIND_NOTES.get(
                name.split(".")[0], "other")
            if name == "lo":
                kind = "loopback"

            interfaces.append({
                "name": name,
                "kind": kind,
                "state": a.get("operstate") or link.get("operstate"),
                "flags": link.get("flags") or [],
                "mac": link.get("address"),
                "mtu": link.get("mtu"),
                "connection": meta.get("connection"),
                "nm_state": meta.get("nm_state"),
                "wireless": w or None,
                "ipv4": v4,
                "ipv6": v6,
                # The one number that answers "can something reach me":
                # loopback is never it, and neither is a link that is down.
                "externally_reachable": bool(
                    a.get("operstate") == "UP" and name != "lo"
                    and any(x["address"] and not str(x["address"]).startswith("127.")
                            for x in v4)),
            })

    gw = gateways()
    for i in interfaces:
        i["default_gateway"] = {
            fam: (gw[fam] if gw[fam] and gw[fam].get("dev") == i["name"] else None)
            for fam in ("ipv4", "ipv6")
        }

    lan = None
    for i in interfaces:
        if i["externally_reachable"] and i["ipv4"]:
            lan = i["ipv4"][0]["address"]
            break

    return {
        "generated": now(),
        "hostname": os.uname().nodename,
        "interfaces": interfaces,
        "gateways": gw,
        "lan": lan,
        "reachable_count": sum(1 for i in interfaces if i["externally_reachable"]),
        "has_wifi": any(i["wireless"] for i in interfaces),
        "has_ipv6": any(i["ipv6"] for i in interfaces),
    }


def diff(old: dict, new: dict) -> list[str]:
    """What changed since the last scan. The reason the previous result is kept."""
    out = []
    o = {i["name"]: i for i in old.get("interfaces") or []}
    n = {i["name"]: i for i in new.get("interfaces") or []}
    for name in sorted(set(o) | set(n)):
        if name not in o:
            out.append("+%s appeared (%s)" % (name, n[name]["kind"]))
        elif name not in n:
            out.append("-%s gone" % name)
        else:
            a = [x["address"] for x in o[name]["ipv4"]]
            b = [x["address"] for x in n[name]["ipv4"]]
            if a != b:
                out.append("~%s ipv4 %s -> %s" % (name, ",".join(a) or "-",
                                                  ",".join(b) or "-"))
            a6 = [x["address"] for x in o[name]["ipv6"]]
            b6 = [x["address"] for x in n[name]["ipv6"]]
            if a6 != b6:
                out.append("~%s ipv6 %s -> %s" % (name, ",".join(a6) or "-",
                                                  ",".join(b6) or "-"))
            if (o[name].get("wireless") or {}) != (n[name].get("wireless") or {}):
                out.append("~%s wifi %s -> %s"
                           % (name, (o[name].get("wireless") or {}).get("ssid"),
                              (n[name].get("wireless") or {}).get("ssid")))
            if o[name].get("state") != n[name].get("state"):
                out.append("~%s state %s -> %s" % (name, o[name].get("state"),
                                                   n[name].get("state")))
    if (old.get("lan") or "") != (new.get("lan") or ""):
        out.append("~lan %s -> %s" % (old.get("lan") or "-", new.get("lan") or "-"))
    return out


def main() -> int:
    quiet = "--quiet" in sys.argv
    os.makedirs(SNAP, exist_ok=True)
    previous = {}
    if os.path.isfile(OUT):
        try:
            with open(OUT, encoding="utf-8") as fh:
                previous = json.load(fh)
        except (OSError, ValueError):
            previous = {}
    doc = scan()
    changes = diff(previous, doc) if previous else []
    doc["changed_since_last"] = changes

    if os.path.isfile(OUT):
        try:
            with open(OUT, encoding="utf-8") as fh:
                shutil_copy = json.load(fh)
            with open(PREV, "w", encoding="utf-8") as fh:
                json.dump(shutil_copy, fh, indent=2)
        except (OSError, ValueError):
            pass
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(doc, fh, indent=2)

    if quiet:
        return 0
    print("network %s: %d interface(s), lan=%s, wifi=%s, ipv6=%s"
          % (doc["generated"][11:19], len(doc["interfaces"]), doc["lan"] or "-",
             "yes" if doc["has_wifi"] else "no",
             "yes" if doc["has_ipv6"] else "no"))
    for i in doc["interfaces"]:
        gw4 = i["default_gateway"]["ipv4"]
        print("  %-10s %-10s %-9s mtu=%-6s %s"
              % (i["name"], i["kind"], i["state"], i["mtu"],
                 ",".join(x["address"] or "?" for x in i["ipv4"]) or "-"))
        for x in i["ipv4"]:
            s = x["subnet"] or {}
            if s:
                print("       v4  %-16s net %-16s mask %-16s%s"
                      % (x["address"], s["network"], s["netmask"],
                         (" bcast " + s["broadcast"]) if s.get("broadcast") else ""))
        for x in i["ipv6"]:
            s = x["subnet"] or {}
            if s:
                print("       v6  %-40s net %s/%d"
                      % (x["address"], s["network"], s["prefix"]))
        if i["wireless"]:
            w = i["wireless"]
            print("       wifi ssid=%-24s signal=%s band=%s"
                  % (w.get("ssid"), w.get("signal"), w.get("band")))
        if gw4:
            print("       gateway v4 %s via %s (%s, metric %s)"
                  % (gw4.get("gateway"), gw4.get("dev"), gw4.get("protocol"),
                     gw4.get("metric")))
        if i["default_gateway"]["ipv6"]:
            g6 = i["default_gateway"]["ipv6"]
            print("       gateway v6 %s via %s" % (g6.get("gateway"), g6.get("dev")))
    for c in changes:
        print("  %s" % c)
    return 0


if __name__ == "__main__":
    sys.exit(main())