"""Scanner skill - scan localhost or every configured machine.

Wraps ``agent.scan_localhost``, ``agent.scan_all_machines`` and
``agent.get_machine_status``.

``deep`` is passed through but the agent's scan is what decides its real cost;
asking for a deep scan of every machine is the single most expensive thing the
agent can do, so the result reports which shape ran.
"""

from typing import Any, Dict

from . import get_agent, unwrap


def execute(ctx: Dict[str, Any]) -> Any:
    """Dispatch on ``params.action``: localhost (default), all or status."""
    params = ctx.get("params") or {}
    config = ctx.get("config") or {}
    action = params.get("action", "localhost")
    machine_id = params.get("machine_id") or config.get("machine_id")
    agent = get_agent()

    deep = bool(params.get("deep", config.get("deep", True)))

    if action == "localhost":
        return unwrap(agent.scan_localhost(machine_id, deep))

    if action == "all":
        return unwrap(agent.scan_all_machines(deep))

    if action == "status":
        return unwrap(agent.get_machine_status(machine_id))

    raise ValueError(
        "unknown action %r - use localhost, all or status" % (action,)
    )
