#!/usr/bin/env bash
# Rolls the metadata database back to the pre-Postgres sqlite file.
#   bash ~/pg_rollback.sh
set -euo pipefail

VENV=/home/this-project/.venvs/airflow-migration-331/bin
export AIRFLOW_HOME=/home/this-project/airflow
CFG=$AIRFLOW_HOME/airflow.cfg

echo "==> stopping Airflow"
systemctl --user stop airflow-dag-processor airflow-tunnel 2>/dev/null || true
sudo systemctl stop airflow-api-server airflow-scheduler airflow-triggerer airflow-celery-worker 2>/dev/null || true
sleep 3

echo "==> pointing airflow.cfg back at sqlite"
cp "$CFG" "$CFG.bak-rollback-$(date +%Y%m%d-%H%M%S)"
sqlite_conn="sqlite:////home/this-project/airflow/airflow.db"
if grep -q '^\[database\]' "$CFG"; then
  sed -i "s|^sql_alchemy_conn = .*|sql_alchemy_conn = ${sqlite_conn}|" "$CFG"
  sed -i "s|^result_backend = .*|result_backend = db+${sqlite_conn}|" "$CFG"
else
  printf '\n[database]\nsql_alchemy_conn = %s\nresult_backend = db+%s\n' "$sqlite_conn" "$sqlite_conn" >> "$CFG"
fi
grep -E "^(sql_alchemy_conn|result_backend) = " "$CFG"

echo "==> restarting Airflow"
sudo systemctl start airflow-api-server airflow-scheduler airflow-triggerer airflow-celery-worker
systemctl --user start airflow-dag-processor airflow-tunnel
sleep 40
curl -s -m 20 http://127.0.0.1:8091/api/v2/monitor/health
echo
echo "ROLLED BACK to sqlite."
