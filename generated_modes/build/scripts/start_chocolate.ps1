$ErrorActionPreference = 'Stop'
$env:SARA_MODE = 'build'
$env:SARA_LOG_LEVEL = 'INFO'
Write-Host 'Starting system=chocolate mode=build'
node "C:\Users\User\airflow_migration_project\chocolate_server/server.cjs"
