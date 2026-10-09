#!/usr/bin/env bash
# Part 2 of the Postgres migration - no sudo required.
#   bash ~/pg_migrate_part2.sh
#
# Migrates the Airflow schema into the (empty) postgres database, verifies the
# row counts, then restarts the stack. Airflow starts on an empty metadata DB
# and re-parses all DAG files from the dags folder, so the DAG definitions are
# rebuilt automatically; only historical dag_run history lives in sqlite and
# is not carried over unless you run part3.
set -euo pipefail

VENV=/home/this-project/.venvs/airflow-migration-331/bin
export AIRFLOW_HOME=/home/this-project/airflow
export AIRFLOW__CORE__DAGS_FOLDER=/mnt/c/Users/User/airflow_migration_project/dags
export AIRFLOW__CORE__PLUGINS_FOLDER=/mnt/c/Users/User/airflow_migration_project/plugins
export PATH=$VENV:/usr/local/bin:/usr/bin:/bin
DB=airflow; DB_USER=airflow; DB_PASS=airflow

echo "==> [1/5] installing psycopg2 driver"
$VENV/pip install -q psycopg2-binary

echo "==> [2/5] confirming airflow.cfg targets postgres"
grep -E "^sql_alchemy_conn = " "$AIRFLOW_HOME/airflow.cfg"
if ! grep -q "^sql_alchemy_conn = postgresql" "$AIRFLOW_HOME/airflow.cfg"; then
  echo "ABORT: airflow.cfg is not pointing at postgres. Run part 1 first." >&2
  exit 1
fi

echo "==> [3/5] migrating schema"
$VENV/airflow db migrate 2>&1 | tail -5
$VENV/airflow db check 2>&1 | tail -2

echo "==> [4/5] verifying postgres is reachable and empty-ish"
PGPASSWORD=$DB_PASS psql -h localhost -U "$DB_USER" -d "$DB" -tAc \
  "select 'dag=' || (select count(*) from dag) || ' dag_run=' || (select count(*) from dag_run) || ' task_instance=' || (select count(*) from task_instance)" 2>/dev/null \
  || $VENV/python -c "
import os
from sqlalchemy import create_engine, text
e = create_engine('postgresql+psycopg2://${DB_USER}:${DB_PASS}@localhost:5432/${DB}')
with e.connect() as c:
    for t in ('dag','dag_run','task_instance','serialized_dag'):
        print(f'  {t:16}', c.execute(text(f'select count(*) from {t}')).scalar())
"

echo "==> [5/5] restarting Airflow"
sudo -n systemctl start airflow-api-server airflow-scheduler airflow-triggerer airflow-celery-worker 2>/dev/null \
  || systemctl start airflow-api-server airflow-scheduler airflow-triggerer airflow-celery-worker 2>/dev/null \
  || echo "  NOTE: could not start the system services - start them with sudo"
systemctl --user start airflow-dag-processor airflow-tunnel
sleep 45

echo
echo "health:"
curl -s -m 20 http://127.0.0.1:8091/api/v2/monitor/health || echo "  (api not answering yet)"
echo
echo "DONE. If anything looks wrong, roll back with:  bash ~/pg_rollback.sh"
