"""API generator skill - generate a REST API from a spec, and deploy it.

Wraps ``agent.generate_api`` and ``agent.deploy_api``.

``framework`` is declared in the skill's config schema as an enum, but the
agent's generator is the only implementation and does not branch on it.  The
value is therefore echoed back so a caller can see what it asked for, rather
than being dropped silently -- but this skill does not pretend it changed
anything.
"""

from typing import Any, Dict

from . import get_agent, require

_FRAMEWORKS = ("fastapi", "flask", "express")


def execute(ctx: Dict[str, Any]) -> Any:
    """Dispatch on ``params.action``: generate (default) or deploy."""
    params = ctx.get("params") or {}
    config = ctx.get("config") or {}
    action = params.get("action", "generate")
    agent = get_agent()

    framework = params.get("framework", config.get("framework", "fastapi"))
    if framework not in _FRAMEWORKS:
        raise ValueError("unknown framework %r - use one of: %s"
                         % (framework, ", ".join(_FRAMEWORKS)))

    if action == "generate":
        result = agent.generate_api(require(params, "spec"))
        if isinstance(result, dict):
            result = dict(result)
            result["framework_requested"] = framework
        return result

    if action == "deploy":
        result = agent.deploy_api(require(params, "api_id"),
                                  params.get("target", "local"))
        if isinstance(result, dict):
            result = dict(result)
            result["framework_requested"] = framework
        return result

    raise ValueError("unknown action %r - use generate or deploy" % (action,))
