#!/bin/bash
export AIRFLOW_HOME=/home/this-project/airflow
export PATH=/home/this-project/.venvs/airflow-migration-331/bin:$PATH

echo "=== effective config ==="
airflow config get-value core parallelism 2>/dev/null | tail -1 | sed 's/^/parallelism = /'
airflow config get-value core max_active_tasks_per_dag 2>/dev/null | tail -1 | sed 's/^/max_active_tasks_per_dag = /'
airflow config get-value core max_active_runs_per_dag 2>/dev/null | tail -1 | sed 's/^/max_active_runs_per_dag = /'
airflow config get-value celery worker_concurrency 2>/dev/null | tail -1 | sed 's/^/worker_concurrency = /'
airflow config get-value api max_page_limit 2>/dev/null | tail -1 | sed 's/^/api.max_page_limit = /'

# The metadata DB is reached over the Unix socket on purpose: the WSL loopback
# drops TCP connects to 5433 far more often than it drops anything else, and a
# dead pooled connection is what produces the api-server's 500s.
echo "=== metadata db path ==="
airflow config get-value database sql_alchemy_conn 2>/dev/null | tail -1 |
  sed -E 's#://([^:]+):[^@]+@#://\1:***@#' | sed 's/^/sql_alchemy_conn = /'
airflow config get-value database pool_pre_ping 2>/dev/null | tail -1 | sed 's/^/pool_pre_ping = /'
airflow config get-value database sql_alchemy_pool_size 2>/dev/null | tail -1 | sed 's/^/sql_alchemy_pool_size = /'

echo "=== db errors in the last 5 minutes (should be 0) ==="
journalctl -u airflow-api-server --since '-5 min' --no-pager 2>/dev/null |
  grep -ciE 'noconnection|OperationalError' | sed 's/^/api-server db errors = /'

echo "=== scheduler process args ==="
ps -eo args | grep 'airflow scheduler' | grep -v grep | head -2

echo "=== running since ==="
ps -eo etimes,comm | grep -E 'airflow scheduler|airflow api' | head -3
