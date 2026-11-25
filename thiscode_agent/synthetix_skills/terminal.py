"""Terminal skill - run a command or a script on a machine.

Wraps ``agent.execute_command`` and ``agent.run_script``.

``shell`` is forwarded verbatim and the scanner validates it (an unknown shell
is refused with ``exit_code: -1`` rather than silently run through a fallback
and reported as the requested shell).  This module does not re-validate, so a
fix there covers every caller -- including this one.

``timeout`` is declared in the skill's config schema but the scanner fixes its
own at 60s.  Accepting the parameter and ignoring it would be worse than
refusing it, so a caller who sets a timeout is told plainly that it is not
honoured, with the value that actually applies.
"""

from typing import Any, Dict

from . import get_agent, require

# Must match the hard-coded timeout in localhost_scanner.execute/run_script.
_SCANNER_TIMEOUT = 60


def execute(ctx: Dict[str, Any]) -> Any:
    """Dispatch on ``params.action``: ``command`` (default) or ``script``."""
    params = ctx.get("params") or {}
    config = ctx.get("config") or {}
    action = params.get("action", "command")
    machine_id = params.get("machine_id") or config.get("machine_id")
    agent = get_agent()

    if action == "command":
        result = agent.execute_command(
            require(params, "command"),
            machine_id,
            params.get("shell", config.get("shell", "auto")),
        )
        return _annotate_timeout(result, params)

    if action == "script":
        result = agent.run_script(
            require(params, "script_path"),
            params.get("args") or [],
            machine_id,
        )
        return _annotate_timeout(result, params)

    raise ValueError("unknown action %r - use 'command' or 'script'" % (action,))


def _annotate_timeout(result: Any, params: Dict[str, Any]) -> Any:
    """Tell the caller when a requested timeout was not the one that applied."""
    requested = params.get("timeout")
    if requested is None or requested == _SCANNER_TIMEOUT:
        return result
    if not isinstance(result, dict):
        return result
    annotated = dict(result)
    annotated["timeout_note"] = (
        "timeout=%s was requested but the scanner runs a fixed %ss - the "
        "value was not applied" % (requested, _SCANNER_TIMEOUT)
    )
    return annotated
