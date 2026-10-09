$ErrorActionPreference = 'Stop'
$env:SARA_MODE = 'prod'
$env:SARA_LOG_LEVEL = 'WARNING'
Write-Host 'Starting system=chocolate mode=prod'
node "C:\Users\User\airflow_migration_project\chocolate_server/server.cjs"
