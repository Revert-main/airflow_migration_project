"""Composite skill - run an ordered sequence of other skills.

Created by ``SynthetixSkillManager.compose``.  Each step is ``{skill_id}`` or
``{skill_id, params}``; a bare list of ids is also accepted because composing
three skills with no arguments should not need three objects.

Two guards matter here and neither is cosmetic:

* ``stop_on_error`` defaults to True.  A composite is a workflow, and a
  workflow that keeps going after step two fails will do its remaining work
  against state that step two was supposed to produce.  The default is the
  safe one; passing ``stop_on_error: false`` opts into best-effort.
* Depth is capped, because ``compose`` lets a composite include another
  composite, and a cycle would otherwise recurse until the stack runs out
  rather than reporting a cycle.
"""

from typing import Any, Dict, List

from . import get_agent

_MAX_DEPTH = 8


def _steps(params: Dict[str, Any], config: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Normalise the two accepted step shapes into a uniform list.

    Explicit ``steps`` or ``skill_ids`` from the caller win. Failing those, the
    list that ``compose()`` recorded in the skill's default config is used --
    that is what makes ``compose(['a', 'b'], 'name')`` followed by a plain
    ``execute(name)`` actually run the two skills that were composed.
    """
    raw = params.get("steps")
    if raw is None:
        raw = params.get("skill_ids")
    if raw is None:
        raw = config.get("steps")

    if raw is None:
        return []

    if not isinstance(raw, list):
        raise ValueError("'steps' must be a list")

    out: List[Dict[str, Any]] = []
    for i, step in enumerate(raw):
        if isinstance(step, str):
            out.append({"skill_id": step, "params": {}})
        elif isinstance(step, dict) and step.get("skill_id"):
            out.append({"skill_id": step["skill_id"], "params": step.get("params") or {}})
        else:
            raise ValueError(
                "steps[%d] must be a skill_id string or an object with "
                "'skill_id'" % i
            )
    return out


def execute(ctx: Dict[str, Any], _depth: int = 0) -> Any:
    """Run each step in order, threading no state between them.

    Steps deliberately do not share output: each one is an independent skill
    call, and silently feeding one skill's result into the next as an implicit
    parameter would make a composite's behaviour depend on ordering in a way
    that is invisible from the spec.  A caller who wants data to flow writes
    it into the ``params`` of the step that needs it.
    """
    params = ctx.get("params") or {}
    config = ctx.get("config") or {}
    agent = get_agent()

    if _depth >= _MAX_DEPTH:
        raise ValueError(
            "composite nested %d levels deep - a cycle in the composition "
            "graph is more likely than a workflow this deep" % _depth
        )

    stop_on_error = bool(params.get("stop_on_error", True))
    planned = _steps(params, config)
    if not planned:
        raise ValueError(
            "no steps given - pass 'steps' or 'skill_ids', or execute a "
            "composite created by compose() which carries its own step list"
        )

    manager = agent.skill_manager
    results: List[Dict[str, Any]] = []

    for step in planned:
        skill_id = step["skill_id"]
        result = manager.execute(skill_id, step["params"], ctx.get("context") or {})

        failed = not (isinstance(result, dict) and result.get("ok"))
        results.append({"skill_id": skill_id, "ok": not failed, "result": result})

        if failed and stop_on_error:
            return {
                "ok": False,
                "stopped_at": skill_id,
                "error": (result or {}).get("error") if isinstance(result, dict) else str(result),
                "completed": len(results) - 1,
                "planned": len(planned),
                "steps": results,
            }

    return {"ok": True, "planned": len(planned), "steps": results}
