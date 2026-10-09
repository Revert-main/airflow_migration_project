$p = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'server\.cjs' })
$ids = ($p | ForEach-Object { $_.ProcessId }) -join ','
Write-Output ("PID=" + $ids + " count=" + $p.Count)

# time: real 2026-10-07T10:36:26.086Z  |  warped 2026-10-07T10:36:26.414Z (+00:00:00.240)  |  5.0x  |  saved 0.240s  |  real 00:00:00.121  |  modelled 00:00:00.361  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
