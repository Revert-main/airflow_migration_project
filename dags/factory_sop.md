# Factory SOP — Standard Operating Procedures

**Document version:** 1.0
**Last updated:** 2026-10-12
**Machine:** Windows 11 (build 29680) + WSL Ubuntu-26.04

---

## 1. System Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        WINDOWS HOST                              │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────────┐   │
│  │  chocolate    │  │  whatisthis  │  │  opencode gateway   │   │
│  │  (port 80)    │  │  (port 8788) │  │  (port 4096/4097)   │   │
│  └──────────────┘  └──────────────┘  └──────────────────────┘   │
└────────────────────────────┬────────────────────────────────────┘
                             │ VirtioProxy (loopback shared; LAN IP static .23)
┌────────────────────────────┴────────────────────────────────────┐
│                      WSL UBUNTU 26.04                            │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────────┐   │
│  │  Airflow API  │  │  portal proxy │  │  localsync           │   │
│  │  (port 8091)  │  │  (port 8081)  │  │  (port 8092)          │   │
│  └──────────────┘  └──────────────┘  └──────────────────────┘   │
│                                                                  │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │              AIRFLOW 3.3.1 (Python 3.14)                  │   │
│  │  .venvs/airflow-migration-331                            │   │
│  │  executor = LocalExecutor                                │   │
│  │  dags_folder = /mnt/c/.../airflow_migration_project/dags  │   │
│  └──────────────────────────────────────────────────────────┘   │
└──────────────────────────────────────────────────────────────────┘
```

---

## 2. Service Inventory

| Service | Port | Health URL | Started By |
|---|---|---|---|
| chocolate (portal) | 80 | `http://127.0.0.1/tools/health` | `node server.cjs` |
| whatisthis | 8788 | `http://127.0.0.1:8788/assistant` | Scheduled Task |
| mode-chat | 8022 | `http://127.0.0.1:8022/api/status` | `.venv\Scripts\python.exe` |
| infinity-api | 5000 | `http://127.0.0.1:5000/status` | `.venv\Scripts\python.exe` |
| WSL Airflow API | 8091 | `http://127.0.0.1:8091/api/v2/monitor/health` | systemd user unit |
| WSL portal proxy | 8081 | `http://127.0.0.1:8081/` | systemd user unit |
| localsync | 8092 | `http://127.0.0.1:8092/status` | systemd user unit |
| opencode gateway | 4096/4097 | `http://127.0.0.1:4096/api/info` | opencode |

### systemd Units

| Unit | Scope | Role |
|---|---|---|
| airflow-api-server | system | REST API |
| airflow-scheduler | system | DAG scheduler |
| airflow-triggerer | system | Trigger management |
| airflow-celery-worker | system | Task execution |
| airflow-dag-processor | **user** | DagBag parsing |
| airflow-tunnel | **user** | Network tunnel |
| postgres | **user** | Metadata DB |
| redis-server | **user** | Celery broker |
| localsync | **user** | File sync |
| portal-proxy | **user** | HTTP proxy |

---

## 3. DAG Schedule & Dependencies

```
                    ┌─────────────────────┐
                    │  unified_knowledge   │  every 2 min
                    │      _bridge         │
                    └─────────┬───────────┘
                              │
                    ┌─────────┴───────────┐
                    │  master_orchestrator │  every 10 min
                    └─────────┬───────────┘
                              │
              ┌───────────────┼───────────────┐
              │               │               │
    ┌─────────┴─────┐  ┌─────┴──────┐  ┌────┴──────────┐
    │   auto_fix    │  │ dag_health │  │  health_check  │
    │  every 5 min  │  │  _scanner   │  │  every 5 min   │
    └───────────────┘  │ every 10min │  └────────────────┘
                       └─────────────┘
```

### DAG Details

| DAG ID | Schedule | Role | Output |
|---|---|---|---|
| `unified_knowledge_bridge` | `*/2 * * * *` | Sensor network | `knowledge_bridge/latest.json` |
| `auto_fix` | `*/5 * * * *` | Maintenance crew | `airflow_health/summaries/` |
| `dag_health_scanner` | `*/10 * * * *` | QC department | `dag_scanner/latest.json` |
| `master_orchestrator` | `*/10 * * * *` | Factory manager | `orchestrator/latest.json` |
| `health_check` | `*/5 * * * *` | Operator snapshot | `airflow_health/summaries/` |
| `infinity_system_health` | `@daily` | Deep health | task logs |
| `infinity_sync` | `@daily` | Maintenance | task logs |
| `infinity_code_quality_gate` | `@daily` | Code quality | task logs |

---

## 4. TTL Cache Configuration

