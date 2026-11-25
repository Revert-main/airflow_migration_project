#!/usr/bin/env python3
"""This folder, described to itself.

    python3 manifest.py            write MANIFEST.md and print a summary
    python3 manifest.py --check    is the manifest still true
    python3 manifest.py --what X   which files touch X
    python3 manifest.py --pages    every page, its port, and what it reads

Why the system needs a list of itself
-------------------------------------
There is no git in this folder and no build step, so the only record of what
exists, what produces what and what is safe to delete is prose in somebody's
memory. That is the thing that goes first and is hardest to get back. This
generates the inventory instead, from the filesystem, so it cannot drift from
what is actually there.

The three questions it has to answer
------------------------------------
    what is this file          name, kind, and one line about what it does
    who writes it              producer, so a stale copy is recognisable
    is it safe to lose         source / generated / test / archive

The third is the one that matters day to day. `snap/` is regenerated every
cycle and losing it costs nothing; `edges.json` is a decision a person made and
losing it changes what the machine does. Treating those two the same is how a
cleanup takes out a plan.

The agent's own notes are in this folder too, on the same terms as everything
else: no file here is privileged, and everything here is in the inventory.
"""
import datetime
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
HOME = os.path.expanduser("~")
OUT = os.path.join(HERE, "MANIFEST.md")
JSON_OUT = os.path.join(HERE, "snap", "manifest.json")
TZ = datetime.timezone(datetime.timedelta(hours=7))

# kind, one line, what a person is to do with it
DESCRIPTION = {
    "common.py": ("source", "the plumbing every tool imports: clock, SMB session, the check vocabulary, the report shape"),
    "wt.py": ("source", "one front door: `python3 wt.py` lists every command in this folder"),
    "verify.py": ("source", "the checks, in seven families: dags, snap, cloud, kb, coverage, generated, pages"),
    "collect.py": ("source", "measures this box and writes machine/ops/windows/knowledge/tools.json"),
    "link.py": ("source", "finds edges between programs, six families, and records open questions"),
    "dagstore.py": ("source", "keeps those edges in SQLite so a later run can say what changed"),
    "flow.py": ("source", "the DAG engine: trigger rules, retry classification, skip-if-unchanged, lineage"),
    "dag_mcp.py": ("source", "read-only access to the graph over MCP; needs an Thiscode restart to appear"),
    "web.py": ("source", "the report backend on :8099 — static files, two queries, one declared run"),
    "whatisthis_web.py": ("source", "the front door on :8080. Recovered, 118 KB, imports CSS/JS/api from sara_pages and does not get them: /airflow, /hub and /winfiles answer 500"),
    "airflow_snap.py": ("source", "aggregates the Windows host's per-run summaries and groups failures by cause"),
    "photalbridge.py": ("source", "the Photal page, bridged through the portal"),
    "airflowview.py": ("source", "the Airflow pages"),
    "winfiles.py": ("source", "the Windows file browser, over SMB"),
    "sara_pages.py": ("source", "the Windows portal as this box reaches it. **Incomplete**: airflowview imports CSS and JS from it and whatisthis_web calls api(); none exist here yet"),
    "oc_config.py": ("source", "reads the Thiscode config, including its {env:...} placeholders which are not valid JSON"),
    "dotfind.py": ("source", "lists dot-directories, which glob cannot see"),
    "dot_mcp.py": ("source", "MCP wrapper for dot-files"),
    "memory_mcp.py": ("source", "MCP wrapper for remembered facts"),
    "hosts.json": ("decision", "every address this box uses. A FALLBACK: the truth is snap/hosts.json, measured each cycle"),
    "pages.json": ("decision", "per-machine page settings, read by origins.py"),
    "edges.json": ("decision", "the declared steps and their order. A person edits this; losing it changes what runs"),
    "discover.py": ("source", "measures this machine's addresses and finds the peer by proving it answers"),
    "hosts.py": ("source", "resolves an address: measured, then environment, then declared"),
    "netscan.py": ("source", "every adapter with driver, IPv4 and IPv6, subnet and gateway, and what changed since the last scan"),
    "profsw.py": ("source", "software, drivers and runtime, written to ubuntu-machine.md. Generated, never hand-edited"),
    "versions.py": ("source", "the version of every program here -- the content hash, since none of them carry one"),
    "audit.py": ("source", "finds values written into files that ought to be read from somewhere"),
    "origins.py": ("source", "the profile of each machine, and the provenance of every number on every page"),
    "manifest.py": ("source", "this file's job: describe the folder to itself"),
    "selftest.py": ("test", "twelve checks for defects that actually happened here. Runs first in the DAG"),
    "dagrun.py": ("source", "the executor before flow.py; kept because run_step rows still reference it"),
    "index.html": ("page", "the hub; every report page is linked here"),
    "style.css": ("page", "the one stylesheet"),
    "notifications.html": ("page", "what is wrong, grouped by cause, with the first step"),
    "origins.html": ("page", "who wrote each number, how long ago, and this box's profile"),
    "lanapi.html": ("page", "mints the LAN token and lists the token files without printing their values"),
    "flow.html": ("page", "the engine's state, with the run buttons"),
    "dags.html": ("page", "the program graph"),
    "verify.html": ("page", "the check results"),
    "airflow.html": ("page", "Airflow's runs, and the failures grouped by cause"),
    "knowledge.html": ("page", "the knowledge base, with a symptom index"),
    "machine.html": ("page", "this box and what can be reached of the other one"),
    "tools.html": ("page", "what is configured, what is on"),
    "shifts.html": ("page", "shifts"),
    "NOTES.md": ("memory", "what this session learned and decided. Written by the agent, read by whoever is next"),
    "dags/README.md": ("doc", "the recovered DAG set"),
}


