# Full WSL restart: shutdown and restart Ubuntu-26.04 distro
# Also restarts all Airflow systemd units

$ErrorActionPreference = 'Stop'

Write-Host "=== Full WSL Restart ==="

Write-Host "Shutting down WSL..."
wsl --shutdown
Start-Sleep -Seconds 5

Write-Host "Starting Ubuntu-26.04..."
wsl -d Ubuntu-26.04 -e bash -lc 'echo "WSL started"; uptime'

Write-Host "Waiting for systemd to be ready..."
$ready = $false
for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Seconds 2
    try {
        $state = wsl -d Ubuntu-26.04 -e bash -lc 'systemctl is-system-running 2>/dev/null' -ErrorAction Stop
        if ($state -match "running|degraded") {
            $ready = $true
            Write-Host "Systemd state: $state"
            break
        }
    } catch { }
}

if (-not $ready) {
    Write-Warning "Systemd did not reach running state in time"
}

Write-Host "Restarting Airflow units..."
wsl -d Ubuntu-26.04 -e bash -lc '
systemctl restart airflow-api-server airflow-scheduler airflow-triggerer airflow-celery-worker
systemctl --user restart airflow-dag-processor airflow-tunnel
echo "Airflow units restarted"
'

Write-Host "Waiting for Airflow API..."
$apiReady = $false
for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Seconds 2
    try {
        $resp = Invoke-WebRequest -Uri "http://127.0.0.1:8091/api/v2/monitor/health" -UseBasicParsing -TimeoutSec 5 -ErrorAction Stop
        if ($resp.StatusCode -eq 200) {
            $apiReady = $true
            Write-Host "Airflow API is READY"
            break
        }
    } catch { }
}

if (-not $apiReady) {
    Write-Warning "Airflow API did not become ready in time"
}

Write-Host "=== WSL Restart Complete ==="