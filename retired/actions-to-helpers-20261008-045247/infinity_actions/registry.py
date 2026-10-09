"""Action registry: name -> plain callable, with lazy discovery and validation.

Every module in `actions/` declares its steps with `@action(...)`. Discovery
walks that folder once, imports each module, and records the specs. Import
errors are captured rather than raised, so one broken action file does not take
the other actions down with it - the failure shows up in `available()` and gets
reported, instead of the whole runner DAG dying at parse time.

Actions run inside the Celery worker, not in the scheduler. That means:

  - no Airflow imports. An action that imports airflow.sdk cannot be unit-run
    and will behave differently in the worker than in a parse check.
  - raising is the correct way to fail. The DAG decides what a failure means;
    an action that swallows an exception and returns a verdict line reports a
    red run as green.
  - no writing into XCom context. Actions return a plain dict; the DAG passes
    it on. Anything else couples the action to one DAG's shape.
"""

from __future__ import annotations

import importlib
import inspect
import pkgutil
import traceback
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any


class ActionError(Exception):
    """Base for every failure raised out of this module."""


class UnknownAction(ActionError):
    """The requested action name is not registered."""


@dataclass(frozen=True)
class ActionSpec:
    """One registered action: how to call it and what it expects."""

    name: str
    func: Callable[..., dict]
    summary: str
    params: dict[str, str] = field(default_factory=dict)

    def describe(self) -> dict:
        return {
            "name": self.name,
            "summary": self.summary,
            "params": self.params,
            "signature": str(inspect.signature(self.func)),
        }


_REGISTRY: dict[str, ActionSpec] = {}
_IMPORT_ERRORS: dict[str, str] = {}
_DISCOVERED = False


def _describe_params(func: Callable[..., Any]) -> dict[str, str]:
    """Map each keyword parameter to its default, as text.

    Text rather than the object because these values end up in a JSON catalog
    file and in the UI; a Path or a tuple is not serialisable there.
    """
    out: dict[str, str] = {}
    for pname, param in inspect.signature(func).parameters.items():
        if pname in ("self", "kwargs", "args"):
            continue
        if param.default is inspect.Parameter.empty:
            out[pname] = "required"
        else:
            out[pname] = repr(param.default)
    return out


def action(name: str, summary: str = "") -> Callable:
    """Register a function as a named action.

        @action("ps_script", "Run a PowerShell script on the Windows host.")
        def run_ps_script(script: str, *extra_args: str, timeout: int = 1800) -> dict:
            ...

    The wrapped name is kept as-is; this only records the spec and returns the
    function unchanged, so calling an action directly from Python works.
    """

    def decorate(func: Callable[..., Any]) -> Callable[..., Any]:
        spec = ActionSpec(
            name=name,
            func=func,
            summary=summary or (inspect.getdoc(func) or "").split("\n")[0],
            params=_describe_params(func),
        )
        if name in _REGISTRY and _REGISTRY[name].func is not func:
            raise ActionError(
                f"action name {name!r} already taken by {_REGISTRY[name].func.__module__}"
            )
        _REGISTRY[name] = spec
        return func

    return decorate


def discover(force: bool = False) -> None:
    """Import every module in `actions/` so its `@action` calls register.

    Idempotent. Import failures are recorded in `_IMPORT_ERRORS` instead of
    raised: the whole point of a registry is that a single bad file degrades
    one action, not the catalog.
    """
    global _DISCOVERED
    if _DISCOVERED and not force:
        return

    # __name__ is infinity_actions.registry, not infinity_actions, so deriving
    # the sibling package name from it would look for infinity_actions.registry.actions.
    pkg = importlib.import_module(f"{__package__}.actions")
    for info in pkgutil.iter_modules(pkg.__path__):
        if info.name.startswith("_"):
            continue
        dotted = f"{pkg.__name__}.{info.name}"
        try:
            importlib.import_module(dotted)
            _IMPORT_ERRORS.pop(dotted, None)
        except Exception:
            _IMPORT_ERRORS[dotted] = traceback.format_exc(limit=3)

    _DISCOVERED = True


def available() -> list[str]:
    """Sorted names of every action that registered cleanly."""
    discover()
    return sorted(_REGISTRY)


def get(name: str) -> ActionSpec:
    """Look up one action by name, or raise UnknownAction listing the options."""
    discover()
    try:
        return _REGISTRY[name]
    except KeyError:
        raise UnknownAction(
            f"unknown action {name!r}; available: {', '.join(sorted(_REGISTRY)) or '(none)'}"
        ) from None


def describe() -> dict:
    """Full catalog: every action, its parameters, and any import errors.

    This is what the runner DAG returns for `action_name='list'`, and what the
    companion list DAG writes to disk. Import errors travel with it on purpose:
    an action that silently vanishes from the catalog is how a broken runner
    stays invisible.
    """
    discover()
    return {
        "actions": [spec.describe() for _, spec in sorted(_REGISTRY.items())],
        "import_errors": dict(_IMPORT_ERRORS),
        "count": len(_REGISTRY),
    }


def run(name: str, params: dict | None = None) -> dict:
    """Resolve an action by name and call it with validated kwargs.

    Params are filtered against the signature before the call so a catalog
    consumer cannot inject a key the action does not accept. A missing required
    parameter is an error, not a silent default.
    """
    spec = get(name)
    supplied = dict(params or {})
    accepted = set(spec.params)

    unexpected = sorted(set(supplied) - accepted)
    if unexpected:
        raise ActionError(
            f"action {name!r} does not accept: {', '.join(unexpected)}; "
            f"accepted: {', '.join(sorted(accepted)) or '(none)'}"
        )

    missing = sorted(p for p, d in spec.params.items() if d == "required" and p not in supplied)
    if missing:
        raise ActionError(f"action {name!r} missing required param(s): {', '.join(missing)}")

    result = spec.func(**supplied)
    if not isinstance(result, dict):
        raise ActionError(
            f"action {name!r} returned {type(result).__name__}, expected dict - "
            "an action must return a plain dict so the caller decides what to do with it"
        )
    return {"action": name, "params": supplied, "result": result}