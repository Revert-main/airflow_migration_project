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

# time: real 2026-12-16T04:04:06.097Z  |  warped 2026-12-16T04:04:30.626Z (+00:00:16.313)  |  5.0x  |  saved 16.313s  |  real 00:00:08.157  |  modelled 00:00:24.470  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
