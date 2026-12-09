# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.253824
"""Upskill Program showcase: a real step-model learning program with gates.

Pure stdlib. Defines an upskill program as an explicit STEP MODEL (ordered
levels with objectives, competencies, activities, evidence, and a pass gate),
validates progression (no gaps, gates defined, competencies covered), computes
program metrics (hours, step count, coverage), and writes a structured report
that shows the full step model. Daily 09:00 Bangkok (02:00 UTC); manual Run also available.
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
OUT_DIR = PROJECT_ROOT / "deploy_out" / "showcase" / "upskill"
SLUG = "upskill"
TITLE = "Upskill Program"
DAG_ID = "showcase_upskill_program"

# The STEP MODEL (source of truth for the program)
STEP_MODEL = [
    {
        "step": 1,
        "id": "foundations",
        "name": "Foundations",
        "goal": "Understand core concepts, safety, and the tool landscape.",
        "duration_hours": 6,
        "competencies": ["concepts", "safety", "tool-awareness"],
        "activities": [
            "Read core docs and glossary",
            "Map the system: data, DAGs, services, files",
            "Safety drill: read-before-change, no destructive ops without consent",
        ],
        "evidence": ["quiz >= 80%", "system map note"],
        "gate": {"type": "assessment", "name": "Foundations Check", "pass_rule": "quiz>=80 and map submitted"},
    },
    {
        "step": 2,
        "id": "practice",
        "name": "Guided Practice",
        "goal": "Apply skills on small, real tasks with feedback.",
        "duration_hours": 10,
        "competencies": ["read-code", "run-checks", "reporting"],
        "activities": [
            "Trace a DAG and explain its tasks/I/O",
            "Run a safe check and interpret the report",
            "Write a factual status report with sources",
        ],
        "evidence": ["completed exercise log", "reviewed report"],
        "gate": {"type": "review", "name": "Practice Review", "pass_rule": ">=2 exercises verified"},
    },
    {
        "step": 3,
        "id": "build",
        "name": "Build",
        "goal": "Deliver a small, real feature end-to-end.",
        "duration_hours": 14,
        "competencies": ["implement", "test", "io-contract"],
        "activities": [
            "Implement a scoped change (additive, tested)",
            "Add/verify I-O/display contract and version",
            "Compile, run, and validate outputs",
        ],
        "evidence": ["working change + passing check", "artifact/report produced"],
        "gate": {"type": "demo", "name": "Build Demo", "pass_rule": "feature runs and report is ok"},
    },
    {
        "step": 4,
        "id": "validate",
        "name": "Validate & Operate",
        "goal": "Prove reliability, observe, and handle failure safely.",
        "duration_hours": 8,
        "competencies": ["verification", "observability", "safe-recovery"],
        "activities": [
            "Verify import/parse/health; read metrics & logs",
            "Diagnose a known failure signature and recover safely",
            "Document runbook notes and rollback awareness",
        ],
        "evidence": ["verification record", "runbook note"],
        "gate": {"type": "assessment", "name": "Ops Validation", "pass_rule": "health verified and issue resolved/triaged"},
    },
    {
        "step": 5,
        "id": "mentor",
        "name": "Mentor & Scale",
        "goal": "Multiply impact by teaching, templating, and improving the program.",
        "duration_hours": 6,
        "competencies": ["mentoring", "documentation", "continuous-improvement"],
        "activities": [
            "Mentor one learner through a step with feedback",
            "Publish a reusable template/checklist",
            "Review metrics and propose one improvement",
        ],
        "evidence": ["mentoring note", "template merged/proposed", "improvement logged"],
        "gate": {"type": "signoff", "name": "Mentor Sign-off", "pass_rule": "mentor evidence + improvement recorded"},
    },
]


@dag(
    dag_id=DAG_ID,
    schedule="0 9 * * *",
    start_date=datetime.datetime(2026, 1, 1, tzinfo=BANGKOK),
    catchup=False,
    max_active_runs=1,
    tags=["showcase", "upskill", "learning", "step-model"],
    default_args={"owner": "sarah_ai", "retries": 0},
    doc_md=f"""## {DAG_ID}
{TITLE} category example. Defines and validates an explicit STEP MODEL
(Foundations -> Guided Practice -> Build -> Validate & Operate -> Mentor & Scale),
each with goal, competencies, activities, evidence, and a pass gate. Computes
program metrics and writes `deploy_out/showcase/{SLUG}/report.json` showing the
full step model. Pure stdlib, Daily 09:00 Bangkok (02:00 UTC); manual Run also available.
""",
)
def showcase_upskill_program():
    @task
    def build_step_model() -> dict:
        # normalize and attach progression links
        steps = []
        prev = None
        for s in STEP_MODEL:
            row = dict(s)
            row["prerequisite_step"] = prev
            row["gate_defined"] = bool(row.get("gate") and row["gate"].get("pass_rule"))
            steps.append(row)
            prev = row["step"]
        return {"program": "Upskill Program (Showcase)", "version": __version__, "steps": steps}

    @task
    def validate_and_metrics(model: dict) -> dict:
        steps = model["steps"]
        nums = [s["step"] for s in steps]
        contiguous = nums == list(range(1, len(nums) + 1))
        gates_ok = all(s["gate_defined"] for s in steps)
        has_activities = all(len(s.get("activities", [])) >= 1 for s in steps)
        has_comp = all(len(s.get("competencies", [])) >= 1 for s in steps)
        total_hours = sum(int(s.get("duration_hours", 0)) for s in steps)
        competencies = sorted({c for s in steps for c in s.get("competencies", [])})
        issues = []
        if not contiguous:
            issues.append("step numbers not contiguous from 1")
        if not gates_ok:
            issues.append("one or more steps missing a pass gate")
        if not has_activities:
            issues.append("a step has no activities")
        if not has_comp:
            issues.append("a step has no competencies")
        verdict = "ok" if not issues else "fail"
        return {
            "verdict": verdict,
            "issues": issues,
            "step_count": len(steps),
            "total_hours": total_hours,
            "competency_count": len(competencies),
            "competencies": competencies,
            "gates_defined": gates_ok,
            "progression_contiguous": contiguous,
        }

    @task
    def write_report(model: dict, metrics: dict) -> dict:
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        # render a compact step-model view (text) for quick display
        lines = ["STEP MODEL: Upskill Program", "=" * 30]
        for s in model["steps"]:
            lines.append(f"Step {s['step']}: {s['name']} ({s['duration_hours']}h) [gate: {s['gate']['name']}]")
            lines.append(f"  goal: {s['goal']}")
            lines.append(f"  competencies: {', '.join(s['competencies'])}")
            lines.append(f"  pass: {s['gate']['pass_rule']}")
        step_model_text = "\n".join(lines)
        report = {
            "schema_version": "1.0",
            "category": TITLE,
            "slug": SLUG,
            "dag_id": DAG_ID,
            "generated_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
            "verdict": metrics["verdict"],
            "step_model": model,
            "metrics": metrics,
            "step_model_text": step_model_text,
            "tool_version": __version__,
        }
        p = OUT_DIR / "report.json"
        p.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        io = make_output(DAG_ID, {"verdict": report["verdict"], "path": str(p), "steps": metrics["step_count"], "hours": metrics["total_hours"]},
                         ok=(report["verdict"] == "ok"), version=__version__, artifacts=[{"path": str(p), "type": "json"}],
                         display_hints={"modes": ["json", "text", "markdown"]})
        print(render_display(io, "text"))
        print(step_model_text)
        print(f"report -> {p}")
        return {"path": str(p), "verdict": report["verdict"], "steps": metrics["step_count"]}

    m = build_step_model()
    write_report(m, validate_and_metrics(m))


showcase_upskill_program()



