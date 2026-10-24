#!/usr/bin/env python3
"""The program DAG, stored so it accumulates instead of being rebuilt each run.

Run from anywhere:  python3 ~/whatisthis/dagstore.py <command> [args]

    ingest   read snap/link.json, upsert every node and edge, record the scan
    show     the graph as text: what is on each machine, what connects to what
    sql      print the portable schema and a load script for a shared database
    path     where the store is

**This is not a workflow system, and the folder it reads is not one either.**

`airflow_migration_project` on the Windows host is a plain directory: measured
2026-10-08, 42 subdirectories and 121 files, with no `.github`, no `workflows/`
and no yml or yaml at the top level. There is no workflow definition there in the
GitHub Actions sense and nothing here could act as one.

What does execute work is Airflow running inside WSL2 on that host, and it is
real: the last snapshot read 794 runs, 681 PASS, 76 WARN, 37 FAIL, at 06:21
today. But its metadata database is Postgres on a unix socket inside WSL, and
measured from this box port 5432 answers on neither address and the portal that
would carry `win_wsl` refuses connections. So the Windows side cannot be
exercised from here at all today.

What this store is: a record of declared references between files, held on this
box, growing one scan at a time. It schedules nothing, runs nothing, and knows
nothing about Airflow runs. A row saying two DAG files import one another is a
reading of two text files, not a dependency the scheduler honours.

**Why SQLite and not the Postgres in WSL.** The shared database that both
machines can reach is the Airflow metadata database inside WSL2 on the Windows
host. Measured 2026-10-08: port 5432 answers on neither 192.168.108.1 nor
127.0.0.1, and the portal that would carry `win_wsl` is refusing connections, so
that database cannot be written or read from here. A local SQLite file is what
can actually be opened and checked today.

**That is not a different schema, it is a different connection.** The DDL and the
statements below are portable to Postgres; `sql` prints exactly what to run when
the shared store is reachable. Every row carries a `machine` column, so rows
measured on the Windows host over SMB sit next to rows measured here without
either pretending to be local.

Three tables and one view. That is the whole design on purpose: the next projects
add nodes and edges to the same two tables, and nothing has to be redesigned for
them.

    node   one program or artifact, keyed by machine and path so a re-scan
           updates the row instead of adding a second one
    edge   a declared or inferred link, with the evidence that produced it
    scan   one row per run of the tool, which is how a later run can say what
           changed rather than only what is true now

A node with no edges is stored too. "Found 29 DAG files and linked 8 of them" is
information; a graph that only holds what connected is a graph that hides what
did not.
"""

from __future__ import annotations

import datetime
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
BOX = os.path.expanduser("~")
DB = os.path.join(HERE, "snap", "program-dags.db")
LINK_JSON = os.path.join(HERE, "snap", "link.json")
# This box's home was /home/ubuntu when the first snapshots were taken and is
# /home/mint now. Twelve nodes still carry the old prefix, and every one of them
# names a file that exists at the new address -- measured, not assumed -- so the
# old spelling folds into the new one instead of standing beside it as a second
# node that no edge reaches.
LEGACY_HOME = "/home/ubuntu"

TZ = datetime.timezone(datetime.timedelta(hours=7))

