#!/usr/bin/env bash
# Installs persistent USER-level systemd units (no sudo needed, Linger=yes).
#   - airflow-dag-processor : the missing component; without it DAGs stop parsing
#   - airflow-tunnel        : cloudflared quick tunnel, auto-restarts
# Safe to re-run.
set -uo pipefail

UNIT_DIR="$HOME/.config/systemd/user"
AIRFLOW_VENV="/home/this-project/.venvs/airflow-migration-331/bin"
DAGS_DIR="/mnt/c/Users/User/airflow_migration_project/dags"
PLUGINS_DIR="/mnt/c/Users/User/airflow_migration_project/plugins"

mkdir -p "$UNIT_DIR"

echo "==> stopping transient units (would conflict)"
systemctl --user stop airflow-dp-tmp.service 2>/dev/null
systemctl --user stop cloudflared.service 2>/dev/null
sleep 2

echo "==> writing airflow-dag-processor.service"
cat > "$UNIT_DIR/airflow-dag-processor.service" <<EOF
[Unit]
Description=Apache Airflow 3.3.1 dag-processor (user unit)
After=network.target

[Service]
Type=simple
WorkingDirectory=/home/this-project
Environment=HOME=/home/this-project
Environment=AIRFLOW_HOME=/home/this-project/airflow
Environment=PATH=$AIRFLOW_VENV:/usr/local/bin:/usr/bin:/bin
Environment=AIRFLOW__CORE__PLUGINS_FOLDER=$PLUGINS_DIR
Environment=AIRFLOW__CORE__DAGS_FOLDER=$DAGS_DIR
ExecStart=$AIRFLOW_VENV/airflow dag-processor
Restart=always
RestartSec=10
TimeoutStopSec=45
KillMode=mixed

[Install]
WantedBy=default.target
EOF

echo "==> writing airflow-tunnel.service"
cat > "$UNIT_DIR/airflow-tunnel.service" <<EOF
[Unit]
Description=cloudflared quick tunnel to Airflow UI (user unit)
After=network.target

[Service]
Type=simple
WorkingDirectory=/home/this-project
Environment=HOME=/home/this-project
ExecStart=/home/this-project/bin/cloudflared tunnel --no-autoupdate --url http://127.0.0.1:8091
Restart=always
RestartSec=15
KillMode=mixed

[Install]
WantedBy=default.target
EOF

cat > "$HOME/tunnel_url.sh" <<'EOF'
#!/usr/bin/env bash
# Prints the current public Airflow URL.
journalctl --user -u airflow-tunnel --no-pager 2>/dev/null \
  | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -1
EOF
chmod +x "$HOME/tunnel_url.sh"

echo "==> enabling"
systemctl --user daemon-reload
systemctl --user enable --now airflow-dag-processor.service
systemctl --user enable --now airflow-tunnel.service

sleep 35
echo
echo "==> status"
systemctl --user --no-pager --full status airflow-dag-processor.service | head -6
systemctl --user --no-pager --full status airflow-tunnel.service | head -6
echo
echo "==> current public URL"
"$HOME/tunnel_url.sh"
