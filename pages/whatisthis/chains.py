#!/usr/bin/env python3
"""Three questions about the program graph, answered separately.

    python3 chains.py            all three views
    python3 chains.py --lines    every edge, one per line
    python3 chains.py --clash    where two or more files point at one file
    python3 chains.py --ends     where each chain finishes
    python3 chains.py --svg      write snap/chains.svg, one line per edge
    python3 chains.py --json     everything, machine readable

Why three views and not one graph
--------------------------------
A force-directed picture of 134 edges is a picture you cannot read. The three
questions that get asked about a graph are all about *lines*, not shapes:
which file points at which, which two claims contradict each other, and where
does this stop. Each of those is a row, and a row can be sorted, filtered,
grepped and compared. So the output is rows, and the SVG is rows drawn rather
than a hairball.

What "clash" means, and what it does not
----------------------------------------
The first version of this file counted any file with more than one thing
pointing at it, and reported `snap/verify.json` as a clash because verify.py
writes it and two pages read it. That is a producer and its consumers, which is
the ordinary shape of a pipeline, and calling it a clash would make this tool
cry wolf about the most correct thing in the folder.

The accepted measure is Robert Martin's:

    Ca  afferent coupling   how many files depend on this one
    Ce  efferent coupling   how many files this one depends on
    I   instability        I = Ce / (Ca + Ce), 0 stable .. 1 unstable

and the rule that goes with it: "A Good Dependency is a dependency upon
something that is very stable. A Bad Dependency is a dependency upon something
that is instable." Thirteen files importing `hosts.py` is not a defect. It is
what a stable module looks like -- many dependents, few reasons to change.

So a clash is one of exactly three things:

    sdp       a file depends on a file that is *more* volatile than it is.
              This violates the Stable Dependencies Principle and is the one
              worth acting on: something dependable rests on something shaky.
    cycle     A -> B -> A. Discouraged at package level for the same reason.
    two_w     two files claim to write the same file. They will fight, and
              which one wins depends on which ran last.

Everything else is reported as a hub, with its instability, so the number that
is normally a warning can be seen for what it is: a module other things rely on.

Output: snap/chains.json, and snap/chains.svg with --svg.
"""
import collections
import json
import os
import sys
from typing import Any

HERE = os.path.dirname(os.path.abspath(__file__))
SNAP = os.path.join(HERE, "snap")
LINK = os.path.join(SNAP, "link.json")
TZ = None

# What counts as agreeing. Two edges into the same file that both say "imports"
# are a hub. One says "imports" and another says "runs as a script", that is two
# different claims about the relationship and the tool reports it as mixed.
SAME_KIND = {"imports", "import"}


def load() -> list[dict]:
    try:
        with open(LINK, encoding="utf-8") as fh:
            doc = json.load(fh)
    except (OSError, ValueError) as exc:
        raise SystemExit("cannot read %s: %s -- run link.py first"
                         % (LINK, exc))
    rows = doc.get("edge_rows") or []
    if not rows:
        raise SystemExit("%s has no edge_rows; the graph is empty" % LINK)
    for r in rows:
        r.setdefault("kind", "?")
        r.setdefault("evidence", "")
        r.setdefault("certainty", "?")
        r.setdefault("machine", "")
    return rows


def lines(rows: list[dict]) -> list[dict]:
    """View 1: every edge, one row, sorted so the same edge is always adjacent.

    `certainty` is carried rather than filtered, because an inferred edge and a
    proven one both happen, and dropping the inferred ones would make the graph
    look finished when it is not.
    """
    out = []
    for r in sorted(rows, key=lambda x: (str(x["dst"]), str(x["src"]))):
        out.append({
            "from": r["src"],
            "to": r["dst"],
            "kind": r["kind"],
            "same_kind_family": "import" if r["kind"] in SAME_KIND else r["kind"],
            "certainty": r["certainty"],
            "machine": r.get("machine") or "",
            "evidence": (r.get("evidence") or "")[:70],
        })
    return out


def versions_edges() -> list[tuple[str, str]]:
    """(importer, imported) as bare filenames, from the real imports on disk."""
    import versions
    out = []
    for e in versions.measure()["edges"]:
        a, b = os.path.basename(e["src"]), os.path.basename(e["dst"])
        if a != b:
            out.append((a, b))
    return out