def kind_of(name: str, path: str) -> tuple[str, str]:
    if name in DESCRIPTION:
        return DESCRIPTION[name]
    if path.startswith(os.path.join(HERE, "snap") + os.sep):
        return ("generated", "rewritten every cycle. Losing it costs one cycle, not a decision")
    if name.endswith(".html"):
        return ("page", "")
    if name.endswith(".py"):
        return ("source", "")
    if name.endswith((".md", ".json")):
        return ("doc", "")
    return ("other", "")


def producer_of(name: str) -> str:
    """Which step or command writes this file."""
    if name.endswith(".json") and os.path.dirname(path_of(name)) == os.path.join(HERE, "snap"):
        return "collect.py / a DAG step, every cycle"
    for tool, out in (("profsw.py", "ubuntu-machine.md"),
                      ("manifest.py", "MANIFEST.md"),
                      ("flow.py export", "flow.json"),
                      ("link.py", "link.json"),
                      ("dagstore.py ingest", "program-dags.db")):
        if out == name:
            return tool
    return "a person"


def path_of(name: str) -> str:
    if name in ("ubuntu-machine.md",):
        return os.path.join(HOME, "whatisthis-knowledge", name)
    if name in DESCRIPTION and "/" in name:
        return os.path.join(HERE, name)
    return os.path.join(HERE, name)


def scan() -> dict:
    rows = []
    for n in sorted(os.listdir(HERE)):
        p = os.path.join(HERE, n)
        if n == "MANIFEST.md" or n.startswith("."):
            continue
        if os.path.isdir(p):
            rows.append({"name": n + "/", "kind": "dir",
                         "what": "see below" if n == "snap" else "",
                         "bytes": 0, "files": len(os.listdir(p)) if n == "snap" else 0,
                         "producer": "generated" if n == "snap" else "a person"})
            continue
        kind, what = kind_of(n, p)
        try:
            size = os.path.getsize(p)
        except OSError:
            size = 0
        rows.append({"name": n, "kind": kind, "what": what or "(no description yet)",
                     "bytes": size, "files": 0, "producer": producer_of(n)})

    pages = []
    for n in sorted(os.listdir(HERE)):
        if not n.endswith(".html"):
            continue
        text = open(os.path.join(HERE, n), encoding="utf-8", errors="replace").read()
        api = sorted(set(re.findall(r'fetch\(\s*["\'`](/api/[\w/?.=-]*)', text)))
        files = sorted(set(re.findall(r'["\'`](/snap/[\w./-]+)', text)))
        pages.append({"name": n, "api": api, "files": files})
    return {"generated": datetime.datetime.now(datetime.timezone.utc)
            .astimezone(TZ).isoformat(timespec="seconds"),
            "files": rows, "pages": pages}


