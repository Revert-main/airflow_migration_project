# Airflow Migration Project

## Conventions
- **Language:** English mode for all code, UI, and documentation strings.
- **Timestamps:** Triple timezone stamps — UTC, UTC-5, UTC-4, UTC+7 (`%Y-%m-%d %H:%M:%S`).
- **DAG Storage:** All DAG files MUST be located in: `F:\Users\User\airflow_migration_project\dags`
- **Migration Workflow:** Use `airflow_migration_scanner.py` for initial migration analysis before any manual refactoring.
- **Documentation:** Maintain `dags/SUPPORT.md` for migration guidelines and workflow steps.

## Support Tools
| Tool | Purpose |
|------|---------|
| `airflow_migration_scanner.py` | Scan DAGs for Airflow 2.x → 3.x migration issues (read-only). |
| `file_inventory_checker.py` | Inventory all work files with dual-TZ timestamps (csv/md/json/summary). |
| `pyc_loader.py` | Read and inspect `.pyc` files (header, consts, disassembly). |
| `update_all_code.py` | Regenerate `gemini_all_code.txt` bundle from current source. |

## Workflow
1. Move DAGs to `F:\Users\User\airflow_migration_project\dags`.
2. Run `python airflow_migration_scanner.py "F:\Users\User\airflow_migration_project\dags"`.
3. Analyze report, refactor, and verify using standard Airflow testing tools.
4. Refresh inventory: `.venv\Scripts\python.exe file_inventory_checker.py --format all`.
5. Refresh code bundle: `.venv\Scripts\python.exe update_all_code.py`.
