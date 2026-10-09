#!/usr/bin/env bash
# Installs the dag-processor systemd unit (the one missing component).
# Run inside WSL:  bash ~/install_dag_processor.sh
set -euo pipefail

SRC="/mnt/c/Users/User/airflow_migration_project/wsl_units/airflow-dag-processor.service"
DST="/etc/systemd/system/airflow-dag-processor.service"

if [[ ! -f "$SRC" ]]; then
  echo "source unit not found: $SRC" >&2
  exit 1
fi

sudo install -m 0644 -o root -g root "$SRC" "$DST"
sudo systemctl daemon-reload
sudo systemctl enable --now airflow-dag-processor.service

sleep 8
systemctl --no-pager --full status airflow-dag-processor.service | head -20
