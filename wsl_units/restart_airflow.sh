#!/usr/bin/env bash
# Restarts the Airflow system units by killing the processes; systemd
# (Restart=always) brings them back. Avoids needing sudo.
set -uo pipefail

echo "==> stopping user units"
systemctl --user stop airflow-dag-processor airflow-tunnel 2>/dev/null || true

echo "==> killing system units so systemd restarts them with the new airflow.cfg"
for u in airflow-api-server airflow-scheduler airflow-triggerer airflow-celery-worker; do
  mp=$(systemctl show "$u" -p MainPID --value 2>/dev/null)
  if [ -n "$mp" ] && [ "$mp" != "0" ]; then
    echo "    $u pid $mp"
    kill -TERM "$mp" 2>/dev/null || true
  fi
done

# SIGTERM is not honoured by every one of these — the api-server was observed
# swallowing it and staying up on the old config, which looks exactly like
# "my edit did nothing". Give it a moment, then insist.
sleep 8
for u in airflow-api-server airflow-scheduler airflow-triggerer airflow-celery-worker; do
  mp=$(systemctl show "$u" -p MainPID --value 2>/dev/null)
  if [ -n "$mp" ] && [ "$mp" != "0" ] && kill -0 "$mp" 2>/dev/null; then
    echo "    $u ignored SIGTERM -> SIGKILL"
    kill -KILL "$mp" 2>/dev/null || true
  fi
done
sleep 2

echo "==> waiting for systemd to bring them back"
for i in $(seq 1 30); do
  sleep 5
  ok=1
  for u in airflow-api-server airflow-scheduler airflow-triggerer airflow-celery-worker; do
    [ "$(systemctl is-active "$u")" = "active" ] || ok=0
  done
  [ "$ok" = "1" ] && break
done

for u in airflow-api-server airflow-scheduler airflow-triggerer airflow-celery-worker; do
  printf "  %-24s %s (pid %s)\n" "$u" "$(systemctl is-active "$u")" \
    "$(systemctl show "$u" -p MainPID --value)"
done

echo "==> starting user units"
systemctl --user start airflow-dag-processor airflow-tunnel
sleep 15
for u in airflow-dag-processor airflow-tunnel; do
  printf "  %-24s %s\n" "$u" "$(systemctl --user is-active "$u")"
done