# Portable across SQLite and Postgres: no AUTOINCREMENT, no engine-specific type,
# no IF NOT EXISTS on an index that differs. scan_id is assigned by the reader.
DDL = """
CREATE TABLE IF NOT EXISTS node (
  node_id    TEXT PRIMARY KEY,
  machine    TEXT NOT NULL,
  kind       TEXT NOT NULL,
  name       TEXT NOT NULL,
  path       TEXT,
  first_seen TEXT NOT NULL,
  last_seen  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS edge (
  edge_id    TEXT PRIMARY KEY,
  src        TEXT NOT NULL,
  dst        TEXT NOT NULL,
  kind       TEXT NOT NULL,
  certainty  TEXT NOT NULL,
  evidence   TEXT,
  family     TEXT NOT NULL,
  first_seen TEXT NOT NULL,
  last_seen  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scan (
  scan_id    INTEGER PRIMARY KEY,
  tool       TEXT NOT NULL,
  started_at TEXT NOT NULL,
  state      TEXT NOT NULL,
  nodes      INTEGER,
  edges      INTEGER,
  errors     INTEGER,
  warnings   INTEGER
);

-- One row per scan per edge. The scan table alone can say "there were 74 edges",
-- which cannot answer "which edge appeared". A reader that has to diff two files
-- to learn what changed is doing the database's job badly.
CREATE TABLE IF NOT EXISTS scan_edge (
  scan_id TEXT NOT NULL,
  edge_id TEXT NOT NULL,
  seen_at TEXT NOT NULL,
  PRIMARY KEY (scan_id, edge_id)
);
CREATE INDEX IF NOT EXISTS scan_edge_edge ON scan_edge (edge_id);

CREATE INDEX IF NOT EXISTS edge_src ON edge (src);
CREATE INDEX IF NOT EXISTS edge_dst ON edge (dst);
CREATE INDEX IF NOT EXISTS node_machine ON node (machine);

-- The readable one. Two joins and a concat, so a person can read the graph with
-- a SELECT instead of needing the tool to draw it.
CREATE VIEW IF NOT EXISTS edge_readable AS
SELECT e.kind          AS kind,
       e.certainty     AS certainty,
       e.src           AS src,
       coalesce(ns.name, e.src) AS src_name,
       e.dst           AS dst,
       coalesce(nd.name, e.dst) AS dst_name,
       ns.machine      AS src_machine,
       nd.machine      AS dst_machine,
       e.evidence      AS evidence,
       e.family        AS family,
       e.last_seen     AS last_seen
FROM edge e
LEFT JOIN node ns ON ns.node_id = e.src
LEFT JOIN node nd ON nd.node_id = e.dst;
"""

# Which side of an edge is on which machine. This is the cross-machine claim, so
# it is a stated table rather than a guess from a path: a Windows path read over
# SMB is windows, and anything under the home folder is ubuntu.
WINDOWS_HINT = ("\\", "E:\\", "D:\\", "C:\\")


def now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).astimezone(TZ).isoformat()


def machine_of(path: str, stated: str = "") -> str:
    """Which machine a node is on.

    `stated` wins. link.py records the machine its family measured on, and that
    is the authority; the path shape is only the fallback for a row that arrives
    from somewhere else. Guessing first, from the path, filed every Windows DAG
    under ubuntu because the dags family names its endpoints by bare filename.
    """
    if stated:
        return str(stated)
    p = str(path)
    return "windows" if (p.startswith(WINDOWS_HINT) or "\\" in p) else "ubuntu"


def kind_of(name: str, family: str, edge_kind: str = "") -> str:
    """A node's kind, decided by what it is rather than by where it was found."""
    n = name.lower()
    if n.endswith(".py") and family == "dags" and "dag" in n:
        return "dag"
    if n.endswith(".py"):
        return "script"
    if n.endswith(".html"):
        return "page"
    if n.endswith(".json"):
        return "artifact"
    if n.endswith(".css") or n.endswith(".js"):
        return "asset"
    if family == "mcp":
        return "mcp-server"
    if edge_kind == "publishes":
        return "route"
    return "module"


def canon(machine: str, path) -> str:
    """One file, one spelling. The whole store stands on this.

    link.py's families name the same file two ways. `imports` walks a directory
    and records `dag_mcp.py`; `mcp` reads opencode.json and records
    `/home/mint/whatisthis/dag_mcp.py`; an older snapshot recorded
    `/home/ubuntu/whatisthis/dag_mcp.py`. Stored as three ids, that is three
    nodes, and an edge only ever lands on one of them -- which is how files came
    to report no edges at all while their edges sat in the same table one row
    away.

    Absolute paths under this box fold back to the form the walking families
    use: relative to this project when the file is inside it, relative to $HOME
    otherwise, and through the old home prefix when that still resolves. Windows
    paths are left exactly as they are: they are relative to the project root on
    that host and nothing here can resolve them.
    """
    p = str(path).replace("\\", "/")
    if machine != "ubuntu" or not p.startswith("/"):
        # Not absolute, so the folding below never sees it -- which is exactly
        # how `mint/win_mcp.py` and `ubuntu/win_mcp.py` sat in the store as
        # nodes that name no file. link.py built them with
        # `os.path.basename(d)` when labelling a file at $HOME, and "mint" /
        # "ubuntu" are this box's home directory name and the old one
        # (LEGACY_HOME). One of them is promoted back to an absolute path here
        # so the same folding applies, and a node stops existing three times
        # over: `ubuntu:portal_proxy.py` did.
        if "/" in p:
            head, _, rest = p.partition("/")
            if head in (os.path.basename(BOX), os.path.basename(LEGACY_HOME)):
                p = "/home/%s/%s" % (head, rest)
        if not p.startswith("/"):
            return p
    if p.startswith(LEGACY_HOME + "/") and os.path.exists(
            "/home/mint" + p[len(LEGACY_HOME):]):
        p = "/home/mint" + p[len(LEGACY_HOME):]
    for base, may_fold in ((HERE, True), (BOX, os.path.exists(p))):
        prefix = base.rstrip("/") + "/"
        if p.startswith(prefix) and (may_fold or base == HERE):
            return p[len(prefix):]
    return p


