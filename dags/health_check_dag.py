"""Health check DAG: periodic snapshot of system state for the operator.

Runs every 5 minutes and records:
- Ubuntu resource usage (CPU, memory, disk)
- Running systemd user units and their state
- Airflow component heartbeats (via the portal API)
- Windows portal reachability and gate status
- SMB read-only status on the Windows project folder
- Mint state via the 5-minute push file (no WSL->Mint HTTP route)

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
    import urllib.request
    urls = [
        "http://127.0.0.1:8091/api/v2/monitor/health",             # local WSL Airflow
        "http://192.168.144.1/airflow-api/api/v2/monitor/health",  # Mint bridge (live IP)
        "http://192.168.108.128/airflow-api/api/v2/monitor/health",  # old Mint IP fallback
        "http://127.0.0.1:8080/airflow-api/api/v2/monitor/health",  # legacy proxy path
    ]
    for api in urls:
        try:
            req = urllib.request.Request(api, headers={"Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=5) as r:
                parsed = json.loads(r.read() or b"{}")
            result.update(parsed)
            result["reachable"] = True
            result["via"] = api
            break
        except Exception:
            continue
    return result


def _read_windows_gate() -> dict:
    """Read the exec-gate status from the portal's /tools/health endpoint."""
    result = {"portal_up": False, "exec_gate": "unknown", "readable": "unknown"}
    import urllib.request
    urls = [
        "http://192.168.144.1:8081/tools/health",   # Mint portal proxy -> Windows portal
        "http://192.168.108.128:8081/tools/health",  # old Mint IP fallback
        "http://127.0.0.1:8080/tools/health",       # legacy local proxy path
    ]
    for api in urls:
        try:
            req = urllib.request.Request(api, headers={"Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=5) as r:
                parsed = json.loads(r.read() or b"{}")
            result.update(parsed)
            result["portal_up"] = bool(parsed.get("ok"))
            result["via"] = api
            break
        except Exception:
            continue
    return result




def _read_mint_health() -> dict:
    """Mint state via its 5-minute push file; no WSL->Mint HTTP route exists.

    Measured 2026-10-24: WSL cannot reach Mint by HTTP at all (no route), and
    192.168.144.1 is the Windows LAN NIC, not Mint. The working direction is
    Mint -> Windows: a user timer on Mint writes data/mint_status.json every
    5 minutes. Read the file and its age; stale means the push timer is dead.
    """
    import time
    out = {"mint_status_age_s": None, "mint_failed_units": None,
           "mint_push": "missing"}
    status = PROJECT_ROOT / "data" / "mint_status.json"
    try:
        out["mint_status_age_s"] = round(time.time() - status.stat().st_mtime, 1)
        data = json.loads(status.read_text(encoding="utf-8") or "{}")
        failed = data.get("failed_units") or data.get("failed") or []
        out["mint_failed_units"] = list(failed)
        out["mint_push"] = "fresh" if out["mint_status_age_s"] <= 900 else "stale"
    except Exception:
        pass
    return out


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


    @task
    def capture_mint() -> dict:
        """Mint-side health, reached directly from WSL."""
        return _read_mint_health()

    @task(trigger_rule=TriggerRule.ALL_DONE)
    def summarise_snapshot(
        ubuntu: dict,
        airflow: dict,
        windows: dict,
        mint: dict,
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
            "mint push": mint.get("mint_push", "?"),
            "mint status age s": str(mint.get("mint_status_age_s", "?")),
            "mint failed units": ", ".join(mint.get("mint_failed_units") or []) or "none",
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
    mint = capture_mint()
    windows = capture_windows_gate()
    summarise_snapshot(ubuntu, airflow, windows, mint)


health_check()