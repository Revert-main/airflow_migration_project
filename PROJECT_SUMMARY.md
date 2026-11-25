# Sara-Infinity Project Summary

## 📁 Project Structure

### Root Directory
- `dags/` - Active Airflow DAGs (42 files)
- `dags_archive/` - Retired/Archived DAGs
- `infinity_memory/` - Runtime state
- `infinity_blueprint/` - Core orchestrator
- `infinity_system/` - Core system components
- `infinity_api/` - API server
- `chocolate_server/` - Web server (Node.js)
- `wsl_units/` - WSL2 utilities
- `thisgood/` - Web UI project
- `tools/` - Utilities

## 📊 Airflow DAGs Overview

### Total DAG Files: **42**

#### Active DAGs (41)
**Core System DAGs:**
1. `infinity_botphotal_studio_dag.py` - Main assistant pipeline (37,549 bytes)
2. `infinity_ps_opencode_schedule_dag.py` - Opencode schedule (25,459 bytes)
3. `infinity_system_health_dag.py` - System health check (3,293 bytes)
4. `infinity_wsl_health_dag.py` - WSL health (10,272 bytes)
5. `infinity_gcs_deploy_dag.py` - GCS deployment (13,252 bytes)
6. `infinity_file_inventory_dag.py` - File inventory (2,866 bytes)
7. `infinity_cache.py` - Cache management (3,825 bytes)
8. `infinity_chat_bridge_dag.py` - Chat bridge (3,049 bytes)
9. `infinity_code_quality_gate_dag.py` - Code quality (3,479 bytes)
10. `infinity_dagbag_live_dag.py` - Live DAG bag (10,565 bytes)
11. `infinity_helper_runner.py` - Helper runner (5,165 bytes)

**Utility DAGs:**
12. `infinity_pg_backup_dag.py` - PostgreSQL backup (10,552 bytes)
13. `infinity_sync_dag.py` - Sync (3,743 bytes)
14. `infinity_terminal_ui_dag.py` - Terminal UI (6,554 bytes)
15. `infinity_ps_opencode_schedule_dag.py.bak*` (6 backup files)

**Bot/Studio DAGs:**
16. `botphotal_relay_probe_dag.py` - Bot relay probe (7,627 bytes)
17. `botphotal_relay_probe_dag.py.bak*` (3 backup files)
18. `botphotal_studio_dag.py` - Studio pipeline (37,549 bytes)
19. `botphotal_studio_dag.py.bak*` (4 backup files)
20. `botphotal_knowledge_dag.py` - Bot knowledge (7,980 bytes)

**Management DAGs:**
21. `opencode_config_sync.py` - Opencode config (8,206 bytes)
22. `admin_data_report_dag.py` - Admin report (6,644 bytes)
23. `portal_restart_job.py` - Portal restart (2,215 bytes)
24. `portal_restart_job2.py` - Portal restart 2 (1,433 bytes)
25. `system_guard_dag.py` - System guardian (22,441 bytes)
26. `health_check_dag.py` - Health check (7,711 bytes)
27. `import_error_doctor_dag.py` - Import error fix (8,149 bytes)
28. `migration_automation_dag.py` - Migration automation (3,793 bytes)
29. `mep_maintenance_dag.py` - MEP maintenance (1,467 bytes)
30. `auto_error_triage_dag.py` - Auto error triage (11,496 bytes)
31. `auto_fix_dag.py` - Auto fix (6,103 bytes)
32. `auto_supervisor_dag.py` - Auto supervisor (15,565 bytes)

**Schedule/Dashboard DAGs:**
33. `ubuntu_ps_schedule_dag.py` - Ubuntu PS schedule (21,116 bytes)
34. `local_sync_all_dag.py` - Local sync all (5,719 bytes)
35. `local_change_watch_dag.py` - Local change watch (4,797 bytes)
36. `localsync_client.py` - Local sync client (6,125 bytes)
37. `mint_unit_guard_dag.py` - Mint unit guard (4,873 bytes)
38. `ms_budget_calc.py` - MS budget calculation (2,000 bytes)
39. `tool_lifecycle_dag.py` - Tool lifecycle (2,988 bytes)
40. `tool_lifecycle_ctl.py` - Tool lifecycle control (4,935 bytes)
41. `tool_lifecycle_support/` - Tool lifecycle support (3 modules)

