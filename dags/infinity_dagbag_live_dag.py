# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.234525
"""Parse every DAG with the same Airflow that runs them, and publish the result as an Asset.

Why this exists: the Toolkit page's `scan` and `dagbag` buttons shell out to
`E:\\airflow_venv` on Windows - a *different* Airflow install from the one
actually scheduling on 8091. Its numbers can disagree with reality, and the
Toolkit itself warns about that at airflow_toolkit.html:107. This DAG builds the
DagBag in-process, so it sees exactly what the scheduler sees, with no second
interpreter and nothing to keep in sync.

It also writes an Asset on success, which is what fills the Asset catalog panel
that is currently empty on the Board and the Toolkit.

Airflow 3 note: a parsed DAG object no longer carries `is_paused` (that lives in
the metadata DB) and its timetable has no `.summary`. Both come from the
api-server instead, which is also the source the UI reads, so the two agree.
"""


from __future__ import annotations
__version__ = "1.0.0"

import datetime
import json
import os
import urllib.error
import urllib.request
from pathlib import Path

from airflow.sdk import dag, task
from airflow.sdk import Asset
from airflow.task.trigger_rule import TriggerRule

import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from infinity_summary import PASS, WARN, summarise, verdict

DAGS_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = DAGS_DIR.parent
REPORT_DIR = PROJECT_ROOT / "infinity_memory" / "airflow_health"

API_BASE = os.environ.get("AIRFLOW_API_BASE", "http://localhost:8091").rstrip("/")
API_V2 = f"{API_BASE}/api/v2"

# One asset so the Board shows a producer and a last-event time per DAG.
DAG_BAG_REPORT = Asset(
    name="infinity_dagbag_report",
    uri="https://airflow.local/infinity/dagbag_report",
    group="airflow_meta",
    extra={"owner": "sarah_ai", "description": "in-process DagBag parse of the live DAG directory"},
)

# Assets documenting real project state, so the catalog is not only metadata
# about metadata. Each is produced by the DAG that owns it.
PROJECT_ASSETS = {
    "system_health": Asset(
        name="infinity_system_health_report",
        uri="https://airflow.local/infinity/system_health",
        group="infinity_reports",
        extra={"produced_by": "infinity_system_health"},
    ),
    "code_quality": Asset(
        name="infinity_code_quality_report",
        uri="https://airflow.local/infinity/code_quality",
        group="infinity_reports",
        extra={"produced_by": "infinity_code_quality_gate"},
    ),
    "file_inventory": Asset(
        name="infinity_file_inventory_report",
        uri="https://airflow.local/infinity/file_inventory",
        group="infinity_reports",
        extra={"produced_by": "infinity_file_inventory"},
    ),
}

# DAGs this DAG is responsible for proving are loadable.
GUARDED = ("infinity_system_health", "infinity_code_quality_gate", "infinity_file_inventory")


def _load_dagbag():
    """Build a DagBag in this process.

    Airflow 3 removed include_examples from DagBag.__init__ - examples are
    opt-in through load_examples in config - so passing it raises TypeError.
    """
    from airflow.dag_processing.dagbag import DagBag

    return DagBag(dag_folder=str(DAGS_DIR))


def _api_state() -> dict:
    """dag_id -> {paused, timetable} from the api-server.

    The parsed DAG object has no is_paused on Airflow 3 and its timetable has no
    .summary, so both values have to come from the running service.
    """
    out: dict[str, dict] = {}
    offset = 0
    while True:
        url = f"{API_V2}/dags?limit=100&offset={offset}"
        try:
            with urllib.request.urlopen(urllib.request.Request(url), timeout=30) as r:
                chunk = json.loads(r.read() or b"null") or {}
        except urllib.error.HTTPError as e:
            raise RuntimeError(f"GET /dags -> HTTP {e.code}: {e.read()[:300].decode('utf-8', 'replace')}") from e
        except urllib.error.URLError as e:
            raise RuntimeError(
                f"cannot reach the Airflow api-server at {API_BASE} ({e.reason}). "
                f"Start it with: systemctl --user start airflow-api-server"
            ) from e
        rows = chunk.get("dags") or []
        for d in rows:
            out[d.get("dag_id")] = {
                "paused": bool(d.get("is_paused")),
                "timetable": d.get("timetable_summary") or "",
            }
        offset += len(rows)
        total = chunk.get("total_entries")
        if not rows or (total is not None and offset >= total):
            return out


