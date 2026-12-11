# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.258508
"""Unified Knowledge Bridge DAG — probe all services, write raw results to E:\\ every run.

Runs every 2 minutes. Writes to:
- E:\\airflow_migration_project\\output\\exports\\export-{timestamp}\\ (raw probe data, every run)
- E:\\airflow_migration_project\\infinity_memory\\knowledge_bridge\\cache\\ (TTL cache)
- E:\\airflow_migration_project\\infinity_memory\\knowledge_bridge\\latest.json (merged)
"""


from __future__ import annotations
__version__ = "1.0.0"

import datetime
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

from airflow.sdk import dag, task
from airflow.task.trigger_rule import TriggerRule

sys.path.insert(0, str(Path(__file__).resolve().parent))
from infinity_cache import get_or_probe, cache_stats

# All output goes to E:\
PROJECT_ROOT = Path("E:/airflow_migration_project")
KNOWLEDGE_DIR = PROJECT_ROOT / "infinity_memory" / "knowledge_bridge"
EXPORT_DIR = PROJECT_ROOT / "output" / "exports"

ENDPOINTS = {
    "airflow_api": "http://127.0.0.1:8091/api/v2/monitor/health",
    "windows_portal": "http://127.0.0.1:80/tools/health",
    "wsl_portal_proxy": "http://127.0.0.1:8081/",
    "localsync": "http://127.0.0.1:8092/status",
    "opencode_gateway": "http://127.0.0.1:4096/api/info",
    "opencode_gateway_alt": "http://127.0.0.1:4097/api/info",
}

REQUIRED_UNITS = [
    "postgres", "redis-server", "airflow-scheduler", "airflow-api-server",
    "airflow-celery-worker", "airflow-triggerer", "airflow-dag-processor",
    "localsync", "portal-proxy",
]

TIMEOUT_SEC = 10
CIRCUIT_BREAKER_THRESHOLD = 3


