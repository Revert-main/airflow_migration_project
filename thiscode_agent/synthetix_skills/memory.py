"""Memory skill - store, retrieve, search and delete across tiers.

Wraps ``agent.memory_put`` / ``memory_get`` / ``memory_search`` /
``memory_delete`` / ``memory_select_tier``.

Tier names cross a boundary the enum does not: the HTTP layer and the skill
schema both speak the string ``"warm"`` while the agent takes a
``MemoryTier`` member.  The conversion is done once here, and an unknown tier
is refused by name rather than silently downgraded -- the agent's own default
is ``WARM``, so a typo would otherwise store into a tier the caller never
asked for and report success.
"""

from typing import Any, Dict, Optional

from . import get_agent, require

try:
    from ..core.config import MemoryTier
except ImportError:
    from core.config import MemoryTier

# The four tiers the config file declares (core/config.py:112).
_TIERS = {t.name.lower(): t for t in MemoryTier}


def _tier(name: Optional[str]) -> Optional[MemoryTier]:
    """Convert a tier name to the enum, or refuse if it is not one of the four."""
    if name is None:
        return None
    resolved = _TIERS.get(str(name).lower())
    if resolved is None:
        raise ValueError(
            "unknown tier %r - use one of: %s" % (name, ", ".join(sorted(_TIERS)))
        )
    return resolved


def execute(ctx: Dict[str, Any]) -> Any:
    """Dispatch on ``params.action``: put (default), get, search, delete, tiers."""
    params = ctx.get("params") or {}
    config = ctx.get("config") or {}
    action = params.get("action", "put")
    tier = _tier(params.get("tier", config.get("tier")))
    agent = get_agent()

    if action == "put":
        key = require(params, "key")
        # A missing 'value' is a real distinction from value=None, so it is
        # checked by key presence rather than truthiness.
        if "value" not in params:
            raise ValueError("action 'put' requires 'value' (use null for empty)")
        ok = bool(agent.memory_put(key, params["value"],
                                   tier or MemoryTier.WARM,
                                   params.get("tags") or []))
        return {"key": key, "stored": ok, "tier": (tier or MemoryTier.WARM).name.lower()}

    if action == "get":
        value = agent.memory_get(require(params, "key"), tier)
        return {"key": params["key"], "found": value is not None, "value": value}

    if action == "search":
        results = agent.memory_search(require(params, "query"), tier)
        return {"query": params["query"], "results": results, "count": len(results)}

    if action == "delete":
        key = require(params, "key")
        return {"key": key, "deleted": bool(agent.memory_delete(key, tier))}

    if action == "tiers":
        # Names, not members: MemoryTier has no useful repr for a JSON body.
        return {"tiers": sorted(_TIERS)}

    raise ValueError(
        "unknown action %r - use put, get, search, delete or tiers" % (action,)
    )
