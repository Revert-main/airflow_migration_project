#!/usr/bin/env python3
"""Measure this machine -- software, drivers, runtime -- and write it down.

    python3 profsw.py            measure, write snap/software.json, show it
    python3 profsw.py --check    compare against the written note and report drift
    python3 profsw.py --quiet    write it, say nothing

Why this exists
---------------
`~/whatisthis-knowledge/machine.md` says it is "measured from this machine at
install time" and is treated as the authority on local hardware. It is not. It
describes the *Windows* host: Windows 11, hostname THIS-PC, PowerShell, five
IPv4 addresses. This box is Ubuntu, hostname ubuntu-VMware20-1, one address on
172.25.208.0/20.

That mislabelling cost a day. Two IPv4 addresses in it -- 192.168.144.1 and
172.21.192.1 -- appear in no other file, match nothing here, and read as
"the network moved" when they are simply the other machine's adapters. So the
two machines' facts now live in two files, each labelled with which machine it
describes, and this one is regenerated rather than edited.

Why measured and not written
----------------------------
A hand-written hardware note is wrong within a week and nobody can tell. This
one is overwritten on demand, says when it was measured, and `--check` reports
what has drifted since -- which is the only question a hardware note is ever
actually asked.

What is measured
----------------
    os, kernel, architecture, hostname
    every network interface's driver and firmware version, read from sysfs
    the runtime the pages actually shell out to: python, node, Thiscode
    disk and memory

What it will not do
-------------------
It does not guess. A value whose measuring command is missing is written as
"unknown" with the command named, so the next person knows what to install
rather than inheriting a plausible-looking wrong answer.

Output: snap/software.json, and ubuntu-machine.md in the knowledge base.
"""
import datetime
import json
import os
import platform
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SNAP = os.path.join(HERE, "snap")
HOME = os.path.expanduser("~")
NOTE = os.path.join(HOME, "whatisthis-knowledge", "ubuntu-machine.md")
OUT = os.path.join(SNAP, "software.json")
TZ = datetime.timezone(datetime.timedelta(hours=7))


def now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).astimezone(TZ).isoformat()


def run(argv: list[str], timeout: int = 10) -> str:
    """The first line of a command, or "unknown" with the reason.

    Never raises. A missing tool is a fact, and the alternative -- omitting the
    row -- makes the note look complete when it is not.
    """
    try:
        p = subprocess.run(argv, capture_output=True, text=True, timeout=timeout)
    except FileNotFoundError:
        return "unknown (%s is not installed)" % argv[0]
    except (OSError, subprocess.SubprocessError) as exc:
        return "unknown (%s: %s)" % (argv[0], type(exc).__name__)
    out = (p.stdout or p.stderr).strip().splitlines()
    return out[0].strip() if out else "unknown (no output from %s)" % " ".join(argv)


def os_release() -> dict:
    path = "/etc/os-release"
    d = {}
    try:
        with open(path, encoding="utf-8") as fh:
            for line in fh:
                if "=" in line:
                    k, v = line.strip().split("=", 1)
                    d[k] = v.strip('"')
    except OSError:
        pass
    return d


def interfaces() -> list[dict]:
    """Each adapter with the driver actually bound to it.

    Read from sysfs rather than from `ip`, because `ip` reports a wired and a
    wireless adapter identically and cannot tell you which firmware is behind
    one. The bind path is a symlink whose target ends in the driver's
    directory name, which is the name the kernel itself uses.
    """
    base = "/sys/class/net"
    rows = []
    try:
        names = sorted(os.listdir(base))
    except OSError:
        return [{"name": "(none)", "driver": "unknown (/sys/class/net missing)",
                 "firmware": "unknown", "state": "unknown"}]
    for n in names:
        link = os.path.join(base, n, "device", "driver")
        driver = os.path.basename(os.path.realpath(link)) \
            if os.path.exists(link) else None
        fw = None
        try:
            with open(os.path.join(base, n, "device", "uevent"),
                      encoding="utf-8") as fh:
                for line in fh:
                    if line.startswith("DRIVER_VERSION="):
                        fw = line.split("=", 1)[1].strip()
        except OSError:
            pass
        try:
            state = open(os.path.join(base, n, "operstate"),
                         encoding="utf-8").read().strip()
        except OSError:
            state = "unknown"
        rows.append({"name": n, "driver": driver or "none (virtual)",
                     "firmware": fw or "not exposed by this driver",
                     "state": state})
    return rows


def disk() -> list[dict]:
    out = []
    try:
        p = subprocess.run(["lsblk", "-bno", "NAME,SIZE,TYPE,MOUNTPOINT"],
                           capture_output=True, text=True, timeout=8).stdout
    except (OSError, subprocess.SubprocessError):
        return [{"name": "unknown", "size": "unknown"}]
    for line in p.splitlines():
        parts = line.split()
        if len(parts) >= 2 and parts[2] == "disk":
            out.append({"name": parts[0],
                        "size_gb": round(int(parts[1]) / 1e9, 1),
                        "mount": parts[3] if len(parts) > 3 else ""})
    return out


def memory() -> str:
    try:
        with open("/proc/meminfo", encoding="utf-8") as fh:
            for line in fh:
                if line.startswith("MemTotal:"):
                    kb = int(line.split()[1])
                    return "%.1f GiB" % (kb / 1024 / 1024)
    except (OSError, ValueError):
        pass
    return "unknown"


