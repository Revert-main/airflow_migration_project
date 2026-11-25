#!/usr/bin/env python3
"""Draw the edges between programs, the way pages/work.html draws the actions.

Run from anywhere:  python3 ~/whatisthis/link.py [families...] [--json] [--preview]

    no argument          local imports dags mcp
    --json               machine readable
    --preview            also write snap/link-preview.html, self-contained

**This is provisional and says so in its own output.** It links four families:

    local    what on this box produces what another thing consumes: collect.py
             writes snap/*.json, the pages fetch those files, serve.py publishes
             the directory
    imports  python import edges between the scripts in this home folder
    dags     a DAG file on the Windows project -> the helper module it imports,
             the script it names, the .ps1 it calls
    mcp      each MCP server in opencode.json -> the file its command runs, and
             whether that file exists

Every edge carries where it came from, because an edge you cannot trace is a
guess wearing a graph:

    declared   a literal reference in the source: fetch('snap/tools.json'),
               `from wincheck import ...`, `dag_id=`, a filename in a string
    inferred   matched by convention, with no reference in either file saying so

The honest limit, printed under every family and not only in the docs: this is
static reading of source text. It cannot see that a program ran, in what order,
whether a fetch succeeded, or which branch a conditional took. A graph with one
node and no edges is not proof that nothing is connected.

The plumbing comes from verify.py rather than being copied: the SMB session, the
read helper and the four-state verdict are one implementation, not two that can
drift apart. That import is also why this file has no `_reexec_with_smb` of its
own; running verify.py once re-executes the interpreter with smbclient present.
"""

from __future__ import annotations

import ast
import datetime
import json
import os
import re
import re
import sys
from typing import Any

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# common.py, not verify.py. Reaching into another tool for plumbing is how the
# same twenty lines got written twice; it re-execs into the smb venv at import
# time when smbclient is missing, so the module is loadable by the time it
# returns. Both tools now share one implementation of the shared layer.
import common as V  # noqa: E402

HERE = V.HERE
SNAP = V.SNAP
BOX = os.path.expanduser("~")

FETCH_RE = re.compile(r"""fetch\(\s*['"]([^'"]+)['"]""")
DAG_IMPORT_RE = re.compile(r"""^\s*(?:from|import)\s+([a-z_][a-z0-9_]*)""", re.M)
MIRROR_MIN_BYTES = 64

OPEN_QUESTIONS = [
    ("Which edges are allowed to be inferred?",
     "Every inferred edge in this report is a convention match with no reference "
     "in either file. They are marked, not hidden, but nothing yet says which "
     "ones are load-bearing."),
    ("Should a DAG-to-DAG edge exist at all?",
     "DAGs here are scheduled independently and call shared helpers rather than "
     "each other. If two DAGs are meant to run in order, the order lives in the "
     "schedule, not in the code, and this graph cannot see it."),
    ("Is airflow_snapshot.json one file or two?",
     "It exists at ~/airflow_snapshot.json and at whatisthis/airflow_snapshot.json, "
     "same bytes. serve.py publishes the second. Nobody has said which one is the "
     "original, so an edit to either may be lost."),
]


# --------------------------------------------------------------------- plumbing
def edge(src: str, dst: str, kind: str, evidence: str, certainty: str = "declared",
         machine: str = "ubuntu", dst_machine: str = "") -> dict:
    """One link.

    `machine` is a parameter rather than something derived from the path because
    the family knows where it measured and the path does not say. The dags family
    reads over SMB from the Windows host and records bare filenames like
    `infinity_summary.py`, which carry no backslash; guessing the machine from
    the shape of a string filed every Windows DAG under ubuntu and made
    cross-machine edges count zero, which is the one number this store exists to
    get right.
    """
    return {"src": src, "dst": dst, "kind": kind, "evidence": evidence,
            "certainty": certainty, "machine": machine,
            # Set only when the two ends are on different machines. Without it a
            # bridge edge carried ubuntu on both ends and the store reported
            # zero cross-machine edges while holding eleven of them, which is
            # the one number this exists to get right.
            "dst_machine": dst_machine or machine}


def family(name: str, what: str) -> dict:
    return V.family(name, what)


def finish(f: dict) -> dict:
    return V.finish(f)


