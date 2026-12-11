#!/usr/bin/env bash
# Infinity AI - lift every Airflow concurrency ceiling and drop the test/example DAGs.
set -u
CFG=/home/this-project/airflow/airflow.cfg
DAGS=/mnt/f/Users/User/airflow_migration_project/dags
ARCHIVE=/mnt/f/Users/User/airflow_migration_project/dags_archive
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# shellcheck source=/dev/null
. "$HERE/af_limits_common.sh"

if [ ! -f "$CFG.bak-infinity" ]; then cp "$CFG" "$CFG.bak-infinity"; echo "backup -> $CFG.bak-infinity"; fi

af_unlimited "$CFG"

mkdir -p "$ARCHIVE"
for f in migration_test_buggy.py test_buggy_1.py test_buggy_2.py; do
  if [ -f "$DAGS/$f" ]; then mv -f "$DAGS/$f" "$ARCHIVE/"; echo "archived $f"; fi
done
rm -rf "$DAGS/__pycache__"

echo "--- dags left ---"
ls -1 "$DAGS"
