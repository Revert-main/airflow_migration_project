# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.255694
"""tool_gap — the drift detector for the self-extending tool system.

What it is for
--------------
`data/tool_registry.json` is the *claim* about which tools exist on which
machine. `data/toolscan.py` turns that claim into a measurement by launching
every registered MCP server and doing a real `initialize` + `tools/list`
handshake. This DAG runs that measurement on a schedule and answers one
question: **what is missing, broken, or drifted right now?**

Three kinds of gap, kept separate because they want different fixes:

  - DEAD      registered and expected to work, but the handshake failed. The
              tool is a lie in the config: a bot will try to call it and fail.
  - DRIFT     the server starts but no longer exposes a tool the registry says
              it should (expected_tools missing). The tool shrank under us.
  - UNREGISTERED  a server is live in the machine's opencode.json but absent
              from the registry, so nothing knows it exists.

The output is not just a report. It writes `data/tool_gaps.json` — a queue of
concrete gaps (machine, tool, kind, expected-vs-actual) that the scaffolder
(`data/toolscaffold.py`) reads to decide what to build or repair. That closes
the loop: measure -> detect -> build -> re-measure.

Safety: read-only against every machine. It launches MCP servers to probe them
but never writes a config, never restarts a service, never edits a tool. The
only file it writes is the gaps queue and the shared summary.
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
TOOLSCAN = DATA / "toolscan.py"
GAPS_QUEUE = DATA / "tool_gaps.json"

# The python that owns the scanner. The project venv is what every other
# windows-side script here runs under; the system python would lack nothing
# today but pinning it means the DAG and a hand-run produce identical results.
PYTHON = PROJECT_ROOT / ".venv" / "Scripts" / "python.exe"


def _scan_command() -> tuple[list[str], str]:
    """Build the argv + cwd that run toolscan as WINDOWS python from here.

    The DAG runs inside the WSL Airflow worker, so Path(__file__) resolves to
    /mnt/c/... . But toolscan must execute as Windows python: its windows-machine
    branch launches C:/... commands and spawns wsl.exe / ssh.exe, all of which a
    Linux process cannot exec directly. The launch is therefore mixed-path — the
    exe in /mnt/c form so THIS shell can spawn it, the script and cwd in C:/ form
    so Windows python can open them. Windows python reading the POSIX form
    /mnt/c/... as C:\\mnt\\c\\... (ENOENT) is exactly how the first scheduled run
    died: load_registry (a Path object) passed, measure (a subprocess) did not.
    """
    root = str(PROJECT_ROOT)
    if root.startswith("/mnt/") and len(root) > 7 and root[6] == "/":
        drive = root[5]                      # e.g. 'c'
        rest = root[7:]                      # 'Users/User/airflow_migration_project'
        # Three different readers, three different path forms:
        #   exe (argv[0]) -> spawned by this Linux process: WSL form
        #   script (argv) -> opened by Windows python:      C:/ form
        #   cwd          -> chdir'd by THIS Linux process:  WSL form
        #                     (passing C:/... here is what raised
        #                      FileNotFoundError — Linux chdir can't use it)
        exe = f"/mnt/{drive}/{rest}/.venv/Scripts/python.exe"
        script = f"{drive.upper()}:/{rest}/data/toolscan.py"
        cwd = f"/mnt/{drive}/{rest}/data"
        return [exe, script, "--json"], cwd
    # Already on Windows: run in place.
    return [str(PYTHON), str(TOOLSCAN), "--json"], str(DATA)


def _run_scan(timeout: int = 600, attempts: int = 3) -> dict:
    """Run toolscan.py --json and parse its stdout. Raises on a hard failure.

    The scan is a Windows python.exe spawned from WSL, and that hop is not
    always reliable: on 2026-11-11 the child started, exited, and handed
    back an EMPTY stdout, which json.loads turned into the useless
    "Expecting value: line 1 column 1 (char 0)" while the task looked
    like the scan itself was broken. The same interop was timing out for
    minutes around that run (WSAETIMEDOUT on every wsl.exe call).

    So an empty answer is treated as a transport hiccup and retried, the
    JSON is extracted from whatever came back (a stray line before the
    object is tolerated), and a real failure finally says what it was
    instead of a JSON parser complaint.
    """
    argv, cwd = _scan_command()
    last_err = ""
    for attempt in range(1, attempts + 1):
        proc = subprocess.run(
            argv, capture_output=True, text=True, timeout=timeout, cwd=cwd,
        )
        if proc.returncode not in (0, 1):
            # toolscan exits 1 for drift (a real answer), anything else is a crash.
            raise RuntimeError(
                f"toolscan crashed (rc={proc.returncode}): {proc.stderr[:400]}"
            )
        raw = (proc.stdout or "").strip()
        if not raw:
            # Empty stdout: the child ran but its output never crossed the
            # WSL->Windows boundary. Retry rather than fail the run.
            last_err = "toolscan returned no output (the WSL->Windows hop dropped it)"
            print(f"attempt {attempt}/{attempts}: {last_err}; retrying")
            continue
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            # Tolerate noise before the object (a warning line, a BOM).
            start = raw.find("{")
            if start > 0:
                try:
                    return json.loads(raw[start:])
                except json.JSONDecodeError:
                    pass
            last_err = f"toolscan output was not JSON: {raw[:200]}"
            print(f"attempt {attempt}/{attempts}: {last_err}; retrying")
            continue
    raise RuntimeError(
        f"{last_err} after {attempts} attempts "
        f"(stderr: {(proc.stderr or '')[:300]})"
    )


def _classify(scan: dict, registry: dict) -> list[dict]:
    """Turn a scan into a list of concrete gaps.

    Each gap is {machine, tool, kind, detail, expected, actual} so the
    scaffolder can act on it without re-deriving anything.
    """
    gaps: list[dict] = []
    tools = registry.get("tools", {})

    for machine, m in scan.get("machines", {}).items():
        if m.get("error"):
            gaps.append({
                "machine": machine,
                "tool": None,
                "kind": "CONFIG_UNREADABLE",
                "detail": m["error"],
                "expected": None,
                "actual": None,
            })
            continue

        for tname, entry in sorted(m.get("tools", {}).items()):
            tdef = tools.get(tname, {})
            expected = tdef.get("expected_tools")

            if entry.get("reachable") is False:
                gaps.append({
                    "machine": machine,
                    "tool": tname,
                    "kind": "DEAD",
                    "detail": entry.get("error", "handshake failed"),
                    "expected": expected,
                    "actual": None,
                })
            elif entry.get("drift"):
                gaps.append({
                    "machine": machine,
                    "tool": tname,
                    "kind": "DRIFT",
                    "detail": "server started but is missing expected tools",
                    "expected": expected,
                    "actual": entry.get("tools"),
                })

        for uname in sorted(m.get("unregistered_live", []) or []):
            gaps.append({
                "machine": machine,
                "tool": uname,
                "kind": "UNREGISTERED",
                "detail": "live in opencode.json but absent from registry",
                "expected": None,
                "actual": None,
            })

    return gaps


@dag(
    dag_id="tool_gap",
    start_date=datetime.datetime(2026, 1, 1),
    schedule="*/20 * * * *",
    catchup=False,
    max_active_runs=1,
    tags=["tools", "registry", "gap", "self-extending", "report"],
    default_args={
        "owner": "thisgood",
        "retries": 1,
        "retry_delay": datetime.timedelta(minutes=3),
    },
    doc_md=__doc__,
)
def tool_gap():

    @task
    def load_registry() -> dict:
        """The claim: which tools should exist where."""
        return json.loads((DATA / "tool_registry.json").read_text(encoding="utf-8"))

    @task
    def measure() -> dict:
        """The measurement: run toolscan.py across all three machines.

        This is the expensive task (it launches ~32 MCP servers over ssh/wsl).
        A crash here is a real failure, not a gap, so it raises rather than
        reporting "no gaps" for a scan that never ran.
        """
        return _run_scan()

    @task
    def classify(scan: dict, registry: dict) -> dict:
        """Diff claim vs measurement into concrete, actionable gaps."""
        gaps = _classify(scan, registry)
        machines = list(scan.get("machines", {}).keys())
        counts = {k: sum(1 for g in gaps if g["kind"] == k)
                  for k in ("DEAD", "DRIFT", "UNREGISTERED", "CONFIG_UNREADABLE")}
        return {"gaps": gaps, "machines": machines, "counts": counts,
                "at": scan.get("at")}

    @task
    def write_queue(result: dict) -> dict:
        """Persist the gaps queue for the scaffolder, and summarise.

        The queue is the hand-off point of the whole self-extending loop:
        toolscaffold.py reads exactly this file to decide what to build.
        """
        payload = {
            "generated": datetime.datetime.now().isoformat(),
            "machines": result["machines"],
            "counts": result["counts"],
            "gaps": result["gaps"],
        }
        GAPS_QUEUE.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        print(f"gaps queue written: {GAPS_QUEUE}")

        counts = result["counts"]
        total = sum(counts.values())
        notes = []
        for g in result["gaps"]:
            if g["kind"] == "DEAD":
                notes.append(f"DEAD {g['machine']}/{g['tool']}: {g['detail']}")
            elif g["kind"] == "DRIFT":
                missing = sorted(set(g["expected"] or []) - set(g["actual"] or []))
                notes.append(f"DRIFT {g['machine']}/{g['tool']} missing {missing}")
            elif g["kind"] == "UNREGISTERED":
                notes.append(f"UNREGISTERED {g['machine']}/{g['tool']} "
                             f"- add to tool_registry.json or remove from config")
        if total == 0:
            notes.append("every registered tool answered a real MCP handshake "
                         "on every machine - registry and reality agree")

        overall = verdict(
            FAIL if counts["DEAD"] or counts["CONFIG_UNREADABLE"] else PASS,
            WARN if counts["DRIFT"] or counts["UNREGISTERED"] else PASS,
        )

        rows = {
            "machines measured": ", ".join(result["machines"]),
            "scanned at": result["at"],
            "DEAD (registered, handshake failed)": counts["DEAD"],
            "DRIFT (missing expected tools)": counts["DRIFT"],
            "UNREGISTERED (live, not in registry)": counts["UNREGISTERED"],
            "CONFIG UNREADABLE": counts["CONFIG_UNREADABLE"],
            "total gaps": total,
        }

        return summarise(
            "tool_gap",
            f"tool registry vs reality at "
            f"{datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')}",
            rows,
            overall=overall,
            notes=notes,
        )

    scan = measure()
    registry = load_registry()
    result = classify(scan, registry)
    write_queue(result)


tool_gap()
