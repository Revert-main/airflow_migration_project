#!/bin/bash
set -e
CFG=/home/this-project/airflow/airflow.cfg
PKG=/home/this-project/.venvs/airflow-migration-331/lib/python3.14/site-packages/airflow

echo "=== pool slots -1 sentinel in source ==="
grep -n 'total_slots = float("inf") if total_slots_in == -1' "$PKG/models/pool.py" || echo "NOT FOUND"

echo "=== pool schema validation ==="
grep -n 'slots' "$PKG/api_connexion/schemas/pool_schema.py" | head -12 || echo "no schema file"

echo "=== current cfg limits ==="
grep -nE '^(parallelism|max_active_tasks_per_dag|max_active_runs_per_dag|default_pool_task_slot_count|worker_concurrency) ' "$CFG"

echo "=== how parallelism is read ==="
grep -rn 'parallelism' "$PKG/config_templates" 2>/dev/null | head -4
grep -rn '"parallelism"' "$PKG" --include='*.py' 2>/dev/null | head -6

echo "=== -1 sentinel for dag limits ==="
grep -rn 'max_active_runs_per_dag' "$PKG/models/dag.py" 2>/dev/null | head -8
