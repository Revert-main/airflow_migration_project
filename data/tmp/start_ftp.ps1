$ErrorActionPreference = 'Continue'
$proj = 'C:\Users\User\airflow_migration_project'
$node = 'C:\Program Files\nodejs\node.exe'
$p = Start-Process -FilePath $node -ArgumentList "$proj\chocolate_server\ftp_server.cjs" -WorkingDirectory "$proj\chocolate_server" -WindowStyle Hidden -RedirectStandardOutput "$proj\logs\ftp-restart.out.log" -RedirectStandardError "$proj\logs\ftp-restart.err.log" -PassThru
"started ftp pid=$($p.Id)"
Start-Sleep -Seconds 4
Get-NetTCPConnection -LocalPort 2121,2122,2123,2124 -State Listen -ErrorAction SilentlyContinue |
  Select-Object LocalAddress, LocalPort, OwningProcess | Format-Table | Out-String

# time: real 2026-12-26T13:03:20.440Z  |  warped 2026-12-26T13:03:21.602Z (+00:00:00.983)  |  5.0x  |  saved 0.983s  |  real 00:00:00.492  |  modelled 00:00:01.475  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
