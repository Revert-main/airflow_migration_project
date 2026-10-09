"""Runner DAG: one DAG that calls any registered action by name.

This is the entry point for the actions system. The existing 23 DAGs are left
exactly as they are - they define when work happens. This one adds a way to run
a named step without writing a new DAG file, which is the "workflow" half of
the request: a single ordered place to invoke steps, DAGs stay the primary
mechanism.

Paused by default. A paused runner DAG is the safe landing spot for new actions:
nothing fires until you unpause it, so an action under construction cannot
accidentally run on the @hourly schedule. Unpause after `list` looks right.

Run it:
  * `action_name='list'`                        - catalog, no side effects
  * `action_name='<name>', params='{"a": 1}'`   - call one action
"""

from __future__ import annotations

import datetime
import json
import sys
from pathlib import Path

# airflow.sdk, not airflow.decorators: get_current_context is only exported
# from the SDK namespace in Airflow 3, and the decorators path is deprecated.
from airflow.sdk import dag, get_current_context, task

PROJECT_ROOT = Path(__file__).resolve().parent.parent

# Airflow 3 does not put the plugins folder on sys.path. The existing DAGs all
# do this insert for the dags folder; the plugins folder needs its own line.
sys.path.insert(0, str(PROJECT_ROOT / "plugins"))

from infinity_actions import registry  # noqa: E402  (path set above)
from infinity_summary import FAIL, PASS, summarise, verdict  # noqa: E402


@dag(
    dag_id="infinity_action_runner",
    start_date=datetime.datetime(2026, 1, 1),
    schedule="@hourly",
    catchup=False,
    tags=["infinity", "actions", "runner"],
    is_paused_upon_creation=True,
    default_args={
        "owner": "sarah_ai",
        "retries": 0,
        "retry_delay": datetime.timedelta(minutes=5),
    },
    doc_md=__doc__,
)
def infinity_action_runner():

    @task
    def catalog() -> dict:
        """List every registered action plus any file that failed to import."""
        cat = registry.describe()
        if cat["import_errors"]:
            print(f"IMPORT ERRORS: {len(cat['import_errors'])}")
            for mod, tb in cat["import_errors"].items():
                print(f"--- {mod}\n{tb}")
        for spec in cat["actions"]:
            print(f"{spec['name']:20} {spec['summary']}")
            for pname, default in spec["params"].items():
                print(f"    {pname:14} = {default}")
        return cat

    @task
    def run_action(catalog: dict) -> dict:
        """Resolve one action by name and call it.

        `catalog` is the first parameter on purpose. Airflow passes an XCom
        positionally, so `run_action(catalog())` binds it here - and binding it
        to `action_name` instead is how the first version of this DAG tried to
        look up a dict in the registry and died with
        "cannot use 'dict' as a dict key". Naming the parameter `catalog` is
        also what forces the two tasks into order, so the available actions are
        always logged before one is attempted. `>>` would not do that, and
        would not fail loudly if the order changed.

        The action is read from dag_run.conf, so a manual run selects it:
            {"action_name": "systemctl_sweep"}
            {"action_name": "ps_script", "params": {"script": "auto_evolve.ps1"}}
        With no conf the DAG just reports the catalog, which is why it is safe
        to leave unpaused.

        conf is read through get_current_context() rather than a Jinja default
        on the argument. Airflow 3 evaluates operator template fields at parse
        time, when there is no dag_run to read from, so a
        `"{{ dag_run.conf... }}"` default raises during apply_defaults and
        takes the whole DAG out of the DagBag.
        """
        conf = get_current_context()["dag_run"].conf or {}
        action_name = conf.get("action_name", "list")
        params = conf.get("params")

        if action_name == "list" or not action_name:
            return {
                "action": "list",
                "result": {"note": "use the catalog task, or action_name='<name>' to run"},
            }

        # conf can arrive as a dict (natural in the API payload) or as a JSON
        # string (natural from a template). Accept both rather than making the
        # caller remember which.
        if isinstance(params, str):
            kwargs = json.loads(params) if params.strip() else {}
        elif isinstance(params, dict):
            kwargs = params
        else:
            kwargs = {}
        result = registry.run(action_name, kwargs)

        summarise(
            dag_id="infinity_action_runner",
            headline=f"action {action_name} completed",
            rows={"action": action_name, "params": json.dumps(kwargs, default=str)},
            overall=PASS,
        )
        return result

    run_action(catalog())


infinity_action_runner()