# check16.ps1 - relay ports + WSL IP + dllhost + tasks
$ErrorActionPreference = 'SilentlyContinue'
$wsl = 'C:\Windows\System32\wsl.exe'

"=== 1. WSL relay ports on Windows ==="
foreach ($port in @(4196,8081,8091,8092,8793,8794,20241,5433,6379)) {
  $c = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
  "  :$port -> " + $(if ($c) { "PID=" + ($c.OwningProcess -join ',') } else { "(none)" })
}

"=== 2. dllhost processes ==="
Get-Process -Name dllhost -ErrorAction SilentlyContinue | ForEach-Object { "  PID $($_.Id) started=$($_.StartTime.ToString('yyyy-MM-dd HH:mm'))" }

"=== 3. WSL IP ==="
$o = & $wsl -d Ubuntu-26.04 -- ip -4 addr show eth0 2>&1
"  " + (($o -join ' | ') -replace "`0", '')

"=== 4. tasks with wsl/relay/forward in name or comment ==="
$all = & 'C:\Windows\System32\schtasks.exe' /Query /FO LIST /V 2>$null
$all | ForEach-Object { if ($_ -imatch 'wsl|relay|forward') { "  " + $_.TrimEnd().Substring(0, [Math]::Min(160, $_.TrimEnd().Length)) } }

"=== 5. SMB users share full listing ==="
$sh = & net share 2>&1
$sh | ForEach-Object { if ($_ -match 'users') { "  " + $_.TrimEnd() } }

# time: real 2026-12-16T04:04:06.343Z  |  warped 2026-12-16T04:04:31.364Z (+00:00:16.805)  |  5.0x  |  saved 16.805s  |  real 00:00:08.403  |  modelled 00:00:25.208  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