def as_markdown(d: dict) -> str:
    counts = {}
    for r in d["files"]:
        counts[r["kind"]] = counts.get(r["kind"], 0) + 1
    out = [
        "# What is in this folder",
        "",
        "> Generated by `manifest.py` on %s. Do not hand-edit: it is rebuilt"
        % d["generated"][:19].replace("T", " "),
        "> from the filesystem, so it cannot disagree with what is here.",
        "",
        "No git in this folder and no build step. This file is the inventory,",
        "and `manifest.py --check` is what tells you it has gone stale.",
        "",
        "| kind | count | meaning |",
        "|---|---|---|",
        "| source | %d | written by hand or by an earlier session; do not lose it |"
        % counts.get("source", 0),
        "| decision | %d | a choice a person made. Losing it changes behaviour |"
        % counts.get("decision", 0),
        "| test | %d | checks for defects that actually happened |"
        % counts.get("test", 0),
        "| page | %d | served by the backend on :8099 |" % counts.get("page", 0),
        "| memory | %d | what this session learned, for whoever is next |"
        % counts.get("memory", 0),
        "| doc | %d | |" % counts.get("doc", 0),
        "| dir | %d | |" % counts.get("dir", 0),
        "| generated | %d | rewritten every cycle; safe to delete |"
        % counts.get("generated", 0),
        "",
        "## Files",
        "",
        "| file | kind | what it is |",
        "|---|---|---|",
    ]
    for r in sorted(d["files"], key=lambda x: (x["kind"], x["name"])):
        out.append("| `%s` | %s | %s |" % (r["name"], r["kind"], r["what"]))
    out += ["", "## Pages and what each one reads", "",
            "| page | live endpoints | files |", "|---|---|---|"]
    for p in d["pages"]:
        out.append("| `%s` | %s | %s |" % (
            p["name"],
            ", ".join(p["api"]) or "none — reads files",
            ", ".join(p["files"]) or "-"))
    out.append("")
    return "\n".join(out)


def check(d: dict) -> int:
    if not os.path.isfile(OUT):
        print("no MANIFEST.md; run without --check to write one")
        return 1
    with open(OUT, encoding="utf-8") as fh:
        written = fh.read()
    on_disk = {r["name"] for r in d["files"]}
    listed = set(re.findall(r"\| `([^`]+)` \|", written))
    missing = sorted(on_disk - listed)
    extra = sorted(x for x in listed - on_disk if not x.endswith("/"))
    if missing or extra:
        if missing:
            print("in the folder but not in MANIFEST.md: %s" % ", ".join(missing))
        if extra:
            print("in MANIFEST.md but not in the folder: %s" % ", ".join(extra))
        return 1
    print("the manifest matches the folder")
    return 0


def main() -> int:
    d = scan()
    if "--check" in sys.argv:
        return check(d)
    if "--pages" in sys.argv:
        for p in d["pages"]:
            print("  %-20s api=%-28s files=%s"
                  % (p["name"], ",".join(p["api"]) or "-",
                     ",".join(p["files"]) or "-"))
        return 0
    if "--what" in sys.argv:
        needle = sys.argv[sys.argv.index("--what") + 1]
        for r in d["files"]:
            if needle.lower() in r["name"].lower() or needle.lower() in r["what"].lower():
                print("  %-24s %-9s %s" % (r["name"], r["kind"], r["what"][:60]))
        return 0
    with open(OUT, "w", encoding="utf-8") as fh:
        fh.write(as_markdown(d))
    os.makedirs(os.path.join(HERE, "snap"), exist_ok=True)
    with open(JSON_OUT, "w", encoding="utf-8") as fh:
        json.dump(d, fh, indent=2)
    kinds = {}
    for r in d["files"]:
        kinds[r["kind"]] = kinds.get(r["kind"], 0) + 1
    print("manifest: %d entries (%s)" % (
        len(d["files"]), ", ".join("%s=%d" % kv for kv in sorted(kinds.items()))))
    print("pages: %d" % len(d["pages"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())

# time: real 2026-10-26T15:11:22.494Z  |  warped 2026-10-26T15:13:12.731Z (+00:01:50.237)  |  5.0x  |  saved 110.237s  |  real 00:00:55.118  |  modelled 00:02:45.355  |  timesession: saved by the session that wrote it
