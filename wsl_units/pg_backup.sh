#!/usr/bin/env bash
# Backup the live Airflow metadata DB (PostgreSQL) before any manual data surgery.
# Usage: bash pg_backup.sh [label]
set -euo pipefail

PGBIN="$HOME/pgsrv/pgserver/pginstall/bin"
PGHOST_SOCK="/tmp"
PGPORT="5433"
PGUSER="airflow"
PGDB="airflow"
LABEL="${1:-manual}"

export PATH="$PGBIN:$PATH"
mkdir -p "$HOME/pgbackup"

TS="$(date +%Y%m%d-%H%M%S)"
OUT="$HOME/pgbackup/airflow-pg-${LABEL}-${TS}.dump"

pg_dump -h "$PGHOST_SOCK" -p "$PGPORT" -U "$PGUSER" -d "$PGDB" -Fc -f "$OUT"

echo "BACKUP_PATH=$OUT"
ls -la "$OUT"
