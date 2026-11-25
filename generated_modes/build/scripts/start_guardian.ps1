$ErrorActionPreference = 'Stop'
$env:SARA_MODE = 'build'
$env:SARA_LOG_LEVEL = 'INFO'
Write-Host 'Starting system=guardian mode=build'
& "F:\Users\User\airflow_migration_project\.venv\Scripts\python.exe" "F:\Users\User\airflow_migration_project\infinity_core/infinity_guardian.py"
