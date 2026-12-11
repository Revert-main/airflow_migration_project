$ErrorActionPreference = 'SilentlyContinue'
Start-Sleep -Seconds 4
Stop-Process -Id 9764 -Force
Stop-Process -Id 13584 -Force
Start-Sleep -Seconds 2
$node = 'C:\Program Files\nodejs\node.exe'
Start-Process -FilePath $node -ArgumentList 'server.cjs' -WorkingDirectory 'F:\Users\User\airflow_migration_project\chocolate_server' -WindowStyle Hidden -RedirectStandardOutput 'F:\Users\User\airflow_migration_project\chocolate_server\portal-out.log' -RedirectStandardError 'F:\Users\User\airflow_migration_project\chocolate_server\portal-err.log'
