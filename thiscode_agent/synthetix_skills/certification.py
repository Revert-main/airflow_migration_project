"""Certification skill - certify and verify programs, files and tools.

Wraps ``agent.certify``, ``agent.verify_certification`` and
``agent.get_certification``.
"""

from typing import Any, Dict

from . import get_agent, require

# The levels the certification manager accepts.
_LEVELS = ("bronze", "silver", "gold", "platinum")
_TARGET_TYPES = ("program", "file", "tool", "skill", "model")


def execute(ctx: Dict[str, Any]) -> Any:
    """Dispatch on ``params.action``: certify (default), verify or get."""
    params = ctx.get("params") or {}
    action = params.get("action", "certify")
    agent = get_agent()

    if action == "certify":
        target_type = require(params, "target_type")
        if target_type not in _TARGET_TYPES:
            raise ValueError(
                "unknown target_type %r - use one of: %s"
                % (target_type, ", ".join(_TARGET_TYPES))
            )
        level = params.get("level", "silver")
        if level not in _LEVELS:
            raise ValueError(
                "unknown level %r - use one of: %s" % (level, ", ".join(_LEVELS))
            )
        return agent.certify(target_type, require(params, "target_id"), level)

    if action == "verify":
        cert_id = require(params, "cert_id")
        valid = bool(agent.verify_certification(cert_id))
        return {"cert_id": cert_id, "valid": valid}

    if action == "get":
        cert_id = require(params, "cert_id")
        found = agent.get_certification(cert_id)
        return {"cert_id": cert_id, "found": found is not None, "certification": found}

    raise ValueError("unknown action %r - use certify, verify or get" % (action,))
