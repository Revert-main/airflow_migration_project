# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.106310
"""gs_inventory_audit - อ่าน file_inventory.csv แล้วฟ้องเรื่องสุขภาพ inventory

Why this DAG exists (measured 2026-10-24):
  * file_inventory.csv (4086 ไฟล์, 1.84GB) สแกนครั้งเดียวเมื่อ 19 ต.ค. --
    โค้ดที่แก้ไปทั้งหมดอาทิตย์นี้ยังไม่อยู่ใน inventory ใครก็อ้างสถิติเก่า
  * audit นามสกุลค้างส่งอยู่ (gs_inventory.ps1): 58 multi-dot ใน $TextExt
    ตายเพราะ Get-ExtensionKey เอาเฉพาะ segment สุดท้าย, makefile/
    dockerfile/Jenkinsfile ไม่มีจุด = ไม่ match อะไรเลย, .test.ts โดนนับ
    เป็น .test.js, .exe/.zip/.pdf ที่อยู่ใน $TextExt ถูกนับเป็น text
  * DAG นี้ทำ audit ฝั่งข้อมูล (csv) เองได้ ไม่ต้องรัน ps1 ซ้ำ

Report, do not touch: inventory สร้างใหม่ด้วย gs_inventory.ps1 บน Windows
ไม่ใช่จาก guard นี้.
"""


from __future__ import annotations
__version__ = "1.0.0"

import collections
import csv
import datetime
import json
from pathlib import Path

from airflow.sdk import dag, task

# The project moved C: -> F:; the /mnt/c copy is a stale read-only fragment
# (measured 2026-12-10). Derive from this file, F: root as fallback.
PROJECT = Path(__file__).resolve().parent.parent
if not (PROJECT / "dags").is_dir():
    PROJECT = Path("/mnt/f/Users/User/airflow_migration_project")
CSV_FILE = PROJECT / "file_inventory.csv"
REPORT = PROJECT / "data" / "gs_inventory_audit.json"
SHARED = PROJECT / "data" / "agent_memory" / "shared.md"
MAX_AGE_DAYS = 7        # inventory เก่ากว่านี้ = อย่าเชื่อสถิติ

# นามสกุลที่เป็น binary จริง แต่เคยอยู่ในชุด text ของ gs_inventory.ps1
BINARY_MISLABELLED = {".exe", ".zip", ".pdf", ".dll", ".so", ".png",
                      ".jpg", ".gz", ".7z", ".iso"}


def _alert(text: str) -> None:
    stamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    line = "\n[%s] [WARN] gs_inventory_audit: %s" % (stamp, text)
    try:
        SHARED.parent.mkdir(parents=True, exist_ok=True)
        with open(SHARED, "a", encoding="utf-8") as f:
            f.write(line)
    except OSError:
        pass
    print(line.strip(), flush=True)


def _ext_of(path: str) -> str:
    """ตรงกับพฤติกรรม Get-ExtensionKey: เอา segment สุดท้ายเท่านั้น
    (นี่แหละที่ทำให้ multi-dot และ dotless พัง -- ทำซ้ำที่นี่เพื่อ audit)"""
    name = path.rsplit("/", 1)[-1]
    if name.startswith(".") and name.count(".") == 1:
        return name           # .gitignore = ext เดียว
    return name[name.rfind("."):] if "." in name[1:] else ""


@dag(
    schedule="17 5 * * 0",           # อาทิตย์ละครั้ง 05:17 -- inventory ไม่ได้เปลี่ยนทุกวัน
    start_date=datetime.datetime(2026, 10, 24),
    catchup=False,
    is_paused_upon_creation=False,
    max_active_runs=3,
    default_args={"owner": "admin"},
    tags=["inventory", "audit", "gs"],
)
def gs_inventory_audit():
    @task
    def audit() -> dict:
        if not CSV_FILE.exists():
            _alert("file_inventory.csv missing")
            return {"ok": False, "reason": "missing"}
        raw = CSV_FILE.read_text(encoding="utf-8", errors="replace")
        lines = [l for l in raw.splitlines() if not l.startswith("#")]
        rows = list(csv.DictReader(lines))
        if not rows:
            _alert("inventory has 0 rows")
            return {"ok": False, "reason": "empty"}

        # freshness จาก mtime (header scan_time_utc ก็มี แต่ mtime คือไฟล์จริง)
        age_days = round((datetime.datetime.now().timestamp()
                          - CSV_FILE.stat().st_mtime) / 86400, 1)

        exts = collections.Counter()
        dotless, multi_dot = [], []
        for r in rows:
            p = r.get("relative_path", "")
            e = _ext_of(p)
            exts[e or "(dotless)"] += 1
            name = p.rsplit("/", 1)[-1]
            if "." not in name:
                dotless.append(p)
            elif name.count(".") > 1:
                multi_dot.append(p)

        total = len(rows)
        suspect_binary = sorted({e for e in exts if e in BINARY_MISLABELLED})

        rep = {
            "ok": True,
            "at": datetime.datetime.utcnow().isoformat() + "Z",
            "file_count": total,
            "inventory_age_days": age_days,
            "stale": age_days > MAX_AGE_DAYS,
            "dotless_count": len(dotless),
            "dotless_sample": dotless[:10],
            "multi_dot_count": len(multi_dot),
            "multi_dot_sample": multi_dot[:10],
            "binary_exts_seen": suspect_binary,
            "top_exts": exts.most_common(12),
        }
        try:
            REPORT.write_text(json.dumps(rep, indent=1), encoding="utf-8")
        except OSError:
            pass

        if rep["stale"]:
            _alert("inventory is %s days old (> %s): re-run gs_inventory.ps1"
                   % (age_days, MAX_AGE_DAYS))
        if dotless:
            _alert("%d dotless paths never match any extension rule "
                   "(makefile/dockerfile/Jenkinsfile): %s"
                   % (len(dotless), ", ".join(dotless[:4])))
        if suspect_binary:
            _alert("binary extension rules would be counted as text: %s"
                   % ", ".join(suspect_binary))
        return rep

    audit()


gs_inventory_audit()
