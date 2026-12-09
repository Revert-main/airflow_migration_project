# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.254393
"""Workflow Automation showcase: model a task graph, validate, compute metrics.

Pure stdlib - no external services. Builds a small workflow graph (nodes/edges),
verifies it is a DAG (no cycles) via Kahn topological sort, computes levels,
critical-path length (by weight), and fan-in/fan-out stats, then writes a real
report. Daily 09:00 Bangkok (02:00 UTC); manual Run also available via the showcase.
"""
from __future__ import annotations
from zoneinfo import ZoneInfo

__version__ = "1.0.0"

import datetime
BANGKOK = ZoneInfo("Asia/Bangkok")
import json
from collections import defaultdict, deque
from pathlib import Path

from airflow.sdk import dag, task

from tool_lifecycle_support.io_contract import make_output, render_display

PROJECT_ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = PROJECT_ROOT / "deploy_out" / "showcase" / "workflow_automation"
SLUG = "workflow_automation"
TITLE = "Workflow Automation"

# A representative automation graph (id, label, weight_seconds)
NODES = [
    {"id": "ingest", "label": "Ingest", "w": 5},
    {"id": "validate", "label": "Validate", "w": 3},
    {"id": "transform", "label": "Transform", "w": 8},
    {"id": "enrich", "label": "Enrich", "w": 4},
    {"id": "branch", "label": "Branch", "w": 1},
    {"id": "publish_a", "label": "Publish A", "w": 2},
    {"id": "publish_b", "label": "Publish B", "w": 2},
    {"id": "notify", "label": "Notify", "w": 1},
]
EDGES = [
    ("ingest", "validate"), ("validate", "transform"), ("validate", "enrich"),
    ("transform", "branch"), ("enrich", "branch"),
    ("branch", "publish_a"), ("branch", "publish_b"), ("publish_a", "notify"), ("publish_b", "notify"),
]


def _topo(nodes, edges):
    ids = [n["id"] for n in nodes]
    indeg = {i: 0 for i in ids}
    adj = {i: [] for i in ids}
    for a, b in edges:
        if a in adj and b in indeg:
            adj[a].append(b); indeg[b] += 1
    q = deque([i for i, d in indeg.items() if d == 0])
    order = []
    while q:
        n = q.popleft(); order.append(n)
        for m in adj[n]:
            indeg[m] -= 1
            if indeg[m] == 0:
                q.append(m)
    return order, len(order) == len(ids)


def _levels(order, edges):
    pred = defaultdict(list)
    for a, b in edges:
        pred[b].append(a)
    lvl = {}
    for n in order:
        lvl[n] = 0 if not pred[n] else 1 + max(lvl[p] for p in pred[n])
    return lvl


def _critical_path(nodes, order, edges):
    w = {n["id"]: int(n.get("w", 1)) for n in nodes}
    pred = defaultdict(list)
    for a, b in edges:
        pred[b].append(a)
    dist = {n: w.get(n, 1) for n in order}
    back = {}
    for n in order:
        best, src = w.get(n, 1), None
        for p in pred[n]:
            cand = dist[p] + w.get(n, 1)
            if cand > best:
                best, src = cand, p
        dist[n], back[n] = best, src
    end = max(order, key=lambda n: dist[n]) if order else None
    path = []
    cur = end
    while cur:
        path.append(cur); cur = back.get(cur)
    path.reverse()
    return {"length_weight": dist.get(end, 0), "node_ids": path}


@dag(
    dag_id="showcase_workflow_automation",
    schedule="0 9 * * *",
    start_date=datetime.datetime(2026, 1, 1, tzinfo=BANGKOK),
    catchup=False,
    max_active_runs=1,
    tags=["showcase", "workflow-automation"],
    default_args={"owner": "sarah_ai", "retries": 0},
    doc_md=f"""## showcase_workflow_automation
{TITLE} category example. Models a workflow graph, proves it is acyclic via
topological sort, computes levels + critical path + fan-in/out, and writes
`deploy_out/showcase/{SLUG}/report.json`. Pure stdlib, Daily 09:00 Bangkok (02:00 UTC); manual Run also available.
""",
)
def showcase_workflow_automation():
    @task
    def build_graph() -> dict:
        return {"nodes": NODES, "edges": [{"from": a, "to": b} for a, b in EDGES]}

    @task
    def analyze(graph: dict) -> dict:
        order, is_dag = _topo(NODES, EDGES)
        if not is_dag:
            raise RuntimeError("workflow graph contains a cycle")
        lvl = _levels(order, EDGES)
        fan_out = defaultdict(int); fan_in = defaultdict(int)
        for a, b in EDGES:
            fan_out[a] += 1; fan_in[b] += 1
        cp = _critical_path(NODES, order, EDGES)
        return {
            "is_dag": is_dag,
            "topological_order": order,
            "levels": lvl,
            "level_count": (max(lvl.values()) + 1) if lvl else 0,
            "critical_path": cp,
            "max_fan_out": max(fan_out.values()) if fan_out else 0,
            "max_fan_in": max(fan_in.values()) if fan_in else 0,
            "node_count": len(NODES),
            "edge_count": len(EDGES),
        }

    @task
    def write_report(graph: dict, analysis: dict) -> dict:
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        report = {
            "schema_version": "1.0",
            "category": TITLE,
            "slug": SLUG,
            "dag_id": "showcase_workflow_automation",
            "generated_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
            "verdict": "ok" if analysis["is_dag"] else "fail",
            "graph": graph,
            "analysis": analysis,
            "tool_version": __version__,
        }
        p = OUT_DIR / "report.json"
        p.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        io = make_output(report.get("dag_id","showcase_workflow_automation"), {"verdict": report.get("verdict"), "path": str(p)}, ok=(report.get("verdict")=="ok"), version=__version__, artifacts=[{"path": str(p), "type": "json"}], display_hints={"modes": ["json","text","markdown"]})
        print(render_display(io, "text"))
        print(f"report -> {p}")
        return {"path": str(p), "verdict": report["verdict"], "nodes": analysis["node_count"]}

    write_report(build_graph(), analyze(build_graph()))


showcase_workflow_automation()



