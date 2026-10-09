$ErrorActionPreference = 'Stop'
$env:SARA_MODE = 'staging'
$env:SARA_LOG_LEVEL = 'WARNING'
Write-Host 'Starting system=learner mode=staging'
& "C:\Users\User\airflow_migration_project\.venv\Scripts\python.exe" "C:\Users\User\airflow_migration_project\sara_learner.py"
