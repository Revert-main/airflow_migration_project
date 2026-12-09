# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.247839
"""AI showcase: deterministic local text analysis pipeline (offline, no model calls).

Pure stdlib. Runs a small, real "inference-style" pipeline over sample inputs:
tokenize -> feature extraction (length/term signals) -> rule-based scoring/ranking
-> evaluation summary. Produces latency/throughput metrics and a structured report.
Honest and fully reproducible on this machine (no network, no external model).
"""
from __future__ import annotations
from zoneinfo import ZoneInfo

__version__ = "1.0.0"

import datetime
BANGKOK = ZoneInfo("Asia/Bangkok")
import json
import math
import re
import time
from pathlib import Path

from airflow.sdk import dag, task

from tool_lifecycle_support.io_contract import make_output, render_display

PROJECT_ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = PROJECT_ROOT / "deploy_out" / "showcase" / "ai"
SLUG = "ai"
TITLE = "AI"

SAMPLES = [
    {"id": "s1", "text": "Airflow DAG schedules a reliable workflow automation pipeline."},
    {"id": "s2", "text": "A critical failure needs an urgent fix and a rollback plan."},
    {"id": "s3", "text": "The developer tool improves build speed and code quality."},
    {"id": "s4", "text": "Open source components require license and security review."},
    {"id": "s5", "text": "Image audio and 3D media assets render in the showcase."},
]
POSITIVE = {"reliable", "improves", "quality", "speed", "success", "render"}
RISK = {"critical", "failure", "urgent", "rollback", "security", "risk"}


def _tokenize(text: str):
    return re.findall(r"[a-z0-9]+", text.lower())


def _score(tokens):
    pos = sum(1 for t in tokens if t in POSITIVE)
    risk = sum(1 for t in tokens if t in RISK)
    raw = pos - risk + 0.1 * len(tokens)
    conf = 1 / (1 + math.exp(-raw))  # sigmoid -> (0,1)
    label = "positive" if pos > risk else ("risk" if risk > pos else "neutral")
    return {"label": label, "confidence": round(conf, 4), "pos_hits": pos, "risk_hits": risk}


@dag(
    dag_id="showcase_ai_pipeline",
    schedule="0 9 * * *",
    start_date=datetime.datetime(2026, 1, 1, tzinfo=BANGKOK),
    catchup=False,
    max_active_runs=1,
    tags=["showcase", "ai"],
    default_args={"owner": "sarah_ai", "retries": 0},
    doc_md=f"""## showcase_ai_pipeline
{TITLE} category example. Deterministic, offline local pipeline: tokenize sample
texts, extract features, score/rank with a transparent rule-based model, and
report metrics/latency. No network, no external model calls.
Writes `deploy_out/showcase/{SLUG}/report.json`. Daily 09:00 Bangkok (02:00 UTC); manual Run also available.
""",
)
def showcase_ai_pipeline():
    @task
    def run_inference() -> dict:
        t0 = time.perf_counter()
        rows = []
        for s in SAMPLES:
            ts = time.perf_counter()
            toks = _tokenize(s["text"])
            sc = _score(toks)
            rows.append({
                "id": s["id"],
                "tokens": len(toks),
                "label": sc["label"],
                "confidence": sc["confidence"],
                "pos_hits": sc["pos_hits"],
                "risk_hits": sc["risk_hits"],
                "latency_ms": round((time.perf_counter() - ts) * 1000, 3),
            })
        rows.sort(key=lambda r: r["confidence"], reverse=True)
        total_ms = (time.perf_counter() - t0) * 1000
        dist = {}
        for r in rows:
            dist[r["label"]] = dist.get(r["label"], 0) + 1
        return {
            "engine": "local-rule-v1 (deterministic, offline)",
            "sample_count": len(rows),
            "label_distribution": dist,
            "avg_latency_ms": round(sum(r["latency_ms"] for r in rows) / len(rows), 3),
            "total_ms": round(total_ms, 3),
            "throughput_items_per_s": round(len(rows) / (total_ms / 1000), 2) if total_ms else None,
            "ranked": rows,
        }

    @task
    def write_report(result: dict) -> dict:
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        if result["sample_count"] < 1 or result["avg_latency_ms"] < 0:
            raise RuntimeError("invalid inference result")
        report = {
            "schema_version": "1.0",
            "category": TITLE,
            "slug": SLUG,
            "dag_id": "showcase_ai_pipeline",
            "generated_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
            "verdict": "ok",
            "result": result,
            "tool_version": __version__,
            "notes": "Offline deterministic demo (no external model/network). Swap engine with a real model behind the same I/O contract when available.",
        }
        p = OUT_DIR / "report.json"
        p.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        io = make_output(report.get("dag_id","showcase_ai_pipeline"), {"verdict": report.get("verdict"), "path": str(p)}, ok=(report.get("verdict")=="ok"), version=__version__, artifacts=[{"path": str(p), "type": "json"}], display_hints={"modes": ["json","text","markdown"]})
        print(render_display(io, "text"))
        print(f"report -> {p}")
        return {"path": str(p), "verdict": "ok", "samples": result["sample_count"]}

    write_report(run_inference())


showcase_ai_pipeline()



