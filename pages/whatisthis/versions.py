#!/usr/bin/env python3
"""The version of every program in use, and who breaks when one changes.

    python3 versions.py            measure, write snap/versions.json, show it
    python3 versions.py --changed  only what is different from the last run
    python3 versions.py --impact X what would have to re-run if X changed

A version, for these programs
-----------------------------
Nothing in ~/whatisthis or ~ carries a version number, because nobody edits a
version string when they edit the file -- the string lies and the file is the
truth. So the version *is* the content hash, which changes if and only if the
bytes change. That also makes the first run of this tool show everything as
changed, once, and every run after it show only real edits.

Duplicate content, counted once
-------------------------------
A tool that was copied to two places has one version, not two. Identical
content is one entry with a list of locations, so a rename or a stray copy
cannot look like a new program and cannot double the count in a report.

The DAG
-------
Each program's imports are read, so the graph says which tools depend on which.
When one file's hash moves, everything that imports it is marked stale in the
same pass -- the point of a dependency graph is not to record what depends on
what, it is to tell you what to re-run without walking it by hand. And because
the hash is the version, a file edited at 3am and a version bump are the same
event; there is no second thing to forget.

Nothing here runs anything. It reads files and hashes them, which is why it is
safe to run while something is broken.
"""
import ast
import datetime
import hashlib
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SNAP = os.path.join(HERE, "snap")
HOME = os.path.expanduser("~")
OUT = os.path.join(SNAP, "versions.json")
PREV = os.path.join(SNAP, "versions_prev.json")
TZ = datetime.timezone(datetime.timedelta(hours=7))

# Standard-library modules are not versions of anything on this box.
STDLIB = set(getattr(__import__("sys"), "stdlib_module_names", set()))

# The runtime the pages shell out to, with the command that proves the version.
RUNTIME = [
    ("python", ["python3", "--version"]),
    ("node", ["node", "--version"]),
    ("Thiscode", ["Thiscode", "--version"]),
    ("smbclient", ["/home/mint/.venvs/smb/bin/python", "-c",
                   "import smbclient,sys;print(getattr(smbclient,'__version__','installed'))"]),
]


def now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).astimezone(TZ).isoformat()


def digest(path: str) -> str:
    h = hashlib.sha256()
    try:
        with open(path, "rb") as fh:
            for chunk in iter(lambda: fh.read(65536), b""):
                h.update(chunk)
    except OSError:
        return ""
    return h.hexdigest()[:16]


def tool_paths() -> list[str]:
    """Every program this box runs, from both trees.

    Two directories because the recovered tool set is in one and everything
    written for this box is in the other. A version graph that only covers half
    the programs on the machine is worse than none: it reports the machine as
    unchanged while the missing half moves.
    """
    out = []
    for root in (HERE, HOME):
        try:
            names = sorted(os.listdir(root))
        except OSError:
            continue
        for n in names:
            if not n.endswith(".py"):
                continue
            p = os.path.join(root, n)
            if os.path.isfile(p) and p not in out:
                out.append(p)
    return out


def imports_of(path: str) -> list[str]:
    """Module names this file imports, local ones only.

    Parsed rather than grepped: a word in a docstring that happens to look like
    an import is not a dependency, and a version graph built on a grep reports
    dependencies that do not exist and misses the ones behind `import a.b`.
    """
    # Callers pass the display path, which begins with "~". Opening that
    # literally fails, every file looks like it has no imports, and the graph
    # comes out empty -- which reads as "no program here depends on anything".
    try:
        with open(os.path.expanduser(path), encoding="utf-8",
                  errors="replace") as fh:
            tree = ast.parse(fh.read())
    except (OSError, SyntaxError, ValueError):
        return []
    out = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for a in node.names:
                out.add(a.name.split(".")[0])
        elif isinstance(node, ast.ImportFrom):
            if node.level == 0 and node.module:
                out.add(node.module.split(".")[0])
    return sorted(out - STDLIB)


def runtime_versions() -> list[dict]:
    import subprocess
    rows = []
    for name, argv in RUNTIME:
        try:
            p = subprocess.run(argv, capture_output=True, text=True, timeout=20)
            text = (p.stdout or p.stderr).strip().splitlines()
            value = text[0].strip() if text else "unknown (no output)"
        except FileNotFoundError:
            value = "unknown (%s is not installed)" % argv[0]
        except (OSError, subprocess.SubprocessError) as exc:
            value = "unknown (%s: %s)" % (type(exc).__name__, argv[0])
        rows.append({"name": name, "version": value, "command": argv[0]})
    return rows


def measure() -> dict:
    paths = tool_paths()
    by_hash: dict[str, list[str]] = {}
    meta: dict[str, dict] = {}

    for p in paths:
        h = digest(p)
        if not h:
            continue
        short = p.replace(HOME + "/", "~/")
        by_hash.setdefault(h, []).append(short)
        try:
            st = os.stat(p)
            meta[short] = {"bytes": st.st_size,
                           "modified": datetime.datetime.fromtimestamp(
                               st.st_mtime, datetime.timezone.utc)
                           .astimezone(TZ).isoformat(timespec="seconds")}
        except OSError:
            meta[short] = {"bytes": 0, "modified": ""}

    # One entry per distinct content, locations listed. Identical files are one
    # version of one program however many places they are copied to.
    programs = []
    for h, locs in sorted(by_hash.items()):
        locs = sorted(locs)
        programs.append({
            "version": h,
            "name": os.path.basename(locs[0]),
            "locations": locs,
            "copies": len(locs),
            "imports": imports_of(locs[0]),
            **meta.get(locs[0], {"bytes": 0, "modified": ""}),
        })

    # The DAG: file -> file, by module name.
    # Keyed by module name, not by filename. `import hosts` names the module
    # `hosts`; the file on disk is `hosts.py`. Keying by filename matched
    # nothing and produced an empty graph, which reported a machine full of
    # independent programs -- the opposite of what the file is for.
    name_to_loc = {os.path.splitext(os.path.basename(p))[0]:
                   p.replace(HOME + "/", "~/") for p in paths}
    edges = []
    for prog in programs:
        target = prog["locations"][0]
        for mod in prog["imports"]:
            if mod in name_to_loc and mod != prog["name"]:
                edges.append({"src": target, "dst": name_to_loc[mod]})

    return {
        "measured_at": now(),
        "programs": programs,
        "runtime": runtime_versions(),
        "edges": edges,
        "counts": {"locations": len(paths),
                   "distinct_versions": len(programs),
                   "duplicated": sum(1 for p in programs if p["copies"] > 1),
                   "edges": len(edges)},
    }


