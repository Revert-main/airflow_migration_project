$ErrorActionPreference = 'Stop'
$env:SARA_MODE = 'experiment'
$env:SARA_LOG_LEVEL = 'INFO'
Write-Host 'Starting system=absolute_core mode=experiment'
& "C:\Users\User\airflow_migration_project\.venv\Scripts\python.exe" "C:\Users\User\airflow_migration_project\infinity_core/absolute_core.py"
