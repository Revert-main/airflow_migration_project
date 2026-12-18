$proj = 'F:\Users\User\airflow_migration_project'
"--- ftp processes ---"
Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
  Where-Object { $_.CommandLine -like '*ftp_server.cjs*' } |
  Select-Object ProcessId, CommandLine | Format-List | Out-String -Width 260
"--- ftp ports ---"
Get-NetTCPConnection -LocalPort 2121,2122,2123,2124 -State Listen -ErrorAction SilentlyContinue |
  Select-Object LocalAddress, LocalPort, OwningProcess | Format-Table | Out-String

# time: real 2026-12-16T04:04:06.357Z  |  warped 2026-12-16T04:04:31.409Z (+00:00:16.836)  |  5.0x  |  saved 16.836s  |  real 00:00:08.417  |  modelled 00:00:25.253  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
