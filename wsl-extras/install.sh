#!/bin/bash
# ติดตั้งระบบ WSL: shiftlog-wsl, shiftbot, dependabot, workfile-api
# รันใน WSL เป็น root:  bash /mnt/c/.../wsl-extras/install.sh
set -euo pipefail
SRC="$(cd "$(dirname "$0")" && pwd)"
BIN=/usr/local/bin
UNIT=/etc/systemd/system

echo "== src: $SRC"
install -m 0755 "$SRC/shiftlog_wsl.py"    "$BIN/shiftlog-wsl"
install -m 0755 "$SRC/shiftbot_wsl.py"    "$BIN/shiftbot_wsl.py"
install -m 0755 "$SRC/dependabot_wsl.py"  "$BIN/dependabot_wsl.py"
install -m 0755 "$SRC/workfile_api.py"    "$BIN/workfile_api.py"
install -m 0644 "$SRC/workfile-api.service" "$UNIT/workfile-api.service"
install -m 0644 "$SRC/shiftbot.service"     "$UNIT/shiftbot.service"
install -m 0644 "$SRC/shiftbot.timer"       "$UNIT/shiftbot.timer"
install -m 0644 "$SRC/dependabot.service"   "$UNIT/dependabot.service"
install -m 0644 "$SRC/dependabot.timer"     "$UNIT/dependabot.timer"

mkdir -p /var/lib/shiftlog /workfile
chmod 700 /var/lib/shiftlog

systemctl daemon-reload
systemctl enable --now workfile-api.service
systemctl enable --now shiftbot.timer dependabot.timer

echo "== services"
systemctl is-active workfile-api.service shiftbot.timer dependabot.timer
echo "== first probes"
python3 -m py_compile "$BIN/shiftlog-wsl" "$BIN/shiftbot_wsl.py" \
    "$BIN/dependabot_wsl.py" "$BIN/workfile_api.py" && echo "py_compile OK"
sleep 1
ss -tln | grep -q ':8094 ' && echo "listen :8094 OK" || echo "listen :8094 MISSING"
curl -s -m 5 -o /dev/null -w "local UI HTTP %{http_code}\n" http://127.0.0.1:8094/ || true
echo "== done"
