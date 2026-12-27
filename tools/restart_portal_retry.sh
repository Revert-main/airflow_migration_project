#!/usr/bin/env bash
# Restart the Chocolate portal even when powershell.exe-over-vsock is flaky.
# Each restart_choco.ps1 run may fail at launch with a vsock error; retry until
# /tools/health really answers. Safe to run detached via wshell.sh run -- the
# loop survives an opencode server restart because it has its own process group.
PS='C:\Users\User\airflow_migration_project\chocolate_server\restart_choco.ps1'
PSEXE=/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe
for i in $(seq 1 6); do
  echo "=== restart attempt $i $(date +%H:%M:%S) ==="
  out=$("$PSEXE" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PS" 2>&1 | tr -d '\r')
  echo "$out" | tail -4
  if echo "$out" | grep -q 'restart attempt end'; then
    echo "launch OK, waiting for readiness"
    for j in $(seq 1 15); do
      code=$(curl -s --noproxy '*' --max-time 5 -o /dev/null -w '%{http_code}' \
             http://127.0.0.1/tools/health 2>/dev/null || echo 000)
      echo "health try $j = $code"
      if [ "$code" = "200" ]; then echo "PORTAL_READY"; exit 0; fi
      sleep 4
    done
  fi
  sleep 3
done
echo "PORTAL_FAILED after 6 attempts"
exit 1
