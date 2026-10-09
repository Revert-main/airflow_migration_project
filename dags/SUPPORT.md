# Airflow Migration Support

This directory contains the tools and structure for migrating Airflow DAGs.

## Scanner Workflow
To scan your DAGs for migration issues:

1.  Ensure all DAG files are placed in the `/dags` directory.
2.  Run the scanner script from the project root:
    ```powershell
    .\.venv\Scripts\python.exe airflow_migration_scanner.py dags
    ```
3.  Review the file and line-number findings. The scanner does not modify DAGs.

## Support Tools (project root)
| Tool | Command | Purpose |
|------|---------|---------|
| Migration scanner | `.venv\Scripts\python.exe airflow_migration_scanner.py dags` | Find Airflow 2.x → 3.x issues in DAGs. |
| File inventory | `.venv\Scripts\python.exe file_inventory_checker.py --format all` | List all files with UTC / UTC-5 / UTC-4 / UTC+7 stamps → `file_inventory.csv/.md/.json`. |
| PYC reader | `.venv\Scripts\python.exe pyc_loader.py --list` / `--out pyc_report.txt` | Inspect `.pyc` headers, consts, nested code, disassembly. |
| Code bundle | `.venv\Scripts\python.exe update_all_code.py` | Regenerate `gemini_all_code.txt` (full source dump for Gemini). |

## Migration Patterns Covered
- Dataset Scheduling
- HTML in Descriptions
- Teardown Tasks
- Pendulum Period/Interval
- SSHHook and HTTP Provider updates
- Google Provider operator updates (BigQuery, AutoML, etc.)
- Airflow 3 SDK/provider imports, Assets, metadata DB access, SubDAGs, SLAs,
  and deprecated context variables
