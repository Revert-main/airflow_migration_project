#!/usr/bin/env bash
# Rollback: point Airflow back at the sqlite metadata database. No sudo.
set -euo pipefail

VENV=/home/this-project/.venvs/airflow-migration-331/bin
export AIRFLOW_HOME=/home/this-project/airflow
export PATH=$VENV:/usr/local/bin:/usr/bin:/bin
CFG=$AIRFLOW_HOME/airflow.cfg
SQLITE="sqlite:////home/this-project/airflow/airflow.db"

echo "==> stopping Airflow"
systemctl --user stop airflow-dag-processor airflow-tunnel 2>/dev/null || true
sudo systemctl stop airflow-api-server airflow-scheduler airflow-triggerer airflow-celery-worker 2>/dev/null || \
  systemctl stop airflow-api-server airflow-scheduler airflow-triggerer airflow-celery-worker 2>/dev/null || true
sleep 3

echo "==> pointing airflow.cfg back at sqlite"
cp "$CFG" "$CFG.bak-rollback-$(date +%Y%m%d-%H%M%S)"
sed -i "s|^sql_alchemy_conn = .*|sql_alchemy_conn = $SQLITE|" "$CFG"
sed -i "s|^result_backend = .*|result_backend = db+$SQLITE|" "$CFG"
grep -E "^(sql_alchemy_conn|result_backend) = " "$CFG"

echo "==> restarting Airflow"
sudo systemctl start airflow-api-server airflow-scheduler airflow-triggerer airflow-celery-worker 2>/dev/null || \
  systemctl start airflow-api-server airflow-scheduler airflow-triggerer airflow-celery-worker
systemctl --user start airflow-dag-processor airflow-tunnel
sleep 40
curl -s -m 25 http://127.0.0.1:8091/api/v2/monitor/health
echo
echo "ROLLED BACK to sqlite."