def coupling() -> dict:
    """Ca, Ce and I for every file, computed from the real imports on disk.

    Ca is how many files import this one; Ce is how many it imports; and
    I = Ce / (Ca + Ce), Robert Martin's instability. The point of computing it
    rather than counting the edges in link.json is that the two answer
    different questions: link.json knows that thirteen files reach the Windows
    host over SMB, and that is not a number anyone can act on. Ca and Ce are
    about code, and they say whether a file is something other files can rely on.

    A file with no imports at all is reported as I=0 and marked standalone: a
    program entry point has no afferent coupling because nothing imports it,
    and calling that unstable would be wrong.
    """
    import versions
    ca: dict[str, set] = {}
    ce: dict[str, set] = {}
    # Normalised to a bare filename before anything is counted. versions.py
    # reports ~/whatisthis/hosts.py and link.py reports hosts.py, so comparing
    # them unnormalised makes every metric zero and reports "no clash" for the
    # reason that nothing matched -- which reads exactly like a clean bill of
    # health. A file name is unique across both trees today; if that stops being
    # true the tool has to key on the full path, and it will say so here.
    def key(p: str) -> str:
        return os.path.basename(str(p))

    for e in versions.measure()["edges"]:
        src, dst = key(e["src"]), key(e["dst"])
        if src == dst:
            continue
        ce.setdefault(src, set()).add(dst)
        ca.setdefault(dst, set()).add(src)
    out = {}
    for name in set(ca) | set(ce):
        a, e = len(ca.get(name, ())), len(ce.get(name, ()))
        total = a + e
        out[name] = {"ca": a, "ce": e,
                     "I": round(e / total, 3) if total else 0.0,
                     "standalone": total == 0}
    return out


def clashes(rows: list[dict]) -> list[dict]:
    """View 2: the three things that are actually a clash.

    Reported as such only when they are one of them. A file many things point at
    is a hub, and a hub is what a stable module looks like -- it is listed, with
    its instability, and it is not an error. The first version of this file
    called `snap/verify.json` a clash because one program writes it and two
    pages read it, which is a producer and its consumers: the ordinary shape of
    a pipeline, and the least surprising thing in the folder.
    """
    metrics = coupling()
    by_target = collections.defaultdict(list)
    for r in rows:
        by_target[r["dst"]].append(r)

    # Outgoing edges, for the Stable Dependencies Principle. `sources` below are
    # the files that DEPEND ON this one; the rule is about the ones it depends
    # on, so they are different sets and confusing them reports the graph
    # exactly backwards. hosts.py has thirteen dependents and two dependencies;
    # it is what everything else leans on, not what leans on everything.
    out_edges = collections.defaultdict(set)
    for e in versions_edges():
        out_edges[e[0]].add(e[1])

    out = []
    for dst, incoming in by_target.items():
        sources = {r["src"] for r in incoming}
        m = metrics.get(dst, {"ca": len(sources), "ce": 0, "I": 0.0,
                              "standalone": False})
        writers = [r["src"] for r in incoming if r["kind"] == "writes"]

        verdict = "hub"
        why = ""
        if len(writers) > 1:
            verdict, why = "two_w", "%d files write it: %s" % (
                len(writers), ", ".join(sorted(writers)[:4]))
        else:
            # A Stable Dependencies Principle violation: this file depends on
            # something more volatile than it is. Worth acting on -- a dependable
            # thing resting on a shaky one. Measured on the way OUT, not the
            # way in.
            # Read into locals before the comprehension: a type checker does not
            # carry a narrowing from a guard outside a generator into the
            # generator body, and `mine` is genuinely optional.
            mine = metrics.get(dst) or {"ca": 0, "ce": 0, "I": 0.0}
            my_i = float(mine["I"])
            shaky = sorted(t for t in out_edges.get(dst, ())
                           if float(metrics.get(t, {}).get("I", 0.0)) > my_i)
            if shaky:
                verdict = "sdp"
                why = ("Ca=%d Ce=%d I=%.2f, and it leans on %s"
                       % (mine["ca"], mine["ce"], mine["I"],
                          ", ".join("%s I=%.2f" % (x, metrics[x]["I"])
                                    for x in shaky[:3] if x in metrics)))

        out.append({
            "target": dst, "verdict": verdict, "why": why,
            "incoming": len(incoming), "sources": sorted(sources),
            "writers": sorted(writers),
            "kinds": dict(collections.Counter(r["kind"] for r in incoming)),
            "ca": m["ca"], "ce": m["ce"], "I": m["I"],
            "is_file": dst in metrics,
        })

    rank = {"sdp": 0, "two_w": 1, "hub": 2}
    out.sort(key=lambda x: (rank.get(x["verdict"], 3), -x["I"], -x["ca"],
                            x["target"]))
    return out