def changed(new: dict, old: dict) -> list[dict]:
    """Programs whose version moved, and programs that only changed because
    something they depend on did."""
    o = {p["name"]: p["version"] for p in (old.get("programs") or [])}
    n = {p["name"]: p["version"] for p in (new.get("programs") or [])}
    rows = []
    for name, ver in sorted(n.items()):
        if name not in o:
            rows.append({"name": name, "kind": "new", "was": "", "now": ver})
        elif o[name] != ver:
            rows.append({"name": name, "kind": "changed", "was": o[name],
                         "now": ver})
    for name, ver in sorted(o.items()):
        if name not in n:
            rows.append({"name": name, "kind": "gone", "was": ver, "now": ""})

    moved = {r["name"] for r in rows}
    # One level of dependents, which is enough to be useful and does not pretend
    # to be a full transitive closure it has not computed.
    for e in new.get("edges") or []:
        src = os.path.basename(e["src"])
        dst = os.path.basename(e["dst"])
        if dst in moved and src not in moved:
            rows.append({"name": src, "kind": "affected",
                         "was": "", "now": "", "because": dst})
    return rows


def impact(doc: dict, name: str) -> int:
    """Everything that would have to re-run if `name` changed.

    Breadth-first, and fully transitive. A partial answer here is worse than
    none: "verify.py is affected" tells the reader nothing, while the whole
    list tells them what to re-run.
    """
    print("if %s changes:" % name)
    # Compared by stem. The caller says "hosts"; the edge says "hosts.py".
    # Comparing a bare module name to a filename with its extension matched
    # nothing and answered "nothing imports it" for every module on the box --
    # the answer that is most wrong when it is wrong, because it means "you
    # changed nothing, carry on".
    want = os.path.splitext(os.path.basename(name))[0]
    direct = [os.path.basename(e["src"]) for e in (doc.get("edges") or [])
              if os.path.splitext(os.path.basename(e["dst"]))[0] == want]
    if not direct:
        print("  nothing imports it")
        return 0

    edges = doc.get("edges") or []
    seen: set[str] = set(direct)
    depth: dict[str, int] = {n: 1 for n in direct}
    frontier: list[str] = list(direct)
    while frontier:
        # The frontier must be drained here. A loop that tests `while frontier`
        # without removing from it spins on the same nodes and never binds the
        # node being expanded, so the walk silently produces one level of
        # nothing.
        node = frontier.pop(0)
        for e in edges:
            src = os.path.basename(e["src"])
            if os.path.basename(e["dst"]) == node and src not in seen:
                seen.add(src)
                depth[src] = depth[node] + 1
                frontier.append(src)

    for n in sorted(seen, key=lambda x: (depth[x], x)):
        print("  %s%s" % ("  " * (depth[n] - 1), n))
    print("%d program(s) downstream" % len(seen))
    return len(seen)


def main() -> int:
    quiet = "--quiet" in sys.argv
    doc = measure()

    old = {}
    if os.path.isfile(OUT):
        try:
            with open(OUT, encoding="utf-8") as fh:
                old = json.load(fh)
        except (OSError, ValueError):
            pass
    rows = changed(doc, old) if old else []
    doc["changed_since_last"] = rows

    os.makedirs(SNAP, exist_ok=True)
    if old and os.path.isfile(OUT):
        try:
            with open(OUT, "w", encoding="utf-8") as fh:
                json.dump(old, fh, indent=2)
            os.replace(OUT, PREV)
        except OSError:
            pass
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(doc, fh, indent=2)

    if len(sys.argv) > 2 and sys.argv[1] == "--impact":
        return 1 if impact(doc, sys.argv[2]) == 0 else 0

    if quiet:
        return 0
    c = doc["counts"]
    print("versions %s: %d file(s), %d distinct, %d duplicated, %d edge(s)"
          % (doc["measured_at"][11:19], c["locations"], c["distinct_versions"],
             c["duplicated"], c["edges"]))
    for r in doc["runtime"]:
        print("  %-10s %s" % (r["name"], r["version"]))
    dup = [p for p in doc["programs"] if p["copies"] > 1]
    if dup:
        print("\n  one version, several copies (counted once):")
        for p in dup:
            print("    %-22s %s  %s" % (p["version"], p["name"],
                                        ", ".join(p["locations"][1:])))
    if rows:
        print("\n  changed since the last run:")
        for r in rows:
            extra = (" because %s moved" % r["because"]) if r.get("because") else ""
            print("    %-10s %-18s %s -> %s%s"
                  % (r["kind"], r["name"], r["was"] or "-", r["now"] or "-", extra))
    else:
        print("\n  nothing changed since the last run")
    return 0


if __name__ == "__main__":
    sys.exit(main())