#!/usr/bin/env bash
# Re-points airflow-tunnel.service at the wrapper that also publishes the URL.
set -uo pipefail

sed 's/\r$//' /mnt/c/Users/User/airflow_migration_project/wsl_units/airflow_tunnel.sh > /home/this-project/bin/airflow_tunnel.sh
chmod +x /home/this-project/bin/airflow_tunnel.sh

UNIT_DIR="$HOME/.config/systemd/user"
cat > "$UNIT_DIR/airflow-tunnel.service" <<'EOF'
[Unit]
Description=cloudflared quick tunnel to Airflow UI + URL publisher (user unit)
After=network.target

[Service]
Type=simple
WorkingDirectory=/home/this-project
Environment=HOME=/home/this-project
ExecStart=/home/this-project/bin/airflow_tunnel.sh
Restart=always
RestartSec=15
KillMode=mixed

[Install]
WantedBy=default.target
EOF

systemctl --user daemon-reload
systemctl --user restart airflow-tunnel.service
sleep 40

echo "=== unit ==="
systemctl --user is-active airflow-tunnel.service
echo "=== published url file ==="
cat /mnt/c/Users/User/airflow_migration_project/infinity_memory/airflow_url.json 2>&1
