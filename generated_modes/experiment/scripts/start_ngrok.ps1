$ErrorActionPreference = 'Stop'
$env:SARA_MODE = 'experiment'
$env:SARA_LOG_LEVEL = 'INFO'
Write-Host 'Starting system=ngrok mode=experiment'
& "F:\Users\User\airflow_migration_project\.venv\Scripts\python.exe" "F:\Users\User\airflow_migration_project\ngrok_tunnel.py"