def node_id(machine: str, path: str) -> str:
    return "%s:%s" % (machine, canon(machine, path))


def connect():
    import sqlite3
    con = sqlite3.connect(DB)
    con.row_factory = sqlite3.Row
    con.executescript(DDL)
    return con


def rows_from(report: dict) -> tuple[list[dict], list[dict]]:
    """Turn a link.py report into node and edge rows."""
    stamp = report.get("run_at") or now()
    nodes: dict[str, dict] = {}
    edges: list[dict] = []

    def add_node(ref: str, machine: str, kind: str) -> str:
        # Store the canonical spelling, not the one this family happened to use,
        # so the row a later scan upserts is the row the previous scan wrote.
        ref = canon(machine, ref)
        nid = node_id(machine, ref)
        if nid not in nodes:
            nodes[nid] = {"node_id": nid, "machine": machine, "kind": kind,
                          "name": os.path.basename(str(ref)) or str(ref),
                          "path": str(ref), "first_seen": stamp, "last_seen": stamp}
        return nid

    for fam in report["families"]:
        name = fam["name"]
        # Every DAG file is a node even when it linked to nothing.
        if name == "dags":
            for d in fam.get("dag_ids_found", []) or []:
                add_node(str(d), "windows", "dag")
            for helper in fam.get("helper_modules", []) or []:
                add_node(str(helper), "windows", "module")
        if name == "imports":
            for mod in fam.get("modules", []) or []:
                add_node(str(mod), "ubuntu", "script")
        if name == "mcp":
            # link.py records servers as a count; the nodes arrive from the edges
            # below. Iterating the count was a crash, not an empty loop.
            fam.get("servers", 0)
        for e in fam.get("edges_found", []):
            src, dst = str(e["src"]), str(e["dst"])
            # One machine per edge, and both ends are recorded on it: a link read
            # off the Windows host is a windows edge even when both of its
            # endpoints happen to be scripts. A cross-machine edge is counted
            # later from the node rows, not from here.
            machine = str(e.get("machine") or ("windows" if name == "dags" else ""))
            # The far end may be on the other machine; a bridge edge is the case
            # that matters, because it is the only kind that crosses.
            far = str(e.get("dst_machine") or machine)
            add_node(src, machine, kind_of(src, name, e["kind"]))
            add_node(dst, far, kind_of(dst, name, e["kind"]))
            edges.append({
                "edge_id": node_id(machine, src) + "->" + node_id(far, dst) + ":" + e["kind"],
                "src": node_id(machine, src), "dst": node_id(far, dst),
                "kind": e["kind"], "certainty": e.get("certainty", "declared"),
                "evidence": e.get("evidence", ""), "family": name,
                "first_seen": stamp, "last_seen": stamp,
            })
    return list(nodes.values()), edges


