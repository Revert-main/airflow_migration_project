# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.252443
"""Open Source showcase: inventory open-source components and license markers.

Pure stdlib. Scans real project files (package.json deps, requirements markers,
and known component files present in this repo) to produce an evidence-based
inventory report. Read-only; no network. Daily 09:00 Bangkok (02:00 UTC); manual Run also available via the showcase.
"""
from __future__ import annotations
from zoneinfo import ZoneInfo

__version__ = "1.0.0"

import datetime
BANGKOK = ZoneInfo("Asia/Bangkok")
import json
from pathlib import Path

from airflow.sdk import dag, task

from tool_lifecycle_support.io_contract import make_output, render_display

PROJECT_ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = PROJECT_ROOT / "deploy_out" / "showcase" / "open_source"
SLUG = "open_source"
TITLE = "Open Source"

KNOWN_COMPONENTS = [
    {"name": "Apache Airflow", "kind": "orchestrator", "evidence": "airflow/airflow.cfg", "license_hint": "Apache-2.0"},
    {"name": "React Flow (reference category)", "kind": "ui-library", "evidence": "pages/airflow_showcase.html", "license_hint": "MIT (reference)"},
    {"name": "FFmpeg", "kind": "media-tool", "evidence": "dags/showcase_image_pipeline.py", "license_hint": "LGPL/GPL (build-dependent)"},
    {"name": "Python stdlib", "kind": "runtime", "evidence": "dags/tool_lifecycle.py", "license_hint": "PSF"},
]


def _read_json(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return None


@dag(
    dag_id="showcase_open_source",
    schedule="0 9 * * *",
    start_date=datetime.datetime(2026, 1, 1, tzinfo=BANGKOK),
    catchup=False,
    max_active_runs=1,
    tags=["showcase", "open-source"],
    default_args={"owner": "sarah_ai", "retries": 0},
    doc_md=f"""## showcase_open_source
{TITLE} category example. Evidence-based inventory: checks known components by
file presence, reads package.json deps (if present), and writes a report to
`deploy_out/showcase/{SLUG}/report.json`. Read-only, pure stdlib, Daily 09:00 Bangkok (02:00 UTC); manual Run also available.
""",
)
def showcase_open_source():
    @task
    def inventory_components() -> dict:
        rows = []
        for c in KNOWN_COMPONENTS:
            ev = PROJECT_ROOT / c["evidence"]
            rows.append({
                "name": c["name"],
                "kind": c["kind"],
                "license_hint": c["license_hint"],
                "evidence": c["evidence"],
                "present": ev.exists(),
            })
        pkg = _read_json(PROJECT_ROOT / "package.json") or _read_json(PROJECT_ROOT / "chocolate_server" / "package.json")
        deps = []
        if isinstance(pkg, dict):
            for section in ("dependencies", "devDependencies"):
                d = pkg.get(section) or {}
                if isinstance(d, dict):
                    for k, v in list(d.items())[:60]:
                        deps.append({"name": k, "version": v, "section": section})
        return {
            "components": rows,
            "present_count": sum(1 for r in rows if r["present"]),
            "component_count": len(rows),
            "package_dependencies_sampled": deps,
            "package_dependency_count": len(deps),
        }

    @task
    def write_report(inv: dict) -> dict:
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        verdict = "ok" if inv["present_count"] >= 1 else "warn"
        report = {
            "schema_version": "1.0",
            "category": TITLE,
            "slug": SLUG,
            "dag_id": "showcase_open_source",
            "generated_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
            "verdict": verdict,
            "inventory": inv,
            "tool_version": __version__,
            "notes": "License hints are labels for review, not legal advice. Inventory is evidence-based (file presence / manifests read).",
        }
        p = OUT_DIR / "report.json"
        p.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        io = make_output(report.get("dag_id","showcase_open_source"), {"verdict": report.get("verdict"), "path": str(p)}, ok=(report.get("verdict")=="ok"), version=__version__, artifacts=[{"path": str(p), "type": "json"}], display_hints={"modes": ["json","text","markdown"]})
        print(render_display(io, "text"))
        print(f"report -> {p}")
        return {"path": str(p), "verdict": verdict, "components_present": inv["present_count"]}

    write_report(inventory_components())


showcase_open_source()



