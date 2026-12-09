# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.240256
"""A UI for the terminal: Airflow runs commands, this page shows them.

One DAG, `infinity_terminal_ui`, holds no logic of its own. It reads a command
file that any editor can write, runs what is in it, and records the result.
The page at /terminal-ui reads those same records, so what is on screen is
what Airflow actually ran -- not a chat window pretending to be a shell.

Every row keeps: the command, the shell it went to (pwsh or bash), the exit
code, the wall-clock time, and the output. Nothing is summarised away, because
a green row that hides the error is worse than a red one.

Written in English like every other file in this project.
"""


from __future__ import annotations
__version__ = "1.0.0"

import datetime as dt
import json
import subprocess
import time
from pathlib import Path

from airflow.sdk import dag, task

PROJECT_ROOT = Path(__file__).resolve().parent.parent
STATE_DIR = PROJECT_ROOT / "data" / "terminal_ui"
QUEUE_FILE = STATE_DIR / "queue.json"
HISTORY_FILE = STATE_DIR / "history.jsonl"
MAX_OUTPUT = 20000

PWSH = "/mnt/c/Program Files/PowerShell/7/pwsh.exe"
BASH = "/bin/bash"

TZ = dt.timezone(dt.timedelta(hours=7))  # UTC+7, the project's clock


def _now() -> dt.datetime:
    return dt.datetime.now(TZ)


def _stamp() -> str:
    return _now().isoformat(timespec="seconds")


def _load_queue() -> list[dict]:
    """Commands waiting to run.

    A JSON file rather than a database or a queue service: an editor, a
    scheduled task, or the page's own POST route can all write it, and Airflow
    can read it without anything else being installed.
    """
    if not QUEUE_FILE.exists():
        return []
    try:
        rows = json.loads(QUEUE_FILE.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError) as exc:
        print(f"queue unreadable: {exc}")
        return []
    if isinstance(rows, dict):
        # The queue file is an object carrying a "rows" array, not a bare
        # array. Treating the object as "not a list" and returning [] is what
        # made a queued command disappear without a trace: the run reported
        # success and the queue file still held the row.
        rows = rows.get("rows", [])
    return rows if isinstance(rows, list) else []


def _record(entry: dict) -> None:
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    with HISTORY_FILE.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(entry, ensure_ascii=False) + "\n")


@dag(
    dag_id="infinity_terminal_ui",
    start_date=dt.datetime(2026, 10, 6, tzinfo=TZ),
    schedule="*/5 * * * *",
    catchup=False,
    max_active_runs=1,
    tags=["infinity", "terminal", "ui", "powershell"],
    default_args={"owner": "whatisthis", "retries": 2,
                  "retry_delay": dt.timedelta(minutes=2)},
    doc_md=__doc__,
)
def infinity_terminal_ui() -> None:

    @task
    def collect() -> dict:
        """Take the queued commands. Written as the last step so a command
        cannot be picked up twice if the run fails later."""
        rows = _load_queue()
        if rows:
            # Emptied as an object carrying an empty rows array, not as a bare
            # "[]". A bare array loses the shape the file documents and the
            # page reads, so the next writer had to cope with two formats.
            QUEUE_FILE.write_text(
                json.dumps({"rows": []}, indent=2), encoding="utf-8")
        print(f"{len(rows)} command(s) queued")
        return {"rows": rows, "collected_at": _stamp()}

    @task
    def execute(collected: dict) -> dict:
        """Run each command in pwsh or bash and record the real result.

        Each row carries its own shell, so a PowerShell script and a shell
        pipeline can both be queued. The exit code decides ok or failed; the
        output is kept whole up to MAX_OUTPUT because the reason a command
        failed is always in the part people trim off.
        """
        results = []
        for row in collected["rows"]:
            command = str(row.get("command", "")).strip()
            if not command:
                results.append({"id": row.get("id"), "ok": False, "rc": 1,
                                "out": "", "err": "empty command",
                                "shell": row.get("shell", "pwsh"), "ms": 0})
                continue
            shell = str(row.get("shell", "pwsh")).lower()
            note = str(row.get("note", ""))[:200]
            if shell == "bash":
                argv, label = [BASH, "-lc", command], "bash"
            elif shell == "pwsh" and Path(PWSH).exists():
                argv, label = [PWSH, "-NoProfile", "-Command", command], "pwsh"
            else:
                results.append({"id": row.get("id"), "ok": False, "rc": 127,
                                "out": "", "err": f"no shell for {shell}",
                                "shell": shell, "ms": 0, "note": note})
                continue

            started = _stamp()
            t0 = time.monotonic()
            try:
                proc = subprocess.run(
                    argv, capture_output=True, text=True,
                    cwd=str(PROJECT_ROOT), timeout=int(row.get("timeout", 600)),
                    stdin=subprocess.DEVNULL,
                )
                rc, out, err = proc.returncode, proc.stdout, proc.stderr
            except subprocess.TimeoutExpired as exc:
                rc = 124
                out = (exc.stdout or b"").decode(errors="replace") if isinstance(exc.stdout, bytes) else (exc.stdout or "")
                err = "timed out"
            except Exception as exc:  # noqa: BLE001 - recorded, never swallowed
                rc, out, err = 125, "", f"{type(exc).__name__}: {exc}"

            entry = {
                "id": row.get("id"),
                "command": command,
                "note": note,
                "shell": label,
                "ok": rc == 0,
                "rc": rc,
                "out": out[-MAX_OUTPUT:],
                "err": err[-8000:],
                "started_at": started,
                "ended_at": _stamp(),
                "ms": int((time.monotonic() - t0) * 1000),
            }
            _record(entry)
            results.append(entry)
            print(f"[{label}] rc={rc} {entry['ms']}ms :: {command[:90]}")
        return {"results": results, "at": _stamp()}

    plan = collect()
    execute(plan)


infinity_terminal_ui()