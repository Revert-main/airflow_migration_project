$ErrorActionPreference = 'Continue'
$log = 'C:\Users\User\airflow_migration_project\data\tmp\restart_gateway_4096_result.txt'
$msg = @()
$old = @(Get-CimInstance Win32_Process -Filter "Name='opencode.exe'" | Where-Object { $_.CommandLine -match '--port\s+4096' })
foreach ($o in $old) {
  $msg += "stopping pid=$($o.ProcessId)"
  Stop-Process -Id $o.ProcessId -Force -ErrorAction SilentlyContinue
}
Start-Sleep -Seconds 3
& 'C:\Users\User\airflow_migration_project\data\opencode_serve_guard.ps1'
Start-Sleep -Seconds 4
$listen = @(Get-NetTCPConnection -State Listen -LocalPort 4096 -ErrorAction SilentlyContinue).Count
$msg += "listeners=$listen"
$new = @(Get-CimInstance Win32_Process -Filter "Name='opencode.exe'" | Where-Object { $_.CommandLine -match '--port\s+4096' } | ForEach-Object { $_.ProcessId })
$msg += "new_pids=$($new -join ',')"
($msg -join "`n") | Out-File -LiteralPath $log -Encoding utf8 -Force

# time: real 2026-12-26T13:03:20.438Z  |  warped 2026-12-26T13:03:21.597Z (+00:00:00.980)  |  5.0x  |  saved 0.980s  |  real 00:00:00.490  |  modelled 00:00:01.470  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