def ingest() -> int:
    if not os.path.exists(LINK_JSON):
        print("no %s — run: python3 %s/link.py" % (LINK_JSON, HERE), file=sys.stderr)
        return 2
    with open(LINK_JSON, encoding="utf-8") as fh:
        report = json.load(fh)
    nodes, edges = rows_from(report)

    con = connect()
    stamp = now()
    for n in nodes:
        # ON CONFLICT keeps first_seen and moves last_seen forward, so a re-scan
        # is an update and not a second copy of the same fact.
        con.execute(
            "INSERT INTO node (node_id, machine, kind, name, path, first_seen, last_seen) "
            "VALUES (?,?,?,?,?,?,?) "
            "ON CONFLICT(node_id) DO UPDATE SET last_seen=excluded.last_seen, "
            "kind=excluded.kind",
            (n["node_id"], n["machine"], n["kind"], n["name"], n["path"],
             n["first_seen"], n["last_seen"]))
    for e in edges:
        con.execute(
            "INSERT INTO edge (edge_id, src, dst, kind, certainty, evidence, family, "
            "first_seen, last_seen) VALUES (?,?,?,?,?,?,?,?,?) "
            "ON CONFLICT(edge_id) DO UPDATE SET last_seen=excluded.last_seen, "
            "evidence=excluded.evidence",
            (e["edge_id"], e["src"], e["dst"], e["kind"], e["certainty"],
             e["evidence"], e["family"], e["first_seen"], e["last_seen"]))

    cur = con.execute("SELECT coalesce(max(scan_id),0)+1 FROM scan").fetchone()[0]
    rid = str(cur)

    # What this scan saw, one row per edge, so a later scan can be compared
    # edge by edge instead of only by total.
    for e in edges:
        con.execute("INSERT OR REPLACE INTO scan_edge (scan_id, edge_id, seen_at) "
                    "VALUES (?,?,?)", (rid, e["edge_id"], stamp))
    con.execute("INSERT INTO scan (scan_id, tool, started_at, state, nodes, edges, "
                "errors, warnings) VALUES (?,?,?,?,?,?,?,?)",
                (cur, "link.py", stamp, report.get("state", "?"),
                 len(nodes), len(edges), report.get("errors", 0),
                 report.get("warnings", 0)))
    con.commit()

    total = con.execute("SELECT (SELECT count(*) FROM node), (SELECT count(*) FROM edge), "
                        "(SELECT count(*) FROM scan)").fetchone()
    print("  %s" % DB)
    print("  scan #%d  %s" % (cur, stamp))
    print("  + %d node(s), %d edge(s) this run" % (len(nodes), len(edges)))
    print("  = %d nodes, %d edges, %d scans stored" % tuple(total))
    con.close()
    return 0


def show() -> int:
    if not os.path.exists(DB):
        print("no %s yet — run: python3 %s/dagstore.py ingest" % (DB, HERE), file=sys.stderr)
        return 2
    con = connect()
    print("program DAG  %s" % DB)
    print("")
    print("nodes by machine and kind")
    for r in con.execute("SELECT machine, kind, count(*) n FROM node GROUP BY machine, kind "
                         "ORDER BY machine, n DESC"):
        print("  %-8s %-11s %3d" % (r["machine"], r["kind"], r["n"]))
    print("")
    print("edges by kind")
    for r in con.execute("SELECT kind, certainty, count(*) n FROM edge GROUP BY kind, certainty "
                         "ORDER BY n DESC"):
        print("  %-10s %-9s %3d" % (r["kind"], r["certainty"], r["n"]))
    print("")
    print("cross-machine edges (one end measured on Windows, the other here)")
    cross = con.execute("SELECT count(*) FROM edge_readable "
                        "WHERE src_machine <> dst_machine").fetchone()[0]
    print("  %d" % cross)
    for r in con.execute("SELECT src_name, kind, dst_name, family FROM edge_readable "
                         "WHERE src_machine <> dst_machine ORDER BY src_name LIMIT 20"):
        print("    %-26s -%s-> %-26s  [%s]" % (r["src_name"][:26], r["kind"],
                                               r["dst_name"][:26], r["family"]))
    print("")
    print("most connected nodes")
    for r in con.execute("SELECT name, machine, kind, (SELECT count(*) FROM edge e "
                         "WHERE e.src = node.node_id OR e.dst = node.node_id) n "
                         "FROM node ORDER BY n DESC, name LIMIT 12"):
        print("  %-30s %-8s %-9s %3d" % (r["name"][:30], r["machine"], r["kind"], r["n"]))
    print("")
    print("nodes with no edge at all")
    lonely = con.execute("SELECT count(*) FROM node WHERE node_id NOT IN "
                         "(SELECT src FROM edge UNION SELECT dst FROM edge)").fetchone()[0]
    print("  %d — stored on purpose: found but not linked is a fact too" % lonely)
    print("")
    print("scans")
    for r in con.execute("SELECT * FROM scan ORDER BY scan_id DESC LIMIT 5"):
        print("  #%d %s %-8s %d nodes, %d edges, %d error(s), %d warning(s)"
              % (r["scan_id"], r["started_at"], r["state"], r["nodes"], r["edges"],
                 r["errors"], r["warnings"]))
    con.close()
    return 0


