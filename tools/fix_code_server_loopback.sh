#!/bin/bash
# 8090 repair, final design (2026-12-26):
#   networkingMode=VirtioProxy shares WSL's port space with Windows, so a WSL
#   wildcard bind 0.0.0.0:8090 CONFLICTS with any Windows listener on 8090
#   (portproxy rows) -> EADDRINUSE restart storm (182+ rounds measured).
#   Fix: code-server binds loopback only; Windows portproxy owns the LAN
#   addresses and forwards to 127.0.0.1:8090 (which VirtioProxy maps into WSL).
#   Loopback bind and specific-address portproxy rows do not collide.
set -u
U=code-server
UNIT="$HOME/.config/systemd/user/$U.service"

echo "== before =="
grep -n 'bind-addr' "$UNIT"

sed -i 's|--bind-addr 0\.0\.0\.0:8090|--bind-addr 127.0.0.1:8090|' "$UNIT"
echo "== after =="
grep -n 'bind-addr' "$UNIT"

systemctl --user daemon-reload
systemctl --user reset-failed "$U.service" 2>/dev/null
systemctl --user restart "$U.service"
sleep 7
echo "state: $(systemctl --user is-active "$U.service") NRestarts: $(systemctl --user show "$U.service" -p NRestarts --value)"
curl -s -m 6 -o /dev/null -w "wsl loopback healthz -> %{http_code}\n" http://127.0.0.1:8090/healthz
journalctl --user -u "$U.service" --since "-40 s" --no-pager | grep -E 'error|EADDR|listening|Started' | tail -4
