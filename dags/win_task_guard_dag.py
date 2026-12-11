# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.260423
"""win_task_guard - เฝ้าดู scheduled tasks ฝั่ง Windows ที่พังแล้วไม่มีใครรู้

Why this DAG exists (measured 2026-10-24):
  * amd-llm, SaraInfinity-StartAll, SARA_TUNNEL, SaraTunnelAutoStart
    ค้าง last result != 0 มาหลายวัน -- ไม่มีตัวไหนเฝ้าดูเลย
  * OllamaStart ตายตั้งแต่ 16 ต.ค. (2147942402 = ไฟล์ไม่พบ)
  * งาน tunnel สองตัวตายพร้อมกันตอน 20:31 วันนี้ = relay เดียวกันล้ม

House rules honoured:
  * never raise at import (this file must stay parseable)
  * every probe has a timeout; a hung probe is a hung scheduler tick
  * report, do not touch: scheduled tasks may be dead on purpose.
    The human or the owning bot decides.
"""


from __future__ import annotations
__version__ = "1.0.0"

import datetime
import json
import subprocess
from pathlib import Path

from airflow.sdk import dag, task

# The project moved C: -> F:; the /mnt/c copy is a stale read-only fragment
# (measured 2026-12-10). Derive from this file, F: root as fallback.
PROJECT = Path(__file__).resolve().parent.parent
if not (PROJECT / "dags").is_dir():
    PROJECT = Path("/mnt/f/Users/User/airflow_migration_project")
REPORT = PROJECT / "data" / "win_task_guard.json"
SHARED = PROJECT / "data" / "agent_memory" / "shared.md"

# 267011 = SCHED_S_TASK_HAS_NOT_RUN: a trigger that has never fired is not a
# failure (OneDrive/GPU Tweak/Cloud ทั้งร้อยอย่างจะได้ไม่ร้อง)
NEVER_RUN = {0, 267011}

PS = r"""
$ErrorActionPreference = 'SilentlyContinue'
$rows = foreach ($t in Get-ScheduledTask) {
  $i = $t | Get-ScheduledTaskInfo
  if ($i.LastRunTime -eq $null) { continue }        # never ran: skip
  if ($i.LastTaskResult -eq 0) { continue }         # fine: skip
  [pscustomobject]@{
    task   = $t.TaskName
    path   = $t.TaskPath
    state  = "$($t.State)"
    result = $i.LastTaskResult
    ran    = $i.LastRunTime.ToString('yyyy-MM-ddTHH:mm:ss')
    next   = ($i.NextRunTime | ForEach-Object { $_.ToString('yyyy-MM-ddTHH:mm:ss') })
  }
}
$rows | ConvertTo-Json -Compress
"""


def _alert(text: str) -> None:
    """เหมือน system_guard: memory ของ bot เจ้าของ + shared.md ห้ามพึ่ง HTTP"""
    stamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    line = "\n[%s] [WARN] win_task_guard: %s" % (stamp, text)
    try:
        SHARED.parent.mkdir(parents=True, exist_ok=True)
        with open(SHARED, "a", encoding="utf-8") as f:
            f.write(line)
    except OSError:
        pass
    print(line.strip(), flush=True)


@dag(
    schedule="23 */6 * * *",          # ทุก 6 ชม. -- tasks ไม่ได้ตายทุกนาที
    start_date=datetime.datetime(2026, 10, 24),
    catchup=False,
    is_paused_upon_creation=False,
    max_active_runs=3,
    default_args={"owner": "admin"},
    tags=["guard", "windows", "scheduled-task"],
)
def win_task_guard():
    @task
    def scan_failed_tasks() -> dict:
        """powershell.exe ผ่าน WSL interop: ไม่ต้องมี channel ไม่ต้องมี token"""
        try:
            proc = subprocess.run(
                ["/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe",
                 "-NoProfile", "-NonInteractive", "-Command", PS],
                capture_output=True, text=True, timeout=120,
                stdin=subprocess.DEVNULL)
        except subprocess.TimeoutExpired:
            return {"ok": False, "error": "powershell timed out after 120s"}
        except Exception as exc:  # noqa: BLE001 - recorded, never swallowed
            return {"ok": False, "error": f"{type(exc).__name__}: {exc}"}

        raw = (proc.stdout or "").strip()
        if not raw:
            # ว่าง = ทุก task ปกติ (หรือ powershell พิมพ์อะไรสักอย่างลง stderr)
            return {"ok": True, "failing": [], "note": "clean",
                    "stderr": (proc.stderr or "")[:200]}

        try:
            rows = json.loads(raw)
        except ValueError:
            return {"ok": False, "error": "unparseable json",
                    "head": raw[:300]}
        if isinstance(rows, dict):
            rows = [rows]

        failing = [r for r in rows if r.get("result") not in (0, 267011)]
        out = {"ok": True, "failing": failing, "count": len(failing),
               "at": datetime.datetime.utcnow().isoformat() + "Z"}
        try:
            REPORT.write_text(json.dumps(out, indent=1), encoding="utf-8")
        except OSError:
            pass
        if failing:
            names = ", ".join(f"{r['task']}({r['result']})" for r in failing[:8])
            _alert(f"{len(failing)} scheduled task(s) failing: {names}")
        return out

    scan_failed_tasks()


win_task_guard()
