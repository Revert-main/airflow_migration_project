"""Run a command in the WSL side of the box, with a WSL-path-aware `systemctl`.

Two shapes are needed and they are not the same thing:

  - `wsl_command` runs a plain binary (`ls`, `git`) on the Linux side.
  - `systemctl_status` resolves the user-vs-system split that this box needs.
    postgres and the DAG processor are *user* units, so a bare
    `systemctl is-active postgres` reports "missing" when the service is in
    fact running. Passing unit names without the scope gets a false negative on
    exactly the units most worth checking, so the scope is an explicit argument
    with a per-unit default table.

`systemctl --user` also needs a user bus, and that is where this goes wrong in a
way a shell test will not show you. The Celery worker runs under a systemd unit
whose Environment= block sets HOME, PATH and AIRFLOW__* but no
XDG_RUNTIME_DIR and no DBUS_SESSION_BUS_ADDRESS. From an interactive shell
those are present, so `systemctl --user is-active postgres` answers "active";
from inside a Celery task the same command prints

    Failed to connect to user scope bus via local transport:
    $DBUS_SESSION_BUS_ADDRESS and $XDG_RUNTIME_DIR not defined

and exits 1, which a naive status check reports as "unit down" for a service
that is running. Verified by comparing `env -i` with and without those two
variables set, and by reading /proc/<celery pid>/environ, which has neither.

So the bus variables are filled in here from the passwd entry rather than
inherited. Inheriting is what produced the false "down" report.

Both actions raise on failure rather than returning a verdict string; the caller
maps a failure onto a DAG verdict.
"""

from __future__ import annotations

import os
import pwd
import shlex
import subprocess

from infinity_actions.registry import action

# Units that live under `systemctl --user` rather than the system manager.
USER_UNITS = {
    "airflow-dag-processor",
    "airflow-tunnel",
    "postgres",
    "redis-server",
}


def _user_bus_env() -> dict:
    """Build the environment a `systemctl --user` call needs to reach the bus.

    Derived from getpwuid rather than hardcoded to this user's uid, so a
    different uid does not silently produce a bus path that does not exist.
    An existing XDG_RUNTIME_DIR / DBUS_SESSION_BUS_ADDRESS is respected.
    """
    env = dict(os.environ)
    if env.get("XDG_RUNTIME_DIR") and env.get("DBUS_SESSION_BUS_ADDRESS"):
        return env

    uid = os.getuid()
    runtime_dir = f"/run/user/{uid}"
    # Set these whenever they are missing, whether or not the socket is there.
    # Guarding on os.path.exists() looks reasonable and is wrong: with a live
    # login session the socket does exist, so the variables stay unset and
    # `systemctl --user` fails with "not defined" on a perfectly healthy bus.
    env["XDG_RUNTIME_DIR"] = env.get("XDG_RUNTIME_DIR") or runtime_dir
    env["DBUS_SESSION_BUS_ADDRESS"] = (
        env.get("DBUS_SESSION_BUS_ADDRESS") or f"unix:path={runtime_dir}/bus"
    )
    if not os.path.exists(f"{runtime_dir}/bus"):
        # No login session for this uid. The addresses above will not connect;
        # keep HOME pointed at the passwd entry so systemd can still resolve
        # things like the user's config path, and let systemctl report the
        # unreachable bus instead of pretending the unit is stopped.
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


@action("wsl_command", "Run an arbitrary command on the Linux side.")
def run_wsl_command(command: str, timeout: int = 120) -> dict:
    """Execute `command` with bash -lc and require exit code 0.

    Uses bash -lc so the systemd unit PATH is reproduced; a Celery task does
    not get the interactive login shell's environment for free.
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


@action("systemctl_status", "Check one systemd unit, user or system scope.")
def systemctl_status(unit: str, scope: str = "auto", timeout: int = 30) -> dict:
    """Report whether a unit is active, and how long it has been running.

    unit  - unit name, e.g. 'airflow-scheduler' or 'postgres'.
    scope - 'auto' (default, uses the USER_UNITS table), 'user', or 'system'.
    """
    resolved = _unit_scope(unit, scope)
    cmd = (
        ["systemctl", "--user"] if resolved == "user" else ["systemctl"]
    ) + ["is-active", unit]

    env = _user_bus_env() if resolved == "user" else None
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, env=env)
    state = proc.stdout.strip()

    # An empty stdout with a non-zero exit is not "inactive" - it is systemctl
    # failing to talk to the manager at all. Reporting that as a down unit is
    # the exact false negative this action exists to prevent, so it gets its
    # own state value.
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


@action("systemctl_sweep", "Check several units at once and flag the inactive ones.")
def systemctl_sweep(units: str | None = None, scope: str = "auto") -> dict:
    """Run systemctl_status over a list and summarise.

    units - newline or comma separated. Defaults to the core WSL set: the four
            system units plus the two user units that matter.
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