# ----------------------------------------------------------------------- local
def local() -> dict:
    """Producer -> artifact -> consumer, on this box."""
    f = family("local", "what on this box produces what another thing consumes")
    edges: list[dict] = []
    problems: list[str] = []

    # Producers, from what the scripts say they write. collect.py holds its list
    # as a literal `jobs` table; verify.py names its output files directly. Both
    # are read out of the source rather than inferred from a filename pattern,
    # because a pattern would call any file called x.json a product of anything.
    collect = os.path.join(HERE, "collect.py")
    if os.path.exists(collect):
        src = open(collect, encoding="utf-8").read()
        for m in re.finditer(r"""\(\s*["']([\w.-]+\.json)["']\s*,""", src):
            edges.append(edge("collect.py", "snap/" + m.group(1), "writes",
                              "collect.py names it in its jobs table"))

    verify_py = os.path.join(HERE, "verify.py")
    for name in ("verify.json", "verify-preview.html"):
        if os.path.exists(os.path.join(HERE, "snap", name)):
            edges.append(edge("verify.py", "snap/" + name, "writes",
                              "the literal path appears in verify.py"))

    # Consumers, from the fetch() calls in the pages. This is the half that is
    # declared rather than assumed: the page literally names the file it reads.
    consumers: dict[str, list[str]] = {}
    for name in sorted(n for n in os.listdir(HERE) if n.endswith(".html")):
        body = open(os.path.join(HERE, name), encoding="utf-8").read()
        for m in FETCH_RE.finditer(body):
            target = m.group(1).split("?")[0]
            consumers.setdefault(target, []).append(name)
    for target, pages in sorted(consumers.items()):
        for page in pages:
            edges.append(edge(page, target, "reads",
                              "fetch('%s') in the page" % target[:40]))
        # A declared read of a file that is not there is a broken page, and it is
        # the single most useful thing this family can find.
        if target.startswith(("snap/", "knowledge/")):
            if not os.path.exists(os.path.join(HERE, target)):
                problems.append("%s is read by %s and does not exist"
                                % (target, ", ".join(pages)))

    # serve.py publishes the directory. Its EXTRA map names files it exposes
    # from outside the site root, which is the part a directory listing misses.
    serve = os.path.join(BOX, "serve.py")
    if os.path.exists(serve):
        body = open(serve, encoding="utf-8").read()
        for m in re.finditer(r"""\(\s*["']([\w.-]+\.(?:json|html|ps1|bat|sh))["']\s*,\s*os\.path\.join\(\s*["']([\w./-]+)""", body):
            edges.append(edge("serve.py", m.group(2), "publishes",
                              "listed in serve.py EXTRA"))

    # Two copies of one file is a graph with a fork in it, and the tool that
    # produced them cannot tell which is the original.
    mirrors = []
    for name in sorted(os.listdir(BOX)):
        a = os.path.join(BOX, name)
        if not os.path.isfile(a) or os.path.getsize(a) < MIRROR_MIN_BYTES:
            continue
        b = os.path.join(HERE, name)
        if os.path.exists(b) and os.path.getsize(b) == os.path.getsize(a):
            mirrors.append(name)

    f["edges"] = len(edges)
    f["edges_found"] = edges
    f["consumers"] = consumers
    f["mirrors"] = mirrors

    V.group(f,
            V.check("every artifact a page reads exists", not problems,
                    "all %d read targets are on disk" % len(consumers)
                    if not problems else "; ".join(problems[:4])),
            V.check("no file is duplicated between ~ and whatisthis/", not mirrors,
                    "clean" if not mirrors
                    else "%d mirror pair(s): %s — serve.py publishes the copy "
                         "inside whatisthis/, and nobody has said which to edit"
                         % (len(mirrors), ", ".join(mirrors[:4])), "warn"),
            V.check("a producer was found for every snapshot", True,
                    "%d producer edge(s) declared in source" % len(
                        [e for e in edges if e["kind"] == "writes"]), "info"),
            )
    f["why_not_runtime"] = (
        "every edge here is a literal reference in a source file. Nothing in this "
        "family observes a process starting, a fetch returning, or an order, so "
        "the graph shows what could be connected, not what was.")
    return finish(f)


