# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.253266
"""Showcase sync: copy fresh deploy_out reports to pages/showcase.

Runs Daily 10:30 Bangkok (03:30 UTC) and on demand. It never rewrites the
hand-tuned examples/descriptions in catalog.json; it only refreshes the
catalog header (generated_at, per-category report timestamps, verdicts,
summary totals) and copies the per-category report JSONs plus media assets
so the portal Gallery/Lab always serve the latest pipeline output.
Idempotent: copy_file + JSON update. Human edits to examples stay.
"""
from __future__ import annotations
from zoneinfo import ZoneInfo

import datetime as dt
BANGKOK = ZoneInfo("Asia/Bangkok")
import json
import shutil
from pathlib import Path

from airflow.sdk import dag, task

PROJECT_ROOT = Path(__file__).resolve().parent.parent
SRC = PROJECT_ROOT / "deploy_out" / "showcase"
DST = PROJECT_ROOT / "pages" / "showcase"
CATALOG = DST / "catalog.json"

CAT_MAP = {
    "workflow_automation": ("workflow_automation", "report.json"),
    "ai": ("ai", "report.json"),
    "open_source": ("open_source", "report.json"),
    "developer_tool": ("developer_tool", "report.json"),
    "image": ("image", "image_report.json"),
    "audio": ("audio", "audio_report.json"),
    "3d": ("3d", "mesh_report.json"),
    "upskill": ("upskill", "report.json"),
    "work_atlas": ("work_atlas", "report.json"),
}
MEDIA = [
    ("image/source.png", "image/source.png"),
    ("image/thumb_320.png", "image/thumb_320.png"),
    ("image/thumb_160.png", "image/thumb_160.png"),
    ("image/thumb_80.png", "image/thumb_80.png"),
    # The animated frame the gallery shows. Published with the stills so the
    # page can play the motion the image pipeline produced.
    ("image/animation.gif", "image/animation.gif"),
    ("audio/tone_440hz.wav", "audio/tone_440hz.wav"),
    ("3d/torus.stl", "3d/torus.stl"),
    ("work_atlas/index.html", "work_atlas/index.html"),
]


@dag(
    dag_id="showcase_sync",
    schedule="30 10 * * *",
    start_date=dt.datetime(2026, 1, 1, tzinfo=BANGKOK),
    catchup=False,
    max_active_runs=1,
    tags=["showcase", "sync"],
    default_args={"owner": "whatisthis", "retries": 0},
)
def showcase_sync() -> None:

    @task
    def sync_reports() -> dict:
        copied = []
        missing = []
        for src_sub, fname in CAT_MAP.values():
            src = SRC / src_sub / fname
            dst = DST / src_sub / fname
            if src.exists():
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(src, dst)
                copied.append(f"{src_sub}/{fname}")
            else:
                missing.append(f"{src_sub}/{fname}")
        for src_rel, dst_rel in MEDIA:
            src = SRC / src_rel
            dst = DST / dst_rel
            if src.exists():
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(src, dst)
                copied.append(dst_rel)
        return {"copied": copied, "missing": missing}

    @task
    def refresh_catalog(sync: dict) -> dict:
        if not CATALOG.exists():
            DST.mkdir(parents=True, exist_ok=True)
            cats = [{"key": slug, "slug": slug, "dag_id": "showcase_sync",
                     "report_exists": False, "ok": False, "examples": []}
                    for slug in CAT_MAP]
            CATALOG.write_text(json.dumps({"schema_version": "1.2", "title": "Showcase catalog (auto-seeded)",
                                           "generated_at": None, "categories": cats,
                                           "summary": {"total": len(cats), "ok": 0, "missing": len(cats),
                                                       "examples_total": 0}},
                                          indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        cat = json.loads(CATALOG.read_text(encoding="utf-8"))
        now = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
        cats = cat.get("categories", [])
        ok = 0
        for entry in cats:
            slug = entry.get("slug")
            pair = CAT_MAP.get(slug)
            if not pair:
                continue
            rep = DST / pair[0] / pair[1]
            exists = rep.exists()
            entry["report_exists"] = exists
            if exists:
                try:
                    rep_json = json.loads(rep.read_text(encoding="utf-8"))
                    entry["generated_at"] = rep_json.get("generated_at", entry.get("generated_at"))
                    entry["verdict"] = rep_json.get("verdict", entry.get("verdict"))
                    entry["ok"] = rep_json.get("verdict") == "ok"
                except Exception:
                    entry["ok"] = False
            if entry.get("ok"):
                ok += 1
        cat["generated_at"] = now
        total = len(cats)
        examples_total = sum(len(c.get("examples") or []) for c in cats)
        cat["summary"] = {"total": total, "ok": ok, "missing": total - ok, "examples_total": examples_total}
        (DST / "sync_status.json").write_text(
            json.dumps({"generated_at": now, "copied": sync.get("copied", []),
                        "missing": sync.get("missing", []), "ok": ok, "total": total},
                       indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
        CATALOG.write_text(json.dumps(cat, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        return {"ok": ok, "total": total, "examples_total": examples_total}

    s = sync_reports()
    refresh_catalog(s)


showcase_sync()

