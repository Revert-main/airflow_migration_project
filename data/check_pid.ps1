$p = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'server\.cjs' })
$ids = ($p | ForEach-Object { $_.ProcessId }) -join ','
Write-Output ("PID=" + $ids + " count=" + $p.Count)

# time: real 2026-12-11T07:27:44.713Z  |  warped 2026-12-11T07:27:45.838Z (+00:00:00.494)  |  5.0x  |  saved 0.494s  |  real 00:00:00.246  |  modelled 00:00:00.740  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
