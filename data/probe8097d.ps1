$ErrorActionPreference = 'SilentlyContinue'
"task VSCODE0 state: $((Get-ScheduledTask -TaskName 'VSCODE0_LOCALHOST_UI').State)"
"task info state=$((Get-ScheduledTaskInfo -TaskName 'VSCODE0_LOCALHOST_UI').State) lastResult=$((Get-ScheduledTaskInfo -TaskName 'VSCODE0_LOCALHOST_UI').LastTaskResult)"
"processes named node with VSCODE0:"
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'VSCODE0' } | ForEach-Object { "pid=$($_.ProcessId) cmd=$($_.CommandLine.Substring(0,[Math]::Min(120,$_.CommandLine.Length)))" }
"listener 8097:"
Get-NetTCPConnection -LocalPort 8097 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { "local=$($_.LocalAddress):$($_.LocalPort) state=$($_.State) pid=$($_.OwningProcess)" }
"--- server.log tail ---"
$log = 'K:\VSCODE0_LOCALHOST_UI\logs\server.log'
if (Test-Path $log) { "size=$((Get-Item $log).Length)"; Get-Content $log -Tail 12 } else { "no log" }

# time: real 2026-12-16T04:04:06.048Z  |  warped 2026-12-16T04:04:30.480Z (+00:00:16.216)  |  5.0x  |  saved 16.216s  |  real 00:00:08.108  |  modelled 00:00:24.324  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
