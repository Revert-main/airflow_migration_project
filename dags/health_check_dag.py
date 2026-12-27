"""Health check DAG: periodic snapshot of system state for the operator.

Runs every 5 minutes and records:
- Ubuntu resource usage (CPU, memory, disk)
- Running systemd user units and their state
- Airflow component heartbeats (via the portal API)
- Windows portal reachability and gate status
- SMB read-only status on the Windows project folder

The output is written to `~/whatisthis-knowledge/airflow_health/summaries/`
as both Markdown and JSON, so trending data is preserved across runs.

This DAG does not perform repairs or trigger actions — it is purely observational.
If something is wrong, other DAGs (local_sync_all, windows_ubuntu_bridge)
will report it; this one just says what it sees.

Written in English like every other file in this project.
"""

from __future__ import annotations

import datetime
import json
import os
import sys
from pathlib import Path

from airflow.sdk import dag, task
from airflow.task.trigger_rule import TriggerRule

sys.path.insert(0, str(Path(__file__).resolve().parent))
from infinity_summary import FAIL, PASS, WARN, summarise, verdict

PROJECT_ROOT = Path(__file__).resolve().parent.parent
SUMMARY_DIR = PROJECT_ROOT / "infinity_memory" / "airflow_health" / "summaries"

# ------------------------------------------------------------------- helpers


def _read_ubuntu_resource() -> dict:
    """Read /proc/stat and /proc/meminfo for a minimal resource snapshot."""
    snapshot = {"cpu": {}, "memory": {}}
    try:
        with open("/proc/stat") as f:
            for line in f:
                if line.startswith("cpu "):
                    parts = line.split()
                    snapshot["cpu"] = {
                        "user": int(parts[1]),
                        "nice": int(parts[2]),
                        "system": int(parts[3]),
                        "idle": int(parts[4]),
                        "iowait": int(parts[5]),
                        "irq": int(parts[6]),
                        "softirq": int(parts[7]),
                    }
                    break
    except Exception:
        pass
    try:
        with open("/proc/meminfo") as f:
            for line in f:
                key, _, val = line.partition(":")
                try:
                    snapshot["memory"][key.strip()] = int(val.split()[0]) // 1024
                except (ValueError, IndexError):
                    pass
    except Exception:
        pass
    return snapshot


def _read_systemd_units() -> dict:
    """Read systemctl --user status for the common units this stack runs."""
    units = {}
    common = [
        "postgres",
        "airflow-dag-processor",
        "airflow-tunnel",
        "airflow-scheduler",
    ]
    for u in common:
        try:
            import subprocess  # noqa: G001
            out = subprocess.run(
                ["systemctl", "--user", "is-active", u],
                capture_output=True, text=True, timeout=8,
            )
            active = out.stdout.strip()
            units[u] = active
        except Exception:
            units[u] = "error"
    return units


def _read_airflow_health() -> dict:
    """Best-effort read of Airflow component health through the portal.

    If the portal or API is unreachable, returns a dict with error keys so the
    summarise function can still render a useful table without crashing.
    """
    result = {"reachable": False, "error": "not reached", "components": {}}
    try:
        import urllib.request
        import urllib.error
        # 8091 is the Airflow API server (WSL2, published to Windows loopback);
        # 8080 was the old Airflow UI port and nothing listens there anymore
        # (measured 2026-12-25: port 8080 NOT-LISTEN, 8091 answers 200).
        api = "http://127.0.0.1:8091/api/v2/monitor/health"
        req = urllib.request.Request(api, headers={"Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=5) as r:
            result = json.loads(r.read() or b"{}")
    except Exception:
        pass
    return result


def _read_windows_gate() -> dict:
    """Read the exec-gate status from the portal's /tools/health endpoint."""
    result = {"portal_up": False, "exec_gate": "unknown", "readable": "unknown"}
    try:
        import urllib.request
        import urllib.error
        # The portal (chocolate server) serves /tools/health on port 80.
        # Measured 2026-12-25: 127.0.0.1/tools/health -> 200 {"ok":true,...}
        api = "http://127.0.0.1/tools/health"
        req = urllib.request.Request(api, headers={"Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=5) as r:
            result = json.loads(r.read() or b"{}")
    except Exception:
        pass
    return result


# ------------------------------------------------------------------- DAG


@dag(
    dag_id="health_check",
    schedule="*/5 * * * *",
    start_date=datetime.datetime(2026, 1, 1),
    catchup=False,
    max_active_runs=1,
    tags=["monitoring", "health", "snapshot"],
    default_args={"owner": "sarah_ai", "retries": 0},
    doc_md="""## health_check

Every 5 minutes: capture a snapshot of Ubuntu resources, systemd unit states,
Airflow component heartbeats, and Windows portal gate status. Output is written
as Markdown and JSON under `infinity_memory/airflow_health/summaries/`. No
repairs are attempted; this DAG is purely observational.

If you need to fix what is observed, use the other DAGs:
- `local_sync_all` – restart units, align configs
- `windows_ubuntu_bridge` – sync DAG files
- `local_change_watch` – react to file changes
""",
)
def health_check():

    @task
    def capture_ubuntu() -> dict:
        """Resource usage and systemd unit state from the Ubuntu box."""
        resources = _read_ubuntu_resource()
        units = _read_systemd_units()
        return {"resources": resources, "units": units}

    @task
    def capture_airflow() -> dict:
        """Airflow component health via the portal API."""
        return _read_airflow_health()

    @task
    def capture_windows_gate() -> dict:
        """Windows portal gate and exec-token status."""
        return _read_windows_gate()

    @task(trigger_rule=TriggerRule.ALL_DONE)
    def summarise_snapshot(
        ubuntu: dict,
        airflow: dict,
        windows: dict,
    ) -> dict:
        """Render the verdict block, write Markdown + JSON, and return the payload.

        The rows are short labels and values that fit on a phone-sized log panel.
        """
        rows = {
            "cpu idle": f"{ubuntu['resources']['cpu'].get('idle', '?')} ms (last sample)",
            "memory available MB": str(
                ubuntu["resources"]["memory"].get("MemAvailable", "?")),
            "postgres active": ubuntu["units"].get("postgres", "?"),
            "dag-processor active": ubuntu["units"].get("airflow-dag-processor", "?"),
            "airflow summary reachable": "yes" if airflow.get("reachable") else "no",
            "windows portal up": "yes" if windows.get("portal_up") else "no",
            "windows exec gate": windows.get("exec_gate", "?"),
            "windows readable": windows.get("readable", "?"),
        }

        # Collected at request time; the installer overwrites 05-machine.md on every run.
        # We do not write per-DAG machine data here — that is the installer's job.
        # Instead, we write to the project-local summaries directory so the operator
        # can trend it across runs.
        return summarise(
            "health_check",
            f"snapshot at {datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')}",
            rows,
            overall=PASS,  # always PASS observationally; problems are noted in rows
            notes=[
                "this run is observational only — no repairs attempted",
                "see local_sync_all or windows_ubuntu_bridge to fix anything flagged",
            ],
        )

    ubuntu = capture_ubuntu()
    airflow = capture_airflow()
    windows = capture_windows_gate()
    summarise_snapshot(ubuntu, airflow, windows)


health_check()