"""botjoy_relay_probe - โปรบ relay ก่อน do_brief จะได้ไม่ตายลูก

Why this DAG exists (measured 2026-10-24):
  * infinity_botjoy_studio/do_brief ตายด้วย "the model did not answer"
    (relay 127.0.0.1:4197 timeout) ลาก downstream 5 task เป็น
    upstream_failed, 28/30 รันล้มเหลว
  * วัดตอน 22:40: 4197 ไม่มี listener ใน WSL และไม่มีใน Windows ด้วย --
    คือตายสนิท ไม่ใช่ช้า. ไม่มีตัวไหนฟ้องก่อนนอกจากตัว task ที่ตายเอง
  * probe ตรง ๆ จาก WSL: connection refused = ตายชัด, timeout = ค้าง

Report, do not touch: relay เป็นของ botjoy -- guard ฟ้องอย่างเดียว
ห้าม start/restart เอง เพราะไม่รู้ว่าเจ้าของตั้งใจหยุดหรือกำลัง deploy.
"""

from __future__ import annotations

import datetime
import socket
from pathlib import Path

from airflow.sdk import dag, task

PROJECT = Path("/mnt/c/Users/User/airflow_migration_project")
SHARED = PROJECT / "data" / "agent_memory" / "shared.md"
RELAY = ("127.0.0.1", 4197)


def _alert(text: str) -> None:
    stamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    line = "\n[%s] [WARN] botjoy_relay_probe: %s" % (stamp, text)
    try:
        SHARED.parent.mkdir(parents=True, exist_ok=True)
        with open(SHARED, "a", encoding="utf-8") as f:
            f.write(line)
    except OSError:
        pass
    print(line.strip(), flush=True)


def _probe(host: str, port: int, timeout: float = 3.0) -> str:
    """'up' / 'refused' / 'timeout' -- ค่าที่แยกจากกันได้จริง ไม่ใช่ bool"""
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return "up"
    except ConnectionRefusedError:
        return "refused"
    except OSError as exc:
        return "timeout" if "timed out" in str(exc).lower() else "error: %s" % exc


@dag(
    schedule="*/15 * * * *",
    start_date=datetime.datetime(2026, 10, 24),
    catchup=False,
    is_paused_upon_creation=False,
    max_active_runs=1,
    default_args={"owner": "admin"},
    tags=["guard", "botjoy", "relay"],
)
def botjoy_relay_probe():
    @task
    def probe_relay() -> dict:
        state = _probe(*RELAY)
        out = {"relay": "%s:%s" % RELAY, "state": state,
               "at": datetime.datetime.utcnow().isoformat() + "Z"}
        if state != "up":
            _alert("relay %s:%s is %s -- infinity_botjoy_studio/do_brief "
                   "will fail its next run"
                   % (RELAY[0], RELAY[1], state))
        out["ok"] = state == "up"
        return out

    probe_relay()


botjoy_relay_probe()