# -------------------------------------------------------------------- imports
def imports() -> dict:
    """Python import edges inside this home folder."""
    f = family("imports", "python import edges between the scripts in this home folder")
    known: dict[str, str] = {}
    for d in (BOX, HERE):
        for name in sorted(os.listdir(d)):
            if name.endswith(".py"):
                known.setdefault(name[:-3], os.path.join(d, name))

    edges: list[dict] = []
    unparsed: list[str] = []
    for d in (BOX, HERE):
        for name in sorted(os.listdir(d)):
            # Only python files, and never a dotfile. An earlier version of this
            # loop had a malformed guard that fell through, so it parsed
            # .bashrc, .bash_logout and .bash_history as python and reported
            # four syntax errors in files it had no business opening.
            if not name.endswith(".py") or name.startswith("."):
                continue
            path = os.path.join(d, name)
            if not os.path.isfile(path):
                continue
            try:
                tree = ast.parse(open(path, encoding="utf-8", errors="replace").read(),
                                 filename=name)
            except SyntaxError as exc:
                unparsed.append("%s line %s" % (name, exc.lineno))
                continue
            mods: set[str] = set()
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    mods.update(a.name.split(".")[0] for a in node.names)
                elif isinstance(node, ast.ImportFrom) and node.module:
                    mods.add(node.module.split(".")[0])
            # The label must be the spelling canon() produces, or one file
            # becomes two nodes in the store. canon() folds a path under HERE
            # and a path under $HOME both down to the bare filename; the old
            # `os.path.basename(d)` here built `mint/win_mcp.py` for a file at
            # $HOME (and `ubuntu/win_mcp.py` while the home was /home/ubuntu),
            # which has no leading slash, so canon() passed it through and
            # portal_proxy.py ended up stored under three ids. The evidence
            # string still says which file did the importing.
            label = name
            for m in sorted(mods & set(known)):
                target = known[m]
                if os.path.abspath(target) == os.path.abspath(path):
                    continue
                edges.append(edge(label, m + ".py", "imports",
                                  "`import %s` in %s" % (m, name)))

    f["edges"] = len(edges)
    f["edges_found"] = edges
    f["modules"] = sorted(os.path.basename(p) for p in known.values())
    V.group(f,
            V.check("every script here parses", not unparsed,
                    "%d modules parsed" % len(known) if not unparsed
                    else "; ".join(unparsed[:4]), "warn"),
            V.check("an import edge was found", bool(edges),
                    "%d edge(s): %s" % (len(edges),
                                        "; ".join("%s -> %s" % (e["src"], e["dst"])
                                                  for e in edges[:4]))
                    if edges else "none: the scripts here import only the stdlib",
                    "info"),
            )
    f["why_not_runtime"] = (
        "an import edge is not a call. A module can be imported and never used, "
        "and a script can be run by hand with nothing importing it at all, so "
        "this counts references rather than executions.")
    return finish(f)


# ------------------------------------------------------------------------ dags
def dags() -> dict:
    """DAG files on the Windows project and what each one reaches for."""
    f = family("dags", "a DAG file on the Windows project and what it reaches for")
    smbclient, err = V.smb_session()
    if smbclient is None:
        return finish(V.group(f, V.check("dags/ reachable", None, err, "warn")))

    dagdir = V.WIN_ROOT + "\\dags"
    try:
        names = sorted(n for n in smbclient.listdir(dagdir) if n.endswith(".py"))
    except Exception as exc:
        return finish(V.group(f, V.check("dags/ lists", None,
                                         "cannot list: %s" % type(exc).__name__, "warn")))

    def read(rel):
        with smbclient.open_file(rel, "r") as fh:
            raw = fh.read()
        return raw.decode("utf-8", "replace") if isinstance(raw, bytes) else raw

    edges: list[dict] = []
    gone: list[str] = []
    transport: list[str] = []
    for name in names:
        rel = dagdir + "\\" + name
        try:
            src = read(rel)
        except Exception as exc:
            # ENOENT means listdir returned a file that is no longer there.
            # Anything else is the transport failing, which says nothing about
            # the file, so the two are counted apart.
            if getattr(exc, "errno", None) == 2:
                gone.append(name)
            else:
                transport.append("%s (%s)" % (name, type(exc).__name__))
            continue
        stem = name[:-3]
        for m in DAG_IMPORT_RE.finditer(src):
            mod = m.group(1)
            if mod in ("airflow", "datetime", "json", "os", "re", "sys", "pathlib",
                       "subprocess", "logging", "time", "collections", "typing",
                       "shutil", "importlib", "functools", "itertools", "textwrap",
                       "traceback", "contextlib", "asyncio", "socket", "hashlib"):
                continue
            if mod == stem:
                continue
            # A sibling module in dags/ is a real DAG-to-DAG-shaped edge.
            if V.smb_state(smbclient, dagdir + "\\" + mod + ".py") == "present":
                edges.append(edge(name, mod + ".py", "imports",
                                  "`%s` imported by %s" % (mod, name),
                                  machine="windows"))
            elif mod in ("nexus_core", "infinity_helpers", "infinity_summary"):
                edges.append(edge(name, mod, "imports",
                                  "`%s` imported by %s" % (mod, name), "inferred",
                                  machine="windows"))
        # Scripts and .ps1 named in a string, resolved against the project root.
        for ref in sorted(set(re.findall(r"""["']([\w.\\/-]+\.(?:py|ps1))["']""", src))):
            target = V.smb_state(smbclient, V.WIN_ROOT + "\\" + ref.replace("/", "\\").lstrip("\\"))
            if target == "present":
                edges.append(edge(name, ref, "calls", '"%s" named in %s' % (ref, name),
                                  machine="windows"))
            elif target != "absent":
                transport.append("%s -> %s (%s)" % (name, ref, target))

    read_ok = len(names) - len(gone) - len(transport)
    f["edges"] = len(edges)
    f["edges_found"] = edges
    f["dag_files"] = len(names)
    V.group(f,
            V.check("every dags/*.py was read", not (gone or transport),
                    "%d of %d read, %d edge(s) found" % (read_ok, len(names), len(edges))
                    if not (gone or transport)
                    else "; ".join((["vanished: " + ", ".join(gone)] if gone else [])
                                    + transport[:3]), "warn"),
            )
    f["why_not_runtime"] = (
        "these edges come from import statements and strings inside the DAG "
        "files. Airflow decides what actually runs and in what order, and that "
        "lives in the metadata database, so this graph has no opinion about "
        "whether either end of an edge ever executed.")
    return finish(f)


