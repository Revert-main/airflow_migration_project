"""Write the action catalog to disk, so the tools are discoverable offline.

registry.describe() only exists inside a task log. Writing it under
infinity_memory/airflow_health/actions/ means the catalog can be read without
starting an Airflow task, and it doubles as the check that discovery works from
the Celery worker rather than only from a parse.

Paused like the runner: this is an inspection tool, not a schedule.
"""

from __future__ import annotations

import datetime
import json
import sys
from pathlib import Path

from airflow.decorators import dag, task

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT / "plugins"))

from infinity_actions import registry  # noqa: E402
from infinity_summary import FAIL, PASS, WARN, summarise, verdict  # noqa: E402

CATALOG_DIR = PROJECT_ROOT / "infinity_memory" / "airflow_health" / "actions"


@dag(
    dag_id="infinity_action_catalog",
    start_date=datetime.datetime(2026, 1, 1),
    schedule="0 7 * * *",
    catchup=False,
    tags=["infinity", "actions", "catalog"],
    is_paused_upon_creation=True,
    default_args={"owner": "sarah_ai", "retries": 0},
    doc_md=__doc__,
)
def infinity_action_catalog():

    @task
    def write_catalog() -> dict:
        """Serialise the registry to actions/catalog.json and summarise it."""
        CATALOG_DIR.mkdir(parents=True, exist_ok=True)
        cat = registry.describe()

        overall = verdict(FAIL if cat["import_errors"] else PASS)
        summarise(
            dag_id="infinity_action_catalog",
            headline=f"{cat['count']} action(s) registered",
            rows={
                "actions": ", ".join(a["name"] for a in cat["actions"]),
                "import errors": len(cat["import_errors"]),
            },
            overall=overall,
            notes=list(cat["import_errors"]),
        )

        payload = dict(cat)
        payload["generated"] = datetime.datetime.now().isoformat()
        out = CATALOG_DIR / "catalog.json"
        out.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        print(f"catalog written: {out}")
        return payload

    write_catalog()


infinity_action_catalog()