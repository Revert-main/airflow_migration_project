$proj = 'F:\Users\User\airflow_migration_project'
"--- node portal processes ---"
Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
  Where-Object { $_.CommandLine -like '*chocolate_server*server.cjs*' } |
  Select-Object ProcessId, CommandLine | Format-List | Out-String -Width 260
"--- port 80 listeners ---"
Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue |
  Select-Object LocalAddress, LocalPort, OwningProcess | Format-Table | Out-String
"--- err log tail ---"
if (Test-Path "$proj\logs\direct-restart.err.log") {
  Get-Content "$proj\logs\direct-restart.err.log" -Tail 50 | Out-String
} else { 'no err log' }
"--- out log tail ---"
if (Test-Path "$proj\logs\direct-restart.out.log") {
  Get-Content "$proj\logs\direct-restart.out.log" -Tail 20 | Out-String
} else { 'no out log' }

# time: real 2026-12-16T04:04:06.361Z  |  warped 2026-12-16T04:04:31.418Z (+00:00:16.841)  |  5.0x  |  saved 16.841s  |  real 00:00:08.421  |  modelled 00:00:25.262  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
