#!/usr/bin/env python3
"""Ask the program DAG questions without shelling out to a report.

Why
---
The graph is already measured by link.py, accumulated by dagstore.py and drawn
by dags.html. All three are for a person reading a table. An agent asking "what
reads this file" or "is anything crossing machines" was re-deriving that by
running `wt store show` and reading the output, which is the slowest possible
way to use a database that answers in a millisecond.

So this is read-only access to the same SQLite file the page renders. It is
strictly a reader: an edge gets into the graph through edges.json, where link.py
checks both endpoints, and never through a tool call. An agent that could write
an edge here could put an unchecked edge into the graph, and an unchecked edge
in a graph is worse than a missing one.

Tools
-----
    dag_nodes(machine?, kind?, limit?)   the node inventory
    dag_edges(machine?, kind?, certainty?, src?, dst?, limit?)
    dag_node(name)                       one node and every edge it takes part in
    dag_pending(status?)                 questions waiting on a person
    dag_scans(limit?)                    what each measurement run recorded

The honesty rules of the rest of this folder carry over. `ok` is a pass/fail bit;
a query that could not run says so rather than returning an empty list, because
an empty list is indistinguishable from "there is nothing there". Every tool
reports the machine it was asked about and the certainty of what came back, and
certainty "inferred" is never presented beside "declared" without saying so.
"""

import json
import os
import sqlite3
import sys

PROTOCOL = "2024-11-05"
NAME = "dag"
VERSION = "1.0.0"

HERE = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(HERE, "snap", "program-dags.db")
EDGES_JSON = os.path.join(HERE, "edges.json")

DEFAULT_LIMIT = 50
# The first scan that recorded per-edge rows; anything older predates the table.
MIN_SCAN = None
MAX_LIMIT = 500


def text(s):
    return {"content": [{"type": "text", "text": "" if s is None else str(s)}]}


def fail(msg):
    return {"content": [{"type": "text", "text": "error: " + str(msg)}], "isError": True}


def db():
    """Open the store, or say plainly that it is not there.

    A missing database is the state before the first `wt cycle`, and it is worth
    saying so by name: an agent that got an empty list here would conclude the
    machine has no program graph, which is a different claim entirely.
    """
    if not os.path.exists(DB):
        raise FileNotFoundError(
            "no program DAG at %s yet. Run: python3 ~/whatisthis/wt.py cycle" % DB)
    con = sqlite3.connect("file:%s?mode=ro" % DB, uri=True)
    con.row_factory = sqlite3.Row
    return con


def limit_of(args):
    try:
        n = int(args.get("limit") or DEFAULT_LIMIT)
    except (TypeError, ValueError):
        return DEFAULT_LIMIT
    return max(1, min(n, MAX_LIMIT))


def like(v):
    return "%" + str(v).strip().lower() + "%"


def rows_to_text(rows, columns):
    if not rows:
        return text("nothing matched. The query ran and the store answered; there "
                    "is simply no row for those filters, which is not the same as "
                    "the store being empty.")
    out = ["| " + " | ".join(columns) + " |",
           "|" + "|".join("---" for _ in columns) + "|"]
    for r in rows:
        out.append("| " + " | ".join(
            ("" if r[c] is None else str(r[c])).replace("|", "/") for c in columns) + " |")
    return text("\n".join(out))


def node_inventory(args):
    con = db()
    try:
        where, params = [], []
        if args.get("machine"):
            where.append("machine = ?")
            params.append(str(args["machine"]).strip().lower())
        if args.get("kind"):
            where.append("kind = ?")
            params.append(str(args["kind"]).strip().lower())
        if args.get("name"):
            where.append("lower(name) LIKE ?")
            params.append(like(args["name"]))
        sql = ("SELECT name, machine, kind, path, "
               "(SELECT count(*) FROM edge e WHERE e.src = node.node_id OR e.dst = node.node_id) "
               "AS edges FROM node")
        if where:
            sql += " WHERE " + " AND ".join(where)
        sql += (" ORDER BY edges DESC, name LIMIT ?")
        params.append(limit_of(args))
        rows = con.execute(sql, params).fetchall()
        total = con.execute("SELECT count(*) FROM node").fetchone()[0]
        body = rows_to_text(rows, ["name", "machine", "kind", "edges", "path"])
        body["content"].append({"type": "text",
                                "text": "\n%d node(s) in the store; %d shown."
                                        % (total, len(rows))})
        return body
    finally:
        con.close()


