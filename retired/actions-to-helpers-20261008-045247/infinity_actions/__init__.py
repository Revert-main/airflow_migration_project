"""Infinity actions: reusable steps that DAGs schedule.

The division of labour on this box is deliberate:

  DAG    - owns *when* and *in what order* work runs (schedule, retries,
            dependencies, XCom). One DAG per outcome.
  action - owns *how* one step is performed, as a plain function of its
            parameters. Reusable across DAGs, no dag_id, no Airflow import.

A DAG must never contain the actual mechanics of a step. If two DAGs need the
same mechanics, that mechanics belongs here and both DAGs call it.

Actions are plain callables, not the Airflow 3 Action API (`@action` /
`airflow.providers.standard.actions.*`). That API does not exist in the
Airflow 3.3.2 core or in apache-airflow-providers-standard 1.x installed here -
verified against the installed site-packages, where `airflow.sdk` exposes no
action symbol. This registry is therefore plain Python: it works on this
installation without a version bump, and it can be swapped for the real Action
API later without touching the DAGs.

Import from a DAG with an explicit sys.path insert, because neither the dags
folder nor the plugins folder is on sys.path in Airflow 3:

    sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "plugins"))
    from infinity_actions import registry

Note the package lives in plugins/ only because that folder is already on disk
as a configured location; it is listed in plugins/.airflowignore so Airflow's
plugin scanner does not try to load it as a plugin and fail on the package's
relative import.
"""

from __future__ import annotations

try:  # normal package import
    from .registry import (
        ActionError,
        ActionSpec,
        UnknownAction,
        available,
        describe,
        discover,
        get,
    )
except ImportError:  # pragma: no cover - Airflow plugin-scanner fallback
    # Airflow's plugin loader execs this file as a top-level module named
    # "__init__", with no package context, so the relative import above raises
    # ImportError. The .airflowignore entry keeps that path from being reached
    # in normal operation; this branch keeps a stray scan from breaking the
    # whole installation's task logs.
    ActionError = ActionSpec = UnknownAction = None
    available = describe = discover = get = None

__all__ = [
    "ActionError",
    "ActionSpec",
    "UnknownAction",
    "available",
    "describe",
    "discover",
    "get",
]