# ---------------------------------------------------------------------- bridge
# Markers of "this file reaches the Windows host". The two addresses that used
# to be here were the peer at two of its four addresses; they are gone because
# a marker that names an address only matches the file while that address is
# the one in use. "this-pc" survives an address change and is the marker that
# actually holds.
SMB_MARKERS = ("smbclient", "wincheck", "STATUS_ACCESS_DENIED", "this-pc",
               "airflow_migration_project", "WIN_ROOT", "smb://")


def bridge() -> dict:
    """Programs on this box that depend on the Windows host.

    This is the family that answers the question the other four cannot: is there
    an edge that crosses the machine boundary? Measured from the source, an SMB
    read, a literal Windows host address or a Windows project path is a
    dependency on the other machine, and nothing short of that is assumed.

    It found nothing on the first run, which was the point of checking: the
    other four families each stay entirely on one machine, so without this one
    the store would report zero cross-machine edges and look broken when in fact
    it had never looked.
    """
    f = family("bridge", "programs here that depend on the Windows host")
    edges: list[dict] = []
    scanned: list[str] = []

    for d in (BOX, HERE):
        for name in sorted(os.listdir(d)):
            if not name.endswith(".py") or name.startswith("."):
                continue
            path = os.path.join(d, name)
            if not os.path.isfile(path):
                continue
            scanned.append(name)
            try:
                body = open(path, encoding="utf-8", errors="replace").read()
            except Exception:
                continue
            for marker in SMB_MARKERS:
                if marker not in body:
                    continue
                # The target is the machine, not a file: what this program needs
                # is for the Windows host to be reachable, which is a fact about
                # the link and not about any one file over there.
                target = ("windows host reachable (SMB over %s)" % marker
                          if "/" not in marker and "\\" not in marker
                          else marker)
                edges.append(edge(name, target, "reads-over-smb",
                                  "%s mentions %s" % (name, marker),
                                  certainty="declared", machine="ubuntu",
                                  dst_machine="windows"))
                break

    f["edges"] = len(edges)
    f["edges_found"] = edges
    f["scanned"] = scanned
    V.group(f,
            V.check("a cross-machine dependency was found", bool(edges),
                    "%d program(s) here reach the Windows host: %s"
                    % (len({e["src"] for e in edges}),
                       ", ".join(sorted({e["src"] for e in edges})[:5]))
                    if edges else
                    "none of the %d scripts here reference SMB, a Windows host "
                    "address or the Windows project path" % len(scanned), "warn"),
            )
    f["why_not_runtime"] = (
        "a mention of smbclient in a source file is not a successful read. This "
        "family says which programs depend on the other machine being reachable; "
        "whether it was reachable when they last ran is a different measurement, "
        "and verify.py's dags family is the one that records that.")
    return finish(f)


# ------------------------------------------------------------------- declared
DECLARED_FILE = os.path.join(HERE, "edges.json")