def edge_query(args):
    con = db()
    try:
        where, params = [], []
        if args.get("machine"):
            where.append("coalesce(ns.machine, nd.machine) = ?")
            params.append(str(args["machine"]).strip().lower())
        if args.get("kind"):
            where.append("e.kind = ?")
            params.append(str(args["kind"]).strip().lower())
        if args.get("certainty"):
            where.append("e.certainty = ?")
            params.append(str(args["certainty"]).strip().lower())
        if args.get("src"):
            where.append("lower(e.src) LIKE ?")
            params.append(like(args["src"]))
        if args.get("dst"):
            where.append("lower(e.dst) LIKE ?")
            params.append(like(args["dst"]))
        if args.get("text"):
            where.append("(lower(e.src) LIKE ? OR lower(e.dst) LIKE ? OR lower(e.evidence) LIKE ?)")
            params += [like(args["text"])] * 3
        sql = ("SELECT e.src, e.dst, e.kind, e.certainty, e.family, "
               "ns.machine AS src_machine, nd.machine AS dst_machine, e.evidence "
               "FROM edge e LEFT JOIN node ns ON ns.node_id = e.src "
               "LEFT JOIN node nd ON nd.node_id = e.dst")
        if where:
            sql += " WHERE " + " AND ".join(where)
        sql += " ORDER BY e.src, e.dst LIMIT ?"
        params.append(limit_of(args))
        rows = con.execute(sql, params).fetchall()
        body = rows_to_text(rows, ["src", "kind", "dst", "certainty", "src_machine",
                                   "dst_machine", "family"])
        cross = con.execute("SELECT count(*) FROM edge_readable "
                            "WHERE src_machine <> dst_machine").fetchone()[0]
        inferred = con.execute("SELECT count(*) FROM edge WHERE certainty='inferred'"
                               ).fetchone()[0]
        body["content"].append({"type": "text",
                                "text": "\n%d edge(s) matched. %d cross-machine in the "
                                        "whole store. %d edge(s) are inferred rather "
                                        "than declared; an inferred edge is a match by "
                                        "convention with no reference in either file."
                                        % (len(rows), cross, inferred)})
        return body
    finally:
        con.close()


def one_node(args):
    name = str(args.get("name") or "").strip()
    if not name:
        return fail("name is required")
    con = db()
    try:
        nodes = con.execute("SELECT * FROM node WHERE lower(name) = lower(?) "
                            "OR lower(path) = lower(?) LIMIT 5", (name, name)).fetchall()
        if not nodes:
            return fail("no node named %r. It may exist under a different name, or it "
                        "may be one of the nodes stored with no edge at all; "
                        "dag_nodes lists the inventory." % name)
        out = []
        for n in nodes:
            edges = con.execute(
                "SELECT src, dst, kind, certainty, evidence FROM edge "
                "WHERE src = ? OR dst = ? ORDER BY kind", (n["node_id"], n["node_id"])
            ).fetchall()
            out.append("%s  [%s / %s / %s]  %d edge(s)"
                       % (n["name"], n["machine"], n["kind"], n["node_id"], len(edges)))
            for e in edges:
                other = e["dst"] if e["src"] == n["node_id"] else e["src"]
                arrow = "->" if e["src"] == n["node_id"] else "<-"
                out.append("    %s %s  (%s, %s)  %s"
                           % (arrow, other, e["kind"], e["certainty"], e["evidence"]))
        return text("\n".join(out))
    finally:
        con.close()


def pending(args):
    if not os.path.exists(EDGES_JSON):
        return fail("no %s, so nothing is recorded as waiting on a person" % EDGES_JSON)
    doc = json.loads(open(EDGES_JSON, encoding="utf-8").read())
    rows = doc.get("pending", []) or []
    want = str(args.get("status") or "").strip().lower()
    if want:
        rows = [q for q in rows if str(q.get("status", "")).lower() == want]
    if not rows:
        return text("no question recorded with status %r. The file lists %d in total."
                    % (want or "any", len(doc.get("pending", []) or [])))
    out = []
    for q in rows:
        out.append("[%s] %s" % (q.get("status", "?"), q.get("question", "?")))
        if q.get("decided"):
            out.append("    " + q["decided"])
        if q.get("closes_when"):
            out.append("    closes when: " + q["closes_when"])
    return text("\n".join(out))