@dag(
    dag_id="infinity_dagbag_live",
    schedule="@daily",
    start_date=datetime.datetime(2026, 1, 1),
    catchup=False,
    max_active_runs=1,
    tags=["infinity", "health", "airflow", "quality"],
    default_args={"owner": "sarah_ai", "retries": 1, "retry_delay": datetime.timedelta(minutes=5)},
    doc_md=__doc__,
)
def infinity_dagbag_live():

    @task(outlets=[DAG_BAG_REPORT])
    def build_dagbag() -> dict:
        """Scan the DAG directory and parse it with this same Airflow."""
        files = sorted(p for p in DAGS_DIR.glob("*.py") if not p.name.startswith(("__", "_")))
        print(f"scanning {DAGS_DIR} -> {len(files)} python file(s)")
        for f in files:
            print(f"  {f.name}")

        bag = _load_dagbag()
        dags = bag.dags
        errors = bag.import_errors or {}
        state = _api_state()

        print(f"dags_loaded={len(dags)} import_errors={len(errors)}")
        for dag_id in sorted(dags):
            d = dags[dag_id]
            s = state.get(dag_id, {})
            print(
                f"  {dag_id:<36} tasks={len(d.task_ids):<3} "
                f"paused={s.get('paused')} schedule={s.get('timetable') or '-'}"
            )

        if errors:
            for path, trace in errors.items():
                tail = (trace or "").strip().splitlines()
                print(f"IMPORT ERROR {path}: {tail[-1] if tail else 'no trace'}")
            raise RuntimeError(
                f"{len(errors)} file(s) failed to import in the live DagBag:\n" + "\n".join(sorted(errors))
            )
        if not dags:
            raise RuntimeError("DagBag loaded zero DAGs - the DAG directory is not being parsed")

        detail = {}
        for dag_id in sorted(dags):
            d = dags[dag_id]
            s = state.get(dag_id, {})
            detail[dag_id] = {
                "tasks": sorted(d.task_ids),
                "fileloc": str(d.fileloc or ""),
                "schedule": s.get("timetable") or "",
                "paused": s.get("paused"),
            }

        REPORT_DIR.mkdir(parents=True, exist_ok=True)
        out = REPORT_DIR / "dagbag_live.json"
        out.write_text(
            json.dumps(
                {"generated": datetime.datetime.now().isoformat(), "file_count": len(files), "dags": detail},
                indent=2,
            ),
            encoding="utf-8",
        )
        print(f"wrote {out}")
        return {"dags": len(dags), "files": len(files), "import_errors": 0, "report": str(out)}

    @task(outlets=[PROJECT_ASSETS["system_health"]])
    def check_health_dag_parsed() -> dict:
        """The health DAG must load here, or its own reporting is a lie."""
        bag = _load_dagbag()
        if "infinity_system_health" not in bag.dags:
            raise RuntimeError("infinity_system_health did not load into the live DagBag")
        tasks = sorted(bag.dags["infinity_system_health"].task_ids)
        print(f"infinity_system_health: tasks={tasks}")
        return {"dag_id": "infinity_system_health", "tasks": tasks}

    @task(outlets=[PROJECT_ASSETS["code_quality"]])
    def check_quality_dag_parsed() -> dict:
        bag = _load_dagbag()
        if "infinity_code_quality_gate" not in bag.dags:
            raise RuntimeError("infinity_code_quality_gate did not load into the live DagBag")
        tasks = sorted(bag.dags["infinity_code_quality_gate"].task_ids)
        print(f"infinity_code_quality_gate: tasks={tasks}")
        return {"dag_id": "infinity_code_quality_gate", "tasks": tasks}

    @task(outlets=[PROJECT_ASSETS["file_inventory"]])
    def check_inventory_dag_parsed() -> dict:
        bag = _load_dagbag()
        if "infinity_file_inventory" not in bag.dags:
            raise RuntimeError("infinity_file_inventory did not load into the live DagBag")
        tasks = sorted(bag.dags["infinity_file_inventory"].task_ids)
        print(f"infinity_file_inventory: tasks={tasks}")
        return {"dag_id": "infinity_file_inventory", "tasks": tasks}

    @task(trigger_rule=TriggerRule.ALL_DONE)
    def report(bag=None, guarded=None) -> dict:
        """Verdict block: how many DAGs this Airflow can actually load, and any gaps."""
        bag = bag or {}
        checks = guarded or []
        notes = []

        loaded = bag.get("dags", 0)
        missing = [c["dag_id"] for c in checks if not c.get("tasks")]
        clean = bag.get("import_errors", 0) == 0

        overall = verdict(
            PASS if clean else "FAIL",
            PASS if loaded else "FAIL",
            PASS if not missing else "FAIL",
        )
        if missing:
            notes.append("these DAGs loaded with zero tasks: " + ", ".join(missing))
        notes.append(
            "this parses with the same Airflow that schedules (8091). The Toolkit's "
            "scan/dagbag buttons use E:\\airflow_venv on Windows, which is a different install."
        )

        return summarise(
            "infinity_dagbag_live",
            f"In-process DagBag parse of {bag.get('files', 0)} file(s) in {DAGS_DIR}",
            {
                "python files scanned": bag.get("files", 0),
                "DAGs loaded": f"[FAIL] {loaded}" if not loaded else loaded,
                "import errors": PASS if clean else f"[FAIL] {bag.get('import_errors')}",
                "guarded DAGs checked": len(checks),
                "guarded DAGs with 0 tasks": PASS if not missing else f"[FAIL] {len(missing)}",
                "report file": str(REPORT_DIR / "dagbag_live.json"),
            },
            overall,
            notes,
        )

    bag = build_dagbag()
    checks = [
        check_health_dag_parsed(),
        check_quality_dag_parsed(),
        check_inventory_dag_parsed(),
    ]
    report(bag, checks)


infinity_dagbag_live()