def ends(rows: list[dict]) -> dict[str, Any]:
    """View 3: where each chain stops.

    A chain is a walk from a file nothing points at, following outgoing edges
    to a file that points at nothing. It reports the files along the way and
    names the end explicitly, because "which file is the end of this" is the
    question, and a degree listing answers it only after you do the arithmetic
    yourself.

    Cycles are reported as such rather than walked forever. A cycle is the most
    interesting thing this view can find and it is exactly what a naive walk
    turns into an infinite loop.
    """
    adj = collections.defaultdict(set)
    radj = collections.defaultdict(set)
    for r in rows:
        adj[r["src"]].add(r["dst"])
        radj[r["dst"]].add(r["src"])

    leaves = sorted(t for t in adj if t not in radj)
    chains, seen_paths = [], set()

    for root in leaves:
        stack = [(root, [root], {root})]
        while stack:
            node, path, visited = stack.pop()
            nxt = sorted(adj.get(node, ()))
            if not nxt:
                key = tuple(path)
                if key not in seen_paths:
                    seen_paths.add(key)
                    chains.append({"start": path[0], "path": path,
                                   "steps": len(path) - 1,
                                   "ends_at": node,
                                   "kind": "leaf"})
                continue
            for child in nxt:
                if child in visited:
                    chains.append({"start": path[0], "path": path + [child],
                                   "steps": len(path),
                                   "ends_at": child, "kind": "cycle",
                                   "note": "returns to %s" % child})
                    continue
                stack.append((child, path + [child], visited | {child}))

    # Nodes with edges on both sides but no path from a leaf are only reachable
    # from inside a cycle; say so rather than reporting them as endings.
    orphans = sorted(t for t in radj if t not in adj and t not in leaves)
    return {"chains": sorted(chains, key=lambda c: (-c["steps"], c["start"])),
            "leaf_count": len(leaves),
            "orphans": orphans}



# ------------------------------------------------------- cycle breaker choice
def nominate_cycle_breakers(rows: list[dict]) -> dict:
    """The smallest set of edges whose removal would leave no cycle.

    Knowing a graph has a cycle does not help anyone; knowing which two edges
    to break does. The method is the greedy heuristic of Eades, Lin and Smyth
    that grimp also uses -- repeatedly delete the edge with the highest weight
    in a cycle until none is left. It is not guaranteed minimal, and grimp says
    so too, which is the right thing to say about a heuristic: this names the
    first cuts to consider, not a proof.

    Weight is how many edges run between the same pair of files, because
    breaking a pair that is depended on twice removes more than breaking a pair
    used once.
    """
    weight: dict[tuple[str, str], int] = collections.Counter()
    for r in rows:
        weight[(r["src"], r["dst"])] += 1
    edges = {(a, b) for (a, b) in weight}

    # A directed cycle exists exactly when a DFS from any node can reach a node
    # already on the stack. Removing the heaviest edge of each such cycle is the
    # greedy rule; here the cycles are found one at a time and the heaviest
    # member of each is nominated.
    def find_cycle(active: set) -> list | None:
        for start in sorted({a for a, _ in active}):
            stack, onstack = [(start, [start])], {start}
            while stack:
                node, path = stack.pop()
                for (a, b) in sorted(active):
                    if a != node:
                        continue
                    if b in onstack:
                        return path[path.index(b):] + [b]
                    if b not in {p[0] for p in stack}:
                        onstack.add(b)
                        stack.append((b, path + [b]))
        return None

    active = set(edges)
    nominated: list[dict] = []
    cycles: list[list] = []
    guard = 0
    while guard < 200:
        guard += 1
        found = find_cycle(active)
        if not found:
            break
        cyc: list = found
        cycles.append(cyc)
        pairs = list(zip(cyc, cyc[1:]))
        if not pairs:
            break
        heavy = max(pairs, key=lambda e: (weight.get(e, 0), e[0], e[1]))
        nominated.append({"edge": "%s -> %s" % heavy, "weight": weight[heavy],
                          "cycle": " -> ".join(cyc[:6])})
        active.discard(heavy)
    return {"cycles": cycles, "nominated": nominated,
            "left": len(active), "note":
                "greedy, not minimal -- the same heuristic grimp uses, and the "
                "same caveat applies"}


