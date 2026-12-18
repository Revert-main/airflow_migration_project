"""mcp_state_ingest - feed live MCP ecosystem state into Airflow every 15 min.

Before this DAG, MCP health (which servers are connected, how many duplicate
generations each spawned server leaked, config drift like stray `enabled`
keys or stale /mnt/c/ paths, free RAM, key ports) had to be measured by hand
with ad-hoc shell probes. This DAG runs the measurement on a schedule and
persists it where the rest of the system can see it:

  - `data/mcp_state_latest.json`   latest full snapshot (collector-written)
  - `data/mcp_state_history.jsonl` one compact snapshot per run (time series)
  - infinity_summary verdict block per run (PASS/WARN/FAIL)
  - this DAG's own run history in Airflow (state changes are visible as
    verdict flips: e.g. a server dropping out of `opencode mcp list`, a
    stray `enabled` key reappearing in a profile config)

The measurement itself lives in `data/mcp_state_collect.py` (Windows python):
`opencode mcp list` under the serving profile, both profile configs parsed
leniently as JSONC, a pwsh CIM sweep for process counts / duplicate
generations / listening ports, and the reap_stuck.log tail.

Safety: read-only. It never starts or stops a server, never edits a config,
never kills a process. Duplicate generations under a live opencode serve are
session-bound stdio servers - measured 2026-12-13 that killing every
generation of one server removes it from the catalog with no on-demand
respawn - so they are reported here (visibility) instead of being reaped
(reap_stuck.ps1 only reaps dead-parent/watchdog-spawned generations).
"""

from __future__ import annotations
__version__ = "1.0.0"

import datetime
import json
import subprocess
import sys
from pathlib import Path

from airflow.sdk import dag, task

sys.path.insert(0, str(Path(__file__).resolve().parent))
from infinity_summary import FAIL, PASS, WARN, summarise, verdict  # noqa: E402

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATA = PROJECT_ROOT / "data"
COLLECTOR = DATA / "mcp_state_collect.py"
PYTHON = PROJECT_ROOT / ".venv" / "Scripts" / "python.exe"


def _collect_command() -> tuple[list[str], str]:
    """Build argv + cwd to run the collector as WINDOWS python (same
    mixed-path launch as tool_gap_dag): the exe in /mnt/<drive>/ form so this
    Linux worker can spawn it, the script in <DRIVE>:/ form so Windows python
    can open it, cwd in /mnt/ form because Linux chdir needs it."""
    root = str(PROJECT_ROOT)
    if root.startswith("/mnt/") and len(root) > 7 and root[6] == "/":
        drive = root[5]
        rest = root[7:]
        exe = f"/mnt/{drive}/{rest}/.venv/Scripts/python.exe"
        script = f"{drive.upper()}:/{rest}/data/mcp_state_collect.py"
        cwd = f"/mnt/{drive}/{rest}/data"
        return [exe, script, "--json", "--write"], cwd
    return [str(PYTHON), str(COLLECTOR), "--json", "--write"], str(DATA)


def _run_collect(timeout: int = 300, attempts: int = 2) -> dict:
    """Run the collector and parse its snapshot JSON from stdout.

    The WSL->Windows python.exe hop occasionally returns empty stdout (the
    same transport hiccup tool_gap retries on), so empty output is retried
    once instead of failing the run. A non-zero exit is a real crash."""
    argv, cwd = _collect_command()
    last_err = ""
    for attempt in range(1, attempts + 1):
        proc = subprocess.run(
            argv, capture_output=True, text=True, timeout=timeout, cwd=cwd,
        )
        if proc.returncode != 0:
            raise RuntimeError(
                f"mcp_state_collect crashed (rc={proc.returncode}): {(proc.stderr or '')[:400]}"
            )
        raw = (proc.stdout or "").strip()
        if not raw:
            last_err = "collector returned no output (the WSL->Windows hop dropped it)"
            print(f"attempt {attempt}/{attempts}: {last_err}; retrying")
            continue
        start = raw.find("{")
        if start >= 0:
            try:
                snapshot, _end = json.JSONDecoder().raw_decode(raw, start)
                return snapshot
            except json.JSONDecodeError:
                pass
        last_err = f"collector output was not JSON: {raw[:200]}"
        print(f"attempt {attempt}/{attempts}: {last_err}; retrying")
    raise RuntimeError(f"{last_err} after {attempts} attempts")


