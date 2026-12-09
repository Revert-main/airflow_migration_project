# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.236111
"""Shared step mechanics for DAGs on this box: plain functions, no registry.

This replaces plugins/infinity_actions. The division of labour it was built on
is kept, because that part was right:

    DAG     owns *when* and *in what order*: schedule, retries, dependencies,
            XCom. One DAG per outcome.
    helper  owns *how* one step is performed, as a plain function of its
            parameters. Reusable across DAGs, no dag_id, no Airflow import.

What went away is the machinery around it, not the intent. The old package
carried a registry: an @action decorator, a name -> spec dict, a pkgutil walk
of actions/, describe() and a JSON catalog written by its own DAG, and a runner
that resolved a name out of dag_run.conf.

    from infinity_actions import registry
    registry.run(action_name, kwargs)

That existed for one reason: dispatching by name at run time. But the five
functions were already plain callables, and the decorator returned each function
unchanged, so calling one directly always worked. What was left was a discovery
step and a name lookup standing between a DAG and a function it already imported.

Dropping it costs runtime discovery and nothing else. It buys: no import walk at
parse time, no import errors swallowed into a catalog, no name collisions, and a
typo that is an ImportError at parse rather than an UnknownAction at run.

A DAG must still never contain the mechanics of a step. If two DAGs need the
same step, it belongs here.

Contracts kept deliberately, because each one was found the hard way:

  - raising is how a step fails. A helper that swallows an exception and returns
    a verdict line reports a red run as green.
  - no Airflow imports. These run inside the Celery worker, and a helper that
    imports airflow.sdk behaves differently there than in a parse check.
  - return a plain dict. The caller decides what it means.
  - http_check is the exception and does not raise on an unhealthy service: an
    unhealthy service is the finding, not an error in the check.
"""


from __future__ import annotations
__version__ = "1.0.0"

import os
import pwd
import shlex
import shutil
import socket
import subprocess
import time
import urllib.error
import urllib.request
from pathlib import Path

# dags/infinity_helpers.py -> project root
PROJECT_ROOT = Path(__file__).resolve().parents[1]


# --------------------------------------------------------------------------
# wsl_command / systemctl_status / systemctl_sweep
# --------------------------------------------------------------------------
# systemctl_status exists because this box splits user and system units, and the
# false negative it prevents is the expensive kind.
#
# postgres and the DAG processor are *user* units, so a bare
# `systemctl is-active postgres` reports "missing" while the service is running.
# Scope is therefore an argument with a per-unit default table, never inferred.
#
# Then there is the bus. The Celery worker runs under a systemd unit whose
# Environment= sets HOME, PATH and AIRFLOW__* but neither XDG_RUNTIME_DIR nor
# DBUS_SESSION_BUS_ADDRESS. From an interactive shell both are present and
# `systemctl --user is-active postgres` answers "active"; from inside a Celery
# task the same command prints
#
#     Failed to connect to user scope bus via local transport:
#     $DBUS_SESSION_BUS_ADDRESS and $XDG_RUNTIME_DIR not defined
#
# and exits 1, which a naive check reports as a dead unit for a live service.
# Verified by comparing `env -i` with and without the two variables, and by
# reading /proc/<celery pid>/environ, which has neither.

USER_UNITS = {
    "airflow-dag-processor",
    "airflow-tunnel",
    "postgres",
    "redis-server",
}


def _user_bus_env() -> dict:
    """Build the environment a `systemctl --user` call needs to reach the bus.

    Derived from getpwuid rather than hardcoded to one uid, so a different uid
    does not silently produce a bus path that does not exist.

    The bus variables are set whenever they are missing, and *not* guarded on
    os.path.exists(). Guarding looks reasonable and is wrong: with a live login
    session the socket does exist, so the variables stay unset and
    `systemctl --user` fails with "not defined" on a perfectly healthy bus.
    """
    env = dict(os.environ)
    if env.get("XDG_RUNTIME_DIR") and env.get("DBUS_SESSION_BUS_ADDRESS"):
        return env

    uid = os.getuid()
    runtime_dir = f"/run/user/{uid}"
    env["XDG_RUNTIME_DIR"] = env.get("XDG_RUNTIME_DIR") or runtime_dir
    env["DBUS_SESSION_BUS_ADDRESS"] = (
        env.get("DBUS_SESSION_BUS_ADDRESS") or f"unix:path={runtime_dir}/bus"
    )
    if not os.path.exists(f"{runtime_dir}/bus"):
        # No login session for this uid. The addresses above will not connect;
        # keep HOME on the passwd entry so systemd can still resolve the user's
        # config path, and let systemctl report the unreachable bus rather than
        # pretending the unit is stopped.
        try:
            env.setdefault("HOME", pwd.getpwuid(uid).pw_dir)
        except KeyError:
            pass
    return env


