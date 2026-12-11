#!/usr/bin/env bash
# Installs the localhost:80 bridge that shares the Windows chocolate portal into
# Ubuntu. Safe to re-run.
#
# System-level, not --user, and that is deliberate: binding port 80 is a
# privileged operation (<1024), so a user unit would fail with EACCES no matter
# how the ExecStart is written. Airflow's own units on this box are system-level
# for the same family of reasons; see AGENTS.md.
set -uo pipefail

PROJECT="/mnt/c/Users/User/airflow_migration_project"
[ -f "${PROJECT}/wsl_units/share_port80.sh" ] || PROJECT="/mnt/f/Users/User/airflow_migration_project"
SRC="${PROJECT}/wsl_units/share_port80.sh"
UNIT=/etc/systemd/system/port80-share.service
DISTRO="${DISTRO:-Ubuntu-26.04}"

if [ ! -f "$SRC" ]; then
    echo "missing $SRC -- run this from inside $DISTRO" >&2
    exit 1
fi

if [ "$(id -u)" -ne 0 ]; then
    echo "needs sudo: port 80 is a privileged bind" >&2
    exit 1
fi

echo "==> installing $SRC"
install -m 0755 "$SRC" /usr/local/bin/share_port80.sh

echo "==> writing $UNIT"
# host_ip=$(...) inside ExecStartPre would defeat the point: if it fails the unit
# is already considered failed, and the failure would be a missing nameserver
# rather than "the portal is down". The pre-check is informational instead, so a
# late-booting portal does not stop the bridge from starting.
cat > "$UNIT" <<'EOF'
[Unit]
Description=Share Windows chocolate portal (host :80) as Ubuntu localhost:80
After=network.target
Before=airflow-standalone.service

[Service]
Type=simple
ExecStart=/usr/local/bin/share_port80.sh
Restart=always
RestartSec=10
KillMode=mixed

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now port80-share.service

sleep 2
echo
echo "==> status"
systemctl --no-pager --full status port80-share.service | head -8

echo
echo "==> verifying through the bridge"
if command -v curl >/dev/null 2>&1; then
    if out=$(curl -s -m 10 -o /dev/null -w '%{http_code}' http://127.0.0.1:80/tools/health); then
        if [ "$out" = "200" ]; then
            echo "OK -- http://localhost:80/tools/health returned 200"
        else
            echo "bridge answered but the portal returned HTTP $out"
            echo "  check the Windows side: powershell -c '.\\start_all.ps1 -Status'"
        fi
    else
        echo "no answer through the bridge -- recent logs:"
        journalctl -u port80-share.service -n 20 --no-pager
        exit 1
    fi
else
    echo "curl not installed, skipped the check"
fi

echo
echo "now usable inside $DISTRO:  curl http://localhost/tools/health"