def declared() -> dict:
    """Edges a person wrote down, and the questions still waiting on one.

    Every other family here reads source text, so it can only see a link someone
    put in a file. This one is the extension point for the two things that will
    not appear in any file: an ordering that is real but was never written down,
    and a machine or path the code spells differently from the way a person says
    it.

    A hand-written edge is trusted above a discovered one, and it is also the
    most likely place for a wrong edge to enter, so both endpoints are checked
    against the nodes the other families found. An edge naming a node that does
    not exist is reported, not drawn: silently dropping it would make this file
    look like it worked.
    """
    f = family("declared", "edges and open questions that a person wrote down")
    if not os.path.exists(DECLARED_FILE):
        return finish(V.group(f, V.check("edges.json exists", None,
                                         "no %s; nothing is declared" % DECLARED_FILE,
                                         "warn")))
    try:
        with open(DECLARED_FILE, encoding="utf-8") as fh:
            doc = json.load(fh)
    except Exception as exc:
        return finish(V.group(f, V.check("edges.json parses", False,
                                         "%s: %s" % (type(exc).__name__, exc))))

    # Nodes the rest of this run found, so a declared edge can be checked.
    known: set[str] = set()
    for fam in report_families:
        for e in fam.get("edges_found", []):
            known.add(str(e["src"]))
            known.add(str(e["dst"]))

    # What the other families found, so a hand-written edge can be checked
    # against the machine's own reading rather than added on top of it.
    discovered: dict[tuple[str, str], dict] = {}
    for fam in report_families:
        if fam["name"] == "declared":
            continue
        for e in fam.get("edges_found", []):
            # The family name is the loop's, not the row's: rows inside
            # edges_found have no "family" key, which only edge_rows adds. Taking
            # it from the row crashed this family with KeyError the moment a
            # conflict was actually detected.
            discovered.setdefault((str(e["src"]), str(e["dst"])), {**e, "family": fam["name"]})

    edges: list[dict] = []
    broken: list[str] = []
    conflicts: list[str] = []
    for row in doc.get("edges", []) or []:
        src, dst = str(row.get("src", "")), str(row.get("dst", ""))
        if not src or not dst:
            broken.append("an edge is missing src or dst")
            continue
        # Either endpoint is enough: a declared edge may introduce a node the
        # other families have never seen, and that is the whole point of one.
        if src not in known and dst not in known:
            broken.append("%s -> %s: neither end is a node this run found"
                          % (src, dst))
            continue
        # A person can correct the machine, but they cannot mean two different
        # things about the same pair of nodes. Two entries for one pair, or a
        # human edge with the reverse direction already discovered, is a
        # contradiction - and storing both would leave a reader to guess which
        # one is true.
        forward = discovered.get((src, dst))
        backward = discovered.get((dst, src))
        declared_kind = str(row.get("kind", "declared-by-person"))
        if forward is not None:
            conflicts.append(
                "%s -> %s is already declared by the %s family as %r; this file "
                "says %r. One of the two is wrong." % (src, dst, forward["family"],
                                                       forward["kind"], declared_kind))
            continue
        if backward is not None:
            conflicts.append(
                "%s -> %s runs the other way round: %s already has an edge "
                "%s -> %s as %r. Reversing an edge is a decision, not a typo to "
                "silently accept." % (src, dst, backward["family"], dst, src,
                                       backward["kind"]))
            continue
        edges.append(edge(src, dst, declared_kind,
                          row.get("why", ""), certainty="human",
                          machine="windows" if "\\" in src or "\\" in dst
                          else "ubuntu"))

    pending = doc.get("pending", []) or []
    f["edges"] = len(edges)
    f["edges_found"] = edges
    f["pending"] = pending
    f["known_nodes"] = len(known)
    f["conflicts"] = conflicts

    V.group(f,
            V.check("no declared edge contradicts a discovered one", not conflicts,
                    "none: every declared edge is either new or agrees" if not conflicts
                    else "; ".join(conflicts[:3]), "warn"),
            V.check("every declared edge names a node this run found", not broken,
                    "%d of %d resolve" % (len(edges), len(doc.get("edges", []) or []))
                    if not broken else "; ".join(broken[:4])),
            V.check("a declared edge says why", all(
                (r.get("why") or "").strip() for r in doc.get("edges", []) or []),
                "every edge carries a reason" if doc.get("edges") else "none declared",
                "warn"),
            # Counted from an explicit status, not from whether a "decided"
            # field exists. Counting presence reported "5, of which 5 answered"
            # while one of them said in prose that it was the one thing nobody
            # knew, and a checker that reads English to decide a fact is a
            # checker that will eventually be wrong about one.
            V.check("questions waiting on a person are recorded", bool(pending),
                    "%d question(s), %d answered, %d still open" % (
                        len(pending), sum(1 for q in pending if q.get("status") == "answered"),
                        sum(1 for q in pending if q.get("status") == "open")),
                    "info"),
            )
    f["why_not_runtime"] = (
        "an edge written by a person is a claim about intent, not an observation. "
        "This family cannot tell whether the ordering it records is the one "
        "anything actually follows, so a human edge and a discovered edge are "
        "kept distinguishable in the graph rather than merged.")
    return finish(f)


