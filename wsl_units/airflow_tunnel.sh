#!/usr/bin/env bash
# Runs the cloudflared quick tunnel for Airflow and publishes the public URL to
# a JSON file on the Windows side, matching the existing infinity_memory convention.
set -uo pipefail

OUT="/mnt/c/Users/User/airflow_migration_project/infinity_memory/airflow_url.json"
mkdir -p "$(dirname "$OUT")"
LOG="$(mktemp)"

/home/this-project/bin/cloudflared tunnel --no-autoupdate --url http://127.0.0.1:8091 > "$LOG" 2>&1 &
CF_PID=$!

# Background watcher: publish URL as soon as it appears, refresh on change.
(
  last=""
  while kill -0 "$CF_PID" 2>/dev/null; do
    u=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$LOG" 2>/dev/null | tail -1)
    if [ -n "$u" ] && [ "$u" != "$last" ]; then
      last="$u"
      printf '{"url":"%s","source":"cloudflared","ts":"%s","note":"ephemeral - changes when WSL restarts"}\n' \
        "$u" "$(date -Iseconds)" > "$OUT" 2>/dev/null
    fi
    sleep 10
  done
) &
WATCH_PID=$!

trap 'kill $WATCH_PID 2>/dev/null; rm -f "$LOG"' EXIT
wait "$CF_PID"
