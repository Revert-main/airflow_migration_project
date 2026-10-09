$ErrorActionPreference = 'Stop'
$env:SARA_MODE = 'dev'
$env:SARA_LOG_LEVEL = 'DEBUG'
Write-Host 'Starting system=ftp mode=dev'
node "C:\Users\User\airflow_migration_project\chocolate_server/ftp_server.cjs"
