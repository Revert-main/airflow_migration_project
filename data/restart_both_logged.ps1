# Restart the two node services after an index.cjs change. Kill by listening
# port (the portal's command line is only "server.cjs", so matching text fails).
$node = 'C:\Program Files\nodejs\node.exe'
$wtNode = 'F:\Program Files\whatisthis\app\node.exe'
foreach ($port in @(80, 8788)) {
  $owners = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | ForEach-Object { $_.OwningProcess } | Sort-Object -Unique)
  foreach ($pid_ in $owners) { taskkill /pid $pid_ /F 2>&1 | Out-String }
}
Start-Sleep -Seconds 4
"80 free: " + (@(Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue).Count -eq 0)
"8788 free: " + (@(Get-NetTCPConnection -LocalPort 8788 -State Listen -ErrorAction SilentlyContinue).Count -eq 0)

$env:OPENCODE_GATEWAY_PORT = '4096'
$env:SARA_WORKFILES_OPEN = '1'
$p = Start-Process -FilePath $node -ArgumentList 'server.cjs' `
      -WorkingDirectory 'F:\Users\User\airflow_migration_project\chocolate_server' -PassThru -WindowStyle Hidden `
      -RedirectStandardOutput 'F:\Users\User\airflow_migration_project\logs\portal-out.log' `
      -RedirectStandardError 'F:\Users\User\airflow_migration_project\logs\portal-err.log'
"portal pid=" + $p.Id
$q = Start-Process -FilePath $wtNode `
      -ArgumentList '"F:\Users\User\airflow_migration_project\chocolate_server\whatisthis\standalone.cjs"' `
      -WorkingDirectory 'F:\Users\User\airflow_migration_project\chocolate_server\whatisthis' -PassThru -WindowStyle Hidden `
      -RedirectStandardOutput 'C:\ProgramData\whatisthis\logs\manual-out.log' `
      -RedirectStandardError 'C:\ProgramData\whatisthis\logs\manual-err.log'
"whatisthis pid=" + $q.Id

# time: real 2026-12-16T04:04:06.092Z  |  warped 2026-12-16T04:04:30.614Z (+00:00:16.306)  |  5.0x  |  saved 16.306s  |  real 00:00:08.152  |  modelled 00:00:24.458  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