def scans(args):
    con = db()
    try:
        n = limit_of(args)
        rows = con.execute("SELECT * FROM scan ORDER BY scan_id DESC LIMIT ?", (n,)).fetchall()
        return rows_to_text(rows, ["scan_id", "started_at", "state", "nodes", "edges",
                                   "errors", "warnings"])
    finally:
        con.close()


def runs(args):
    """What the DAG runner did, most recent first."""
    con = db()
    try:
        n = limit_of(args)
        rows = con.execute(
            "SELECT run_id, count(*) steps, sum(state='ok') ok, "
            "sum(state<>'ok') bad, min(started_at) at FROM run_step "
            "GROUP BY run_id ORDER BY run_id DESC LIMIT ?", (n,)).fetchall()
        return rows_to_text(rows, ["run_id", "steps", "ok", "bad", "at"])
    except sqlite3.OperationalError as exc:
        # The table appears on the first dagrun.py run. An agent asking about
        # runs before anything has run gets that answer, not an error blob.
        return text("no run has been recorded yet (%s). Nothing has executed "
                    "through dagrun.py on this machine." % exc)
    finally:
        con.close()


def diff(args):  # noqa: C901
    """What changed between two measurements, edge by edge.

    The scan table alone could only answer "there were 74 edges", which is a
    number and not a change. scan_edge holds one row per scan per edge, so the
    comparison is a set difference: which edges the newer scan has that the older
    one did not, and which it lost. Everything is named; nothing is left as a
    delta the reader has to trust.

    Scans recorded before scan_edge existed have no rows here, and that is said
    rather than reported as "nothing changed" - which is what an empty set would
    otherwise mean.
    """
    con = db()
    try:
        ids = [r["scan_id"] for r in
               con.execute("SELECT scan_id FROM scan ORDER BY scan_id DESC LIMIT 2")]
        if len(ids) < 2:
            return text("only %d scan(s) in the store, so there is nothing to compare. "
                        "Run wt cycle twice." % len(ids))
        new_id = str(args.get("to") or ids[0])
        old_id = str(args.get("from") or ids[1])
        if new_id == old_id:
            return text("scan %s and scan %s are the same one. Pass from and to to "
                        "compare two specific scans." % (old_id, new_id))

        def has(scan_id):
            return {r["edge_id"] for r in con.execute(
                "SELECT edge_id FROM scan_edge WHERE scan_id = ?", (scan_id,))}

        old, new = has(old_id), has(new_id)
        if not old and not new:
            return text("neither scan %s nor scan %s recorded any edge rows. The store "
                        "started recording them per scan at scan %s, so anything older "
                        "can only be compared by total." % (old_id, new_id, MIN_SCAN))
        added = sorted(new - old)
        removed = sorted(old - new)
        kept = len(new & old)

        def name(eid):
            r = con.execute("SELECT src, dst, kind, certainty FROM edge WHERE edge_id = ?",
                            (eid,)).fetchone()
            if not r:
                return "%s  (no longer in the edge table)" % eid
            return "%s -%s-> %s  [%s]" % (r["src"], r["kind"], r["dst"], r["certainty"])

        out = ["scan %s -> scan %s" % (old_id, new_id),
               "  %d edge(s) in both" % kept,
               "  %d added, %d removed" % (len(added), len(removed)), ""]
        for eid in added[:15]:
            out.append("  + " + name(eid))
        if len(added) > 15:
            out.append("  + ... and %d more" % (len(added) - 15))
        for eid in removed[:15]:
            out.append("  - " + name(eid))
        if len(removed) > 15:
            out.append("  - ... and %d more" % (len(removed) - 15))
        if not added and not removed:
            out.append("  nothing moved between these two scans.")
        return text("\n".join(out))
    finally:
        con.close()


def _schema(props=None, required=None):
    return {"type": "object",
            "properties": props or {},
            "required": required or []}


STR = {"type": "string"}

