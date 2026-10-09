$ErrorActionPreference = 'Stop'
$env:SARA_MODE = 'dev'
$env:SARA_LOG_LEVEL = 'DEBUG'
Write-Host 'Starting system=ngrok mode=dev'
& "C:\Users\User\airflow_migration_project\.venv\Scripts\python.exe" "C:\Users\User\airflow_migration_project\ngrok_tunnel.py"
