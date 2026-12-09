# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.236473
"""Runner DAG: one DAG that calls a shared helper by name.

This is the entry point that survives the move away from the actions registry.
The 23 other DAGs are untouched; they decide when work happens. This one gives a
way to run a named step without writing a new DAG file.

The five helpers in infinity_helpers are imported directly. The old version went
through a registry - a decorator, a name -> spec dict, a pkgutil walk of an
actions/ folder and a catalog DAG whose only job was serialising that dict to
JSON. That machinery existed so a name could be resolved out of dag_run.conf at
run time. It still can be: HELPERS in infinity_helpers is a plain dict built at
import time, so `action_name` below still selects a helper, but nothing is
discovered or looked up dynamically any more.

Consequences, all of them intended:
  - a helper name that does not exist is a KeyError at parse-check time, not an
    UnknownAction at run time
  - no import walk, and no import error swallowed into a catalog entry
  - the catalog task is gone. With a static dict the list is one call, so it no
    longer needs to be a task, and nothing has to force the ordering it was
    there to force.

Trigger it:
  * no conf, or helper='list'      - list the helpers, no side effects
  * helper='<name>', params='{..}' - call one helper

' action_name' is accepted as an alias for ' helper' so existing triggers and
documented payloads keep working; the name is deprecated and the new one wins if
both are present.

Paused on creation. Nothing fires until it is unpaused, so a helper cannot run
on the @hourly schedule while it is being looked at. Unpause after `list` looks
right.
"""


from __future__ import annotations
__version__ = "1.0.0"

import datetime
import json
from pathlib import Path

# airflow.sdk, not airflow.decorators: get_current_context is only exported
# from the SDK namespace in Airflow 3, and the decorators path is deprecated.
from airflow.sdk import dag, get_current_context, task

PROJECT_ROOT = Path(__file__).resolve().parent.parent

# No sys.path insert is needed. The old version inserted plugins/ because the
# registry lived there; infinity_helpers is a sibling of this DAG, and Airflow
# already puts the dags folder on sys.path, which is how infinity_summary has
# always been imported here.

from infinity_helpers import HELPERS, describe  # noqa: E402
from infinity_summary import PASS, summarise  # noqa: E402


@dag(
    dag_id="infinity_helper_runner",
    start_date=datetime.datetime(2026, 1, 1),
    schedule="@hourly",
    catchup=False,
    tags=["infinity", "helpers", "runner"],
    is_paused_upon_creation=True,
    default_args={
        "owner": "sarah_ai",
        "retries": 0,
        "retry_delay": datetime.timedelta(minutes=5),
    },
    doc_md=__doc__,
)
def infinity_helper_runner():

    @task
    def run_helper() -> dict:
        """Resolve one helper by name and call it, or list what is available.

        conf is read through get_current_context() rather than a Jinja default
        on the argument. Airflow 3 evaluates operator template fields at parse
        time, when there is no dag_run to read from, so a
        `"{{ dag_run.conf... }}"` default raises during apply_defaults and takes
        the whole DAG out of the DagBag.
        """
        conf = get_current_context()["dag_run"].conf or {}
        name = conf.get("helper") or conf.get("action_name")
        params = conf.get("params")

        if not name or name == "list":
            cat = describe()
            print(f"{cat['count']} helper(s) available:")
            for h in cat["helpers"]:
                print(f"  {h['name']:18} {h['summary']}")
                print(f"      {h['signature']}")
            return {"helper": "list", "result": cat}

        if name not in HELPERS:
            raise ValueError(
                f"no helper named {name!r}. Available: {', '.join(sorted(HELPERS))}"
            )

        # conf can arrive as a dict (natural in an API payload) or as a JSON
        # string (natural from a template). Accept both rather than making the
        # caller remember which.
        if isinstance(params, str):
            kwargs = json.loads(params) if params.strip() else {}
        elif isinstance(params, dict):
            kwargs = params
        else:
            kwargs = {}

        # Sweeps accept a list of unit names, which JSON turns into a list, and
        # ps_script wants a tuple. Coerce to what the signature declares rather
        # than making the caller get it right in JSON.
        if name == "ps_script" and isinstance(kwargs.get("extra_args"), list):
            kwargs["extra_args"] = tuple(kwargs["extra_args"])

        result = HELPERS[name](**kwargs)

        summarise(
            dag_id="infinity_helper_runner",
            headline=f"helper {name} completed",
            rows={"helper": name, "params": json.dumps(kwargs, default=str)},
            overall=PASS,
        )
        return result

    run_helper()


infinity_helper_runner()