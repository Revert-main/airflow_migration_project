$owners = @(Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { $_.OwningProcess } | Sort-Object -Unique)
foreach ($pid_ in $owners) { taskkill /pid $pid_ /F 2>&1 | Out-String }
Start-Sleep -Seconds 4
"80 free: " + (@(Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue).Count -eq 0)
$node = 'C:\Program Files\nodejs\node.exe'
$env:OPENCODE_GATEWAY_PORT = '4096'
$env:SARA_WORKFILES_OPEN = '1'
$p = Start-Process -FilePath $node -ArgumentList 'server.cjs' `
      -WorkingDirectory 'F:\Users\User\airflow_migration_project\chocolate_server' -PassThru -WindowStyle Hidden `
      -RedirectStandardOutput 'F:\Users\User\airflow_migration_project\logs\portal-out.log' `
      -RedirectStandardError 'F:\Users\User\airflow_migration_project\logs\portal-err.log'
"portal pid=" + $p.Id

# time: real 2026-11-25T08:34:06.245Z  |  warped 2026-11-25T08:34:51.520Z (+00:00:03.993)  |  5.0x  |  saved 3.993s  |  real 00:00:01.997  |  modelled 00:00:05.991  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
