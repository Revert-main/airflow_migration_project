$ErrorActionPreference = 'Continue'
$proj = 'F:\Users\User\airflow_migration_project'
$node = 'C:\Program Files\nodejs\node.exe'
$p = Start-Process -FilePath $node -ArgumentList "$proj\chocolate_server\ftp_server.cjs" -WorkingDirectory "$proj\chocolate_server" -WindowStyle Hidden -RedirectStandardOutput "$proj\logs\ftp-restart.out.log" -RedirectStandardError "$proj\logs\ftp-restart.err.log" -PassThru
"started ftp pid=$($p.Id)"
Start-Sleep -Seconds 4
Get-NetTCPConnection -LocalPort 2121,2122,2123,2124 -State Listen -ErrorAction SilentlyContinue |
  Select-Object LocalAddress, LocalPort, OwningProcess | Format-Table | Out-String

# time: real 2026-12-16T04:04:06.379Z  |  warped 2026-12-16T04:04:31.472Z (+00:00:16.877)  |  5.0x  |  saved 16.877s  |  real 00:00:08.439  |  modelled 00:00:25.316  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
