$ErrorActionPreference = 'Stop'
$env:SARA_MODE = 'dev'
$env:SARA_LOG_LEVEL = 'DEBUG'
Write-Host 'Starting system=absolute_core mode=dev'
& "C:\Users\User\airflow_migration_project\.venv\Scripts\python.exe" "C:\Users\User\airflow_migration_project\infinity_core/absolute_core.py"
