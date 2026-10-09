$ErrorActionPreference = 'Stop'
$env:SARA_MODE = 'test'
$env:SARA_LOG_LEVEL = 'INFO'
Write-Host 'Starting system=learner mode=test'
& "C:\Users\User\airflow_migration_project\.venv\Scripts\python.exe" "C:\Users\User\airflow_migration_project\sara_learner.py"
