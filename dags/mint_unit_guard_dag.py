# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.244295
"""mint_unit_guard - อ่านสะพานสถานะฝั่ง Mint แล้วฟ้องเมื่อ unit พัง/ข้อมูลเก่า

Why this DAG exists (measured 2026-10-24):
  * WSL/Windows -> Mint = ไม่มี route ทุก port (iptables ว่าง = ไม่ใช่ firewall)
    จึงไม่มี DAG ตัวไหนเรียก Mint ตรง ๆ ได้เลย -- ก่อนหน้านี้ไม่มีใครรู้ว่า
    e2e-check, thiscode-selfbackup, whatisthis-verify failed ค้างอยู่
  * ทิศทางที่ใช้ได้คือ Mint -> Windows: mint_status_push.py เขียน
    data/mint_status.json ทุก 5 นาที (systemd user timer ฝั่ง Mint)
  * งาน guard นี้อ่านไฟล์นั้น และสำคัญพอ ๆ กับ "failed_units ว่างไหม" คือ
    "ไฟล์สดพอไหม" -- ถ้า timer ตาย ไฟล์จะเก่าและ guard ต้องฟ้องเรื่องนั้น
    ไม่ใช่ฟ้องว่า units ปกติไปตลอดกาล

Report, do not touch: unit ที่ failed อาจพังเพราะคนสั่งหยุด -- เจ้าของงานคือ
เจ้าของ unit นั้น ไม่ใช่ guard.
"""


from __future__ import annotations
__version__ = "1.0.0"

import datetime
import json
from pathlib import Path

from airflow.sdk import dag, task

# The project moved C: -> F:; the /mnt/c copy is a stale read-only fragment
# (measured 2026-12-10). Derive from this file, F: root as fallback.
PROJECT = Path(__file__).resolve().parent.parent
if not (PROJECT / "dags").is_dir():
    PROJECT = Path("/mnt/f/Users/User/airflow_migration_project")
STATUS = PROJECT / "data" / "mint_status.json"
SHARED = PROJECT / "data" / "agent_memory" / "shared.md"
MAX_AGE_S = 900          # push ทุก 5 นาที -> เกิน 15 นาที = timer พัง
IGNORE_UNITS = {
    # casper-md5check = legacy unit ของ live-ISO ที่ไม่เคย active บน VM นี้
    "casper-md5check.service",
}


def _alert(text: str) -> None:
    stamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    line = "\n[%s] [WARN] mint_unit_guard: %s" % (stamp, text)
    try:
        SHARED.parent.mkdir(parents=True, exist_ok=True)
        with open(SHARED, "a", encoding="utf-8") as f:
            f.write(line)
    except OSError:
        pass
    print(line.strip(), flush=True)


@dag(
    schedule="*/10 * * * *",
    start_date=datetime.datetime(2026, 10, 24),
    catchup=False,
    is_paused_upon_creation=False,
    max_active_runs=3,
    default_args={"owner": "admin"},
    tags=["guard", "mint", "units"],
)
def mint_unit_guard():
    @task
    def read_bridge() -> dict:
        """อ่าน data/mint_status.json -- ไม่ยิงไป Mint แม้แต่ครั้งเดียว"""
        if not STATUS.exists():
            _alert("bridge file missing: %s -- mint-status-push not running"
                   % STATUS.name)
            return {"ok": False, "reason": "missing"}
        try:
            st = json.loads(STATUS.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            _alert("bridge file unreadable: %s" % exc)
            return {"ok": False, "reason": str(exc)}
        at = st.get("at") or ""
        try:
            when = datetime.datetime.fromisoformat(at.replace("Z", "+00:00"))
            age = (datetime.datetime.now(datetime.timezone.utc) - when).total_seconds()
        except ValueError:
            age = None
        st["age_s"] = int(age) if age is not None else None
        st["ok"] = age is not None and age <= MAX_AGE_S
        if not st["ok"]:
            _alert("status is stale (age=%ss > %ss): mint_status_push timer "
                   "is dead or the SMB push fails" % (age, MAX_AGE_S))
        return st

    @task
    def report(st: dict) -> dict:
        if not st.get("ok"):
            return {"ok": False, "skipped": "stale bridge"}
        failed = [u for u in st.get("failed_units", [])
                  if u not in IGNORE_UNITS]
        if failed:
            _alert("failed units on mint: %s" % ", ".join(failed))
        usb = st.get("usb", {})
        if not usb.get("mounted"):
            _alert("USB 4449-0226 not mounted -- the backup stick is gone")
        mem = st.get("mem", {})
        tight = mem.get("avail_mb") is not None and mem["avail_mb"] < 700
        if tight:
            _alert("mint available memory %sMB (<700MB)" % mem.get("avail_mb"))
        return {"ok": True, "failed_units": failed,
                "usb_mounted": bool(usb.get("mounted")),
                "usb_newest_age_h": usb.get("newest_age_h"),
                "mem_avail_mb": mem.get("avail_mb")}

    report(read_bridge())


mint_unit_guard()