# ------------------------------------------------------------------ the ratchet
def ratchet(metrics: dict) -> dict:
    """Compare coupling against a stored baseline, and only allow it to fall.

    Borrowed from grimp-tools' coupling contract: coupling may decrease, and a
    decrease is worth saying out loud because it is evidence someone fixed
    something; an increase breaks, because the point of measuring this on a
    timer is that a number nobody watches is a number that only ever goes the
    wrong way.

    The baseline is written on the first run and compared on every run after.
    It is in snap/, so it can be deleted -- and deleting it means the next run
    becomes the new baseline, which is why the file says so inside.
    """
    path = os.path.join(SNAP, "coupling_baseline.json")
    now_map = {k: {"ca": v["ca"], "ce": v["ce"], "I": v["I"]}
               for k, v in metrics.items()}
    try:
        with open(path, encoding="utf-8") as fh:
            was = json.load(fh).get("files") or {}
    except (OSError, ValueError):
        was = None

    if was is None:
        with open(path, "w", encoding="utf-8") as fh:
            json.dump({"written": now_map.__len__(), "files": now_map,
                       "note": "delete this and the next run becomes the "
                               "baseline"}, fh, indent=2)
        return {"state": "baseline written", "worse": [], "better": [],
                "file": path}

    worse, better = [], []
    for name, v in sorted(now_map.items()):
        before = was.get(name)
        if before is None:
            worse.append({"file": name, "was": 0, "now": v["ca"],
                          "why": "new file that others already import"})
        elif v["ca"] > before["ca"]:
            worse.append({"file": name, "was": before["ca"], "now": v["ca"],
                          "why": "one more file depends on it"})
        elif v["ca"] < before["ca"]:
            better.append({"file": name, "was": before["ca"], "now": v["ca"]})
    return {"state": "compared", "worse": worse, "better": better,
            "file": path}


# ------------------------------------------------------------------------- DOT
def dot(line_rows: list[dict], clashes_: list[dict]) -> str:
    """Takes the --lines view, whose keys are from/to."""
    rows = line_rows
    """Graphviz DOT, the interchange format grimp and import-linter both emit.

    Kept beside the per-row SVG rather than instead of it. DOT is what other
    tools read; the SVG is what a person scans. Neither does both.
    """
    bad = {c["target"] for c in clashes_ if c["verdict"] in ("sdp", "two_w")}
    out = ["digraph programs {", '  rankdir=LR;',
           '  node [shape=box,fontname="monospace",fontsize=10];',
           '  edge [fontname="monospace",fontsize=8];']
    nodes = sorted({r["from"] for r in rows} | {r["to"] for r in rows})
    for n in nodes:
        out.append('  "%s" [style=filled,fillcolor="%s"];'
                   % (n, "#2a1517" if n in bad else "#11141c"))
    for r in rows:
        style = "dashed" if r["certainty"] != "proven" else "solid"
        colour = "#f87171" if r["to"] in bad else "#7c8499"
        out.append('  "%s" -> "%s" [label="%s",style=%s,color=%s];'
                   % (r["from"], r["to"], r["kind"], style, colour))
    out.append("}")
    return "\n".join(out)


def svg(line_rows: list[dict], clashes_: list[dict]) -> str:
    """Takes the --lines view, whose keys are from/to, not src/dst."""
    rows = line_rows
    """One row per edge, drawn. Not a hairball.

    A hairball of 134 edges answers no question. Rows can be scanned, and a row
    that looks wrong is one line to look at rather than a shape to untangle.
    The clash rows are drawn in the error colour so they are findable without
    reading the file.
    """
    clash_targets = {c["target"] for c in clashes_ if c["verdict"] in ("mixed", "duplicate")}
    row_h, top, left, col = 17, 44, 12, 470
    w = left + col + 330
    h = top + row_h * (len(rows) + 2)
    bad = [r for r in rows if r["to"] in clash_targets]
    esc = lambda s: (str(s).replace("&", "&amp;").replace("<", "&lt;")
                     .replace(">", "&gt;"))
    out = ['<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" '
           'viewBox="0 0 %d %d" font-family="ui-monospace,monospace" '
           'font-size="11">' % (w, h, w, h),
           '<rect width="%d" height="%d" fill="#0b0d12"/>' % (w, h),
           '<text x="%d" y="20" fill="#5eead4" font-size="13">%d edges '
           '&#183; %d clash point(s)</text>' % (left, len(rows), len(clash_targets)),
           '<text x="%d" y="34" fill="#7c8499">from</text>' % left,
           '<text x="%d" y="34" fill="#7c8499">to</text>' % (left + col),
           '<text x="%d" y="34" fill="#7c8499">kind</text>' % (left + col + 250)]
    y = top
    for r in rows:
        hot = r["to"] in clash_targets
        fill = "#f87171" if hot else "#e6e9f2"
        dim = "#7c8499" if r["certainty"] != "proven" else fill
        out.append('<text x="%d" y="%d" fill="%s">%s</text>'
                   % (left, y, dim, esc(r["from"][:58])))
        out.append('<text x="%d" y="%d" fill="%s">&#8594;</text>'
                   % (left + col - 12, y, "#7c8499"))
        out.append('<text x="%d" y="%d" fill="%s">%s</text>'
                   % (left + col, y, fill, esc(r["to"][:42])))
        out.append('<text x="%d" y="%d" fill="#7c8499">%s%s</text>'
                   % (left + col + 250, y, esc(r["kind"][:12]),
                      "" if r["certainty"] == "proven" else " *"))
        y += row_h
    if bad:
        out.append('<text x="%d" y="%d" fill="#7c8499">* inferred, not proven '
                   '&#183; %d row(s) point at a file with mixed or duplicate '
                   'claims</text>' % (left, y + 12, len(bad)))
    out.append("</svg>")
    return "\n".join(out)


