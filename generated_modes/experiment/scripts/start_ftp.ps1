$ErrorActionPreference = 'Stop'
$env:SARA_MODE = 'experiment'
$env:SARA_LOG_LEVEL = 'INFO'
Write-Host 'Starting system=ftp mode=experiment'
node "C:\Users\User\airflow_migration_project\chocolate_server/ftp_server.cjs"
