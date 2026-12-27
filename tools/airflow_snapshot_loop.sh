#!/usr/bin/env bash
# Refresh the Airflow snapshot file that /airflow.json reads. Runs inside WSL
# (the Postgres socket lives there), detached via wshell.sh run so an opencode
# server restart cannot cancel it. Writes atomically: rename after a complete
# write, so readers never see a half-written JSON document.
OUT=/mnt/c/Users/User/airflow_migration_project/data/airflow_snapshot.json
ERRLOG=/mnt/c/Users/User/airflow_migration_project/data/airflow_snapshot_loop.err.log
PY=/home/this-project/.venvs/airflow-migration-331/bin/python
SCRIPT=/mnt/c/Users/User/airflow_migration_project/tools/airflow_snapshot.py
MODAL_SCRIPT=/mnt/c/Users/User/airflow_migration_project/data/make_live_modal.cjs
mkdir -p "$(dirname "$OUT")"
while true; do
  # Keep failures visible: a silent 2>/dev/null made a 96 s stale snapshot
  # look like a healthy loop. Retry faster after a failed run, but never
  # replace the last good file with a partial one (atomic rename below).
  if AIRFLOW_HOME=/home/this-project/airflow "$PY" "$SCRIPT" > "$OUT.tmp" 2>>"$ERRLOG"; then
    mv -f "$OUT.tmp" "$OUT"
    # Regenerate the chat modal from the fresh snapshot (added 2026-12-13):
    # Sara chat answers read data/airflow_live/live.conf, which had been
    # stale since 2026-11-25 while the panels moved to live snapshot data.
    /usr/bin/node "$MODAL_SCRIPT" >>"$ERRLOG" 2>&1 || true
    sleep 3
  else
    printf '%s helper failed (rc=%s)\n' "$(date -Is)" "$?" >> "$ERRLOG"
    sleep 1
  fi
done