TOOLS = [
    {"name": "dag_nodes",
     "description": "The node inventory: what programs and artifacts the store knows, "
                    "with machine, kind and how many edges each has.",
     "inputSchema": _schema({"machine": {"type": "string", "description": "ubuntu or windows"},
                              "kind": STR, "name": {"type": "string", "description": "substring"},
                              "limit": {"type": "integer"}}),
     "handler": node_inventory},
    {"name": "dag_edges",
     "description": "Query the edges. Every row carries certainty: declared means a "
                    "literal reference in a file, human means a person wrote it down, "
                    "inferred means matched by convention.",
     "inputSchema": _schema({"machine": {"type": "string", "description": "ubuntu or windows"},
                              "kind": STR,
                              "certainty": {"type": "string", "description": "declared, human or inferred"},
                              "src": {"type": "string", "description": "substring"},
                              "dst": {"type": "string", "description": "substring"},
                              "text": {"type": "string", "description": "substring over src, dst or evidence"},
                              "limit": {"type": "integer"}}),
     "handler": edge_query},
    {"name": "dag_node",
     "description": "One node and every edge it takes part in, both directions, with the "
                    "evidence for each.",
     "inputSchema": _schema({"name": STR}, ["name"]),
     "handler": one_node},
    {"name": "dag_pending",
     "description": "Questions this system is waiting on a person to answer, with the "
                    "reasoning behind the ones already settled.",
     "inputSchema": _schema({"status": {"type": "string", "description": "open or answered"}}),
     "handler": pending},
    {"name": "dag_runs",
     "description": "What the DAG runner executed, most recent first: how many steps, "
                    "how many passed.",
     "inputSchema": _schema({"limit": {"type": "integer"}}),
     "handler": runs},
    {"name": "dag_diff",
     "description": "What changed between two measurement runs. Defaults to the two most "
                    "recent. Compares the totals each scan recorded and says plainly what "
                    "it cannot tell you.",
     "inputSchema": _schema({"from": {"type": "integer", "description": "older scan_id"},
                              "to": {"type": "integer", "description": "newer scan_id"}}),
     "handler": diff},
    {"name": "dag_scans",
     "description": "What each measurement run recorded. Two runs with different edge "
                    "counts mean the graph changed between them.",
     "inputSchema": _schema({"limit": {"type": "integer"}}),
     "handler": scans},
]


def handle(msg):
    method = msg.get("method")
    mid = msg.get("id")

    if method in ("notifications/initialized", "notifications/cancelled"):
        return None

    # Same order and same shape as memory_mcp.py:146 and dot_mcp.py:147, which
    # is where this was copied from. An earlier draft of this comment claimed
    # those two did not answer initialize at all; they do, and the claim was
    # wrong because it was written from a grep for the string rather than from
    # reading the line.
    if method == "initialize":
        return {"jsonrpc": "2.0", "id": mid, "result": {
            "protocolVersion": PROTOCOL,
            "capabilities": {"tools": {}},
            "serverInfo": {"name": NAME, "version": VERSION},
            "instructions": ("Read-only access to the program DAG. An edge gets into the "
                             "graph through ~/whatisthis/edges.json, where both endpoints "
                             "are checked, and never through a tool call here.")}}

    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": mid, "result": {
            "tools": [{"name": t["name"], "description": t["description"],
                       "inputSchema": t["inputSchema"]} for t in TOOLS]}}

    if method == "tools/call":
        params = msg.get("params") or {}
        args = params.get("arguments") or {}
        for t in TOOLS:
            if params.get("name") == t["name"]:
                try:
                    return {"jsonrpc": "2.0", "id": mid, "result": t["handler"](args)}
                except Exception as exc:
                    return {"jsonrpc": "2.0", "id": mid,
                            "result": fail("%s: %s" % (type(exc).__name__, exc))}
        return {"jsonrpc": "2.0", "id": mid,
                "result": fail("no such tool: %s" % params.get("name"))}

    if method == "ping":
        return {"jsonrpc": "2.0", "id": mid, "result": {}}

    return {"jsonrpc": "2.0", "id": mid,
            "error": {"code": -32601, "message": "method not found: %s" % method}}


def main():
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except ValueError:
            continue
        reply = handle(msg)
        if reply is not None:
            sys.stdout.write(json.dumps(reply) + "\n")
            sys.stdout.flush()


if __name__ == "__main__":
    main()