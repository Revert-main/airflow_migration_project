$p = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'server\.cjs' })
$ids = ($p | ForEach-Object { $_.ProcessId }) -join ','
Write-Output ("PID=" + $ids + " count=" + $p.Count)

# time: real 2026-12-16T04:04:05.134Z  |  warped 2026-12-16T04:04:27.737Z (+00:00:14.387)  |  5.0x  |  saved 14.387s  |  real 00:00:07.194  |  modelled 00:00:21.581  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