def _http_get(url: str, timeout: int = TIMEOUT_SEC) -> dict:
    req = urllib.request.Request(url, headers={"Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        body = r.read()
        return json.loads(body) if body else {}


def _check_endpoint(name: str, url: str) -> dict:
    record = {"name": name, "url": url, "status": "unknown", "latency_ms": None, "detail": None}
    try:
        start = datetime.datetime.now()
        data = _http_get(url)
        elapsed = (datetime.datetime.now() - start).total_seconds() * 1000
        record["status"] = "up"
        record["latency_ms"] = round(elapsed, 1)
        for k in ("components", "exec_gate", "hostname", "pid", "version"):
            if k in data:
                record[k] = data[k]
    except urllib.error.HTTPError as e:
        record["status"] = "http_error"
        record["detail"] = f"HTTP {e.code}"
    except Exception as e:
        record["status"] = "down"
        record["detail"] = f"{type(e).__name__}: {e}"
    return record


def _check_endpoint_with_retry(name: str, url: str, retries: int = CIRCUIT_BREAKER_THRESHOLD) -> dict:
    last_record = None
    for attempt in range(1, retries + 1):
        record = _check_endpoint(name, url)
        last_record = record
        if record["status"] == "up":
            return record
        if attempt < retries:
            time.sleep(1)
    last_record["detail"] = f"{last_record.get('detail', 'unknown')} (circuit open after {retries} attempts)"
    last_record["status"] = "circuit_open"
    return last_record


def _check_systemd_units() -> dict:
    units = {}
    for unit in REQUIRED_UNITS:
        try:
            result = subprocess.run(
                ["systemctl", "--user", "is-active", unit],
                capture_output=True, text=True, timeout=8,
            )
            state = result.stdout.strip()
            if not state:
                result = subprocess.run(
                    ["systemctl", "is-active", unit],
                    capture_output=True, text=True, timeout=8,
                )
                state = result.stdout.strip() or "unknown"
            units[unit] = state
        except Exception:
            units[unit] = "error"
    return units


def _check_disk_space() -> dict:
    mounts = {}
    for mount in ("/mnt/c", "/mnt/e"):
        try:
            result = subprocess.run(["df", "-h", mount], capture_output=True, text=True, timeout=8)
            lines = result.stdout.strip().split("\n")
            if len(lines) >= 2:
                parts = lines[1].split()
                mounts[mount] = {"size": parts[1], "used": parts[2], "available": parts[3], "use_percent": parts[4]}
        except Exception:
            mounts[mount] = {"error": "unreadable"}
    return mounts


def _check_memory() -> dict:
    mem = {}
    try:
        with open("/proc/meminfo") as f:
            for line in f:
                key, _, val = line.partition(":")
                try:
                    mem[key.strip()] = int(val.split()[0]) // 1024
                except (ValueError, IndexError):
                    pass
    except Exception:
        pass
    return mem


def _write_raw_export(timestamp: str, endpoints: dict, systemd_units: dict, disk_space: dict, memory: dict) -> Path:
    """Write raw probe results to E:\\exports\\export-{timestamp}/"""
    export_dir = EXPORT_DIR / f"export-{timestamp}"
    export_dir.mkdir(parents=True, exist_ok=True)

    raw = {
        "timestamp": timestamp,
        "endpoints": endpoints,
        "systemd_units": systemd_units,
        "disk_space": disk_space,
        "memory": memory,
    }

    raw_path = export_dir / "raw_probes.json"
    raw_path.write_text(json.dumps(raw, indent=2, default=str), encoding="utf-8")

    # Also write individual files
    for name, data in endpoints.items():
        ep_path = export_dir / f"endpoint_{name}.json"
        ep_path.write_text(json.dumps(data, indent=2, default=str), encoding="utf-8")

    return export_dir


@dag(
    dag_id="unified_knowledge_bridge",
    start_date=datetime.datetime(2026, 1, 1),
    schedule="*/5 * * * *",  # tuned 2026-12-12: was */2 -- every-2-min probing on a RAM-tight box (932 MB free measured); */5 matches the guard fleet cadence
    catchup=False,
    max_active_runs=1,
    tags=["knowledge", "bridge", "monitoring", "unified"],
    default_args={"owner": "sarah_ai", "retries": 1, "retry_delay": datetime.timedelta(minutes=2)},
    doc_md=__doc__,
)
def unified_knowledge_bridge():

    @task
    def probe_airflow_api() -> dict:
        return get_or_probe("airflow_api", lambda: _check_endpoint_with_retry("airflow_api", ENDPOINTS["airflow_api"]))

    @task
    def probe_windows_portal() -> dict:
        return get_or_probe("windows_portal", lambda: _check_endpoint_with_retry("windows_portal", ENDPOINTS["windows_portal"]))

    @task
    def probe_wsl_portal_proxy() -> dict:
        return get_or_probe("wsl_portal_proxy", lambda: _check_endpoint_with_retry("wsl_portal_proxy", ENDPOINTS["wsl_portal_proxy"]))

    @task
    def probe_localsync() -> dict:
        return get_or_probe("localsync", lambda: _check_endpoint_with_retry("localsync", ENDPOINTS["localsync"]))

    @task
    def probe_opencode_gateway() -> dict:
        def _probe():
            result = _check_endpoint_with_retry("opencode_gateway", ENDPOINTS["opencode_gateway"])
            if result["status"] != "up":
                alt = _check_endpoint_with_retry("opencode_gateway_alt", ENDPOINTS["opencode_gateway_alt"])
                if alt["status"] == "up":
                    alt["note"] = "primary 4096 was down; using alternate 4097"
                    return alt
            return result
        return get_or_probe("opencode_gateway", _probe)

    @task
    def check_systemd_units() -> dict:
        return get_or_probe("systemd_units", _check_systemd_units)

    @task
    def check_disk_space() -> dict:
        return get_or_probe("disk_space", _check_disk_space)

    @task
    def check_memory() -> dict:
        return get_or_probe("memory", _check_memory)

    @task(trigger_rule=TriggerRule.ALL_DONE)
    def compile_and_export(
        airflow_api: dict, windows_portal: dict, wsl_portal_proxy: dict,
        localsync: dict, opencode_gateway: dict, systemd_units: dict,
        disk_space: dict, memory: dict,
    ) -> dict:
        timestamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        ts_compact = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")

        endpoints = {
            "airflow_api": airflow_api, "windows_portal": windows_portal,
            "wsl_portal_proxy": wsl_portal_proxy, "localsync": localsync,
            "opencode_gateway": opencode_gateway,
        }

        # Write raw export to E:\
        export_path = _write_raw_export(ts_compact, endpoints, systemd_units, disk_space, memory)

        # Compute overall state
        up_count = sum(1 for e in endpoints.values() if e.get("status") == "up")
        total_count = len(endpoints)
        inactive_units = [u for u, s in systemd_units.items() if s != "active"]

        if up_count == total_count and not inactive_units:
            overall = "fully_connected"
        elif up_count >= total_count - 1 and len(inactive_units) <= 1:
            overall = "degraded"
        else:
            overall = "disconnected"

        graph = {
            "timestamp": timestamp, "overall": overall,
            "endpoints": endpoints, "systemd_units": systemd_units,
            "disk_space": disk_space, "memory": memory,
            "cache_stats": cache_stats(),
            "export_path": str(export_path),
            "summary": {
                "endpoints_up": f"{up_count}/{total_count}",
                "inactive_units": inactive_units,
                "opencode_pid": opencode_gateway.get("pid"),
                "airflow_version": airflow_api.get("version", "unknown"),
                "windows_hostname": windows_portal.get("hostname", "unknown"),
            },
        }

        # Write to infinity_memory (symlink to E:\)
        KNOWLEDGE_DIR.mkdir(parents=True, exist_ok=True)
        (KNOWLEDGE_DIR / "latest.json").write_text(json.dumps(graph, indent=2, default=str), encoding="utf-8")

        # Write markdown
        lines = [
            f"# Knowledge Bridge — {timestamp}",
            f"**Overall:** `{overall}` | **Endpoints:** {up_count}/{total_count} up",
            "", "| Service | Status | Latency |", "|---------|--------|---------|",
        ]
        for name, ep in endpoints.items():
            lines.append(f"| {name} | {ep.get('status')} | {ep.get('latency_ms', '?')} ms |")
        lines.extend(["", "## systemd Units", "", "| Unit | State |", "|------|-------|"])
        for unit, state in systemd_units.items():
            lines.append(f"| {unit} | {state} |")
        (KNOWLEDGE_DIR / "latest.md").write_text("\n".join(lines), encoding="utf-8")

        print(f"[knowledge_bridge] overall={overall} endpoints={up_count}/{total_count} export={export_path}")
        return graph

    airflow_api = probe_airflow_api()
    windows_portal = probe_windows_portal()
    wsl_portal_proxy = probe_wsl_portal_proxy()
    localsync = probe_localsync()
    opencode_gateway = probe_opencode_gateway()
    systemd_units = check_systemd_units()
    disk_space = check_disk_space()
    memory = check_memory()

    compile_and_export(
        airflow_api, windows_portal, wsl_portal_proxy,
        localsync, opencode_gateway, systemd_units, disk_space, memory,
    )


unified_knowledge_bridge()
