#!/usr/bin/env python3
"""One command for everything in this folder.

    wt verify              what is true right now, and what could not be checked
    wt link                what produces what, between programs
    wt store ingest        put the link report into the program DAG database
    wt store show          the graph as text
    wt store sql           schema and load script for a shared database
    wt cycle               verify, then link, then ingest — what the timer runs
    wt pages               what each report page reads
    wt pending             what is waiting on a person, and what is settled
    wt models              where a model would come from, and whether it is there
    wt doctor              is anything here broken right now
    wt preview             write every self-contained preview

    --json                 machine readable
    --preview              also write the self-contained HTML
    --strict               a warning also fails

Everything is one spelling of the same idea: a tool measures, a snapshot holds
the reading, a page renders it, and the database remembers what was measured so
a later run can say what changed. `wt` is the front door; the individual scripts
still run on their own because the systemd unit and the knowledge base name them.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import common as C  # noqa: E402

TOOLS = {
    "verify": "verify.py",
    "link": "link.py",
    "store": "dagstore.py",
}


def sh(script: str, args: list[str], quiet: bool = True) -> tuple[int, str]:
    """Run one of the scripts in this folder and return (exit, output)."""
    cmd = [sys.executable, os.path.join(HERE, script)] + args
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
    out = proc.stdout + proc.stderr
    if not quiet:
        print(out.rstrip())
    return proc.returncode, out


def cmd_verify(args: list[str]) -> int:
    return forward("verify", args)


def cmd_link(args: list[str]) -> int:
    return forward("link", args)


def forward(tool: str, args: list[str]) -> int:
    """Run one tool and pass its report through unchanged.

    stdout is the report and stderr is chatter, and that separation has to
    survive this hop. Concatenating the child's stderr onto its stdout put
    "snap/link.json 56722 b" straight after the JSON document, so `wt link
    --json` stopped parsing with "Extra data" the moment a person asked for
    machine-readable output. With --json, stderr is dropped rather than merged:
    a tool that cannot be parsed is not made parseable by printing less.
    """
    cmd = [sys.executable, os.path.join(HERE, TOOLS[tool])] + args
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
    if "--json" in args:
        sys.stdout.write(proc.stdout)
    else:
        sys.stdout.write(proc.stdout)
        sys.stderr.write(proc.stderr)
    return proc.returncode


def cmd_store(args: list[str]) -> int:
    sub = args[0] if args and not args[0].startswith("-") else "show"
    rest = [a for a in args[1:] if not a.startswith("-")] if sub == args[0] else args
    if sub not in ("ingest", "show", "sql", "path"):
        print("unknown: %s (have: ingest, show, sql, path)" % sub, file=sys.stderr)
        return 2
    cmd = [sys.executable, os.path.join(HERE, TOOLS["store"]), sub] + rest
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
    sys.stdout.write(proc.stdout)
    sys.stderr.write(proc.stderr)
    return proc.returncode


def cmd_cycle(args: list[str]) -> int:
    """What the timer runs: measure, link, remember.

    Order matters and is the whole design: verify measures what is true, link
    measures what connects to what, ingest remembers it. Running ingest before
    link would store the previous run's graph and call it current, which is the
    one ordering mistake that would be invisible in the output.
    """
    print("== verify")
    rc_v = sh(TOOLS["verify"], args)[0]
    print("== link")
    rc_l = sh(TOOLS["link"], args)[0]
    print("== ingest")
    rc_i = sh(TOOLS["store"], ["ingest"])[0]
    print("")
    print("verify exit %d, link exit %d, ingest exit %d" % (rc_v, rc_l, rc_i))
    # A found problem is a successful cycle. Only a crash in the store is worth
    # failing the run over, because then nothing was remembered.
    return 0 if rc_i == 0 else rc_i


def cmd_pages(args: list[str]) -> int:
    """What each page in this folder reads, straight from the page source."""
    pages = {}
    for name in sorted(os.listdir(HERE)):
        if not name.endswith(".html"):
            continue
        body = open(os.path.join(HERE, name), encoding="utf-8").read()
        reads = [m.group(1).split("?")[0]
                 for m in re.finditer(r"""fetch\(\s*['"]([^'"]+)['"]""", body)]
        pages[name] = sorted(set(reads))
    print("what each page reads")
    for name, reads in pages.items():
        print("  %-16s %s" % (name, ", ".join(reads) if reads else "renders only"))
    missing = []
    for name, reads in pages.items():
        for r in reads:
            if r.startswith(("snap/", "knowledge/")) and not os.path.exists(os.path.join(HERE, r)):
                missing.append("%s reads %s, which is not there" % (name, r))
    print("")
    if missing:
        for m in missing:
            print("  ! %s" % m)
        return 1
    print("  every local read target is on disk")
    return 0


def cmd_doctor(args: list[str]) -> int:
    """Is the plumbing itself sound? Cheap, no SMB, safe to run anytime."""
    problems = []
    print("doctor  %s" % C.now().isoformat())
    print("")
    print("files")
    for script in ("common.py", "verify.py", "link.py", "dagstore.py", "collect.py",
                   "style.css"):
        p = os.path.join(HERE, script)
        ok = os.path.exists(p)
        print("  %-14s %s" % (script, ("%d b" % os.path.getsize(p)) if ok else "MISSING"))
        if not ok:
            problems.append("%s is missing" % script)
    print("")
    print("python syntax")
    for script in ("common.py", "verify.py", "link.py", "dagstore.py", "collect.py"):
        p = os.path.join(HERE, script)
        if not os.path.exists(p):
            continue
        try:
            compile(open(p, encoding="utf-8").read(), script, "exec")
            print("  %-14s ok" % script)
        except SyntaxError as exc:
            print("  %-14s SYNTAX ERROR line %s: %s" % (script, exc.lineno, exc.msg))
            problems.append("%s does not parse" % script)
    print("")
    print("snapshots")
    for name in sorted(os.listdir(C.SNAP)) if os.path.isdir(C.SNAP) else []:
        p = os.path.join(C.SNAP, name)
        if not name.endswith(".json"):
            continue
        try:
            C.read_snapshot(name)
            print("  %-24s %d b, parses" % (name, os.path.getsize(p)))
        except Exception as exc:
            print("  %-24s DOES NOT PARSE: %s" % (name, type(exc).__name__))
            problems.append("%s does not parse" % name)
    print("")
    print("units")
    proc = subprocess.run(["systemctl", "--user", "list-timers",
                           "whatisthis-verify.timer", "--no-pager"],
                          capture_output=True, text=True)
    line = [l for l in proc.stdout.splitlines() if "whatisthis-verify" in l]
    if line:
        print("  whatisthis-verify.timer  %s" % line[0].split()[0])
    else:
        print("  whatisthis-verify.timer  not enabled")
        problems.append("the timer is not enabled")
    print("")
    print("%d problem(s)" % len(problems))
    return 1 if problems else 0


def cmd_preview(args: list[str]) -> int:
    rc = 0
    for script in ("verify.py", "link.py"):
        code, _ = sh(script, args + ["--preview"])
        if code not in (0, 1):
            rc = code
    return rc


def cmd_pending(args: list[str]) -> int:
    """What is waiting on a person, and what has already been settled.

    This is the answer to "where is the part that waits". A provisional tool that
    only lists its own uncertainty is a tool that cannot be finished, so the
    questions live in edges.json beside the edges, each with a status. Decided
    ones keep their reasoning, because the next person to wonder why will not
    have been here.
    """
    path = os.path.join(HERE, "edges.json")
    if not os.path.exists(path):
        print("no %s, so nothing is recorded as waiting" % path, file=sys.stderr)
        return 2
    import json
    doc = json.loads(open(path, encoding="utf-8").read())
    pending = doc.get("pending", []) or []
    edges = doc.get("edges", []) or []
    open_q = [q for q in pending if q.get("status") == "open"]
    done = [q for q in pending if q.get("status") != "open"]

    print("declared by a person  %s" % path)
    print("  %d edge(s), %d question(s): %d answered, %d open"
          % (len(edges), len(pending), len(done), len(open_q)))
    print("")
    if open_q:
        print("still waiting on a person")
        for q in open_q:
            print("  ? %s" % q.get("question", "?"))
            print("      closes when: %s" % q.get("closes_when", "not stated"))
        print("")
    print("settled, with the reasoning kept")
    for q in done:
        print("  - %s" % q.get("question", "?"))
        print("      %s" % (q.get("decided") or q.get("why_it_matters", "")))
    return 0


def cmd_models(args: list[str]) -> int:
    """Where a model would come from, and whether it is actually there.

    Added because thiscode_model_discover answered "0 models, Thiscode=absent"
    on a box where a model was demonstrably answering the conversation, and both
    statements were true at once. The discovery tool reads a gateway on
    127.0.0.1:4096; that port is refused. Thiscode itself runs as a process and
    is a binary, not an HTTP gateway, so the one configured source and the one
    thing that actually works are not the same thing.

    That is the recorded gap in knowledge/next-steps.md - model choice is
    invisible - showing up in a place where it can be misread as "this machine
    cannot answer anything". So: no source open is not no model, and this says
    which of the two was measured.
    """
    import socket
    cfg = os.path.join(os.path.expanduser("~"), "thiscode-portable", "thiscode",
                       "config.json")
    print("model sources  %s" % cfg)
    print("")
    if not os.path.exists(cfg):
        print("  no config; cannot say what was measured")
        return 2
    conf = json.loads(open(cfg, encoding="utf-8").read())
    problems = []
    print("  %-11s %-18s %-6s %s" % ("source", "kind", "port", "state"))
    for src in conf.get("sources", []):
        host, port = src.get("host"), src.get("port")
        if src.get("enabled") is False:
            verdict = "disabled"
        else:
            k = socket.socket()
            k.settimeout(2)
            try:
                k.connect((host, port))
                verdict = "OPEN"
            except Exception as exc:
                verdict = type(exc).__name__
                problems.append("%s is not answering on %s:%s" % (src.get("id"), host, port))
            finally:
                k.close()
        print("  %-11s %-18s %-6s %s" % (src.get("id"), src.get("kind"), port, verdict))

    binary = os.path.expanduser("~/.opencode/bin/Thiscode")
    running = subprocess.run(["pgrep", "-f", "/.opencode/bin/Thiscode"],
                             capture_output=True, text=True).stdout.split()
    print("")
    print("  Thiscode binary   %s" % ("%s exists" % binary if os.path.exists(binary)
                                      else "not at %s" % binary))
    print("  Thiscode running  %s" % ("pid %s" % ", ".join(running) if running
                                      else "no process found"))
    print("  default model     %s" % (conf.get("defaults", {}).get("model", "not stated")))
    print("")
    if problems and running:
        print("  no configured source is answering, and Thiscode is running anyway:")
        print("  these are different facts. An absent source means discovery had")
        print("  nothing to list; it does not mean nothing can answer.")
    elif problems and not running:
        print("  no source is answering and Thiscode is not running either.")
    else:
        print("  at least one configured source is answering.")
    return 1 if problems and not running else 0


COMMANDS = {
    "verify": cmd_verify,
    "link": cmd_link,
    "store": cmd_store,
    "cycle": cmd_cycle,
    "pages": cmd_pages,
    "doctor": cmd_doctor,
    "preview": cmd_preview,
    "pending": cmd_pending,
    "models": cmd_models,
}


def main(argv: list[str]) -> int:
    if not argv or argv[0] in ("-h", "--help", "help"):
        print((__doc__ or "").strip())
        return 0 if argv else 2
    cmd, rest = argv[0], argv[1:]
    fn = COMMANDS.get(cmd)
    if not fn:
        print("unknown command: %s" % cmd, file=sys.stderr)
        print("have: %s" % ", ".join(sorted(COMMANDS)), file=sys.stderr)
        return 2
    return fn(rest)


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))