def _unit_scope(unit: str, scope: str) -> str:
    """Decide --user vs system for one unit name."""
    if scope in ("user", "system"):
        return scope
    if scope != "auto":
        raise ValueError(f"scope must be auto, user or system - got {scope!r}")
    return "user" if unit in USER_UNITS else "system"


def run_wsl_command(command: str, timeout: int = 120) -> dict:
    """Execute `command` with bash -lc and require exit code 0.

    bash -lc, not `bash -c`, so the systemd unit PATH is reproduced; a Celery
    task does not get the interactive login shell environment for free.
    """
    proc = subprocess.run(
        ["bash", "-lc", command],
        capture_output=True,
        text=True,
        timeout=timeout,
    )
    if proc.returncode != 0:
        raise RuntimeError(
            f"command failed with exit code {proc.returncode}: {command}\n"
            f"stderr: {proc.stderr.strip()[-1000:]}"
        )
    return {
        "command": command,
        "argv": shlex.split(command),
        "returncode": proc.returncode,
        "stdout": proc.stdout,
        "stderr": proc.stderr,
    }


def systemctl_status(unit: str, scope: str = "auto", timeout: int = 30) -> dict:
    """Report whether a unit is active, and whether it is even reachable.

    unit  - unit name, e.g. 'airflow-scheduler' or 'postgres'.
    scope - 'auto' (uses USER_UNITS), 'user', or 'system'.
    """
    resolved = _unit_scope(unit, scope)
    cmd = (
        ["systemctl", "--user"] if resolved == "user" else ["systemctl"]
    ) + ["is-active", unit]

    env = _user_bus_env() if resolved == "user" else None
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, env=env)
    state = proc.stdout.strip()

    # Empty stdout with a non-zero exit is not "inactive": it is systemctl
    # failing to reach the manager at all. Reporting that as a down unit is the
    # exact false negative this function exists to prevent, so it gets its own
    # state value rather than being folded into inactive.
    if not state:
        state = "unreachable" if proc.returncode == 1 else "unknown"

    return {
        "unit": unit,
        "requested_scope": scope,
        "scope_used": resolved,
        "state": state,
        "active": state == "active",
        "is-active_exit": proc.returncode,
        "stderr_tail": proc.stderr.strip()[-300:],
    }


def systemctl_sweep(units: str | None = None, scope: str = "auto") -> dict:
    """Run systemctl_status over a list and summarise.

    units - newline or comma separated. Defaults to the core WSL set.
    """
    default = [
        "airflow-api-server",
        "airflow-scheduler",
        "airflow-triggerer",
        "airflow-celery-worker",
        "airflow-dag-processor",
        "airflow-tunnel",
        "postgres",
    ]
    if units:
        names = [u.strip() for part in units.splitlines() for u in part.split(",") if u.strip()]
    else:
        names = default

    results = [systemctl_status(u, scope) for u in names]
    down = [r["unit"] for r in results if not r["active"]]
    return {
        "checked": len(results),
        "down": down,
        "all_active": not down,
        "units": results,
    }


# --------------------------------------------------------------------------
# ps_script
# --------------------------------------------------------------------------
# The systemd units start Airflow with a fixed PATH that does not include
# /mnt/c/Windows/System32, so shutil.which('powershell.exe') returns None inside
# a Celery task even though the same command works from an interactive shell.
# Without the absolute interop candidates below this fails only under Celery,
# which is the worst place to discover it.

_PS_CANDIDATES = (
    "/mnt/c/WINDOWS/System32/WindowsPowerShell/v1.0/powershell.exe",
    "/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe",
)


def _powershell() -> str:
    """Locate powershell.exe, falling back to the absolute interop paths."""
    found = shutil.which("powershell.exe")
    if found and Path(found).exists():
        return found
    for cand in _PS_CANDIDATES:
        if Path(cand).exists():
            return cand
    raise RuntimeError(
        "powershell.exe not reachable - Windows interop is required but "
        "/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe was not found"
    )


def _to_windows_path(path: Path) -> str:
    """Translate a WSL path into a Windows path for powershell.exe."""
    proc = subprocess.run(
        ["wslpath", "-w", str(path)], capture_output=True, text=True, timeout=30
    )
    if proc.returncode != 0:
        raise RuntimeError(f"wslpath failed for {path}: {proc.stderr.strip()}")
    return proc.stdout.strip()


