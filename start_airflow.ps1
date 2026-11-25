# ============================================================================
#  DO NOT RUN THIS - Airflow cannot run on Windows.
#
#  Apache Airflow 3.3.1 is POSIX-only. On Windows it cannot work:
#    * supervisor.py:699          -> os.fork()  does not exist
#    * python_importer.py:76      -> signal.setitimer() does not exist
#  The dag-processor dies on startup and NO dag file can ever be parsed, so
#  the UI shows an empty Airflow that can never schedule anything.
#
#  The real deployment lives in WSL2 and is already running:
#    UI            http://localhost:8091
#    public        run `~/tunnel_url.sh` inside WSL
#    services      systemctl status airflow-{api-server,scheduler,triggerer,celery-worker}
#                  systemctl --user status airflow-dag-processor airflow-tunnel
#
#  To start the WSL stack after a reboot:  (nothing to do - systemd autostarts)
#  To re-run the tunnel only:              systemctl --user restart airflow-tunnel
# ============================================================================

$ErrorActionPreference = "Stop"
Write-Host "[airflow] REFUSING TO START: Airflow 3.3.1 cannot run on Windows." -ForegroundColor Red
Write-Host "[airflow] Use the WSL2 stack instead: http://localhost:8091" -ForegroundColor Yellow
exit 1

$project = "F:\Users\User\airflow_migration_project"
$venvPython = Join-Path $project ".venv\Scripts\python.exe"
$airflowExe = Join-Path $project ".venv\Scripts\airflow.exe"
$env:AIRFLOW_HOME = $project
$port = 8081
$logApi = Join-Path $project "logs\airflow_api_server.log"
$logSched = Join-Path $project "logs\airflow_scheduler.log"
$logDagProc = Join-Path $project "logs\airflow_dag_processor.log"
$logDir = Join-Path $project "logs"
if (-not (Test-Path $logDir)) { New-Item -ItemType Directory -Path $logDir -Force | Out-Null }

Write-Host "[airflow] Stopping existing airflow processes..." -ForegroundColor Cyan
Get-CimInstance Win32_Process | Where-Object {
  $_.CommandLine -and ($_.CommandLine -like "*airflow.exe api-server*" -or $_.CommandLine -like "*airflow.exe scheduler*" -or $_.CommandLine -like "*airflow.exe dag-processor*" -or $_.CommandLine -like "*airflow__main__*api-server*" -or $_.CommandLine -like "*uvicorn*airflow*")
} | ForEach-Object {
  Write-Host "  Killing PID $($_.ProcessId)" -ForegroundColor DarkGray
  Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
}
Start-Sleep -Seconds 1

Write-Host "[airflow] Starting api-server on port $port..." -ForegroundColor Cyan
Start-Process -FilePath $airflowExe -ArgumentList @("api-server","--port","$port","--host","127.0.0.1") -WorkingDirectory $project -WindowStyle Hidden -RedirectStandardOutput $logApi -RedirectStandardError (Join-Path $logDir "airflow_api_server.err.log")

Write-Host "[airflow] Starting scheduler..." -ForegroundColor Cyan
Start-Process -FilePath $airflowExe -ArgumentList @("scheduler") -WorkingDirectory $project -WindowStyle Hidden -RedirectStandardOutput $logSched -RedirectStandardError (Join-Path $logDir "airflow_scheduler.err.log")

Write-Host "[airflow] Starting dag-processor..." -ForegroundColor Cyan
Start-Process -FilePath $airflowExe -ArgumentList @("dag-processor") -WorkingDirectory $project -WindowStyle Hidden -RedirectStandardOutput $logDagProc -RedirectStandardError (Join-Path $logDir "airflow_dag_processor.err.log")

Write-Host "[airflow] Waiting for http://127.0.0.1:$port/healthz ... (do NOT verify until status=200)" -ForegroundColor Cyan
$deadline = (Get-Date).AddSeconds(90)
$ok = $false
while ((Get-Date) -lt $deadline) {
  try {
    $resp = Invoke-WebRequest -Uri "http://127.0.0.1:$port/healthz" -UseBasicParsing -TimeoutSec 3 -ErrorAction Stop
    if ($resp.StatusCode -eq 200) { $ok = $true; break }
  } catch {
    Start-Sleep -Milliseconds 1500
  }
}

if ($ok) {
  Write-Host "[airflow] STATUS=200 http://127.0.0.1:$port/healthz" -ForegroundColor Green
  exit 0
} else {
  Write-Host "[airflow] TIMEOUT waiting for 200 on :$port/healthz" -ForegroundColor Red
  Write-Host "--- api-server err tail ---" -ForegroundColor DarkYellow
  $errFile = Join-Path $logDir "airflow_api_server.err.log"
  if (Test-Path $errFile) { Get-Content $errFile -Tail 40 }
  Write-Host "--- api-server out tail ---" -ForegroundColor DarkYellow
  if (Test-Path $logApi) { Get-Content $logApi -Tail 40 }
  exit 1
}
