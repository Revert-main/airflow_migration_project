"""Visual pipeline skill - create, load and turn pipelines into Airflow DAGs.

Wraps ``agent.create_pipeline``, ``agent.load_pipeline`` and
``agent.generate_dag_from_pipeline``.
"""

from typing import Any, Dict

from . import get_agent, require


def execute(ctx: Dict[str, Any]) -> Any:
    """Dispatch on ``params.action``: create (default), load or generate_dag."""
    params = ctx.get("params") or {}
    action = params.get("action", "create")
    agent = get_agent()

    if action == "create":
        pipeline_id = agent.create_pipeline(require(params, "name"))
        return {"pipeline_id": pipeline_id, "created": bool(pipeline_id)}

    if action == "load":
        pipeline_id = require(params, "pipeline_id")
        loaded = agent.load_pipeline(pipeline_id)
        return {"pipeline_id": pipeline_id, "found": loaded is not None,
                "pipeline": loaded}

    if action == "generate_dag":
        pipeline_id = require(params, "pipeline_id")
        dag = agent.generate_dag_from_pipeline(pipeline_id)
        return {"pipeline_id": pipeline_id, "generated": bool(dag), "dag": dag}

    raise ValueError(
        "unknown action %r - use create, load or generate_dag" % (action,)
    )
