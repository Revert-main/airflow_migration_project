#!/usr/bin/env bash
# Live status board for Alacritty (Ubuntu-26.04): Windows portal, WSL units,
# and the Mint VM, measured at print time. Windows is reached over the LAN
# addresses because WSL loopback to Windows :80 goes through VirtioProxy and
# intermittently times out under load (measured 2026-12-13). G: is excluded
# from df on purpose: it is a Google Drive streaming mount and statfs on it
# can block for seconds.
set -u
hr() { printf '\n===== %s =====\n' "$1"; }

hr "HOST / TIME"
date -Is; hostname; uptime

hr "WSL UNITS (Airflow + postgres + snapshot)"
systemctl --user list-units --no-pager 2>/dev/null | grep -E 'airflow|snapshot|localsync|code-server' || true
printf 'airflow-api-server(system): '; systemctl is-active airflow-api-server 2>/dev/null || true
printf 'postgres(system): '; systemctl is-active postgres 2>/dev/null || true

hr "SNAPSHOT (portal /api/control/overview reads this file; stale >120s = error)"
ls -l --time-style=full-iso /mnt/c/Users/User/airflow_migration_project/data/airflow_snapshot.json 2>&1
printf 'snapshot loop unit: '; systemctl --user is-active airflow-snapshot 2>/dev/null || true

hr "WSL PORTS"
ss -tln | grep -E ':(5433|6379|8090|8091|8092|8082|4196) ' || true

hr "WINDOWS PORTAL :80 (localhost + LAN addresses)"
for u in http://127.0.0.1:80/tools/health http://192.168.1.23:80/tools/health http://192.168.108.1:80/tools/health; do
  printf '%s -> ' "$u"; curl -s -o /dev/null -w '%{http_code} %{time_total}s\n' --max-time 15 "$u" || echo FAIL
done

hr "WINDOWS SERVICES"
for u in http://127.0.0.1:8788/api/botphotal/health http://127.0.0.1:8022/api/status http://127.0.0.1:5000/status http://127.0.0.1:4096/ http://127.0.0.1:8192/health; do
  printf '%s -> ' "$u"; curl -s -o /dev/null -w '%{http_code} %{time_total}s\n' --max-time 15 "$u" || echo FAIL
done

hr "DRIVES (Windows via /mnt; G: excluded - DriveFS)"
df -h /mnt/c /mnt/d /mnt/e /mnt/f /mnt/k /mnt/n 2>/dev/null | tail -n +2 || true

hr "MINT VM (192.168.108.128)"
printf 'ops.json -> '; curl -s -o /dev/null -w '%{http_code} %{time_total}s\n' --max-time 30 http://192.168.108.128.nip.io:8080/ops.json || echo FAIL
ssh -i ~/.ssh/id_ed25519_ubuntu_vm -o ConnectTimeout=10 -o BatchMode=yes mint@192.168.108.128 'hostname; uptime; ss -tln | grep -E ":(8080|4096|8443) "' 2>&1 | head -8 || echo "ssh mint failed"

hr "SMB"
printf 'smbd (WSL): '; systemctl is-active smbd 2>/dev/null || true
ss -tln | grep -E ':(139|445) ' || echo 'no 139/445 listener in WSL'

hr "DONE - press Enter to close"
read -r _ || true
