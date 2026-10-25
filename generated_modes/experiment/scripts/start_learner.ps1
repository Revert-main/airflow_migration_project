$ErrorActionPreference = 'Stop'
$env:SARA_MODE = 'experiment'
$env:SARA_LOG_LEVEL = 'INFO'
Write-Host 'Starting system=learner mode=experiment'
& "C:\Users\User\airflow_migration_project\.venv\Scripts\python.exe" "C:\Users\User\airflow_migration_project\sara_learner.py"
