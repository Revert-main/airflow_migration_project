#!/usr/bin/env bash
# Refresh the Airflow snapshot file that /airflow.json reads. Runs inside WSL
# (the Postgres socket lives there), detached via wshell.sh run so an opencode
# server restart cannot cancel it. Writes atomically: rename after a complete
# write, so readers never see a half-written JSON document.
OUT=/mnt/f/Users/User/airflow_migration_project/data/airflow_snapshot.json
ERRLOG=/mnt/f/Users/User/airflow_migration_project/data/airflow_snapshot_loop.err.log
PY=/home/this-project/.venvs/airflow-migration-331/bin/python
SCRIPT=/mnt/f/Users/User/airflow_migration_project/tools/airflow_snapshot.py
mkdir -p "$(dirname "$OUT")"
while true; do
  # Keep failures visible: a silent 2>/dev/null made a 96 s stale snapshot
  # look like a healthy loop. Retry faster after a failed run, but never
  # replace the last good file with a partial one (atomic rename below).
  if AIRFLOW_HOME=/home/this-project/airflow "$PY" "$SCRIPT" > "$OUT.tmp" 2>>"$ERRLOG"; then
    mv -f "$OUT.tmp" "$OUT"
    sleep 3
  else
    printf '%s helper failed (rc=%s)\n' "$(date -Is)" "$?" >> "$ERRLOG"
    sleep 1
  fi
done
