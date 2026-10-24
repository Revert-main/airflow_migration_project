$p = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'server\.cjs' })
$ids = ($p | ForEach-Object { $_.ProcessId }) -join ','
Write-Output ("PID=" + $ids + " count=" + $p.Count)

# time: real 2026-10-23T16:21:45.138Z  |  warped 2026-10-23T16:21:45.804Z (+00:00:00.470)  |  5.0x  |  saved 0.470s  |  real 00:00:00.235  |  modelled 00:00:00.705  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
