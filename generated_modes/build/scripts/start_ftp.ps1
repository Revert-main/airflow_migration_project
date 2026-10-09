$ErrorActionPreference = 'Stop'
$env:SARA_MODE = 'build'
$env:SARA_LOG_LEVEL = 'INFO'
Write-Host 'Starting system=ftp mode=build'
node "C:\Users\User\airflow_migration_project\chocolate_server/ftp_server.cjs"