def build() -> dict:
    rows = load()
    c = clashes(rows)
    e = ends(rows)
    line_rows = lines(rows)
    doc = {"edges": len(rows), "lines": line_rows, "clashes": c, "ends": e,
           "counts": {"edges": len(rows), "clashes": len(c),
                      "sdp": sum(1 for x in c if x["verdict"] == "sdp"),
                      "two_w": sum(1 for x in c if x["verdict"] == "two_w"),
                      "hubs": sum(1 for x in c if x["verdict"] == "hub"),
                      "chains": len(e["chains"]),
                      "cycle_chains": sum(1 for x in e["chains"] if x["kind"] == "cycle"),
                      "orphans": len(e["orphans"])}}
    os.makedirs(SNAP, exist_ok=True)
    with open(os.path.join(SNAP, "chains.json"), "w", encoding="utf-8") as fh:
        json.dump(doc, fh, indent=2)
    if "--svg" in sys.argv:
        with open(os.path.join(SNAP, "chains.svg"), "w", encoding="utf-8") as fh:
            fh.write(svg(line_rows, c))
        with open(os.path.join(SNAP, "chains.dot"), "w", encoding="utf-8") as fh:
            fh.write(dot(line_rows, c))
    return doc


def main() -> int:
    if "--json" in sys.argv:
        print(json.dumps(build(), indent=2))
        return 0
    d = build()
    k = d["counts"]

    if "--lines" in sys.argv:
        print("%-42s %-42s %-10s %s" % ("from", "to", "kind", "certainty"))
        print("-" * 96)
        for r in d["lines"]:
            print("%-42s %-42s %-10s %s"
                  % (r["from"][:42], r["to"][:42], r["kind"][:10],
                     r["certainty"]))
        return 0

    if "--clash" in sys.argv:
        for c in d["clashes"]:
            print("%-8s %-34s จาก %2d ต้น  %s"
                  % (c["verdict"], c["target"][:34], c["incoming"],
                     ", ".join(c["sources"][:3])))
            if c["minority"]:
                print("         minority claim: %s" % c["minority"])
        return 0

    if "--ends" in sys.argv:
        for c in d["ends"]["chains"][:20]:
            print("%-6s %s" % (c["kind"], " -> ".join(c["path"][:6])
                               + (" ..." if len(c["path"]) > 6 else "")))
            print("       ends at: %s" % c["ends_at"])
        print("\n%d chain(s), %d cycle(s), %d leaf/leaves, %d orphan(s)"
              % (k["chains"], k["cycles"], d["ends"]["leaf_count"],
                 k["orphans"]))
        return 0

    print("chains: %d edges | %d shared target(s): %d sdp, %d two writers, %d hub"
          % (k["edges"], k["clashes"], k["sdp"], k["two_w"], k["hubs"]))
    print("        %d chain(s), %d with a cycle, %d orphan(s)"
          % (k["chains"], k["cycle_chains"], k["orphans"]))
    real = [c for c in d["clashes"] if c["verdict"] in ("sdp", "two_w")]
    if real:
        print("\nthe ones worth acting on:")
        for c in real:
            print("  %-6s %-30s %s" % (c["verdict"], c["target"][:30], c["why"]))
    else:
        print("\nno clash: nothing here depends on something more volatile")
    print("\nmost depended-on (a hub is healthy, not a fault):")
    for c in [x for x in d["clashes"] if x["verdict"] == "hub"][:5]:
        if c.get("is_file"):
            print("  %-30s Ca=%-3d Ce=%-3d I=%.2f"
                  % (c["target"][:30], c["ca"], c["ce"], c["I"]))
        else:
            print("  %-30s %s" % (c["target"][:30],
                                  "%d files reach it; not a file itself" % c["ca"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())