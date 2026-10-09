# Airflow Migration Project

## Project Overview
This project handles the migration of Airflow DAGs, focusing on scanning existing DAGs for compatibility and refactoring them for the target environment.

## Conventions
- **DAG Storage:** All DAG files MUST be located in `C:\Users\User\airflow_migration_project\dags`.
- **Naming:** Follow standard Airflow DAG naming conventions.
- **Analysis:** Always run the migration scanner before manual refactoring.

## Commands
- **Run Migration Scanner:**
  `python airflow_migration_scanner.py "C:\Users\User\airflow_migration_project\dags"`

## Workflow
1. **Prepare:** Move source DAGs into the `dags` directory.
2. **Analyze:** Execute the migration scanner to identify issues.
3. **Refactor:** Manually update code based on the scanner's report.
4. **Verify:** Test DAGs using standard Airflow validation tools.
