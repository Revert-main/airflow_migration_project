#!/usr/bin/env bash
# Applies the Airflow concurrency ceiling.
# This script used to hardcode 64/128/64 and silently undo af_infinity.sh; it now
# writes the same unlimited values through the shared helper so both agree.
set -u
CFG=/home/this-project/airflow/airflow.cfg
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# shellcheck source=/dev/null
. "$HERE/af_limits_common.sh"

if [ ! -f "$CFG.bak-limits" ]; then
  cp "$CFG" "$CFG.bak-limits"
  echo "backup -> $CFG.bak-limits"
fi

af_unlimited "$CFG"