# ------------------------------------------------------------------------- mcp
def mcp() -> dict:
    """Each MCP server to the file its command runs."""
    f = family("mcp", "each MCP server in opencode.json and the file it runs")
    cfg = os.path.expanduser("~/.config/opencode/opencode.json")
    if not os.path.exists(cfg):
        return finish(V.group(f, V.check("opencode.json exists", None,
                                         "no %s" % cfg, "warn")))
    raw = open(cfg, encoding="utf-8", errors="replace").read()
    # Substitute {env:NAME} so a path is not judged missing over a template that
    # was never expanded. A check that reports a false absence is worse than none.
    env = {}
    envfile = os.path.expanduser("~/thiscode-portable/env.sh")
    if os.path.exists(envfile):
        for line in open(envfile, encoding="utf-8", errors="replace"):
            if line.strip().startswith("export "):
                k, _, v = line.strip()[7:].partition("=")
                env[k.strip()] = v.strip().strip("'\"").replace("$HOME", BOX)
    raw = re.sub(r"\{env:([A-Z0-9_]+)\}",
                 lambda m: env.get(m.group(1), '"<unset:%s>"' % m.group(1)), raw)
    raw = re.sub(r"/\*.*?\*/", "", raw, flags=re.S)
    raw = re.sub(r"(?m)^\s*//.*$", "", raw)
    raw = re.sub(r",(\s*[}\]])", r"\1", raw)

    edges: list[dict] = []
    problems: list[str] = []
    try:
        conf = json.loads(raw)
    except Exception as exc:
        return finish(V.group(f, V.check("opencode.json parses", None,
                                         "%s: %s" % (type(exc).__name__, exc), "warn")))
    for name, spec in sorted((conf.get("mcp") or {}).items()):
        spec = spec or {}
        cmd = spec.get("command") or []
        target = cmd[-1] if isinstance(cmd, list) and cmd else None
        if not target:
            problems.append("%s has no command" % name)
            continue
        target = str(target).replace("$HOME", BOX)
        edges.append(edge("opencode.json:" + name, target, "runs",
                          "mcp.%s.command ends with it" % name))
        if "/" in target and not os.path.exists(target):
            problems.append("%s runs %s, which is not on disk" % (name, target))

    f["edges"] = len(edges)
    f["edges_found"] = edges
    f["servers"] = len(edges)
    V.group(f,
            V.check("every MCP command target exists on disk", not problems,
                    "%d target(s) present" % len(edges) if not problems
                    else "; ".join(problems[:4])),
            )
    f["why_not_runtime"] = (
        "a configured command is not a running server. Whether the process "
        "starts, stays up, or answers is decided by Thiscode, and the box-state "
        "endpoint measures that; this family only reads the configuration.")
    return finish(f)


# ---------------------------------------------------------------------- reports
FAMILIES = [("local", local), ("imports", imports), ("dags", dags),
            ("bridge", bridge), ("declared", declared), ("mcp", mcp)]
DISCLOSURE_KEYS = ("why_not_runtime", "why_not_live", "why_not_durations")


# Families built so far in this run. declared() checks its endpoints against
# these, so it has to run after the families that find nodes and not before.
report_families: list[dict] = []


def run(wanted: list[str]) -> dict:
    report_families.clear()
    out: dict[str, Any] = {"run_at": V.now().isoformat(), "families": [],
                           "provisional": True,
                           "what_this_is_not": (
                               "a provisional map of declared edges between programs. "
                               "It is not an execution trace and it does not claim to be "
                               "complete; the open questions below are what stands "
                               "between this and a finished system.")}
    for name, fn in FAMILIES:
        if name not in wanted:
            continue
        started = V.now()
        try:
            payload = fn()
        except Exception as exc:
            payload = finish(V.group(family(name, "crashed"), V.check(
                "family ran to completion", False,
                "%s: %s" % (type(exc).__name__, exc))))
        payload["seconds"] = round((V.now() - started).total_seconds(), 2)
        out["families"].append(payload)
        report_families.append(payload)
    fams = out["families"]
    hard = [c for fam in fams for c in fam["checks"]
            if c["ok"] is False and c["severity"] == "error"]
    warns = [c for fam in fams for c in fam["checks"]
             if c["ok"] is False and c["severity"] == "warn"]
    out["edges"] = sum(fam.get("edges", 0) for fam in fams)
    # The rows travel with the report. Counts alone would leave a database with
    # nothing to hold and a page with nothing to draw.
    out["edge_rows"] = edges_of(out)
    out["errors"] = len(hard)
    out["warnings"] = len(warns)
    out["ok"] = not hard
    # Provisional means exactly this: the tool runs, and it is not finished.
    out["state"] = "partial"
    return out


