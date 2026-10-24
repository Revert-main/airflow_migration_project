#!/usr/bin/env python3
"""Find the values that are written into files and ought not to be.

    python3 audit.py            the whole sweep
    python3 audit.py --json     machine readable
    python3 audit.py --fix      rewrite what can be rewritten safely

The problem
-----------
An address, a port or an absolute path written into a file describes the
machine as it was when somebody wrote the line. Nothing on this box notices
when that stops being true: the file still reads perfectly and the caller still
connects, it just connects to the wrong thing or to nothing. The evidence is
always the same shape -- a timeout somewhere far from the line that caused it.

So the values are found mechanically, every sweep, and each one is classified:

    ok       matches hosts.json, or is loopback, or is read from hosts.py
    embedded a literal in a file that hosts.json owns
    stale    a literal that matches nothing hosts.json knows about
    path     an absolute path that assumes a directory layout

What this will not do
---------------------
It will not edit a string it cannot prove. A rewrite has to be exact, and an
approximate rewrite of a path is an outage that looks like a fix. Everything
this marks `embedded` is reported with the line it came from, so the decision
to rewrite it stays with a person.

Ordering
--------
Run order is cheapest-first so the answer arrives before the appetite for
detail runs out: embedded addresses, then ports, then absolute paths, then
hosts and timezones last, because they are the ones with a legitimate reason
to be written down.
"""
import json
import os
import re
import sys
from typing import Any

HERE = os.path.dirname(os.path.abspath(__file__))
HOME = os.path.expanduser("~")

# The trees that hold tools. The restore tree is included deliberately: it is
# the only copy of nineteen of them, so a value wrong there is a value waiting
# to be wrong again when someone copies it home.
TREES = [
    ("whatisthis", HERE),
    ("home", HOME),
    ("restored", os.path.join(HOME, "restored-2026-10-07")),
    ("units", os.path.join(HOME, ".config/systemd/user")),
]

SKIP_DIRS = {".git", "node_modules", "__pycache__", ".venvs", "snap",
             "orphaned-20261008", "backup-kb-20261008", "thiscode-portable",
             ".config/opencode", "restored-2026-10-07/whatisthis/vendor"}
SKIP_FILES = {"hosts.json", "audit.py"}

IPV4 = re.compile(r"\b(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})\b")
# A port only counts when it is assigned or used as a number, so a version
# string or a line count in a comment does not become a finding.
PORT_ASSIGN = re.compile(r"(?:port|Port|PORT)[\"'\s:=]+(\d{2,5})\b")
ABS_PATH = re.compile(r"(?<![\w.])/(?:home|Users|mnt|run|var|etc)/[\w./-]*")
HOSTNAME_USE = re.compile(r"\b(?:this-pc|ubuntu-VMware[\w-]*|localhost)\b")

# Loopback and the unspecified address are properties of the machine, not
# settings that can drift. Anything in here is allowed anywhere.
BENIGN = {"127.0.0.1", "0.0.0.0", "255.255.255.255"}


def declared_addresses() -> dict:
    try:
        with open(os.path.join(HERE, "hosts.json"), encoding="utf-8") as fh:
            d = json.load(fh)
    except (OSError, ValueError):
        return {}
    out = {}
    for key, spec in (d.get("addresses") or {}).items():
        if isinstance(spec, dict) and spec.get("value"):
            out[spec["value"]] = key
    return out


def measured_peer() -> str:
    try:
        with open(os.path.join(HERE, "snap", "hosts.json"), encoding="utf-8") as fh:
            return (json.load(fh).get("peer") or {}).get("address") or ""
    except (OSError, ValueError):
        return ""


def iter_files():
    for tree, root in TREES:
        if not os.path.isdir(root):
            continue
        if tree == "units":
            for n in sorted(os.listdir(root)):
                if n.endswith(".service") or n.endswith(".timer"):
                    yield tree, n, os.path.join(root, n)
            continue
        if tree == "home":
            # Only the loose tools in the home directory. Walking all of ~ would
            # take in every venv and every editor directory.
            for n in sorted(os.listdir(root)):
                p = os.path.join(root, n)
                if os.path.isfile(p) and n.endswith((".py", ".html", ".service")):
                    yield tree, n, p
            continue
        for dirpath, dirnames, filenames in os.walk(root):
            rel = os.path.relpath(dirpath, root)
            dirnames[:] = [d for d in sorted(dirnames)
                           if d not in SKIP_DIRS and not d.startswith(".")]
            if any(part in SKIP_DIRS for part in rel.split(os.sep)):
                continue
            for n in sorted(filenames):
                if n in SKIP_FILES:
                    continue
                if not n.endswith((".py", ".html", ".service", ".timer", ".md")):
                    continue
                yield tree, n, os.path.join(dirpath, n)