@dag(
    dag_id="mcp_state_ingest",
    start_date=datetime.datetime(2026, 1, 1),
    schedule="*/15 * * * *",
    catchup=False,
    max_active_runs=1,
    tags=["mcp", "ingest", "monitoring", "registry"],
    default_args={
        "owner": "thisgood",
        "retries": 1,
        "retry_delay": datetime.timedelta(minutes=3),
    },
    doc_md=__doc__,
)
def mcp_state_ingest():

    @task
    def collect() -> dict:
        """Measure: opencode mcp list + profile configs + process/duplicate
        sweep + ports + reaper tail. Collector also writes
        mcp_state_latest.json and appends mcp_state_history.jsonl."""
        return _run_collect()

    @task
    def write_verdict(snapshot: dict) -> dict:
        """Verdict block for the run. FAIL only when the measurement itself
        is blind (no live sections) or a profile config again contains a
        stray `enabled` key (the file would lie about a server being off).
        Everything else - duplication, low RAM, down ports - is WARN with
        notes, because the fix is a human/session decision, not this DAG's.

        Named write_verdict, not summarise: a task called `summarise` would
        shadow the imported infinity_summary.summarise inside the closure and
        the inner call would hit the @task object instead of the helper
        (TypeError: too many positional arguments - measured 2026-12-13)."""
        ol = snapshot.get("opencode_list", {}) or {}
        pr = snapshot.get("processes", {}) or {}
        profiles = snapshot.get("config_profiles", []) or []
        reaper = snapshot.get("reaper", {}) or {}
        errors = snapshot.get("errors", []) or []

        stray = sum(int(p.get("stray_enabled") or 0) for p in profiles)
        mntc = sum(int(p.get("mnt_c_refs") or 0) for p in profiles)
        cfg_errors = [p.get("error") for p in profiles if p.get("error")]
        dup = pr.get("dup_groups") or []
        worst = dup[0] if dup else None
        dead_parent_roots = sum(int(g.get("dead_parent_roots") or 0) for g in dup)
        ports_down = pr.get("ports_down") or []
        free_gb = pr.get("free_gb")

        notes = []
        if stray:
            notes.append(f"{stray} stray 'enabled' key(s) under mcp.servers.* - "
                         "ignored by opencode, so a server the file claims is off still runs; "
                         "see data/mcp_fix_disabled_key.ps1 history")
        if mntc:
            notes.append(f"{mntc} stale /mnt/c/ path reference(s) in profile configs "
                         "(project lives on F: now)")
        for g in dup[:3]:
            notes.append(f"duplicate generations: {int(g.get('roots') or 0)} roots "
                         f"({int(g.get('procs') or 0)} procs) for {str(g.get('sig'))[:70]} - "
                         "session-bound under live serve, reported not reaped")
        if dead_parent_roots:
            notes.append(f"{dead_parent_roots} dead-parent duplicate root(s) present - "
                         "reap_stuck.ps1 will reap these on its next scheduled run")
        if ports_down:
            notes.append(f"ports not listening at measure time: {ports_down} "
                         "(a port mid-restart also lands here - check before acting)")
        if cfg_errors:
            notes.append(f"profile config unreadable: {cfg_errors}")
        if errors:
            notes.append(f"collector section errors: {errors}")

        overall = verdict(
            FAIL if (not ol.get("ok") and not pr.get("ok")) or stray else PASS,
            WARN if errors or cfg_errors or mntc
            or (worst and int(worst.get("roots") or 0) >= 4)
            or (free_gb is not None and float(free_gb) < 1.0)
            or 80 in ports_down or 8091 in ports_down
            else PASS,
        )

        rows = {
            "mcp connected/disabled": f"{ol.get('connected')}/{ol.get('disabled')} of {ol.get('total')}",
            "config profiles (F+C)": ", ".join(
                f"{p.get('servers')}srv/{p.get('disabled')}dis" for p in profiles) or "none",
            "stray enabled keys": stray,
            "stale /mnt/c refs": mntc,
            "processes total": pr.get("total_procs"),
            "python/node/conhost": f"{pr.get('python_procs')}/{pr.get('node_procs')}/{pr.get('conhost_procs')}",
            "free RAM GB": free_gb,
            "dup groups (roots>1)": len(dup),
            "worst dup": (f"{worst.get('roots')} roots: {str(worst.get('sig'))[:60]}" if worst else "none"),
            "dead-parent dup roots": dead_parent_roots,
            "ports down": ", ".join(str(p) for p in ports_down) or "none",
            "reaper MCP kills 24h": reaper.get("mcp_dup_kills_24h"),
            "snapshot at": snapshot.get("generated_at"),
        }
        return summarise(
            "mcp_state_ingest",
            "live MCP ecosystem state (opencode list + configs + processes)",
            rows,
            overall=overall,
            notes=notes,
        )

    snapshot = collect()
    write_verdict(snapshot)


mcp_state_ingest()