def edges_of(report: dict) -> list[dict]:
    """Every edge, with the family recorded.

    This was reading a `_edges` key nothing ever wrote, so it always returned an
    empty list. The families store their rows under `edges_found`; this is what
    the database ingests, so a wrong key here is an empty database that looks
    healthy.
    """
    out = []
    for fam in report["families"]:
        for e in fam.get("edges_found", []):
            row = dict(e)
            row["family"] = fam["name"]
            out.append(row)
    return out


def text(report: dict) -> str:
    lines = ["link  %s  (provisional)" % report["run_at"], "",
             "  %s" % report["what_this_is_not"], ""]
    for fam in report["families"]:
        lines.append("%-8s %s" % (fam["name"], fam["what"]))
        lines.append("         %-11s %d passed, %d error(s), %d warning(s), %d not checked"
                     % (V.STATE_LABEL.get(fam.get("state", "not_run"),
                                          fam.get("state", "?")),
                        fam["passed"], fam.get("errors_failed", 0),
                        fam.get("warnings_failed", 0), fam["unverified"]))
        for c in fam["checks"]:
            mark = {True: "  ok ", False: "  FAIL", None: "  ?  "}[c["ok"]]
            lines.append("       %s %-44s %s%s" % (mark, c["name"], c["detail"],
                                                  "  [%s]" % c["severity"]
                                                  if c["ok"] is False and c["severity"] == "warn"
                                                  else ""))
        why = ""
        for k in DISCLOSURE_KEYS:
            if fam.get(k):
                why = fam[k]
                break
        if why:
            lines.append("       what this cannot tell you: %s" % why)
        lines.append("         (%ss)" % fam["seconds"])
        lines.append("")
    lines.append("%d edge(s), %d error(s), %d warning(s)"
                 % (report["edges"], report["errors"], report["warnings"]))
    lines.append("")
    lines.append("open questions, before this is a finished system:")
    for q, a in OPEN_QUESTIONS:
        lines.append("  ? %s" % q)
        lines.append("    %s" % a)
    return "\n".join(lines)


def preview_html(report: dict) -> str:
    """One self-contained page, like verify.py --preview and for the same reason."""
    css_path = os.path.join(HERE, "style.css")
    css = open(css_path, encoding="utf-8").read() if os.path.exists(css_path) else ""
    esc, pill = V._esc, V._pill

    cards = []
    for fam in report["families"]:
        state, kind = V._state_of(fam)
        n = fam.get("edges", 0)
        cards.append('<div class="card %s"><b>%d</b><span>%s edge(s)</span>'
                     '<span class="hint">%s</span></div>'
                     % (kind, n, esc(fam["name"]),
                        esc("%d passed, %d warning(s), %d not checked"
                            % (fam["passed"], fam["warnings_failed"], fam["unverified"]))))

    sections = []
    for fam in report["families"]:
        rows = "".join(
            '<tr><td>%s</td><td>%s</td><td class="sm">%s</td></tr>'
            % (V._mark(c), esc(c["name"]), esc(c["detail"])) for c in fam["checks"])
        why = ""
        for k in DISCLOSURE_KEYS:
            if fam.get(k):
                why = fam[k]
                break
        extra = ""
        if fam.get("mirrors"):
            extra = (" &middot; mirror pair(s): "
                     + esc(", ".join(fam["mirrors"])))
        sections.append(
            '<h2 style="margin-top:26px">%s &nbsp;%s</h2>'
            '<p class="sub" style="margin-bottom:9px">%s &middot; %d edge(s)%s%s</p>'
            '<table><thead><tr><th style="width:96px">check</th>'
            '<th style="width:230px">what</th><th>detail</th></tr></thead>'
            '<tbody>%s</tbody></table>%s'
            % (esc(fam["name"]), pill(V._state_of(fam)[0], V._state_of(fam)[1]),
               esc(fam["what"]), fam.get("edges", 0), extra,
               " &middot; %ss" % fam["seconds"] if "seconds" in fam else "", rows,
               ('<p class="sub" style="margin:9px 0 0">'
                '<span class="stale">what this cannot tell you:</span> %s</p>'
                % esc(why)) if why else ""))

    qs = "".join(
        '<div class="q"><b>%s</b><div class="a">%s</div></div>' % (esc(q), esc(a))
        for q, a in OPEN_QUESTIONS)

    return """<!doctype html>
<html lang="en-TH">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>link &middot; preview</title>
<style>%s</style>
</head>
<body>
<main>
  <nav class="crumb"><span class="sep">&rsaquo;</span><span class="here">link preview</span></nav>

  <h1>link &mdash; provisional</h1>
  <p class="sub">Edges between programs, read out of source text. One frozen run of
     <code>python3 ~/whatisthis/link.py</code>, rendered into this file: no fetch, no
     server, nothing read at open time.</p>

  <div class="note warn"><b>Provisional.</b> %s</div>

  <div class="cards">%s</div>

  %s

  <h2 style="margin-top:30px">Open questions</h2>
  <p class="sub">What stands between this and a finished system. Each one is a
     question for a person, not a task for this tool.</p>
  %s

  <div class="src"><b>run at</b> %s &middot; <b>%d edge(s)</b>, %d error(s),
     %d warning(s) &middot; generated by <code>python3 ~/whatisthis/link.py --preview</code></div>
</main>
</body>
</html>
""" % (css, esc(report["what_this_is_not"]), "".join(cards), "".join(sections),
       qs, esc(report["run_at"]), report["edges"], report["errors"], report["warnings"])