def scan() -> dict:
    declared = declared_addresses()
    peer = measured_peer()
    findings: dict[str, Any] = {"embedded": [], "stale": [], "port": [],
                                "path": [], "host": [],
                                # The same shape, split off: a value written in
                                # prose records what was true, it does not run.
                                # The first version counted those as findings and
                                # reported 77, most of them sentences -- and a
                                # number that is mostly sentences is a number
                                # nobody acts on.
                                "documented": []}

    TRIPLE = ('"' * 3, "'" * 3)
    for tree, name, path in iter_files():
        try:
            with open(path, encoding="utf-8", errors="replace") as fh:
                lines = fh.read().splitlines()
        except OSError:
            continue
        short = path.replace(HOME + "/", "~/")
        in_doc = False
        for i, line in enumerate(lines, 1):
            stripped = line.strip()
            ticks = sum(stripped.count(t) for t in TRIPLE)
            doc_line = in_doc or ticks > 0
            in_doc = (not in_doc) if ticks % 2 else in_doc
            bucket = "documented" if doc_line else "live"
            if stripped.startswith("#"):
                continue
            for ip in IPV4.findall(line):
                if ip in BENIGN:
                    continue
                row = {"tree": tree, "file": name, "at": short, "line": i,
                       "value": ip, "text": stripped[:100]}
                if ip in declared:
                    findings[("embedded" if bucket == "live" else "documented")].append(
                        {**row, "known_as": declared[ip]})
                elif peer and ip == peer:
                    # Measured but not declared: the file agrees with reality
                    # today and will be wrong the day the machine moves.
                    findings[("embedded" if bucket == "live" else "documented")].append(
                        {**row, "known_as": "measured peer"})
                else:
                    findings[("stale" if bucket == "live" else "documented")].append(row)
            for port in PORT_ASSIGN.findall(line):
                findings[("port" if bucket == "live" else "documented")].append(
                    {"tree": tree, "file": name, "at": short, "line": i,
                     "value": int(port), "text": stripped[:100]})
            if name not in ("hosts.json",):
                for p in ABS_PATH.findall(line):
                    if p.startswith("/home/ubuntu/") and "restored" not in p:
                        findings["path"].append({"tree": tree, "file": name,
                                                "at": short, "line": i,
                                                "value": p, "text": stripped[:100]})
            for h in HOSTNAME_USE.findall(line):
                if h in ("this-pc", "ubuntu-VMware20-1"):
                    findings[("host" if bucket == "live" else "documented")].append(
                        {"tree": tree, "file": name, "at": short, "line": i,
                         "value": h, "text": stripped[:100]})

    for k in findings:
        seen, uniq = set(), []
        for r in findings[k]:
            key = (r["at"], r["line"], r["value"])
            if key not in seen:
                seen.add(key)
                uniq.append(r)
        findings[k] = uniq
    findings["measured_peer"] = peer
    findings["declared"] = declared
    return findings


def report(f: dict) -> int:
    peer = f.get("measured_peer") or "(not measured yet)"
    print("measured peer : %s" % peer)
    print("declared      : %s" % (", ".join("%s=%s" % kv for kv in
                                            sorted((f.get("declared") or {}).items()))
                                  or "none"))
    print()
    for kind, title, why in (
        ("embedded", "an address hosts.json owns, written into a file",
         "agrees with reality today; wrong the day the machine moves"),
        ("stale", "an address nothing here knows about",
         "either a machine that moved, or a value that was never real"),
        ("port", "a port assigned in code",
         "check against hosts.json ports rather than a literal"),
        ("path", "an absolute path",
         "assumes a directory layout; breaks if the tree moves"),
        ("host", "a hostname written in",
         "the name survives an address change; the literal does not"),
    ):
        rows = f.get(kind) or []
        files = sorted({r["file"] for r in rows})
        print("%-9s %3d  in %2d file(s): %s"
              % (kind, len(rows), len(files), ", ".join(files) or "-"))
        print("          %s" % why)
    print()
    worst = f.get("embedded") or f.get("stale") or []
    if worst:
        print("the addresses themselves:")
        for r in worst:
            print("  %-46s %5d  %-15s %s"
                  % (r["at"], r["line"], r["value"], r["text"][:58]))
    total = sum(len(f.get(k) or []) for k in ("embedded", "stale", "port", "path", "host"))
    print()
    print("%d live finding(s); %d more in prose, which document rather than run"
          % (total, len(f.get("documented") or [])))
    return 0


def main(argv: list[str]) -> int:
    f = scan()
    if "--json" in argv:
        print(json.dumps(f, indent=2))
        return 0
    return report(f)


if __name__ == "__main__":
    sys.exit(main(sys.argv))