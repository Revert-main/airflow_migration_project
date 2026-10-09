#!/usr/bin/env bash
set -euo pipefail
export LD_LIBRARY_PATH=$HOME/pgsrv/pgserver.libs
B=$HOME/pgsrv/pgserver/pginstall/bin
PSQL="$B/psql -h 127.0.0.1 -p 5433 -U postgres"

$PSQL -v ON_ERROR_STOP=1 -c "CREATE ROLE airflow LOGIN PASSWORD 'airflow';"
$PSQL -v ON_ERROR_STOP=1 -c "CREATE DATABASE airflow OWNER airflow;"
echo "=== databases ==="
$PSQL -tAc "select datname from pg_database where datname='airflow'"
echo "=== roles ==="
$PSQL -tAc "select rolname from pg_roles where rolname='airflow'"
