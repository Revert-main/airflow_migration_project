$ErrorActionPreference = 'Stop'
$env:SARA_MODE = 'prod'
$env:SARA_LOG_LEVEL = 'WARNING'
Write-Host 'Starting system=absolute_core mode=prod'
& "C:\Users\User\airflow_migration_project\.venv\Scripts\python.exe" "C:\Users\User\airflow_migration_project\infinity_core/absolute_core.py"
