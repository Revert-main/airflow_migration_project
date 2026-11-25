"""Cross-machine sync skill - move files and memory between machines.

Wraps ``agent.sync_machines`` and ``agent.get_machine_status``.
"""

from typing import Any, Dict

from . import get_agent, require


def execute(ctx: Dict[str, Any]) -> Any:
    """Dispatch on ``params.action``: sync (default) or status."""
    params = ctx.get("params") or {}
    config = ctx.get("config") or {}
    action = params.get("action", "sync")
    machine_id = params.get("machine_id") or config.get("machine_id")
    agent = get_agent()

    if action == "sync":
        source = require(params, "source")
        target = require(params, "target")
        if source == target:
            raise ValueError("source and target are the same machine (%r)" % source)
        return agent.sync_machines(source, target)

    if action == "status":
        return agent.get_machine_status(machine_id)

    raise ValueError("unknown action %r - use sync or status" % (action,))
