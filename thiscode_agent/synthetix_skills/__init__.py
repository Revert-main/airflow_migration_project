"""Built-in skill implementations for the Synthetix agent.

Every skill declared in ``skills/manager.py`` points its ``entry_point`` at
``synthetix_skills.<module>:execute``.  Those modules did not exist, so the
manager could list, install and compose all ten skills while none of them
could ever run: ``_load_skill_function`` fell through to
``importlib.import_module`` and raised ``ModuleNotFoundError``, and the route
answered "Failed to load skill function".  This package is that missing
implementation.

Each module exposes a single ``execute(exec_context)`` function.  The manager
builds ``exec_context`` as::

    {
        'skill':    the Skill record,
        'params':   what the caller passed,
        'context':  caller-supplied ambient data,
        'config':   skill defaults merged with params['config'],
        'timestamp': ISO-8601 UTC,
    }

and wraps whatever comes back in ``{'ok': True, 'result': ...}``.  A skill
that needs to report a *failure* must raise -- the manager turns the
exception into ``{'error': str(e), 'skill': skill_id}``.  Returning a dict
containing an ``'error'`` key would nest it under ``result`` and read as a
success, so this module raises for every caller-correctable problem.

The functions themselves are thin delegates.  The agent already owns every
capability a skill advertises (``get_file``, ``execute_command``,
``call_model``, ``scan_localhost`` ...), so reimplementing them here would
mean a second copy to keep in sync.  What the skills add is a stable
parameter contract plus validation, so a bad call fails with a named field
instead of a stack trace from three layers down.
"""

from typing import Any, Callable, Dict, Optional

__all__ = ["set_agent", "get_agent", "require", "unwrap", "execute"]

_agent = None


def set_agent(agent: Any) -> None:
    """Register the agent instance its skills should delegate to.

    Called once by ``SynthetixAgent._init_skill_manager``.  Skills are loaded
    lazily and may be imported before the agent exists, so the handle has to
    be injected rather than imported -- which is also why this is a module
    attribute and not a parameter on ``execute``: the manager's calling
    convention is fixed at one argument.
    """
    global _agent
    _agent = agent


def get_agent() -> Any:
    """Return the registered agent, or fail with a diagnosis worth reading."""
    if _agent is None:
        raise RuntimeError(
            "synthetix_skills has no agent handle - the agent never called "
            "synthetix_skills.set_agent(), so this skill cannot reach the "
            "components it wraps"
        )
    return _agent


def require(params: Dict[str, Any], name: str) -> Any:
    """Return a mandatory parameter, or raise naming the field that is missing.

    ``None`` and the empty string count as missing; ``0`` and ``False`` do
    not, so a legitimate zero value is never mistaken for absence.
    """
    value = params.get(name)
    if value is None or value == "":
        raise ValueError("missing required param: %r" % name)
    return value


def unwrap(result: Any) -> Any:
    """Raise when a delegate reports failure by *returning* ``{'error': ...}``.

    Several agent methods signal failure this way instead of raising --
    ``model_manager.call`` answers ``{'error': 'Model not found: x'}`` and
    ``scanner.read_file`` answers ``{'error': 'File not found'}``
    (models/manager.py:272, localhost_scanner.py:640).  Left as-is, the skill
    manager would wrap that in ``{'ok': True, 'result': {'error': ...}}`` and a
    failed call would read as a success one level up.

    The test is exact-key rather than "has an error key": a genuine payload
    that merely happens to contain an error field must still be returned.
    """
    if isinstance(result, dict) and set(result) == {"error"}:
        raise RuntimeError(str(result["error"]))
    return result


def execute(ctx: Dict[str, Any]) -> Dict[str, Any]:
    """Describe this package.

    ``synthetix_skills`` is an import namespace, not a runnable skill, but the
    manager's loader only looks for ``execute`` when resolving an entry point,
    so the attribute must exist for an import of the package to be a valid
    resolution target.
    """
    return {
        "package": "synthetix_skills",
        "modules": sorted(_MODULES),
        "agent": _agent is not None,
    }


# Resolved lazily so importing this package costs nothing beyond the stdlib.
_MODULES = (
    "api_generator", "certification", "code_gen", "composite", "cross_machine",
    "filesystem", "memory", "model_caller", "pipeline_designer", "scanner",
    "terminal",
)
