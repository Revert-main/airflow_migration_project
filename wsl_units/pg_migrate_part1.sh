#!/usr/bin/env bash
# Part 1 of the Postgres migration - the only part that needs sudo.
# Everything after this (schema migrate, verification, restart, rollback) is
# handled by part 2, which does NOT need sudo.
#
#   bash ~/pg_migrate_part1.sh
set -euo pipefail

export AIRFLOW_HOME=/home/this-project/airflow
CFG=$AIRFLOW_HOME/airflow.cfg
DB=airflow
DB_USER=airflow
DB_PASS=airflow

echo "==> stopping Airflow"
systemctl --user stop airflow-dag-processor airflow-tunnel 2>/dev/null || true
sudo systemctl stop airflow-api-server airflow-scheduler airflow-triggerer airflow-celery-worker
sleep 4

echo "==> installing postgresql"
sudo apt-get update -qq
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq postgresql postgresql-contrib
PGVER=$(ls /usr/lib/postgresql | sort -V | tail -1)
echo "    version dir: $PGVER"

echo "==> starting postgresql on port 5432"
sudo systemctl enable --now postgresql
sleep 5
sudo systemctl is-active postgresql

echo "==> creating role '$DB_USER' and database '$DB'"
sudo -u postgres psql -v ON_ERROR_STOP=1 -c "DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '$DB_USER') THEN
    CREATE ROLE $DB_USER LOGIN PASSWORD '$DB_PASS';
  ELSE
    ALTER ROLE $DB_USER LOGIN PASSWORD '$DB_PASS';
  END IF;
END \$\$;"

sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='$DB'" | grep -q 1 \
  || sudo -u postgres createdb -O "$DB_USER" "$DB"

sudo -u postgres psql -tAc "SELECT datname FROM pg_database WHERE datname='$DB'"

echo "==> pointing airflow.cfg at postgres"
cp "$CFG" "$CFG.bak-prepg-$(date +%Y%m%d-%H%M%S)"
if grep -q '^\[database\]' "$CFG"; then
  sed -i "s|^sql_alchemy_conn = .*|sql_alchemy_conn = postgresql+psycopg2://${DB_USER}:${DB_PASS}@localhost:5432/${DB}|" "$CFG"
  sed -i "s|^result_backend = .*|result_backend = db+postgresql+psycopg2://${DB_USER}:${DB_PASS}@localhost:5432/${DB}|" "$CFG"
else
  printf '\n[database]\nsql_alchemy_conn = postgresql+psycopg2://%s:%s@localhost:5432/%s\nresult_backend = db+postgresql+psycopg2://%s:%s@localhost:5432/%s\n' \
    "$DB_USER" "$DB_PASS" "$DB" "$DB_USER" "$DB_PASS" "$DB" >> "$CFG"
fi
grep -E "^(sql_alchemy_conn|result_backend) = " "$CFG"

echo
echo "PART 1 DONE. Airflow is stopped and airflow.cfg now points at postgres."
echo "Now run:  bash ~/pg_migrate_part2.sh"
