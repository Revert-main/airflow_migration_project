#!/bin/bash
# One-shot: break the EADDRINUSE restart storm on the WSL code-server unit.
# Run as: wsl -d Ubuntu-26.04 -e bash /mnt/c/.../fix_code_server.sh
set -u
U=code-server

systemctl --user stop "$U.service" 2>/dev/null
# bracket in the pattern so this script's own argv never matches (self-kill lesson)
pkill -9 -f 'code[-]server' 2>/dev/null
sleep 3

echo "remaining procs: $(pgrep -cf 'code[-]server' || true)"
if ss -ltn | grep -q ':8090'; then
    echo "8090 STILL HELD:"
    ss -ltnp | grep ':8090'
else
    echo "8090 clear"
fi

systemctl --user reset-failed "$U.service" 2>/dev/null
systemctl --user start "$U.service"
sleep 6

echo "unit state: $(systemctl --user is-active "$U.service")"
echo "restart counter: $(systemctl --user show "$U.service" -p NRestarts --value)"
curl -s -m 6 -o /dev/null -w "wsl healthz -> %{http_code}\n" http://127.0.0.1:8090/healthz
journalctl --user -u "$U.service" --since "-1 min" --no-pager | tail -5
