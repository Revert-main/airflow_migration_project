#!/bin/bash
# Final 8090 design after measuring BOTH shapes (2026-12-26):
#   A) wildcard bind + NO portproxy rows  -> WSL 200, Windows loopback 200,
#      Windows LAN IP 200 (VirtioProxy exposes the WSL listener directly).
#   B) loopback bind + portproxy rows     -> LAN refused (IpHlpSvc never binds
#      the rows under VirtioProxy), so portproxy is the wrong tool here.
# Go back to A; keep the firewall widened (Profile=Any) on the Windows side.
set -u
U=code-server
UNIT="$HOME/.config/systemd/user/$U.service"

sed -i 's|--bind-addr 127\.0\.0\.1:8090|--bind-addr 0.0.0.0:8090|' "$UNIT"
grep -n 'bind-addr' "$UNIT"
systemctl --user daemon-reload
systemctl --user reset-failed "$U.service" 2>/dev/null
systemctl --user restart "$U.service"
sleep 7
echo "state: $(systemctl --user is-active "$U.service") NRestarts: $(systemctl --user show "$U.service" -p NRestarts --value)"
curl -s -m 6 -o /dev/null -w "wsl healthz -> %{http_code}\n" http://127.0.0.1:8090/healthz
journalctl --user -u "$U.service" --since "-40 s" --no-pager | grep -E 'error|EADDR|listening' | tail -3
