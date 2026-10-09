#!/bin/bash
CFGY=/home/this-project/.venvs/airflow-migration-331/lib/python3.14/site-packages/airflow/config_templates/config.yml

for key in parallelism max_active_tasks_per_dag max_active_runs_per_dag worker_concurrency default_pool_task_slot_count; do
  echo "=== $key ==="
  grep -n -A14 "^    $key:" "$CFGY" | sed -n '1,16p'
  echo
done