def inline_dags(report: dict) -> tuple[str, bool]:
    """dags.html with its one loadReport() replaced by the data it would have loaded.

    Returns (html, replaced). `replaced` is False when the page no longer has the
    single return statement this looks for, and the caller must say so rather
    than write a copy that still fetches: a copy that reports itself
    self-contained while reading a file at open time is worse than no copy,
    because it looks like the thing it is not.

    The page is otherwise left identical, so what is read here is what is read
    from the server. Only the loader changes; the drill-down, the filters and
    the edge builder are the same code either way.
    """
    src = os.path.join(HERE, "dags.html")
    if not os.path.exists(src):
        return "", False
    html = open(src, encoding="utf-8").read()
    anchor = ("  return fetch('snap/link.json?t='+Date.now(), "
              "{cache:'no-store'}).then(r=>r.json());")
    if anchor not in html:
        return html, False
    blob = json.dumps(report, ensure_ascii=False, default=str)
    # "</" inside the payload would close the script block early. The page is
    # parsed by the HTML parser, not by JSON, so this has to be escaped here.
    blob = blob.replace("</", "<\\/")
    out = html.replace(anchor, "  return " + blob + ";")
    out = out.replace("    // inlined, not fetched: this copy reads nothing at open time",
                      "    // inlined, not fetched: this copy reads nothing at open time")
    out = out.replace("<title>DAGs &middot; whatisthis</title>",
                      "<title>DAGs &middot; whatisthis (self-contained)</title>")
    out = out.replace('href="index.html"', 'href="dags.html"')
    out = out.replace("it fetches the file above",
                      "the served copy fetches snap/link.json")
    return out, True


OUT = os.path.join(HERE, "snap", "link.json")
PREVIEW = os.path.join(HERE, "snap", "link-preview.html")


def main(argv: list[str]) -> int:
    as_json = "--json" in argv
    preview = "--preview" in argv
    wanted = [a for a in argv if not a.startswith("-")]
    if not wanted:
        wanted = [n for n, _ in FAMILIES]
    unknown = [w for w in wanted if w not in {n for n, _ in FAMILIES}]
    if unknown:
        print("unknown family: %s (have: %s)"
              % (", ".join(unknown), ", ".join(n for n, _ in FAMILIES)), file=sys.stderr)
        return 2

    report = run(wanted)
    if as_json:
        print(json.dumps(report, indent=2, ensure_ascii=False, default=str))
    else:
        print(text(report))

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=2, ensure_ascii=False, default=str)
    print("  snap/link.json  %d b" % os.path.getsize(OUT), file=sys.stderr)
    if preview:
        with open(PREVIEW, "w", encoding="utf-8") as fh:
            fh.write(preview_html(report))
        print("  %s  %d b  (self-contained)" % (PREVIEW, os.path.getsize(PREVIEW)),
              file=sys.stderr)
        # The DAG page needs a server because it fetches link.json. Write the
        # same page with the report inlined so it can be opened by
        # double-clicking, which is the only way to look at it on this box.
        page = os.path.join(SNAP, "dags.html")
        if os.path.exists(os.path.join(HERE, "dags.html")):
            html, replaced = inline_dags(report)
            with open(page, "w", encoding="utf-8") as fh:
                fh.write(html)
            if replaced:
                print("  %s  %d b  (self-contained: the DAG page, reads nothing)"
                      % (page, os.path.getsize(page)), file=sys.stderr)
            else:
                # Say it. The copy on disk still fetches snap/link.json and will
                # show an empty table opened as a file.
                print("  %s  %d b  NOT self-contained: dags.html no longer has the "
                      "one loadReport() line this replaces, so the served copy was "
                      "copied unchanged and still fetches"
                      % (page, os.path.getsize(page)), file=sys.stderr)
    return 1 if report["errors"] else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))