def measure() -> dict:
    rel = os_release()
    return {
        "measured_at": now(),
        "describes": "the Ubuntu box this agent runs on, not the Windows host",
        "os": rel.get("PRETTY_NAME", "unknown"),
        "kernel": platform.release(),
        "architecture": platform.machine(),
        "hostname": platform.node(),
        "memory": memory(),
        "disks": disk(),
        "interfaces": interfaces(),
        "runtime": {
            "python": run(["python3", "--version"]),
            "node": run(["node", "--version"]),
            "Thiscode": run(["thiscode", "--version"]),
        },
        "system": {
            "in_virtual_machine": os.path.exists("/sys/bus/vmbus/devices"),
            "vm_tools": run(["systemctl", "is-active", "open-vm-tools"], timeout=6),
            "disk_free_home": shutil.disk_usage(HOME),
        },
    }


def as_markdown(d: dict) -> str:
    out = [
        "# This machine: the Ubuntu box",
        "",
        "> Measured by `~/whatisthis/profsw.py` on %s. **Regenerate it**"
        % d["measured_at"][:19].replace("T", " "),
        "> with `python3 ~/whatisthis/profsw.py`. Do not hand-edit: this file is",
        "> overwritten and `--check` reports drift.",
        "",
        "> This is NOT the same machine as `machine.md`, which describes the",
        "> Windows host. Both facts exist because both are needed and confusing",
        "> them cost a day of chasing addresses that were never ours.",
        "",
        "## System",
        "",
        "| | |",
        "|---|---|",
        "| Operating system | %s |" % d["os"],
        "| kernel | %s |" % d["kernel"],
        "| architecture | %s |" % d["architecture"],
        "| hostname | `%s` |" % d["hostname"],
        "| memory | %s |" % d["memory"],
        "| in a virtual machine | %s |" % ("yes" if d["system"]["in_virtual_machine"]
                                           else "no"),
        "| guest tools | %s |" % d["system"]["vm_tools"],
        "",
        "## Disks",
        "",
        "| device | size | mounted at |",
        "|---|---|---|",
    ]
    for x in d["disks"]:
        out.append("| `%s` | %.1f GB | %s |" % (x["name"], x["size_gb"],
                                                x.get("mount") or "-"))
    out += [
        "",
        "## Network interfaces and their drivers",
        "",
        "| interface | driver | firmware | state |",
        "|---|---|---|---|",
    ]
    for i in d["interfaces"]:
        out.append("| `%s` | %s | %s | %s |" % (i["name"], i["driver"],
                                               i["firmware"], i["state"]))
    out += [
        "",
        "The address and subnet of each interface are not in this file: they",
        "change when the machine moves, and `netscan.py` measures them every",
        "cycle. A hardware note that carries an address goes stale silently.",
        "",
        "## Runtime",
        "",
        "| | |",
        "|---|---|",
    ]
    for k, v in d["runtime"].items():
        out.append("| %s | %s |" % (k, v))
    out += [
        "",
        "## Caveats",
        "",
        "- Every value above was measured at the timestamp at the top. Re-run",
        "  `profsw.py` to refresh; `--check` says what has changed since.",
        "- `firmware` reads `unknown` or `not exposed` for drivers that do not",
        "  publish a version in sysfs. That is the kernel telling us, not a gap",
        "  in the measurement.",
        "- `machine.md` covers the Windows host. Its IPv4 list includes",
        "  addresses that do not exist on this box and never did.",
        "",
    ]
    return "\n".join(out)


def check(d: dict) -> int:
    """Compare a fresh measurement against the written note."""
    if not os.path.isfile(NOTE):
        print("no note at %s; run without --check to write one" % NOTE)
        return 1
    with open(NOTE, encoding="utf-8") as fh:
        written = fh.read()
    drift = []
    for label, value in (("os", d["os"]), ("kernel", d["kernel"]),
                         ("hostname", d["hostname"]), ("memory", d["memory"])):
        if str(value) not in written:
            drift.append("%s: now %r, not in the note" % (label, value))
    for i in d["interfaces"]:
        if i["driver"] not in ("none (virtual)",) and i["driver"] not in written:
            drift.append("driver %s (%s) not in the note" % (i["driver"], i["name"]))
    for k, v in d["runtime"].items():
        if v not in written:
            drift.append("runtime %s: now %r, not in the note" % (k, v))
    if drift:
        print("drift: %d value(s) the note does not contain" % len(drift))
        for x in drift:
            print("  -", x)
        print("\nrun `python3 ~/whatisthis/profsw.py` to rewrite it")
        return 1
    print("the note matches what this machine says right now")
    return 0


def main() -> int:
    d = measure()
    os.makedirs(SNAP, exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(d, fh, indent=2)
    if "--check" in sys.argv:
        return check(d)
    with open(NOTE, "w", encoding="utf-8") as fh:
        fh.write(as_markdown(d))
    if "--quiet" in sys.argv:
        return 0
    print("measured %s | kernel %s | %s"
          % (d["os"], d["kernel"], d["hostname"]))
    for i in d["interfaces"]:
        print("  %-10s %-16s %s" % (i["name"], i["driver"], i["state"]))
    print("  runtime: " + ", ".join("%s %s" % (k, v.split()[-1] if v else v)
                                    for k, v in d["runtime"].items()))
    print("  wrote %s" % NOTE)
    return 0


if __name__ == "__main__":
    sys.exit(main())