**Knowledge/Showcase DAGs:**
42. `unified_knowledge_bridge_dag.py` - Unified knowledge bridge (11,385 bytes)
43. `whatisthis_maintenance_dag.py` - Whatisthis maintenance (12,961 bytes)
44. `win_task_guard_dag.py` - Win task guard (4,905 bytes)
45. `windows_ubuntu_bridge_dag.py` - Windows-ubuntu bridge (9,427 bytes)

#### Retired/Detached DAGs (1)
1. `retired/watchdog_example_migration_dag.py` - Watchdog example (1,459 bytes)

## 🎯 Key Project Files

### Core Components
- **server.cjs** - Chocolate server (Web server on port 80)
- **ngrok_tunnel.py** - NGrok tunnel to public web
- **infinity_core/*.py** - Core orchestration
- **infinity_blueprint/*.py** - Blueprint engine
- **infinity_api/*.cjs** - API server

### Bot/Studio
- **whatisthis** - Machine's own assistant (port 8788)
- **botphotal** - Botphotal assistant
- **data/botphotal_studio_run*.cjs** - Studio runner
- **dags/infinity_botphotal_studio_dag.py** - Studio pipeline DAG

### Airflow
- **dags/*.py** - 42 DAG files
- **dags_archive/*.py** - Retired DAGs
- **data/af_limits_common.sh** - Airflow limits config
- **dags/**/*.py** - 41 DAG files

## 🔄 Workflow

### Assistant Pipeline
1. **botphotal_studio_dag.py** → 5 stages (brief, storyboard, plan, graph, code)
2. **whatisthis** → Machine assistant (port 8788)

### Web Server
1. **chocolate_server** → Node.js on port 80
2. **ngrok_tunnel.py** → Public tunnel to localhost:80

### Airflow
1. **dags/** → Active DAGs
2. **dags_archive/** → Retired DAGs
3. **WSL2 Airflow** → Separate instance on 8091

## 🛠️ Tools & Utilities

### Project Management
- **airflow_migration_scanner.py** - Scan DAGs
- **airflow_import_errors.py** - Fix imports
- **airflow_clear_import_errors.py** - Clear import errors
- **airflow_fix_import_errors.py** - Fix import errors
- **airflow_trigger_dag.py** - Trigger DAGs
- **airflow_dags_list.py** - List DAGs
- **airflow_apply_triage_fix.py** - Apply fixes
- **clean_orphan_dag_rows.py** - Clean orphan rows
- **fix_watchdog_dag_ids.py** - Fix watchdog DAG IDs
- **check_orphan_dag_rows.py** - Check orphan DAG rows

### Deployment
- **deploy_local.ps1** - Deploy locally
- **deploy_to_gs.ps1** - Deploy to GCS
- **install_local.ps1** - Install locally
- **start_all.ps1** - Start all services
- **start_airflow.ps1** - Start Airflow

### Monitoring
- **watch_services.ps1** - Watch services
- **health_all.py** - Health check all
- **airflow_health.py** - Airflow health
- **ps_probe.ps1** - PS probe
- **ms_budget_calc.py** - MS budget calculation

### File Management
- **gs_pipeline.ps1** - GCS pipeline
- **gs_inventory.ps1** - GCS inventory
- **file_inventory_checker.py** - File inventory checker
- **file_guard.py** - File guard
- **unified-e2e-gateway.cjs** - E2E gateway
- **unified-gateway.cjs** - Unified gateway

### Data & Backup
- **gs_inventory.ps1** - GCS inventory
- **airflow.db** - Airflow SQLite DB
- **airflow.db-shm** - Airflow SQLite SHM
- **airflow.db-wal** - Airflow SQLite WAL

## 📊 Metrics

- **Total DAG files:** 42
- **Active DAGs:** 41
- **Retired DAGs:** 1
- **Total project files:** ~250+

## 🎯 Next Steps

1. **Review all 42 DAG files** - Check for issues, dependencies, execution patterns
2. **Monitor whatisthis** - Port 8788, check logs
3. **Monitor chocolate_server** - Port 80, check web logs
4. **Check WSL2 Airflow** - Port 8091, verify DAG execution
5. **Review botphotal_studio_dag.py** - This is the main pipeline

## 🔗 Quick Links

- **Airflow:** `http://localhost:8091`
- **Web Server:** `http://localhost:80`
- **whatisthis:** `http://localhost:8788`
- **Project root:** `F:\Users\User\airflow_migration_project`
