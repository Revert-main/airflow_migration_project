$ErrorActionPreference = 'Stop'
$env:SARA_MODE = 'build'
$env:SARA_LOG_LEVEL = 'INFO'
Write-Host 'Starting system=api mode=build'
& "F:\Users\User\airflow_migration_project\.venv\Scripts\python.exe" "F:\Users\User\airflow_migration_project\infinity_api/api_server.py"
