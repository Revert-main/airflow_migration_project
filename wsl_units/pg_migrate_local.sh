#!/usr/bin/env bash
# Switches Airflow's metadata DB to the local PostgreSQL 16 instance, migrates
# the schema, and restarts. No sudo: the Postgres binaries live in ~/pgsrv.
set -euo pipefail

VENV=/home/this-project/.venvs/airflow-migration-331/bin
export AIRFLOW_HOME=/home/this-project/airflow
export AIRFLOW__CORE__DAGS_FOLDER=/mnt/c/Users/User/airflow_migration_project/dags
export AIRFLOW__CORE__PLUGINS_FOLDER=/mnt/c/Users/User/airflow_migration_project/plugins
export PATH=$VENV:/usr/local/bin:/usr/bin:/bin
export LD_LIBRARY_PATH=$HOME/pgsrv/pgserver.libs
CFG=$AIRFLOW_HOME/airflow.cfg
PSQL="$HOME/pgsrv/pgserver/pginstall/bin/psql -h 127.0.0.1 -p 5433 -U airflow"
CONN="postgresql+psycopg2://airflow:airflow@127.0.0.1:5433/airflow"

echo "==> [1/6] stopping Airflow"
systemctl --user stop airflow-dag-processor airflow-tunnel 2>/dev/null || true
sudo systemctl stop airflow-api-server airflow-scheduler airflow-triggerer airflow-celery-worker 2>/dev/null || \
  systemctl stop airflow-api-server airflow-scheduler airflow-triggerer airflow-celery-worker 2>/dev/null || true
sleep 4

echo "==> [2/6] ensuring postgres is up"
if ! $HOME/pgsrv/pgserver/pginstall/bin/pg_ctl -D $HOME/pgdata status >/dev/null 2>&1; then
  $HOME/pgsrv/pgserver/pginstall/bin/pg_ctl -D $HOME/pgdata -l $HOME/pgdata/server.log \
    -o "-p 5433 -k /tmp -c listen_addresses=127.0.0.1" start
  sleep 6
fi
$HOME/pgsrv/pgserver/pginstall/bin/pg_ctl -D $HOME/pgdata status | head -1

echo "==> [3/6] pointing airflow.cfg at postgres:5433"
cp "$CFG" "$CFG.bak-prepg-$(date +%Y%m%d-%H%M%S)"
if grep -q '^\[database\]' "$CFG"; then
  sed -i "s|^sql_alchemy_conn = .*|sql_alchemy_conn = $CONN|" "$CFG"
  sed -i "s|^result_backend = .*|result_backend = db+$CONN|" "$CFG"
else
  printf '\n[database]\nsql_alchemy_conn = %s\nresult_backend = db+%s\n' "$CONN" "$CONN" >> "$CFG"
fi
grep -E "^(sql_alchemy_conn|result_backend) = " "$CFG"

echo "==> [4/6] installing driver"
$VENV/pip install -q psycopg2-binary 2>&1 | tail -1 || true
$VENV/python -c "import psycopg2; print('    psycopg2', psycopg2.__version__)"

echo "==> [5/6] migrating schema"
$VENV/airflow db migrate 2>&1 | tail -4
$VENV/airflow db check 2>&1 | tail -2

echo "==> [6/6] restarting Airflow"
sudo systemctl start airflow-api-server airflow-scheduler airflow-triggerer airflow-celery-worker 2>/dev/null || \
  systemctl start airflow-api-server airflow-scheduler airflow-triggerer airflow-celery-worker
systemctl --user start airflow-dag-processor airflow-tunnel
sleep 40

echo
echo "row counts in postgres:"
$PSQL -tAc "select 'dag=' || (select count(*) from dag) || ' dag_run=' || (select count(*) from dag_run) || ' task_instance=' || (select count(*) from task_instance)"
echo
echo "health:"
curl -s -m 25 http://127.0.0.1:8091/api/v2/monitor/health || echo "  (api not answering yet)"
echo
echo "Rollback: bash ~/pg_rollback_local.sh"
