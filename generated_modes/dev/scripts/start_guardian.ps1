$ErrorActionPreference = 'Stop'
$env:SARA_MODE = 'dev'
$env:SARA_LOG_LEVEL = 'DEBUG'
Write-Host 'Starting system=guardian mode=dev'
& "C:\Users\User\airflow_migration_project\.venv\Scripts\python.exe" "C:\Users\User\airflow_migration_project\infinity_core/infinity_guardian.py"