def run_ps_script(
    script: str,
    extra_args: tuple[str, ...] = (),
    timeout: int = 1800,
) -> dict:
    """Execute `script` with powershell.exe and require exit code 0.

    script     - path relative to the project root, e.g. 'auto_evolve.ps1'.
    extra_args - arguments passed after -File.
    timeout    - seconds before the subprocess is killed.

    Raises on a non-zero exit. Reporting a failed script as success is the exact
    bug this exists to prevent, so there is no best-effort mode; a caller that
    wants to tolerate failure catches the exception itself.
    """
    target = PROJECT_ROOT / script
    if not target.exists():
        raise FileNotFoundError(f"{script} not found at {target}")

    cmd = [
        _powershell(),
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        _to_windows_path(target),
        *[str(a) for a in extra_args],
    ]

    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    if proc.stdout:
        print(proc.stdout)
    if proc.stderr:
        print(proc.stderr)
    if proc.returncode != 0:
        raise RuntimeError(f"{script} failed with exit code {proc.returncode}")

    return {
        "script": script,
        "argv": cmd,
        "returncode": proc.returncode,
        "stdout_tail": proc.stdout[-2000:],
        "stderr_tail": proc.stderr[-2000:],
    }


# --------------------------------------------------------------------------
# http_check
# --------------------------------------------------------------------------
# urllib from the standard library on purpose. The Celery worker already has
# network access to the Windows host and to WSL's own ports, and adding requests
# here would mean an install to keep in step across two Airflow environments.
#
# reachable and healthy are reported separately because they mean different
# things: a connection refused means nothing is listening, while a timeout or a
# non-200 means something is listening but not answering. A bound socket is not
# a ready service.

KNOWN_ENDPOINTS = {
    "portal": "http://localhost:80/tools/health",
    "whatisthis": "http://localhost:8788/assistant",
    "mode_chat": "http://localhost:8022/api/status",
    "infinity_api": "http://localhost:5000/status",
    "airflow_api": "http://localhost:8091/api/v2/monitor/health",
}


def _probe_one(url: str, timeout: int) -> dict:
    started = time.monotonic()
    try:
        with urllib.request.urlopen(url, timeout=timeout) as resp:
            body = resp.read(400).decode("utf-8", "replace")
            code = resp.status
    except urllib.error.HTTPError as exc:
        # A response arrived, so the server is up; the status is the problem.
        body = exc.read(400).decode("utf-8", "replace")
        code = exc.code
    except urllib.error.URLError as exc:
        reason = getattr(exc, "reason", exc)
        refused = isinstance(reason, ConnectionRefusedError)
        return {
            "url": url,
            "reachable": False,
            "healthy": False,
            "status_code": None,
            "detail": "connection refused" if refused else f"unreachable: {reason}",
            "elapsed_ms": round((time.monotonic() - started) * 1000, 1),
        }
    except (TimeoutError, socket.timeout):
        return {
            "url": url,
            "reachable": True,
            "healthy": False,
            "status_code": None,
            "detail": "timeout - listening but not answering within the timeout",
            "elapsed_ms": round((time.monotonic() - started) * 1000, 1),
        }

    return {
        "url": url,
        "reachable": True,
        "healthy": 200 <= code < 300,
        "status_code": code,
        "body_head": body,
        "elapsed_ms": round((time.monotonic() - started) * 1000, 1),
    }


def check_http(urls: str | None = None, timeout: int = 8) -> dict:
    """Return per-URL reachability and health.

    urls    - newline- or comma-separated URLs. Defaults to KNOWN_ENDPOINTS.
    timeout - per-URL timeout in seconds.

    Never raises on an unhealthy service; it raises only when there is nothing
    at all to probe.
    """
    if urls:
        targets = [u.strip() for part in urls.splitlines() for u in part.split(",") if u.strip()]
    else:
        targets = list(KNOWN_ENDPOINTS.values())

    if not targets:
        raise ValueError("no URLs to check - pass urls= or let the known endpoint list apply")

    results = [_probe_one(u, timeout) for u in targets]
    healthy = [r for r in results if r["healthy"]]
    unhealthy = [r for r in results if not r["healthy"]]

    return {
        "checked": len(results),
        "healthy": len(healthy),
        "unhealthy": len(unhealthy),
        "results": results,
        "all_healthy": not unhealthy,
    }


# The manual-trigger surface, kept as a plain dict. It is here so a DAG can
# still dispatch by name out of dag_run.conf; it is not a registry, because it
# is built once at import and cannot be extended at run time.
HELPERS = {
    "wsl_command": run_wsl_command,
    "systemctl_status": systemctl_status,
    "systemctl_sweep": systemctl_sweep,
    "ps_script": run_ps_script,
    "http_check": check_http,
}


def describe() -> dict:
    """List the helpers, for a DAG that wants to print what it can call."""
    import inspect

    out = []
    for name, func in HELPERS.items():
        out.append({
            "name": name,
            "summary": (inspect.getdoc(func) or "").split("\n")[0],
            "signature": str(inspect.signature(func)),
        })
    return {"count": len(out), "helpers": out}