def sql() -> int:
    """Portable DDL plus a load script for the shared database.

    This is the migration path, not a substitute: it prints what to run when the
    WSL Postgres is reachable, which is not now.
    """
    if not os.path.exists(DB):
        print("no %s yet" % DB, file=sys.stderr)
        return 2
    print("-- Schema and load script for the shared store (Postgres in WSL2 on")
    print("-- the Windows host). Measured 2026-10-08: unreachable from here, so")
    print("-- this prints rather than connects. Schema is identical to the SQLite")
    print("-- one; only scan_id's type differs, and it is assigned here.")
    print("")
    print("BEGIN;")
    print(DDL.strip())
    print("")
    con = connect()
    n = e = 0
    for r in con.execute("SELECT * FROM node ORDER BY node_id"):
        n += 1
        print("INSERT INTO node (node_id,machine,kind,name,path,first_seen,last_seen) "
              "VALUES (%s,%s,%s,%s,%s,%s,%s);" % tuple(
                  "'" + str(x).replace("'", "''") + "'" for x in tuple(r)))
    for r in con.execute("SELECT * FROM edge ORDER BY edge_id"):
        e += 1
        print("INSERT INTO edge (edge_id,src,dst,kind,certainty,evidence,family,"
              "first_seen,last_seen) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s);" % tuple(
                  "'" + str(x).replace("'", "''") + "'" for x in tuple(r)))
    print("")
    print("COMMIT;")
    print("")
    print("-- %d node insert(s), %d edge insert(s)" % (n, e))
    con.close()
    return 0


def repair() -> int:
    """Merge rows that are the same file under two spellings.

    `ingest` fixes the future; this fixes the past. Rows written before canon()
    existed carry three spellings of one file, and upsert cannot merge them
    because it keys on the id they already have. Run after a scan:

        python3 dagstore.py ingest && python3 dagstore.py repair

    Edges are repointed first and the duplicate row deleted second, so no edge
    ever dangles. An edge that ends up identical to one already stored is
    dropped, keeping the longer evidence -- two families reading the same pair
    of files is corroboration, not two links.
    """
    con = connect()
    rows = list(con.execute("select node_id, machine, path, name from node"))
    groups: dict[str, list[tuple]] = {}
    for nid, mach, path, name in rows:
        groups.setdefault(node_id(mach, path), []).append((nid, mach, path, name))

    rename: dict[str, str] = {}
    drop: set[str] = set()
    for cid, members in groups.items():
        ids = [m[0] for m in members]
        if cid in ids:
            drop.update(i for i in ids if i != cid)
        else:
            # nobody holds the canonical id yet: promote the first row to it
            rename[ids[0]] = cid
            drop.update(i for i in ids[1:])

    def target(v: str) -> str:
        """Where an endpoint belongs now: recompute its id the same way ingest does."""
        if ":" not in v:
            return v
        mach, path = v.split(":", 1)
        return node_id(mach, path)

    edges = list(con.execute(
        "select edge_id, src, dst, kind, certainty, evidence, family, "
        "first_seen, last_seen from edge"))
    kept: dict[str, tuple] = {}
    moved = 0
    for row in edges:
        src, dst = target(row[1]), target(row[2])
        moved += (src != row[1]) + (dst != row[2])
        eid = "%s->%s:%s" % (src, dst, row[3])
        cand = (eid, src, dst, row[3], row[4], row[5], row[6], row[7], row[8])
        # Two families naming the same pair is corroboration: keep the edge, and
        # keep whichever evidence explains it better rather than the first seen.
        if eid not in kept or len(str(cand[5])) > len(str(kept[eid][5])):
            kept[eid] = cand

    con.execute("delete from edge")
    con.executemany(
        "insert into edge (edge_id,src,dst,kind,certainty,evidence,family,"
        "first_seen,last_seen) values (?,?,?,?,?,?,?,?,?)", list(kept.values()))
    for old, new in rename.items():
        con.execute("update node set node_id=?, path=?, name=? where node_id=?",
                    (new, new.split(":", 1)[1],
                     os.path.basename(new.split(":", 1)[1]) or new, old))
    for old in sorted(drop):
        con.execute("delete from node where node_id=?", (old,))
    con.commit()
    print("repair: %d node(s) renamed, %d duplicate node(s) removed, "
          "%d edge endpoint(s) repointed, %d edge(s) now stored"
          % (len(rename), len(drop), moved, len(kept)))
    con.close()
    return 0


def main(argv: list[str]) -> int:
    cmd = argv[0] if argv else "show"
    if cmd in ("path",):
        print(DB)
        return 0
    if cmd == "ingest":
        return ingest()
    if cmd == "repair":
        return repair()
    if cmd == "show":
        return show()
    if cmd == "sql":
        return sql()
    print((__doc__ or "dagstore").strip().splitlines()[0], file=sys.stderr)
    print("unknown command: %s (have: ingest, repair, show, sql, path)" % cmd,
          file=sys.stderr)
    return 2


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))