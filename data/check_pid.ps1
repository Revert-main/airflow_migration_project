$p = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'server\.cjs' })
$ids = ($p | ForEach-Object { $_.ProcessId }) -join ','
Write-Output ("PID=" + $ids + " count=" + $p.Count)

# time: real 2026-12-26T13:03:20.177Z  |  warped 2026-12-26T13:03:20.815Z (+00:00:00.459)  |  5.0x  |  saved 0.459s  |  real 00:00:00.229  |  modelled 00:00:00.688  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
