# Airflow Migration Project — Operations Book

**วันที่สร้าง:** 2026-10-12
**เครื่อง:** Windows 11 (build 29680) + WSL Ubuntu-26.04
**Airflow:** 3.3.1 (Python 3.14, LocalExecutor)

---

## สารบัญ

1. [ภาพรวมระบบ](#1-ภาพรวมระบบ)
2. [โครงสร้างไฟล์และข้อมูล](#2-โครงสร้างไฟล์และข้อมูล)
3. [DAGs ทั้งหมด](#3-dags-ทั้งหมด)
4. [ระบบ Cache และ Circuit Breaker](#4-ระบบ-cache-และ-circuit-breaker)
5. [ระบบ Auto-fix](#5-ระบบ-auto-fix)
6. [ระบบ Data Pipeline](#6-ระบบ-data-pipeline)
7. [การย้ายข้อมูลไป E:](#7-การย้ายข้อมูลไป-e)
8. [systemd Units](#8-systemd-units)
9. [การดำเนินงานประจำวัน](#9-การดำเนินงานประจำวัน)
10. [Troubleshooting](#10-troubleshooting)

---

## 1. ภาพรวมระบบ

ระบบนี้คือ **factory-style control plane** สำหรับจัดการ Airflow และ services ทั้งหมดบนเครื่องนี้ โดยแบ่งเป็น 5 ชั้น:

```
┌─────────────────────────────────────────────────────────┐
│  L5: Reporting                                          │
│  factory/shift_reports/                                 │
├─────────────────────────────────────────────────────────┤
│  L4: Action                                             │
│  auto_fix → restart services, create work orders        │
├─────────────────────────────────────────────────────────┤
│  L3: Analysis                                           │
│  master_orchestrator → assess state, generate reports   │
├─────────────────────────────────────────────────────────┤
│  L2: Cleaning                                           │
│  factory_pipeline → validate, merge, QC gates           │
├─────────────────────────────────────────────────────────┤
│  L1: Raw Data                                           │
│  unified_knowledge_bridge → probe all services          │
└─────────────────────────────────────────────────────────┘
```

### Services ที่ตรวจสอบ

| Service | Port | URL |
|---|---|---|
| WSL Airflow API | 8091 | `http://127.0.0.1:8091/api/v2/monitor/health` |
| Windows portal | 80 | `http://127.0.0.1:80/tools/health` |
| WSL portal proxy | 8081 | `http://127.0.0.1:8081/` |
| localsync | 8092 | `http://127.0.0.1:8092/status` |
| opencode gateway | 4096/4097 | `http://127.0.0.1:4096/api/info` |

---

## 2. โครงสร้างไฟล์และข้อมูล

### 2.1 โครงสร้างไฟล์

```
F:\Users\User\airflow_migration_project\
├── dags/                          ← DAG files (อยู่บน C:)
│   ├── unified_knowledge_bridge_dag.py
│   ├── auto_fix_dag.py
│   ├── dag_health_scanner_dag.py
│   ├── master_orchestrator_dag.py
│   ├── factory_pipeline_dag.py
│   ├── infinity_cache.py
│   ├── infinity_helpers.py
│   ├── infinity_summary.py
│   └── ... (DAGs อื่นๆ)
├── book.md                       ← เอกสารนี้
├── factory_sop.md                ← SOP ระดับโรงงาน
├── infinity_memory -> E:\        ← symlink
├── logs -> E:\                   ← symlink
└── _config_backups -> E:\        ← symlink
```

### 2.2 โครงสร้างข้อมูล (E:\)

```
E:\airflow_migration_project\
├── infinity_memory\
│   ├── knowledge_bridge\
│   │   ├── latest.json/md       ← ผลรวมทุก service
│   │   ├── cache\               ← TTL cache แต่ละ endpoint
│   │   └── archive\             ← ข้อมูลย้อนหลัง
│   ├── dag_scanner\
│   │   ├── latest.json/md       ← ผลสแกน DAG
│   │   ├── archive\
│   │   └── reports\
│   ├── orchestrator\
│   │   ├── latest.json/md       ← factory report
│   │   ├── archive\
│   │   └── shifts\
│   ├── airflow_health\
│   │   ├── summaries\           ← สรุปผล
│   │   ├── alerts\
│   │   └── trends\
│   └── factory\
│       ├── work_orders\         ← ใบสั่งงาน
│       ├── quality_logs\        ← บันทึก QC
│       └── shift_reports\       ← รายงานกะ
├── logs\                        ← Airflow logs
└── airflow\
    └── config_backups\          ← สำรอง config
```

### 2.3 Symlinks

| ต้นทาง (C:\) | ปลายทาง (E:\) |
|---|---|
| `infinity_memory` | `E:\airflow_migration_project\infinity_memory` |
| `logs` | `E:\airflow_migration_project\logs` |
| `_config_backups` | `E:\airflow_migration_project\airflow\config_backups` |

**หมายเหตุ:** ต้นทางเรียกจาก `F:\Users\User\airflow_migration_project\...` ได้ปกติ แต่ข้อมูลจริงอยู่ `E:\airflow_migration_project\...`

---

## 3. DAGs ทั้งหมด

### 3.1 DAGs หลัก (Factory Control Plane)

| DAG ID | Schedule | บทบาท | Output |
|---|---|---|---|
| `unified_knowledge_bridge` | `*/2 * * * *` | Sensor network — probe ทุก service | `knowledge_bridge/latest.json` |
| `auto_fix` | `*/5 * * * *` | Maintenance crew — restart services ที่ตก | `airflow_health/summaries/` |
| `dag_health_scanner` | `*/10 * * * *` | QC department — สแกน DAG | `dag_scanner/latest.json` |
| `master_orchestrator` | `*/10 * * * *` | Factory manager — ประเมินสถานะ | `orchestrator/latest.json` |
| `factory_pipeline` | `*/10 * * * *` | Data pipeline — ประมวลผล 5 ชั้น | `factory/shift_reports/` |
| `health_check` | `*/5 * * * *` | Operator snapshot | `airflow_health/summaries/` |

### 3.2 DAGs เดิม (ที่แก้ไข)

| DAG ID | การแก้ไข |
|---|---|
| `random_expert_dag` | เปลี่ยน `airflow.decorators` → `airflow.sdk` |
| `infinity_chat_bridge` | เปลี่ยน `airflow.decorators` → `airflow.sdk` |
| `infinity_code_ab_bench` | เปลี่ยน `airflow.decorators` → `airflow.sdk` |
| `infinity_code_quality_gate` | เปลี่ยน `airflow.decorators` → `airflow.sdk` |
| `infinity_file_inventory` | เปลี่ยน `airflow.decorators` → `airflow.sdk` |
| `infinity_gcs_deploy` | เปลี่ยน `airflow.decorators` → `airflow.sdk` |
| `infinity_sync` | เปลี่ยน `airflow.decorators` → `airflow.sdk` |
| `infinity_system_health` | เปลี่ยน `airflow.decorators` → `airflow.sdk` |
| `mep_maintenance` | เปลี่ยน `airflow.decorators` → `airflow.sdk` |
| `ubuntu_ps_schedule` | เปลี่ยน `airflow.decorators` → `airflow.sdk` |
| `health_check` | เปลี่ยน `airflow.decorators` → `airflow.sdk` (อัปเดตก่อนหน้านี้) |

### 3.3 DAGs อื่นๆ

| DAG ID | Schedule | บทบาท |
|---|---|---|
| `infinity_system_health` | `@daily` | Deep health check |
| `infinity_sync` | `@daily` | Project structure reconciliation |
| `infinity_code_quality_gate` | `@daily` | Code quality scan |
| `infinity_dagbag_live` | `@daily` | DagBag live status |
| `infinity_file_inventory` | `@daily` | File catalogue |
| `infinity_gcs_deploy` | paused | GCS deploy (paused) |
| `infinity_pg_backup` | `@daily` | PostgreSQL backup |
| `infinity_terminal_ui` | `@daily` | Terminal UI state |
| `infinity_wsl_health` | `@daily` | WSL health |
| `infinity_botphotal_knowledge` | `@daily` | Knowledge base |
| `infinity_botphotal_studio` | `@daily` | Bot studio |
| `infinity_chat_bridge` | on-demand | Chat command bridge |
| `infinity_code_ab_bench` | `@daily` | Code A/B benchmark |
| `infinity_ps_opencode_schedule` | `@daily` | PowerShell schedule |
| `local_sync_all` | `@daily` | Local sync |
| `local_change_watch` | `@daily` | File change watcher |
| `windows_ubuntu_bridge` | `@daily` | Windows-Ubuntu bridge |
| `migration_automation` | `@daily` | Migration automation |
| `example_migration_dag` | `@daily` | Example migration |
| `mep_maintenance` | `@daily` | MEP maintenance |
| `celery_smoke_test` | on-demand | Celery smoke test |

---

## 4. ระบบ Cache และ Circuit Breaker

### 4.1 TTL Cache

ไฟล์: `dags/infinity_cache.py`

| Endpoint | TTL (วินาที) | เหตุผล |
|---|---|---|
| airflow_api | 30 | เปลี่ยนแปลงเร็ว |
| windows_portal | 30 | เปลี่ยนแปลงเร็ว |
| wsl_portal_proxy | 30 | เปลี่ยนแปลงเร็ว |
| localsync | 30 | เปลี่ยนแปลงเร็ว |
| opencode_gateway | 60 | เปลี่ยนแปลงช้า |
| systemd_units | 60 | เปลี่ยนแปลงช้า |
| disk_space | 300 | เปลี่ยนแปลงช้ามาก |
| memory | 60 | เปลี่ยนแปลงปานกลาง |

### 4.2 Circuit Breaker

| Parameter | ค่า | คำอธิบาย |
|---|---|---|
| Retry threshold | 3 | จำนวนครั้งสูงสุดที่ retry |
| Reset window | 120 วินาที | เวลาก่อน retry ใหม่ |
| Timeout | 10 วินาที | timeout ต่อ request |

---

## 5. ระบบ Auto-fix

ไฟล์: `dags/auto_fix_dag.py`

### การทำงาน

1. อ่าน `knowledge_bridge/latest.json`
2. หา systemd units ที่ไม่ active
3. Restart units ที่ตก (สูงสุด 3 ตัว/รอบ)
4. เขียนผลลัพธ์ในรูปแบบที่ `infinity_summary` อ่านต่อได้

### ข้อจำกัด

- Restart ได้สูงสุด 3 units ต่อรอบ
- ไม่ restart units ที่ state เป็น "unknown" (หลีกเลี่ยง restart ที่ไม่จำเป็น)
- ไม่แก้ปัญหาระดับ network (เช่น portal ที่ listen แต่ return 500)

---

## 6. ระบบ Data Pipeline

ไฟล์: `dags/factory_pipeline_dag.py`

### 5 ชั้นการประมวลผล

```
L1: Raw Data       → อ่าน cache files ทั้งหมด
L2: Cleaned Data   → ลบ stale entries, validate schema
L3: Analysis       → คำนวณ verdict, หา actions
L4: Action         → สร้าง work orders
L5: Reporting      → สร้าง shift report
```

### QC Gates

| Gate | เกณฑ์ |
|---|---|
| L1→L2 | ทุก key ที่จำเป็นต้องมี, timestamp ต้อง fresh |
| L2→L3 | ไม่มีข้อมูลขัดแย้ง |
| L3→L4 | actions ต้องมี target ที่ถูกต้อง |
| L4→L5 | report ต้องมีเนื้อหาครบ |

---

## 7. การย้ายข้อมูลไป E:

### เหตุผล

- C: drive เกือบเต็ม (97% used, เหลือ 18 GB)
- E: drive มีพื้นที่ว่าง 228 GB (3% used)

### วิธีการ

1. สร้างโครงสร้างไฟล์บน E:\
2. คัดลอกข้อมูลจาก C: ไป E:\
3. ลบ directory เก่าบน C:\
4. สร้าง symlinks จาก C: ไป E:\

### ผลลัพธ์

- ต้นทางเรียกจาก `F:\Users\User\airflow_migration_project\...` ได้ปกติ
- ข้อมูลจริงอยู่ `E:\airflow_migration_project\...`
- Symlinks จัดการให้โดยอัตโนมัติ

---

## 8. systemd Units

### Units ที่มี

| Unit | Scope | บทบาท |
|---|---|---|
| airflow-standalone | user | Airflow standalone |
| airflow-scheduler | user | DAG scheduler |
| airflow-dag-processor | user | DagBag parsing |
| airflow-tunnel | user | Network tunnel |
| postgres | user | Metadata DB |
| redis-server | user | Celery broker |
| localsync | user | File sync |
| portal-proxy | user | HTTP proxy |

### ไฟล์ Units

```
~/.config/systemd/user/
├── airflow-standalone.service
├── airflow-scheduler.service
├── airflow-dag-processor.service
├── airflow-tunnel.service
├── postgres.service
├── redis-server.service
├── localsync.service
└── portal-proxy.service
```

### คำสั่ง

```bash
# ตรวจสอบสถานะ
wsl -d Ubuntu-26.04 --exec bash -c "export XDG_RUNTIME_DIR=/run/user/1000; systemctl --user is-active airflow-standalone airflow-scheduler airflow-dag-processor"

# หยุด
wsl -d Ubuntu-26.04 --exec bash -c "export XDG_RUNTIME_DIR=/run/user/1000; systemctl --user stop airflow-standalone airflow-scheduler airflow-dag-processor"

# เริ่ม
wsl -d Ubuntu-26.04 --exec bash -c "export XDG_RUNTIME_DIR=/run/user/1000; systemctl --user start airflow-standalone airflow-scheduler airflow-dag-processor"
```

---

## 9. การดำเนินงานประจำวัน

### 9.1 ตรวจสอบสถานะระบบ

```bash
# ตรวจสอบ Airflow
wsl -d Ubuntu-26.04 --exec bash -c "export XDG_RUNTIME_DIR=/run/user/1000; systemctl --user is-active airflow-standalone airflow-scheduler airflow-dag-processor"

# ตรวจสอบ disk space
wsl -d Ubuntu-26.04 --exec bash -c "df -h /mnt/c /mnt/e"

# ตรวจสอบ knowledge bridge
cat E:\airflow_migration_project\infinity_memory\knowledge_bridge\latest.json
```

### 9.2 ดูผลลัพธ์

| ไฟล์ | คำอธิบาย |
|---|---|
| `E:\airflow_migration_project\infinity_memory\knowledge_bridge\latest.md` | สถานะทุก service |
| `E:\airflow_migration_project\infinity_memory\dag_scanner\latest.md` | ผลสแกน DAG |
| `E:\airflow_migration_project\infinity_memory\orchestrator\latest.md` | Factory report |
| `E:\airflow_migration_project\infinity_memory\factory\shift_reports\latest.md` | Shift report |

### 9.3 ดู Logs

```bash
# Airflow logs
wsl -d Ubuntu-26.04 --exec bash -c "tail -f /mnt/e/airflow_migration_project/logs/dag_processor/2026-10-12/dags-folder/*.log"

# systemd logs
wsl -d Ubuntu-26.04 --exec bash -c "export XDG_RUNTIME_DIR=/run/user/1000; journalctl --user -u airflow-standalone -f"
```

---

## 10. Troubleshooting

### 10.1 ปัญหาที่พบบ่อย

| อาการ | สาเหตุ | วิธีแก้ |
|---|---|---|
| Runs stuck `queued` | base_url/port mismatch | ตรวจสอบ `[api] base_url` ใน airflow.cfg |
| Log files โตมาก | Deprecation warning flood | แก้ imports เป็น `airflow.sdk` (แล้ว) |
| systemd units หาย | ลบระหว่างย้ายไฟล์ | สร้างใหม่ (แล้ว) |
| C: drive เต็ม | ข้อมูลเยอะ | ย้ายไป E: (แล้ว) |
| Symlink ไม่ทำงาน | `ln -sfn` สร้างซ้อน | ลบ directory เก่าก่อน แล้ว `ln -s` |

### 10.2 การกู้คืน

```bash
# หยุดทุกอย่าง
wsl -d Ubuntu-26.04 --exec bash -c "export XDG_RUNTIME_DIR=/run/user/1000; systemctl --user stop airflow-standalone airflow-scheduler airflow-dag-processor"

# เริ่มใหม่
wsl -d Ubuntu-26.04 --exec bash -c "export XDG_RUNTIME_DIR=/run/user/1000; systemctl --user start airflow-standalone airflow-scheduler airflow-dag-processor"

# หรือใช้ start_all.ps1
F:\Users\User\airflow_migration_project\start_all.ps1
```

### 10.3 ตรวจสอบ Symlinks

```bash
wsl -d Ubuntu-26.04 --exec bash -c "ls -la /mnt/c/Users/User/airflow_migration_project/ | grep -E 'infinity_memory|logs|_config_backups'"
```

---

## 11. ไฟล์อ้างอิง

| ไฟล์ | คำอธิบาย |
|---|---|
| `dags/factory_sop.md` | SOP ระดับโรงงาน |
| `dags/infinity_cache.py` | TTL cache helper |
| `dags/infinity_helpers.py` | Shared step mechanics |
| `dags/infinity_summary.py` | Result summary helper |
| `F:\Users\User\whatisthis-knowledge\machine.md` | ข้อมูลเครื่อง |
| `F:\Users\User\whatisthis-knowledge\work.md` | โปรเจกต์และบทเรียน |

---

**อัปเดตล่าสุด:** 2026-10-12

<!-- time: real 2026-10-26T15:11:22.299Z  |  warped 2026-10-26T15:13:12.147Z (+00:01:49.848)  |  5.0x  |  saved 109.848s  |  real 00:00:54.923  |  modelled 00:02:44.771  |  timesession: saved by the session that wrote it -->