| Endpoint | TTL (seconds) | Rationale |
|---|---|---|
| airflow_api | 30 | Fast-changing — tasks start/finish |
| windows_portal | 30 | Fast-changing — health endpoint |
| wsl_portal_proxy | 30 | Fast-changing — health endpoint |
| localsync | 30 | Fast-changing — sync status |
| opencode_gateway | 60 | Slower-changing — PID, version |
| systemd_units | 60 | Slower-changing — unit state |
| disk_space | 300 | Very slow-changing |
| memory | 60 | Moderate-changing |

Cache directory: `infinity_memory/knowledge_bridge/cache/`

---

## 5. Circuit Breaker Policy

| Parameter | Value | Description |
|---|---|---|
| Retry threshold | 3 | Max attempts per probe |
| Reset window | 120 sec | Time before retrying a circuit-open endpoint |
| Timeout | 10 sec | Per-request timeout |

---

## 6. Escalation Matrix

| State | Condition | Action |
|---|---|---|
| **GREEN** | All endpoints up, all units active, no DAG issues | None — monitor |
| **YELLOW** | 1 endpoint down OR 1 unit inactive | Monitor — auto_fix will handle |
| **RED** | 2+ endpoints down OR 2+ units inactive | auto_fix triggered + alert operator |

---

## 7. Failure Signatures

| Signature | Meaning | Response |
|---|---|---|
| Runs stuck `queued`, `task_instance` = None | base_url/port mismatch | Check `[api] base_url` in airflow.cfg |
| Many `SchedulerJob.failed` rows | Dead scheduler | `systemctl --user restart airflow-scheduler` |
| 148-byte `attempt=N.log` files | Task fails instantly and retries | Check task code |
| 0-byte attempt logs | Different failure | Check DagBag parse errors |
| Log files > 10 MB | Deprecation warning flood | Update imports (done) |
| `ImportError: airflow.decorators` | Deprecated import | Update to `airflow.sdk` (done) |

---

## 8. Recovery Procedures

### 8.1 Service Down
```powershell
wsl -d Ubuntu-26.04 --exec bash -c "export XDG_RUNTIME_DIR=/run/user/1000; systemctl --user restart airflow-scheduler"
```

### 8.2 Port Conflict
```powershell
Get-NetTCPConnection -State Listen -LocalPort 8091
# Check WSL side: wsl -d Ubuntu-26.04 --exec ss -ltnp | grep 8091
```

### 8.3 Database Lock
```powershell
wsl -d Ubuntu-26.04 --exec bash -c "export XDG_RUNTIME_DIR=/run/user/1000; systemctl --user stop airflow-scheduler; systemctl --user start airflow-scheduler"
```

### 8.4 Full Restart
```powershell
F:\Users\User\airflow_migration_project\start_all.ps1
```

---

## 9. Output Directory Structure

```
infinity_memory/
├── knowledge_bridge/
│   ├── latest.json              ← unified_knowledge_bridge writes
│   ├── latest.md
│   └── cache/
│       ├── airflow_api.json     ← TTL cache entries
│       ├── windows_portal.json
│       ├── wsl_portal_proxy.json
│       ├── localsync.json
│       ├── opencode_gateway.json
│       ├── systemd_units.json
│       ├── disk_space.json
│       └── memory.json
├── dag_scanner/
│   ├── latest.json              ← dag_health_scanner writes
│   └── latest.md
├── orchestrator/
│   ├── latest.json              ← master_orchestrator writes
│   └── latest.md
└── airflow_health/
    └── summaries/
        ├── latest.json          ← auto_fix + health_check write
        ├── latest.md
        └── <dag>-<timestamp>.md ← per-run summaries
```

---

## 10. File Inventory

| File | Role | Lines |
|---|---|---|
| `unified_knowledge_bridge_dag.py` | Sensor network | ~200 |
| `auto_fix_dag.py` | Maintenance crew | ~150 |
| `dag_health_scanner_dag.py` | QC department | ~130 |
| `master_orchestrator_dag.py` | Factory manager | ~150 |
| `infinity_cache.py` | TTL cache helper | ~80 |
| `infinity_helpers.py` | Shared step mechanics | 420 |
| `infinity_summary.py` | Result summary helper | 109 |
| `health_check_dag.py` | Operator snapshot | 256 |
| `infinity_system_health_dag.py` | Deep health | 98 |
| `infinity_sync_dag.py` | Maintenance | 112 |

---

## 11. Change Log

| Date | Change |
|---|---|
| 2026-10-12 | Created unified_knowledge_bridge, auto_fix, dag_health_scanner, master_orchestrator, infinity_cache. Updated 11 DAGs to airflow.sdk imports. |
